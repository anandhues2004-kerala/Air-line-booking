import uuid
from django.conf import settings
from django.contrib.auth.models import User
from django.db import models
from django.db.models import Q
from flights.models import Flight, Seat


def generate_pnr():
    return f"PNR{uuid.uuid4().hex[:7].upper()}"


class Booking(models.Model):
    BOOKING_STATUS_CHOICES = (
        ("PENDING", "Pending"),
        ("CONFIRMED", "Confirmed"),
        ("CANCELLED", "Cancelled"),
        ("CANCELLED_BY_AIRLINE", "Cancelled by Airline"),
    )

    PAYMENT_STATUS_CHOICES = (
        ("PENDING", "Pending"),
        ("PAID", "Paid"),
        ("FAILED", "Failed"),
        ("REFUNDED", "Refunded"),
    )

    pnr = models.CharField(max_length=15, unique=True, blank=True, null=True, editable=False)
    user = models.ForeignKey(User, on_delete=models.CASCADE, related_name="bookings")
    flight = models.ForeignKey(Flight, on_delete=models.CASCADE, related_name="bookings")
    seat = models.ForeignKey(Seat, on_delete=models.CASCADE, related_name="bookings")
    booking_time = models.DateTimeField(auto_now_add=True)
    booking_status = models.CharField(
        max_length=20,
        choices=BOOKING_STATUS_CHOICES,
        default="PENDING",
    )
    payment_status = models.CharField(
        max_length=20,
        choices=PAYMENT_STATUS_CHOICES,
        default="PENDING",
    )

    class Meta:
        ordering = ["-booking_time"]
        constraints = [
            models.UniqueConstraint(
                fields=["seat"],
                condition=Q(booking_status__in=["PENDING", "CONFIRMED"]),
                name="unique_active_booking_per_seat",
            )
        ]

    def save(self, *args, **kwargs):
        if not self.pnr:
            while True:
                candidate = generate_pnr()
                if not Booking.objects.filter(pnr=candidate).exists():
                    self.pnr = candidate
                    break
        super().save(*args, **kwargs)

    def __str__(self):
        return f"{self.pnr} - {self.user.username} - {self.flight.flight_name} - {self.seat.seat_number}"

    @property
    def price(self):
        if self.seat and self.seat.seat_category:
            return self.seat.seat_category.price
        return self.flight.price

    @property
    def origin(self):
        return self.flight.origin

    @property
    def destination(self):
        return self.flight.destination


class Refund(models.Model):
    REFUND_STATUS_CHOICES = (
        ("PENDING", "Pending"),
        ("PROCESSED", "Processed"),
        ("FAILED", "Failed"),
    )

    booking = models.ForeignKey(Booking, on_delete=models.CASCADE, related_name="refunds")
    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="refunds")
    original_amount = models.DecimalField(max_digits=10, decimal_places=2)
    refund_percentage = models.DecimalField(max_digits=5, decimal_places=2)
    refund_amount = models.DecimalField(max_digits=10, decimal_places=2)
    reason = models.CharField(max_length=50)  # AIRLINE_CANCELLED | CUSTOMER_CANCELLED
    status = models.CharField(max_length=20, choices=REFUND_STATUS_CHOICES, default="PENDING")
    expected_refund_time = models.CharField(max_length=120, default="5–7 business days")
    processed_at = models.DateTimeField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    def __str__(self):
        return f"Refund #{self.id} ({self.booking.pnr}) - {self.status}"


class Notification(models.Model):
    user = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="notifications"
    )
    title = models.CharField(max_length=160)
    message = models.TextField()
    is_read = models.BooleanField(default=False)
    created_at = models.DateTimeField(auto_now_add=True)

    def __str__(self):
        return f"{self.user.username}: {self.title}"
