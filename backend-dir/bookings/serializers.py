from rest_framework import serializers
from flights.serializers import FlightSummarySerializer, SeatSerializer
from .models import Booking, Notification, Refund


class RefundSerializer(serializers.ModelSerializer):
    pnr = serializers.CharField(source="booking.pnr", read_only=True)
    flight_name = serializers.CharField(source="booking.flight.flight_name", read_only=True)

    class Meta:
        model = Refund
        fields = [
            "id",
            "booking",
            "pnr",
            "flight_name",
            "original_amount",
            "refund_percentage",
            "refund_amount",
            "reason",
            "status",
            "expected_refund_time",
            "processed_at",
            "created_at",
        ]
        read_only_fields = fields


class NotificationSerializer(serializers.ModelSerializer):
    class Meta:
        model = Notification
        fields = [
            "id",
            "title",
            "message",
            "is_read",
            "created_at",
        ]
        read_only_fields = ["id", "created_at"]


class BookingSerializer(serializers.ModelSerializer):
    flight = FlightSummarySerializer(read_only=True)
    seat = SeatSerializer(read_only=True)
    user = serializers.StringRelatedField(read_only=True)
    price = serializers.ReadOnlyField()
    origin = serializers.ReadOnlyField()
    destination = serializers.ReadOnlyField()
    latest_refund = serializers.SerializerMethodField()

    class Meta:
        model = Booking
        fields = [
            "id",
            "pnr",
            "user",
            "flight",
            "seat",
            "booking_time",
            "booking_status",
            "payment_status",
            "price",
            "origin",
            "destination",
            "latest_refund",
        ]
        read_only_fields = [
            "id",
            "pnr",
            "user",
            "booking_time",
            "flight",
            "seat",
            "booking_status",
            "payment_status",
            "price",
            "origin",
            "destination",
            "latest_refund",
        ]

    def get_latest_refund(self, obj):
        refund = obj.refunds.order_by("-created_at").first()
        if not refund:
            return None
        return {
            "id": refund.id,
            "original_amount": str(refund.original_amount),
            "refund_percentage": str(refund.refund_percentage),
            "refund_amount": str(refund.refund_amount),
            "reason": refund.reason,
            "status": refund.status,
            "expected_refund_time": refund.expected_refund_time,
            "processed_at": refund.processed_at,
        }
