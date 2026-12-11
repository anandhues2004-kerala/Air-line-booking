from rest_framework import serializers
from flights.serializers import FlightSummarySerializer, SeatSerializer
from .models import Booking


class BookingSerializer(serializers.ModelSerializer):
    flight = FlightSummarySerializer(read_only=True)
    seat = SeatSerializer(read_only=True)
    user = serializers.StringRelatedField()
    price = serializers.ReadOnlyField()
    origin = serializers.ReadOnlyField()
    destination = serializers.ReadOnlyField()

    class Meta:
        model = Booking
        fields = "__all__"
        read_only_fields = [
            "user",
            "booking_time",
            "flight",
            "seat",
            "booking_status",
            "payment_status",
            "price",
            "origin",
            "destination",
        ]
