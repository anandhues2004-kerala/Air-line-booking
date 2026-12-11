from django.contrib import admin
from flights.models import Flight, FlightSeatCategory, Seat
from flights.services import sync_seats_for_category


class FlightSeatCategoryInline(admin.TabularInline):
    model = FlightSeatCategory
    extra = 0  # Avoid accidental half-filled blank rows; click "+ Add another" when needed
    verbose_name = "Flight seat category"
    verbose_name_plural = "Flight seat categories"


@admin.register(Flight)
class FlightAdmin(admin.ModelAdmin):
    list_display = ("id", "flight_name", "origin", "destination", "travel_date", "status")
    search_fields = ("flight_name", "origin", "destination")
    list_filter = ("status", "travel_date")
    exclude = ("price",)  # Hide fallback price in Admin since each category has its own price
    inlines = [FlightSeatCategoryInline]

    def save_related(self, request, form, formsets, change):
        super().save_related(request, form, formsets, change)
        for category_obj in form.instance.seat_categories.all():
            sync_seats_for_category(category_obj)


@admin.register(Seat)
class SeatAdmin(admin.ModelAdmin):
    list_display = ("id", "flight", "seat_number", "seat_category", "is_booked")
    list_filter = ("is_booked", "seat_category__category", "flight")
    search_fields = ("seat_number", "flight__flight_name")
