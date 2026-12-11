from datetime import timedelta

from django.db import IntegrityError, transaction
from django.utils import timezone
from rest_framework import status
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from bookings.models import Booking
from bookings.serializers import BookingSerializer
from flights.models import Seat


class BookingView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        bookings = (
            Booking.objects.filter(user=request.user)
            .select_related("flight", "seat", "user")
            .order_by("-booking_time")
        )
        serializer = BookingSerializer(bookings, many=True)
        return Response(serializer.data, status=status.HTTP_200_OK)

    def post(self, request):
        seat_id = request.data.get("seat")
        if not seat_id:
            return Response({"error": "Seat ID is required."}, status=status.HTTP_400_BAD_REQUEST)

        try:
            with transaction.atomic():
                try:
                    seat = Seat.objects.select_for_update().get(id=seat_id)
                except Seat.DoesNotExist:
                    return Response({"error": "Invalid Seat ID."}, status=status.HTTP_400_BAD_REQUEST)

                stale_cutoff = timezone.now() - timedelta(minutes=10)
                stale_bookings = Booking.objects.select_for_update().filter(
                    seat=seat,
                    booking_status="PENDING",
                    payment_status="PENDING",
                    booking_time__lt=stale_cutoff,
                )
                if stale_bookings.exists():
                    stale_bookings.update(booking_status="CANCELLED")
                    seat.is_booked = False
                    seat.save(update_fields=["is_booked"])

                has_active_booking = (
                    Booking.objects.select_for_update()
                    .filter(seat=seat, booking_status__in=["PENDING", "CONFIRMED"])
                    .exists()
                )

                if seat.is_booked or has_active_booking:
                    return Response(
                        {"error": "Seat already booked or currently locked."},
                        status=status.HTTP_400_BAD_REQUEST,
                    )

                seat.is_booked = True
                seat.save(update_fields=["is_booked"])

                booking = Booking.objects.create(
                    user=request.user,
                    flight=seat.flight,
                    seat=seat,
                    booking_status="PENDING",
                    payment_status="PENDING",
                )

            return Response(BookingSerializer(booking).data, status=status.HTTP_201_CREATED)

        except IntegrityError:
            return Response(
                {"error": "Seat already booked or currently locked."},
                status=status.HTTP_400_BAD_REQUEST,
            )


class BookingDetailView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request, pk):
        try:
            booking = Booking.objects.select_related("flight", "seat", "user").get(
                pk=pk,
                user=request.user,
            )
        except Booking.DoesNotExist:
            return Response({"error": "Booking not found."}, status=status.HTTP_404_NOT_FOUND)

        return Response(BookingSerializer(booking).data, status=status.HTTP_200_OK)

    def delete(self, request, pk):
        with transaction.atomic():
            try:
                booking = Booking.objects.select_for_update().get(pk=pk, user=request.user)
            except Booking.DoesNotExist:
                return Response({"error": "Booking not found."}, status=status.HTTP_404_NOT_FOUND)

            if booking.payment_status == "PAID" or booking.booking_status == "CONFIRMED":
                return Response(
                    {"error": "Confirmed/paid bookings cannot be cancelled here."},
                    status=status.HTTP_400_BAD_REQUEST,
                )

            booking.booking_status = "CANCELLED"
            booking.save(update_fields=["booking_status"])

            if booking.seat:
                seat = Seat.objects.select_for_update().get(pk=booking.seat.pk)
                seat.is_booked = False
                seat.save(update_fields=["is_booked"])

        return Response({"message": "Booking cancelled and seat released."}, status=status.HTTP_200_OK)
