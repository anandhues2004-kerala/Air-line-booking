from django.db import transaction
from flights.models import FlightSeatCategory, Seat


CATEGORY_PREFIX = {
    "ECONOMY": "E",
    "BUSINESS": "B",
    "FIRST": "F",
}


def sync_seats_for_category(flight_category: FlightSeatCategory):
    """
    Ensures `flight_category.seat_count` seats exist for `flight_category.flight`
    under this category, without removing already-booked seats.
    """
    prefix = CATEGORY_PREFIX.get(flight_category.category, "S")
    target_count = flight_category.seat_count

    with transaction.atomic():
        existing_seats = list(
            Seat.objects.select_for_update()
            .filter(flight=flight_category.flight, seat_category=flight_category)
            .order_by("id")
        )

        current_count = len(existing_seats)

        if current_count < target_count:
            # Find next available seat numbers with prefix
            used_numbers = set(
                Seat.objects.filter(flight=flight_category.flight).values_list(
                    "seat_number", flat=True
                )
            )
            to_create = []
            idx = 1
            needed = target_count - current_count

            while len(to_create) < needed:
                candidate = f"{prefix}{idx}"
                if candidate not in used_numbers:
                    to_create.append(
                        Seat(
                            flight=flight_category.flight,
                            seat_category=flight_category,
                            seat_number=candidate,
                            is_booked=False,
                        )
                    )
                    used_numbers.add(candidate)
                idx += 1

            Seat.objects.bulk_create(to_create)

        elif current_count > target_count:
            # Remove only unbooked excess seats from the end
            excess_needed = current_count - target_count
            removed = 0
            for seat in reversed(existing_seats):
                if removed >= excess_needed:
                    break
                if not seat.is_booked and not seat.bookings.filter(
                    booking_status__in=["PENDING", "CONFIRMED"]
                ).exists():
                    seat.delete()
                    removed += 1
