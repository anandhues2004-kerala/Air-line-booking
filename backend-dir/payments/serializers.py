from rest_framework import serializers
from .models import Payment


class PaymentSerializer(serializers.ModelSerializer):
    class Meta:
        model = Payment
        fields = [
            "id",
            "booking",
            "razorpay_order_id",
            "razorpay_payment_id",
            "razorpay_signature",
            "amount",
            "is_paid",
            "created_at",
        ]
        read_only_fields = ["id", "is_paid", "created_at"]
        extra_kwargs = {
            "razorpay_signature": {"write_only": True},
        }
