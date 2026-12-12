from rest_framework import serializers
from flights.models import Flight, FlightSeatCategory, Seat


class SeatSerializer(serializers.ModelSerializer):
    category = serializers.CharField(source="seat_category.category", read_only=True)
    category_display = serializers.CharField(
        source="seat_category.get_category_display", read_only=True
    )
    price = serializers.DecimalField(max_digits=10, decimal_places=2, read_only=True)

    class Meta:
        model = Seat
        fields = [
            "id",
            "seat_number",
            "is_booked",
            "category",
            "category_display",
            "price",
        ]


class FlightSeatCategorySerializer(serializers.ModelSerializer):
    category_display = serializers.CharField(
        source="get_category_display", read_only=True
    )
    available_seats = serializers.SerializerMethodField()

    class Meta:
        model = FlightSeatCategory
        fields = [
            "id",
            "category",
            "category_display",
            "price",
            "seat_count",
            "available_seats",
        ]

    def get_available_seats(self, obj):
        return sum(1 for seat in obj.seats.all() if not seat.is_booked)


class FlightSummarySerializer(serializers.ModelSerializer):
    seat_categories = FlightSeatCategorySerializer(many=True, read_only=True)

    class Meta:
        model = Flight
        fields = [
            "id",
            "flight_name",
            "origin",
            "destination",
            "travel_date",
            "status",
            "price",
            "seat_categories",
            "departure_time",
        ]


class FlightSerializer(FlightSummarySerializer):
    seats = SeatSerializer(many=True, read_only=True)

    class Meta(FlightSummarySerializer.Meta):
        fields = FlightSummarySerializer.Meta.fields + ["seats"]
