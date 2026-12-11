from django.contrib import admin
from .models import Booking


class BookingAdmin(admin.ModelAdmin):
    list_display = ("user", "flight", "seat", "booking_time", "booking_status", "payment_status", "price")


admin.site.register(Booking, BookingAdmin)
