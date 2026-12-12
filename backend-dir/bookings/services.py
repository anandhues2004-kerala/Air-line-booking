from datetime import datetime, time
from decimal import Decimal, ROUND_HALF_UP
from django.conf import settings
from django.core.mail import send_mail
from django.db import transaction
from django.utils import timezone

from bookings.models import Booking, Notification, Refund
from flights.models import FlightStatus

FULL_REFUND_PERCENTAGE = Decimal(
    str(getattr(settings, "CUSTOMER_EARLY_CANCEL_REFUND_PCT", "100.00"))
)
LATE_REFUND_PERCENTAGE = Decimal(
    str(getattr(settings, "CUSTOMER_LATE_CANCEL_REFUND_PCT", "50.00"))
)
EXPECTED_REFUND_TIME = getattr(
    settings,
    "EXPECTED_REFUND_TIME",
    "5–7 business days to your original payment method",
)


def _money(val) -> Decimal:
    return Decimal(str(val or "0.00")).quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)


def get_departure_datetime(flight):
    if getattr(flight, "departure_at", None):
        dt = flight.departure_at
        return timezone.make_aware(dt) if timezone.is_naive(dt) else dt

    travel_date = getattr(flight, "travel_date", None)
    if not travel_date:
        return None

    dep_time = getattr(flight, "departure_time", None) or time(0, 0)
    naive_dt = datetime.combine(travel_date, dep_time)
    return (
        timezone.make_aware(naive_dt, timezone.get_current_timezone())
        if timezone.is_naive(naive_dt)
        else naive_dt
    )


def get_customer_refund_eligibility(flight, now=None):
    now = now or timezone.now()

    if flight.status == FlightStatus.DEPARTED:
        return False, Decimal("0.00"), "Flight has already departed. Cancellation is not allowed."

    departure_dt = get_departure_datetime(flight)
    if departure_dt is not None:
        if departure_dt <= now:
            return False, Decimal("0.00"), "Flight has already departed. Cancellation is not allowed."

        hours_remaining = (departure_dt - now).total_seconds() / 3600.0
        if hours_remaining > 6.0:
            return True, FULL_REFUND_PERCENTAGE, ""
        return True, LATE_REFUND_PERCENTAGE, ""

    return True, FULL_REFUND_PERCENTAGE, ""


def _notify_user(user, flight, booking, refund_amount, refund_pct, reason_text):
    subject = f"Ticket Cancelled ({booking.pnr}) - {flight.flight_name}"
    message = (
        f"Hi {user.username},\n\n"
        f"Your booking ({booking.pnr}) on {flight.flight_name} "
        f"({flight.origin} -> {flight.destination}) was {reason_text}.\n"
        f"Refund Amount: ₹{refund_amount} ({refund_pct}%)\n"
        f"Expected Refund Time: {EXPECTED_REFUND_TIME}."
    )

    Notification.objects.create(user=user, title=subject, message=message)

    if user.email:
        send_mail(
            subject=subject,
            message=message,
            from_email=getattr(settings, "DEFAULT_FROM_EMAIL", None),
            recipient_list=[user.email],
            fail_silently=True,
        )


def _create_and_process_refund(booking, refund_pct, reason):
    original_amount = _money(booking.price)
    refund_amount = _money((original_amount * refund_pct) / Decimal("100.00"))

    refund = Refund.objects.create(
        booking=booking,
        user=booking.user,
        original_amount=original_amount,
        refund_percentage=refund_pct,
        refund_amount=refund_amount,
        reason=reason,
        status="PENDING",
        expected_refund_time=EXPECTED_REFUND_TIME,
    )

    refund.status = "PROCESSED"
    refund.processed_at = timezone.now()
    refund.save(update_fields=["status", "processed_at"])

    if booking.payment_status == "PAID":
        booking.payment_status = "REFUNDED"
        booking.save(update_fields=["payment_status"])

    return refund


@transaction.atomic
def cancel_flight_by_admin(flight):
    flight.status = FlightStatus.CANCELLED
    flight.save(update_fields=["status"])

    confirmed_bookings = list(
        Booking.objects.select_for_update()
        .select_related("user", "seat", "seat__seat_category", "flight")
        .filter(flight=flight, booking_status="CONFIRMED")
    )

    refunds = []
    for booking in confirmed_bookings:
        booking.booking_status = "CANCELLED_BY_AIRLINE"
        booking.save(update_fields=["booking_status"])

        if booking.seat and booking.seat.is_booked:
            booking.seat.is_booked = False
            booking.seat.save(update_fields=["is_booked"])

        refund = _create_and_process_refund(
            booking=booking,
            refund_pct=Decimal("100.00"),
            reason="AIRLINE_CANCELLED",
        )
        refunds.append(refund)

        _notify_user(
            user=booking.user,
            flight=flight,
            booking=booking,
            refund_amount=refund.refund_amount,
            refund_pct=refund.refund_percentage,
            reason_text="cancelled by the airline",
        )

    return {
        "cancelled_bookings_count": len(confirmed_bookings),
        "refunds_processed_count": len(refunds),
    }


@transaction.atomic
def cancel_booking_by_customer(booking):
    flight = booking.flight
    allowed, refund_pct, error_msg = get_customer_refund_eligibility(flight)
    if not allowed:
        raise ValueError(error_msg)

    booking.booking_status = "CANCELLED"
    booking.save(update_fields=["booking_status"])

    if booking.seat and booking.seat.is_booked:
        booking.seat.is_booked = False
        booking.seat.save(update_fields=["is_booked"])

    refund = _create_and_process_refund(
        booking=booking,
        refund_pct=refund_pct,
        reason="CUSTOMER_CANCELLED",
    )

    _notify_user(
        user=booking.user,
        flight=flight,
        booking=booking,
        refund_amount=refund.refund_amount,
        refund_pct=refund.refund_percentage,
        reason_text="cancelled at your request",
    )

    return booking, refund
