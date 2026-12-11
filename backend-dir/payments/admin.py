from django.contrib import admin
from .models import Payment


@admin.register(Payment)
class PaymentAdmin(admin.ModelAdmin):
    list_display = (
        "id",
        "booking",
        "razorpay_order_id",
        "razorpay_payment_id",
        "amount",
        "is_paid",
        "created_at",
    )
    list_filter = ("is_paid", "created_at")
    search_fields = ("razorpay_order_id", "razorpay_payment_id", "booking__id")
