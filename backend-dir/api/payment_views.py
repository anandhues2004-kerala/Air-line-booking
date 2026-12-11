from decimal import Decimal, ROUND_HALF_UP
import hashlib
import hmac

from django.conf import settings
from django.db import transaction
import razorpay
from rest_framework import status
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from bookings.models import Booking
from bookings.emails import (
    send_booking_confirmation_email,
    send_payment_failed_email,
)
from payments.models import Payment
from payments.serializers import PaymentSerializer


def get_razorpay_client():
    return razorpay.Client(
        auth=(settings.RAZORPAY_KEY_ID, settings.RAZORPAY_KEY_SECRET)
    )


class CreateOrderView(APIView):
    permission_classes = [IsAuthenticated]

    def post(self, request):
        booking_id = request.data.get("booking_id")
        if not booking_id:
            return Response(
                {"error": "booking_id is required"},
                status=status.HTTP_400_BAD_REQUEST,
            )

        with transaction.atomic():
            try:
                booking = (
                    Booking.objects.select_for_update()
                    .select_related("flight", "seat", "seat__seat_category", "user")
                    .get(id=booking_id, user=request.user)
                )
            except Booking.DoesNotExist:
                return Response(
                    {"error": "Invalid Booking ID"},
                    status=status.HTTP_400_BAD_REQUEST,
                )

            if booking.payment_status == "PAID" or getattr(booking, "is_paid", False):
                return Response(
                    {"error": "Booking is already paid"},
                    status=status.HTTP_400_BAD_REQUEST,
                )

            if booking.booking_status == "CANCELLED":
                return Response(
                    {"error": "Booking is cancelled"},
                    status=status.HTTP_400_BAD_REQUEST,
                )

            amount_decimal = Decimal(str(booking.price)).quantize(
                Decimal("0.01"), rounding=ROUND_HALF_UP
            )
            amount_paise = int(amount_decimal * 100)
            if amount_paise <= 0:
                return Response(
                    {"error": "Invalid booking price"},
                    status=status.HTTP_400_BAD_REQUEST,
                )

            client = get_razorpay_client()
            order = client.order.create({
                "amount": amount_paise,
                "currency": "INR",
                "receipt": f"booking_{booking.id}",
                "payment_capture": 1,
            })

            payment, _ = Payment.objects.update_or_create(
                booking=booking,
                defaults={
                    "razorpay_order_id": order["id"],
                    "razorpay_payment_id": None,
                    "razorpay_signature": None,
                    "amount": amount_decimal,
                    "is_paid": False,
                },
            )

        return Response(
            {
                "order_id": order["id"],
                "amount": amount_paise,
                "currency": "INR",
                "key_id": settings.RAZORPAY_KEY_ID,
                "payment": PaymentSerializer(payment).data,
            },
            status=status.HTTP_201_CREATED,
        )


class VerifyPaymentView(APIView):
    permission_classes = [IsAuthenticated]

    def post(self, request):
        booking_id = request.data.get("booking_id")
        order_id = request.data.get("razorpay_order_id")
        payment_id = request.data.get("razorpay_payment_id")
        signature = request.data.get("razorpay_signature")

        if not all([booking_id, order_id, payment_id, signature]):
            return Response(
                {
                    "error": "booking_id, razorpay_order_id, razorpay_payment_id, and razorpay_signature are required"
                },
                status=status.HTTP_400_BAD_REQUEST,
            )

        generated_signature = hmac.new(
            settings.RAZORPAY_KEY_SECRET.encode("utf-8"),
            f"{order_id}|{payment_id}".encode("utf-8"),
            hashlib.sha256,
        ).hexdigest()
        signature_valid = hmac.compare_digest(generated_signature, signature)

        send_confirmed_email = False
        send_failed_email = False

        with transaction.atomic():
            try:
                booking = (
                    Booking.objects.select_for_update()
                    .select_related("flight", "seat", "seat__seat_category", "user")
                    .get(id=booking_id, user=request.user)
                )
                payment = Payment.objects.select_for_update().get(
                    booking=booking,
                    razorpay_order_id=order_id,
                )
            except (Booking.DoesNotExist, Payment.DoesNotExist):
                return Response(
                    {"error": "Invalid booking or order"},
                    status=status.HTTP_400_BAD_REQUEST,
                )

            if payment.is_paid and booking.booking_status == "CONFIRMED":
                return Response(
                    {
                        "message": "Payment already verified",
                        "payment": PaymentSerializer(payment).data,
                    },
                    status=status.HTTP_200_OK,
                )

            if not signature_valid:
                payment.razorpay_payment_id = payment_id
                payment.is_paid = False
                payment.save(update_fields=["razorpay_payment_id", "is_paid"])

                booking.payment_status = "FAILED"
                booking.save(update_fields=["payment_status"])

                if booking.seat:
                    booking.seat.is_booked = False
                    booking.seat.save(update_fields=["is_booked"])

                send_failed_email = True
            else:
                payment.razorpay_payment_id = payment_id
                payment.razorpay_signature = signature
                payment.is_paid = True
                payment.save(
                    update_fields=["razorpay_payment_id", "razorpay_signature", "is_paid"]
                )

                booking.payment_status = "PAID"
                booking.booking_status = "CONFIRMED"
                booking.save(update_fields=["payment_status", "booking_status"])

                if booking.seat and not booking.seat.is_booked:
                    booking.seat.is_booked = True
                    booking.seat.save(update_fields=["is_booked"])

                send_confirmed_email = True

        if send_failed_email:
            send_payment_failed_email(
                booking,
                reason="Razorpay payment signature verification failed.",
            )
            return Response(
                {"error": "Payment verification failed"},
                status=status.HTTP_400_BAD_REQUEST,
            )

        if send_confirmed_email:
            send_booking_confirmation_email(booking, payment)

        return Response(
            {
                "message": "Payment verified",
                "payment": PaymentSerializer(payment).data,
            },
            status=status.HTTP_200_OK,
        )
