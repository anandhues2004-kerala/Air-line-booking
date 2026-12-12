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
            .select_related("flight", "seat", "seat__seat_category", "user")
            .order_by("-booking_time")
        )
        serializer = BookingSerializer(bookings, many=True)
        return Response(serializer.data, status=status.HTTP_200_OK)

    def post(self, request):
        raw_seats = request.data.get("seats")
        single_seat = request.data.get("seat")

        if raw_seats is not None:
            if not isinstance(raw_seats, list) or len(raw_seats) == 0:
                return Response(
                    {"error": "seats must be a non-empty list of seat IDs."},
                    status=status.HTTP_400_BAD_REQUEST,
                )
            seat_ids = raw_seats
        elif single_seat is not None:
            seat_ids = [single_seat]
        else:
            return Response(
                {"error": "Seat ID or list of seat IDs is required."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        unique_seat_ids = list(dict.fromkeys(seat_ids))
        flight_id = request.data.get("flight")

        try:
            with transaction.atomic():
                seats_qs = (
                    Seat.objects.select_for_update()
                    .select_related("flight", "seat_category")
                    .filter(id__in=unique_seat_ids)
                )
                if flight_id is not None:
                    seats_qs = seats_qs.filter(flight_id=flight_id)

                seat_map = {seat.id: seat for seat in seats_qs}
                if len(seat_map) != len(unique_seat_ids):
                    return Response(
                        {"error": "One or more Seat IDs are invalid for this flight."},
                        status=status.HTTP_400_BAD_REQUEST,
                    )

                ordered_seats = [seat_map[sid] for sid in unique_seat_ids]
                stale_cutoff = timezone.now() - timedelta(minutes=10)
                created_bookings = []

                for seat in ordered_seats:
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
                        raise ValueError(
                            f"Seat {seat.seat_number} is already booked or currently locked."
                        )

                for seat in ordered_seats:
                    seat.is_booked = True
                    seat.save(update_fields=["is_booked"])

                    booking = Booking.objects.create(
                        user=request.user,
                        flight=seat.flight,
                        seat=seat,
                        booking_status="PENDING",
                        payment_status="PENDING",
                    )
                    created_bookings.append(booking)

            if raw_seats is None and len(created_bookings) == 1:
                return Response(
                    BookingSerializer(created_bookings[0]).data,
                    status=status.HTTP_201_CREATED,
                )

            return Response(
                BookingSerializer(created_bookings, many=True).data,
                status=status.HTTP_201_CREATED,
            )

        except ValueError as exc:
            return Response(
                {"error": str(exc)},
                status=status.HTTP_400_BAD_REQUEST,
            )
        except IntegrityError:
            return Response(
                {"error": "One or more seats are already booked or currently locked."},
                status=status.HTTP_400_BAD_REQUEST,
            )


class BookingDetailView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request, pk):
        try:
            booking = (
                Booking.objects.select_related(
                    "flight", "seat", "seat__seat_category", "user"
                )
                .get(pk=pk, user=request.user)
            )
        except Booking.DoesNotExist:
            return Response(
                {"error": "Booking not found."},
                status=status.HTTP_404_NOT_FOUND,
            )

        return Response(BookingSerializer(booking).data, status=status.HTTP_200_OK)

    def delete(self, request, pk):
        with transaction.atomic():
            try:
                booking = Booking.objects.select_for_update().get(
                    pk=pk, user=request.user
                )
            except Booking.DoesNotExist:
                return Response(
                    {"error": "Booking not found."},
                    status=status.HTTP_404_NOT_FOUND,
                )

            if booking.payment_status == "PAID":
                return Response(
                    {"error": "Paid bookings cannot be deleted."},
                    status=status.HTTP_400_BAD_REQUEST,
                )

            booking.booking_status = "CANCELLED"
            booking.save(update_fields=["booking_status"])

            if booking.seat:
                seat = Seat.objects.select_for_update().get(pk=booking.seat.pk)
                seat.is_booked = False
                seat.save(update_fields=["is_booked"])

        return Response(
            {"message": "Booking cancelled and seat released."},
            status=status.HTTP_200_OK,
        )


class BookingCancelView(APIView):
    permission_classes = [IsAuthenticated]

    def post(self, request, pk):
        with transaction.atomic():
            try:
                booking = (
                    Booking.objects.select_for_update()
                    .select_related("seat")
                    .get(pk=pk, user=request.user)
                )
            except Booking.DoesNotExist:
                return Response(
                    {"error": "Booking not found."},
                    status=status.HTTP_404_NOT_FOUND,
                )

            if booking.booking_status == "CANCELLED":
                return Response(
                    {"error": "Booking is already cancelled."},
                    status=status.HTTP_400_BAD_REQUEST,
                )

            if booking.payment_status == "PAID":
                return Response(
                    {"error": "Paid bookings cannot be cancelled here."},
                    status=status.HTTP_400_BAD_REQUEST,
                )

            booking.booking_status = "CANCELLED"
            booking.save(update_fields=["booking_status"])

            if booking.seat:
                seat = Seat.objects.select_for_update().get(pk=booking.seat.pk)
                seat.is_booked = False
                seat.save(update_fields=["is_booked"])

        return Response(
            {
                "message": "Booking cancelled and seat released.",
                "id": booking.id,
                "booking_status": booking.booking_status,
            },
            status=status.HTTP_200_OK,
        )
