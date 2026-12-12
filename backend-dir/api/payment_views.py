from decimal import Decimal
import logging
import razorpay
from django.conf import settings
from django.db import transaction
from rest_framework import status
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from bookings.models import Booking
from flights.models import Seat
from payments.models import Payment
from payments.serializers import PaymentSerializer

try:
    from payments.emails import (
        send_booking_confirmation_email,
        send_payment_failed_email,
    )
except Exception:
    send_booking_confirmation_email = None
    send_payment_failed_email = None

logger = logging.getLogger(__name__)


def get_razorpay_client():
    key_id = (getattr(settings, "RAZORPAY_KEY_ID", "") or "").strip()
    key_secret = (getattr(settings, "RAZORPAY_KEY_SECRET", "") or "").strip()
    if not key_id or not key_secret:
        raise ValueError("RAZORPAY_KEY_ID or RAZORPAY_KEY_SECRET is missing in settings.")
    return razorpay.Client(auth=(key_id, key_secret))


def _get_booking_price(booking):
    for attr in ("price", "amount", "total_price"):
        val = getattr(booking, attr, None)
        if val is not None and val != "":
            return Decimal(str(val))
    return Decimal("0.00")


def _resolve_booking_ids(request):
    raw_ids = request.data.get("booking_ids")
    single_id = request.data.get("booking_id")
    ids = []

    if isinstance(raw_ids, list):
        for item in raw_ids:
            if item is not None and int(item) not in ids:
                ids.append(int(item))
    if single_id is not None and int(single_id) not in ids:
        ids.insert(0, int(single_id))
    return ids


def _safe_send_confirmation(booking, payment):
    if callable(send_booking_confirmation_email):
        try:
            send_booking_confirmation_email(booking, payment)
        except Exception:
            logger.exception("Confirmation email failed for booking %s", booking.id)


def _safe_send_failure(booking, reason):
    if callable(send_payment_failed_email):
        try:
            send_payment_failed_email(booking, reason=reason)
        except Exception:
            logger.exception("Failure email failed for booking %s", booking.id)


class CreateRazorpayOrderView(APIView):
    permission_classes = [IsAuthenticated]

    def post(self, request):
        try:
            booking_ids = _resolve_booking_ids(request)
            if not booking_ids:
                return Response(
                    {"error": "booking_id or booking_ids is required."},
                    status=status.HTTP_400_BAD_REQUEST,
                )

            bookings = list(
                Booking.objects.select_related("flight", "seat", "seat__seat_category", "user")
                .filter(pk__in=booking_ids, user=request.user)
                .order_by("id")
            )
            if len(bookings) != len(booking_ids):
                return Response(
                    {"error": "One or more bookings were not found."},
                    status=status.HTTP_404_NOT_FOUND,
                )

            for b in bookings:
                if b.payment_status == "PAID" or b.booking_status == "CONFIRMED":
                    return Response(
                        {"error": f"Booking {b.pnr} is already paid."},
                        status=status.HTTP_400_BAD_REQUEST,
                    )
                if b.booking_status == "CANCELLED":
                    return Response(
                        {"error": f"Booking {b.pnr} is cancelled."},
                        status=status.HTTP_400_BAD_REQUEST,
                    )

            prices = [_get_booking_price(b) for b in bookings]
            amount_inr = sum(prices, Decimal("0.00"))
            amount_paise = int((amount_inr * Decimal("100")).quantize(Decimal("1")))
            if amount_paise <= 0:
                return Response(
                    {"error": "Invalid combined booking amount."},
                    status=status.HTTP_400_BAD_REQUEST,
                )

            primary = bookings[0]
            receipt = (
                str(primary.pnr)
                if len(bookings) == 1
                else f"{primary.pnr}_x{len(bookings)}"
            )[:40]

            client = get_razorpay_client()
            order = client.order.create(
                {
                    "amount": amount_paise,
                    "currency": "INR",
                    "receipt": receipt,
                }
            )

            payment_fields = {f.name for f in Payment._meta.get_fields()}
            payments = []

            with transaction.atomic():
                for idx, b in enumerate(bookings):
                    # Keep exact Razorpay order ID on primary booking; use a unique non-null
                    # tag for extra seats so MySQL NOT NULL + UNIQUE constraints both pass.
                    order_ref = order["id"] if idx == 0 else f"{order['id']}_b{b.id}"

                    defaults = {}
                    if "razorpay_order_id" in payment_fields:
                        defaults["razorpay_order_id"] = order_ref
                    if "razorpay_payment_id" in payment_fields:
                        defaults["razorpay_payment_id"] = ""
                    if "razorpay_signature" in payment_fields:
                        defaults["razorpay_signature"] = ""
                    if "amount" in payment_fields:
                        defaults["amount"] = prices[idx]
                    if "is_paid" in payment_fields:
                        defaults["is_paid"] = False

                    payment, _ = Payment.objects.update_or_create(
                        booking=b,
                        defaults=defaults,
                    )
                    payments.append(payment)

            key_id = (getattr(settings, "RAZORPAY_KEY_ID", "") or "").strip()

            return Response(
                {
                    "order_id": order["id"],
                    "amount": amount_paise,
                    "amount_inr": str(amount_inr),
                    "currency": "INR",
                    "key": key_id,
                    "key_id": key_id,
                    "pnr": primary.pnr,
                    "booking_ids": [b.id for b in bookings],
                    "payment": PaymentSerializer(payments[0]).data,
                    "payments": PaymentSerializer(payments, many=True).data,
                },
                status=status.HTTP_201_CREATED,
            )
        except ValueError as exc:
            return Response({"error": str(exc)}, status=status.HTTP_400_BAD_REQUEST)
        except Exception as exc:
            logger.exception("CreateRazorpayOrderView error")
            return Response(
                {"error": f"Failed to create Razorpay order: {exc}"},
                status=status.HTTP_502_BAD_GATEWAY,
            )


class VerifyRazorpayPaymentView(APIView):
    permission_classes = [IsAuthenticated]

    def post(self, request):
        booking_ids = _resolve_booking_ids(request)
        order_id = request.data.get("razorpay_order_id")
        payment_id = request.data.get("razorpay_payment_id")
        signature = request.data.get("razorpay_signature")

        if not booking_ids or not all([order_id, payment_id, signature]):
            return Response(
                {
                    "error": "booking_id (or booking_ids), razorpay_order_id, razorpay_payment_id, and razorpay_signature are required."
                },
                status=status.HTTP_400_BAD_REQUEST,
            )

        try:
            payment_fields = {f.name for f in Payment._meta.get_fields()}
            booking_fields = {f.name for f in Booking._meta.get_fields()}

            with transaction.atomic():
                bookings = list(
                    Booking.objects.select_for_update()
                    .select_related("flight", "seat", "seat__seat_category", "user")
                    .filter(pk__in=booking_ids, user=request.user)
                    .order_by("id")
                )
                if len(bookings) != len(booking_ids):
                    return Response(
                        {"error": "One or more bookings were not found."},
                        status=status.HTTP_404_NOT_FOUND,
                    )

                payments = list(
                    Payment.objects.select_for_update()
                    .filter(booking__in=bookings)
                    .order_by("id")
                )

                client = get_razorpay_client()
                try:
                    client.utility.verify_payment_signature(
                        {
                            "razorpay_order_id": order_id,
                            "razorpay_payment_id": payment_id,
                            "razorpay_signature": signature,
                        }
                    )
                except Exception as exc:
                    for idx, p in enumerate(payments):
                        updated = []
                        if "razorpay_order_id" in payment_fields and idx == 0:
                            p.razorpay_order_id = order_id
                            updated.append("razorpay_order_id")
                        if "razorpay_payment_id" in payment_fields:
                            p.razorpay_payment_id = payment_id
                            updated.append("razorpay_payment_id")
                        if "razorpay_signature" in payment_fields:
                            p.razorpay_signature = signature
                            updated.append("razorpay_signature")
                        if "is_paid" in payment_fields:
                            p.is_paid = False
                            updated.append("is_paid")
                        if updated:
                            p.save(update_fields=updated)

                    for b in bookings:
                        b_updated = []
                        if "payment_status" in booking_fields:
                            b.payment_status = "FAILED"
                            b_updated.append("payment_status")
                        if "booking_status" in booking_fields:
                            b.booking_status = "CANCELLED"
                            b_updated.append("booking_status")
                        if b_updated:
                            b.save(update_fields=b_updated)

                        if b.seat:
                            seat = Seat.objects.select_for_update().get(pk=b.seat.pk)
                            seat.is_booked = False
                            seat.save(update_fields=["is_booked"])

                        _safe_send_failure(b, "Signature verification failed.")

                    return Response(
                        {"error": "Payment verification failed. Seats have been released."},
                        status=status.HTTP_400_BAD_REQUEST,
                    )

                for idx, p in enumerate(payments):
                    updated = []
                    if "razorpay_order_id" in payment_fields and idx == 0:
                        p.razorpay_order_id = order_id
                        updated.append("razorpay_order_id")
                    if "razorpay_payment_id" in payment_fields:
                        p.razorpay_payment_id = payment_id
                        updated.append("razorpay_payment_id")
                    if "razorpay_signature" in payment_fields:
                        p.razorpay_signature = signature
                        updated.append("razorpay_signature")
                    if "is_paid" in payment_fields:
                        p.is_paid = True
                        updated.append("is_paid")
                    if updated:
                        p.save(update_fields=updated)

                for b in bookings:
                    b_updated = []
                    if "payment_status" in booking_fields:
                        b.payment_status = "PAID"
                        b_updated.append("payment_status")
                    if "booking_status" in booking_fields:
                        b.booking_status = "CONFIRMED"
                        b_updated.append("booking_status")
                    if b_updated:
                        b.save(update_fields=b_updated)

                    if b.seat:
                        seat = Seat.objects.select_for_update().get(pk=b.seat.pk)
                        seat.is_booked = True
                        seat.save(update_fields=["is_booked"])

            for idx, b in enumerate(bookings):
                p = payments[idx] if idx < len(payments) else (payments[0] if payments else None)
                if p:
                    _safe_send_confirmation(b, p)

            primary = bookings[0]
            return Response(
                {
                    "message": "Payment verified and bookings confirmed.",
                    "pnr": primary.pnr,
                    "booking_ids": [b.id for b in bookings],
                    "booking_status": getattr(primary, "booking_status", "CONFIRMED"),
                    "payment_status": getattr(primary, "payment_status", "PAID"),
                    "payment": PaymentSerializer(payments[0]).data if payments else None,
                    "payments": PaymentSerializer(payments, many=True).data if payments else [],
                },
                status=status.HTTP_200_OK,
            )
        except Exception as exc:
            logger.exception("VerifyRazorpayPaymentView error")
            return Response(
                {"error": f"Payment verification error: {exc}"},
                status=status.HTTP_500_INTERNAL_SERVER_ERROR,
            )
