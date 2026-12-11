from django.contrib.auth.models import User
from django.db import models
from django.db.models import Q
from flights.models import Flight, Seat


class Booking(models.Model):
    BOOKING_STATUS_CHOICES = (
        ("PENDING", "Pending"),
        ("CONFIRMED", "Confirmed"),
        ("CANCELLED", "Cancelled"),
    )

    PAYMENT_STATUS_CHOICES = (
        ("PENDING", "Pending"),
        ("PAID", "Paid"),
        ("FAILED", "Failed"),
    )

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

    def __str__(self):
        return f"{self.user.username}-{self.flight.flight_name}-{self.seat.seat_number}"

    @property
    def price(self):
        return self.flight.price

    @property
    def origin(self):
        return self.flight.origin

    @property
    def destination(self):
        return self.flight.destination
    @property
    def price(self):
        if self.seat and self.seat.seat_category:
            return self.seat.seat_category.price
        return self.flight.price

