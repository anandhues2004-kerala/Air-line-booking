import logging
from django.conf import settings
from django.core.mail import send_mail

logger = logging.getLogger(__name__)


def send_booking_confirmation_email(booking, payment):
    """Send booking confirmation with PNR, flight, passenger/user, and amount."""
    recipient = booking.user.email
    if not recipient:
        logger.warning("Skipping confirmation email: user %s has no email.", booking.user.username)
        return

    seat_label = booking.seat.seat_number if booking.seat else "N/A"
    category_label = (
        booking.seat.seat_category.get_category_display()
        if booking.seat and booking.seat.seat_category
        else "Standard"
    )
    passenger_name = booking.user.get_full_name() or booking.user.username

    subject = f"Booking Confirmed - PNR {booking.pnr} ({booking.flight.flight_name})"
    message = (
        f"Hello {passenger_name},\n\n"
        f"Your flight booking is CONFIRMED!\n\n"
        f"PNR: {booking.pnr}\n"
        f"Flight: {booking.flight.flight_name}\n"
        f"Route: {booking.flight.origin} -> {booking.flight.destination}\n"
        f"Travel Date: {booking.flight.travel_date or 'N/A'}\n"
        f"Seat: {seat_label} ({category_label})\n"
        f"Passenger: {passenger_name} ({booking.user.email})\n"
        f"Amount Paid: ₹{payment.amount}\n"
        f"Payment ID: {payment.razorpay_payment_id or 'N/A'}\n\n"
        f"Thank you for flying with us."
    )

    send_mail(
        subject=subject,
        message=message,
        from_email=getattr(settings, "DEFAULT_FROM_EMAIL", settings.EMAIL_HOST_USER),
        recipient_list=[recipient],
        fail_silently=False,
    )


def send_payment_failed_email(booking, reason="Payment could not be verified."):
    """Notify user when payment fails and seat hold is released."""
    recipient = booking.user.email
    if not recipient:
        return

    subject = f"Payment Failed - Booking PNR {booking.pnr}"
    message = (
        f"Hello {booking.user.username},\n\n"
        f"We could not complete payment for your booking (PNR: {booking.pnr}).\n"
        f"Reason: {reason}\n"
        f"Any temporary seat hold has been released.\n"
    )

    send_mail(
        subject=subject,
        message=message,
        from_email=getattr(settings, "DEFAULT_FROM_EMAIL", settings.EMAIL_HOST_USER),
        recipient_list=[recipient],
        fail_silently=True,
    )
