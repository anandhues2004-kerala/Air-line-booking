from django.core.exceptions import ValidationError
from django.db import models


class SeatCategory(models.TextChoices):
    ECONOMY = "ECONOMY", "Economy"
    BUSINESS = "BUSINESS", "Business"
    FIRST = "FIRST", "First Class"


class FlightStatus(models.TextChoices):
    SCHEDULED = "SCHEDULED", "Scheduled"
    DEPARTED = "DEPARTED", "Departed"
    CANCELLED = "CANCELLED", "Cancelled"


class Flight(models.Model):
    flight_name = models.CharField(max_length=100)
    origin = models.CharField(max_length=100)
    destination = models.CharField(max_length=100)
    travel_date = models.DateField(null=True, blank=True)
    departure_time = models.TimeField(null=True, blank=True)

    status = models.CharField(
        max_length=20,
        choices=FlightStatus.choices,
        default=FlightStatus.SCHEDULED,
    )
    # Optional fallback base price if a category price isn't set
    price = models.DecimalField(max_digits=10, decimal_places=2, default=0)

    def __str__(self):
        return f"{self.flight_name} ({self.origin} -> {self.destination})"


class FlightSeatCategory(models.Model):
    """Defines seat count (capacity) and price per category for a specific flight."""
    flight = models.ForeignKey(
        Flight,
        on_delete=models.CASCADE,
        related_name="seat_categories",
    )
    category = models.CharField(
        max_length=20,
        choices=SeatCategory.choices,
        default=SeatCategory.ECONOMY,
    )
    price = models.DecimalField(max_digits=10, decimal_places=2)
    seat_count = models.PositiveIntegerField()

    class Meta:
        constraints = [
            models.UniqueConstraint(
                fields=["flight", "category"],
                name="unique_category_per_flight",
            )
        ]

    def __str__(self):
        return f"{self.flight.flight_name} - {self.get_category_display()} ({self.seat_count} seats @ ₹{self.price})"


class Seat(models.Model):
    flight = models.ForeignKey(
        Flight,
        on_delete=models.CASCADE,
        related_name="seats",
    )
    seat_category = models.ForeignKey(
        FlightSeatCategory,
        on_delete=models.PROTECT,
        related_name="seats",
        null=True,
        blank=True,
    )
    seat_number = models.CharField(max_length=20)
    is_booked = models.BooleanField(default=False)

    class Meta:
        constraints = [
            models.UniqueConstraint(
                fields=["flight", "seat_number"],
                name="unique_seat_number_per_flight",
            )
        ]

    def clean(self):
        if self.seat_category and self.seat_category.flight_id != self.flight_id:
            raise ValidationError("Seat category must belong to the same flight as the seat.")

    @property
    def category(self):
        return self.seat_category.category if self.seat_category else SeatCategory.ECONOMY

    @property
    def price(self):
        if self.seat_category:
            return self.seat_category.price
        return self.flight.price

    def __str__(self):
        cat = self.seat_category.get_category_display() if self.seat_category else "Standard"
        return f"{self.flight.flight_name} - {self.seat_number} [{cat}]"
