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
from payments.emails import send_booking_confirmation_email, send_payment_failed_email
from payments.models import Payment
from payments.serializers import PaymentSerializer

logger = logging.getLogger(__name__)


def get_razorpay_client():
    key_id = (settings.RAZORPAY_KEY_ID or "").strip()
    key_secret = (settings.RAZORPAY_KEY_SECRET or "").strip()
    return razorpay.Client(auth=(key_id, key_secret))


class CreateRazorpayOrderView(APIView):
    permission_classes = [IsAuthenticated]

    def post(self, request):
        booking_id = request.data.get("booking_id")
        if not booking_id:
            return Response(
                {"error": "booking_id is required."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        try:
            booking = Booking.objects.select_related(
                "flight", "seat", "seat__seat_category", "user"
            ).get(pk=booking_id, user=request.user)
        except Booking.DoesNotExist:
            return Response(
                {"error": "Booking not found."},
                status=status.HTTP_404_NOT_FOUND,
            )

        if booking.payment_status == "PAID" or booking.booking_status == "CONFIRMED":
            return Response(
                {"error": "Booking is already paid."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        if booking.booking_status == "CANCELLED":
            return Response(
                {"error": "Booking is cancelled."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        # Always calculate amount on the server (never trust client amount)
        amount_inr = Decimal(str(booking.price))
        amount_paise = int((amount_inr * Decimal("100")).quantize(Decimal("1")))
        if amount_paise <= 0:
            return Response(
                {"error": "Invalid booking amount."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        try:
            client = get_razorpay_client()
            order = client.order.create(
                {
                    "amount": amount_paise,
                    "currency": "INR",
                    "receipt": booking.pnr,
                }
            )
        except Exception as exc:
            logger.exception("Failed to create Razorpay order for booking %s", booking.id)
            return Response(
                {"error": f"Failed to create Razorpay order: {exc}"},
                status=status.HTTP_502_BAD_GATEWAY,
            )

        payment, _ = Payment.objects.update_or_create(
            booking=booking,
            defaults={
                "razorpay_order_id": order["id"],
                "razorpay_payment_id": None,
                "razorpay_signature": None,
                "amount": amount_inr,
                "is_paid": False,
            },
        )

        key_id = (settings.RAZORPAY_KEY_ID or "").strip()

        return Response(
            {
                "order_id": order["id"],
                "amount": amount_paise,
                "amount_inr": str(amount_inr),
                "currency": "INR",
                "key": key_id,
                "key_id": key_id,
                "pnr": booking.pnr,
                "payment": PaymentSerializer(payment).data,
            },
            status=status.HTTP_201_CREATED,
        )


class VerifyRazorpayPaymentView(APIView):
    permission_classes = [IsAuthenticated]

    def post(self, request):
        booking_id = request.data.get("booking_id")
        order_id = request.data.get("razorpay_order_id")
        payment_id = request.data.get("razorpay_payment_id")
        signature = request.data.get("razorpay_signature")

        if not all([booking_id, order_id, payment_id, signature]):
            return Response(
                {
                    "error": "booking_id, razorpay_order_id, razorpay_payment_id, and razorpay_signature are required."
                },
                status=status.HTTP_400_BAD_REQUEST,
            )

        try:
            with transaction.atomic():
                try:
                    booking = (
                        Booking.objects.select_for_update()
                        .select_related("flight", "seat", "seat__seat_category", "user")
                        .get(pk=booking_id, user=request.user)
                    )
                except Booking.DoesNotExist:
                    return Response(
                        {"error": "Booking not found."},
                        status=status.HTTP_404_NOT_FOUND,
                    )

                try:
                    payment = Payment.objects.select_for_update().get(
                        booking=booking,
                        razorpay_order_id=order_id,
                    )
                except Payment.DoesNotExist:
                    return Response(
                        {"error": "Payment record not found."},
                        status=status.HTTP_404_NOT_FOUND,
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
                    logger.warning(
                        "Razorpay signature verification failed for booking %s (order %s): %s",
                        booking.id,
                        order_id,
                        exc,
                    )
                    payment.razorpay_payment_id = payment_id
                    payment.razorpay_signature = signature
                    payment.is_paid = False
                    payment.save(
                        update_fields=[
                            "razorpay_payment_id",
                            "razorpay_signature",
                            "is_paid",
                        ]
                    )

                    booking.payment_status = "FAILED"
                    booking.booking_status = "CANCELLED"
                    booking.save(update_fields=["payment_status", "booking_status"])

                    if booking.seat:
                        seat = Seat.objects.select_for_update().get(pk=booking.seat.pk)
                        seat.is_booked = False
                        seat.save(update_fields=["is_booked"])

                    send_payment_failed_email(
                        booking, reason="Signature verification failed."
                    )
                    return Response(
                        {
                            "error": "Payment verification failed. Seat has been released.",
                            "reason": str(exc),
                        },
                        status=status.HTTP_400_BAD_REQUEST,
                    )

                payment.razorpay_payment_id = payment_id
                payment.razorpay_signature = signature
                payment.is_paid = True
                payment.save(
                    update_fields=[
                        "razorpay_payment_id",
                        "razorpay_signature",
                        "is_paid",
                    ]
                )

                booking.payment_status = "PAID"
                booking.booking_status = "CONFIRMED"
                booking.save(update_fields=["payment_status", "booking_status"])

                if booking.seat:
                    seat = Seat.objects.select_for_update().get(pk=booking.seat.pk)
                    seat.is_booked = True
                    seat.save(update_fields=["is_booked"])

            # Send confirmation email after atomic commit succeeds
            send_booking_confirmation_email(booking, payment)

            return Response(
                {
                    "message": "Payment verified and booking confirmed.",
                    "pnr": booking.pnr,
                    "booking_status": booking.booking_status,
                    "payment_status": booking.payment_status,
                    "payment": PaymentSerializer(payment).data,
                },
                status=status.HTTP_200_OK,
            )
        except Exception as exc:
            logger.exception("Unexpected error during payment verification for booking %s", booking_id)
            return Response(
                {"error": f"Payment verification error: {exc}"},
                status=status.HTTP_500_INTERNAL_SERVER_ERROR,
            )
