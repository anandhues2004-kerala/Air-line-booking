import logging
from django.conf import settings
from django.core.mail import send_mail

logger = logging.getLogger(__name__)

# Policy values (override in settings.py if needed)
CHECKIN_HOURS_BEFORE = getattr(settings, "CHECKIN_HOURS_BEFORE", 3)
CANCELLATION_CUTOFF_HOURS = getattr(settings, "CANCELLATION_CUTOFF_HOURS", 6)
SUPPORT_EMAIL = getattr(settings, "SUPPORT_EMAIL", settings.EMAIL_HOST_USER)


def _from_email():
    return getattr(settings, "DEFAULT_FROM_EMAIL", settings.EMAIL_HOST_USER)


def _passenger_name(user):
    return user.get_full_name() or user.username


def send_booking_confirmation_email(booking, payment):
    """Send booking confirmation with PNR, flight details, amount and travel tips."""
    recipient = booking.user.email
    if not recipient:
        logger.warning("Skipping confirmation email: user %s has no email.", booking.user.username)
        return

    flight = booking.flight
    seat_label = booking.seat.seat_number if booking.seat else "N/A"
    category_label = (
        booking.seat.seat_category.get_category_display()
        if booking.seat and booking.seat.seat_category
        else "Standard"
    )
    passenger_name = _passenger_name(booking.user)
    departure_time = getattr(flight, "departure_time", None)

    subject = f"Booking Confirmed ✈ PNR {booking.pnr} | {flight.flight_name}"
    message = (
        f"Dear {passenger_name},\n\n"
        f"Great news! Your flight is confirmed. Pack your bags, we look forward to "
        f"welcoming you on board.\n\n"
        f"━━━━━━━━━━ BOOKING DETAILS ━━━━━━━━━━\n"
        f"PNR            : {booking.pnr}\n"
        f"Flight         : {flight.flight_name}\n"
        f"Route          : {flight.origin} → {flight.destination}\n"
        f"Travel Date    : {flight.travel_date or 'N/A'}\n"
        f"Departure Time : {departure_time or 'Please check your ticket'}\n"
        f"Seat           : {seat_label} ({category_label})\n"
        f"Passenger      : {passenger_name} ({booking.user.email})\n"
        f"━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n\n"
        f"PAYMENT RECEIVED\n"
        f"Amount Paid : ₹{payment.amount}\n"
        f"Payment ID  : {payment.razorpay_payment_id or 'N/A'}\n\n"
        f"BEFORE YOU TRAVEL\n"
        f"• Please reach the airport at least {CHECKIN_HOURS_BEFORE} hours before departure "
        f"to complete check-in, baggage drop and security checks without stress.\n"
        f"• Carry a valid government photo ID. It will be needed at check-in and boarding.\n"
        f"• Keep your PNR ({booking.pnr}) handy. You'll need it at the counter.\n"
        f"• Boarding gates close well before departure, so early arrival is the best way "
        f"to avoid missing your flight.\n\n"
        f"CANCELLATION POLICY\n"
        f"• You can cancel your booking up to {CANCELLATION_CUTOFF_HOURS} hours before departure.\n"
        f"• Cancellations are not allowed within {CANCELLATION_CUTOFF_HOURS} hours of the "
        f"departure time, so please plan any changes early.\n\n"
        f"Need help? Just reply to this email or write to {SUPPORT_EMAIL} "
        f"and quote your PNR.\n\n"
        f"Thank you for choosing to fly with us. Have a safe and pleasant journey! ✈\n\n"
        f"Warm regards,\n"
        f"Customer Care Team"
    )

    send_mail(
        subject=subject,
        message=message,
        from_email=_from_email(),
        recipient_list=[recipient],
        fail_silently=False,
    )


def send_payment_failed_email(booking, reason="Payment could not be verified."):
    """Notify user when payment fails and the seat hold is released."""
    recipient = booking.user.email
    if not recipient:
        return

    passenger_name = _passenger_name(booking.user)

    subject = f"Payment Unsuccessful - Booking PNR {booking.pnr}"
    message = (
        f"Dear {passenger_name},\n\n"
        f"We're sorry, but we couldn't complete the payment for your booking "
        f"(PNR: {booking.pnr}).\n\n"
        f"Reason: {reason}\n\n"
        f"WHAT HAPPENS NEXT\n"
        f"• Your booking has NOT been confirmed, and the temporary seat hold has been released.\n"
        f"• If any amount was deducted from your account, it will be automatically "
        f"refunded to your original payment method within 5-7 working days.\n"
        f"• You're welcome to try booking again. Seats are limited and sell out fast, "
        f"so we recommend rebooking soon.\n\n"
        f"Need help? Write to {SUPPORT_EMAIL} and quote PNR {booking.pnr}. "
        f"We're happy to assist.\n\n"
        f"Warm regards,\n"
        f"Customer Care Team"
    )

    send_mail(
        subject=subject,
        message=message,
        from_email=_from_email(),
        recipient_list=[recipient],
        fail_silently=True,
    )