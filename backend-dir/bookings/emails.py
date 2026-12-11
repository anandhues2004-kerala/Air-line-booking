import logging

from django.conf import settings
from django.core.mail import EmailMultiAlternatives
from django.utils import timezone

logger = logging.getLogger(__name__)


def _send_email(subject, text_body, html_body, recipient_email, context_label):
    if not recipient_email:
        logger.warning("Skipping %s email: recipient has no email address.", context_label)
        return False

    try:
        email = EmailMultiAlternatives(
            subject=subject,
            body=text_body,
            from_email=settings.DEFAULT_FROM_EMAIL or settings.EMAIL_HOST_USER,
            to=[recipient_email],
        )
        email.attach_alternative(html_body, "text/html")
        sent_count = email.send(fail_silently=False)
        return sent_count > 0
    except Exception as exc:
        logger.error("Failed to send %s email to %s: %s", context_label, recipient_email, exc)
        return False


def send_booking_confirmation_email(booking, payment):
    flight = booking.flight
    seat_number = getattr(booking.seat, "seat_number", "Assigned")
    travel_date = getattr(flight, "travel_date", None)
    formatted_date = travel_date.strftime("%d %b %Y") if travel_date else "As scheduled"
    confirmed_at = timezone.localtime(timezone.now()).strftime("%d %b %Y, %I:%M %p")

    subject = f"Booking Confirmed — {flight.flight_name} (#{booking.id})"
    text_body = (
        f"Hi {booking.user.username},\n\n"
        f"Your flight booking is confirmed.\n\n"
        f"Booking ID   : #{booking.id}\n"
        f"Flight       : {flight.flight_name}\n"
        f"Route        : {booking.origin} -> {booking.destination}\n"
        f"Travel Date  : {formatted_date}\n"
        f"Seat         : {seat_number}\n"
        f"Amount Paid  : INR {payment.amount}\n"
        f"Payment ID   : {payment.razorpay_payment_id}\n"
        f"Confirmed On : {confirmed_at}\n"
    )
    html_body = f"""
    <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; color: #1f2937;">
      <h2 style="color: #0f766e;">Flight Booking Confirmed</h2>
      <p>Hi <strong>{booking.user.username}</strong>, your booking and payment are confirmed.</p>
      <table style="width: 100%; border-collapse: collapse; margin: 16px 0; background: #f9fafb; border: 1px solid #e5e7eb;">
        <tr><td style="padding: 8px 12px; font-weight: bold;">Booking ID</td><td style="padding: 8px 12px;">#{booking.id}</td></tr>
        <tr><td style="padding: 8px 12px; font-weight: bold;">Flight</td><td style="padding: 8px 12px;">{flight.flight_name}</td></tr>
        <tr><td style="padding: 8px 12px; font-weight: bold;">Route</td><td style="padding: 8px 12px;">{booking.origin} &rarr; {booking.destination}</td></tr>
        <tr><td style="padding: 8px 12px; font-weight: bold;">Travel Date</td><td style="padding: 8px 12px;">{formatted_date}</td></tr>
        <tr><td style="padding: 8px 12px; font-weight: bold;">Seat</td><td style="padding: 8px 12px;">{seat_number}</td></tr>
        <tr><td style="padding: 8px 12px; font-weight: bold;">Amount Paid</td><td style="padding: 8px 12px;">INR {payment.amount}</td></tr>
        <tr><td style="padding: 8px 12px; font-weight: bold;">Payment ID</td><td style="padding: 8px 12px;">{payment.razorpay_payment_id}</td></tr>
      </table>
      <p style="font-size: 13px; color: #4b5563;">Confirmed on {confirmed_at}.</p>
    </div>
    """
    return _send_email(
        subject=subject,
        text_body=text_body,
        html_body=html_body,
        recipient_email=getattr(booking.user, "email", None),
        context_label=f"confirmation (booking #{booking.id})",
    )


def send_booking_cancelled_email(booking, reason="Booking cancelled and seat released."):
    flight = booking.flight
    seat_number = getattr(booking.seat, "seat_number", "N/A")
    updated_at = timezone.localtime(timezone.now()).strftime("%d %b %Y, %I:%M %p")

    subject = f"Booking Cancelled — {flight.flight_name} (#{booking.id})"
    text_body = (
        f"Hi {booking.user.username},\n\n"
        f"Your booking (#{booking.id}) has been cancelled.\n"
        f"Flight     : {flight.flight_name}\n"
        f"Route      : {booking.origin} -> {booking.destination}\n"
        f"Seat       : {seat_number}\n"
        f"Reason     : {reason}\n"
        f"Updated On : {updated_at}\n"
    )
    html_body = f"""
    <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; color: #1f2937;">
      <h2 style="color: #b91c1c;">Flight Booking Cancelled</h2>
      <p>Hi <strong>{booking.user.username}</strong>, booking <strong>#{booking.id}</strong> has been cancelled.</p>
      <table style="width: 100%; border-collapse: collapse; margin: 16px 0; background: #fef2f2; border: 1px solid #fecaca;">
        <tr><td style="padding: 8px 12px; font-weight: bold;">Booking ID</td><td style="padding: 8px 12px;">#{booking.id}</td></tr>
        <tr><td style="padding: 8px 12px; font-weight: bold;">Flight</td><td style="padding: 8px 12px;">{flight.flight_name}</td></tr>
        <tr><td style="padding: 8px 12px; font-weight: bold;">Route</td><td style="padding: 8px 12px;">{booking.origin} &rarr; {booking.destination}</td></tr>
        <tr><td style="padding: 8px 12px; font-weight: bold;">Seat</td><td style="padding: 8px 12px;">{seat_number}</td></tr>
        <tr><td style="padding: 8px 12px; font-weight: bold;">Details</td><td style="padding: 8px 12px;">{reason}</td></tr>
      </table>
      <p style="font-size: 13px; color: #4b5563;">Updated on {updated_at}.</p>
    </div>
    """
    return _send_email(
        subject=subject,
        text_body=text_body,
        html_body=html_body,
        recipient_email=getattr(booking.user, "email", None),
        context_label=f"cancellation (booking #{booking.id})",
    )


def send_payment_failed_email(booking, reason="Payment verification failed or was not completed."):
    flight = booking.flight
    seat_number = getattr(booking.seat, "seat_number", "N/A")
    updated_at = timezone.localtime(timezone.now()).strftime("%d %b %Y, %I:%M %p")

    subject = f"Payment Failed — {flight.flight_name} (Booking #{booking.id})"
    text_body = (
        f"Hi {booking.user.username},\n\n"
        f"We could not complete payment for booking #{booking.id}.\n"
        f"Flight     : {flight.flight_name}\n"
        f"Route      : {booking.origin} -> {booking.destination}\n"
        f"Seat       : {seat_number}\n"
        f"Status     : {reason}\n"
        f"Updated On : {updated_at}\n"
        f"You can search again for available seats if your hold expired.\n"
    )
    html_body = f"""
    <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; color: #1f2937;">
      <h2 style="color: #b45309;">Payment Not Completed</h2>
      <p>Hi <strong>{booking.user.username}</strong>, payment for booking <strong>#{booking.id}</strong> did not go through.</p>
      <table style="width: 100%; border-collapse: collapse; margin: 16px 0; background: #fffbeb; border: 1px solid #fde68a;">
        <tr><td style="padding: 8px 12px; font-weight: bold;">Booking ID</td><td style="padding: 8px 12px;">#{booking.id}</td></tr>
        <tr><td style="padding: 8px 12px; font-weight: bold;">Flight</td><td style="padding: 8px 12px;">{flight.flight_name}</td></tr>
        <tr><td style="padding: 8px 12px; font-weight: bold;">Route</td><td style="padding: 8px 12px;">{booking.origin} &rarr; {booking.destination}</td></tr>
        <tr><td style="padding: 8px 12px; font-weight: bold;">Seat</td><td style="padding: 8px 12px;">{seat_number}</td></tr>
        <tr><td style="padding: 8px 12px; font-weight: bold;">Details</td><td style="padding: 8px 12px;">{reason}</td></tr>
      </table>
      <p style="font-size: 13px; color: #4b5563;">Updated on {updated_at}.</p>
    </div>
    """
    return _send_email(
        subject=subject,
        text_body=text_body,
        html_body=html_body,
        recipient_email=getattr(booking.user, "email", None),
        context_label=f"payment failure (booking #{booking.id})",
    )
