from datetime import timedelta

from django.db import IntegrityError, transaction
from django.utils import timezone
from rest_framework import status
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from bookings.models import Booking, Notification, Refund
from bookings.serializers import (
    BookingSerializer,
    NotificationSerializer,
    RefundSerializer,
)
from bookings.services import cancel_booking_by_customer, get_customer_refund_eligibility
from flights.models import FlightStatus, Seat


class BookingView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        bookings = (
            Booking.objects.filter(user=request.user)
            .select_related("flight", "seat", "seat__seat_category", "user")
            .prefetch_related("refunds")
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

                for seat in ordered_seats:
                    if seat.flight.status == FlightStatus.CANCELLED:
                        raise ValueError(
                            f"Flight {seat.flight.flight_name} is cancelled and cannot be booked."
                        )
                    if seat.flight.status == FlightStatus.DEPARTED:
                        raise ValueError(
                            f"Flight {seat.flight.flight_name} has already departed."
                        )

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
                Booking.objects.select_related("flight", "seat", "seat__seat_category", "user")
                .prefetch_related("refunds")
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
                booking = Booking.objects.select_for_update().get(pk=pk, user=request.user)
            except Booking.DoesNotExist:
                return Response(
                    {"error": "Booking not found."},
                    status=status.HTTP_404_NOT_FOUND,
                )

            if booking.payment_status == "PAID":
                return Response(
                    {"error": "Paid bookings cannot be deleted. Use cancel instead."},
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
        try:
            with transaction.atomic():
                try:
                    booking = (
                        Booking.objects.select_for_update()
                        .select_related("flight", "seat", "seat__seat_category", "user")
                        .get(pk=pk, user=request.user)
                    )
                except Booking.DoesNotExist:
                    return Response(
                        {"error": "Booking not found."},
                        status=status.HTTP_404_NOT_FOUND,
                    )

                if booking.booking_status in {"CANCELLED", "CANCELLED_BY_AIRLINE"}:
                    return Response(
                        {"error": "Booking is already cancelled."},
                        status=status.HTTP_400_BAD_REQUEST,
                    )

                if booking.flight.status == FlightStatus.CANCELLED:
                    return Response(
                        {
                            "error": "This flight has already been cancelled by the airline. Check your refund and notifications."
                        },
                        status=status.HTTP_400_BAD_REQUEST,
                    )

                locked_seat = None
                if booking.seat:
                    locked_seat = Seat.objects.select_for_update().get(pk=booking.seat.pk)

                if booking.payment_status != "PAID":
                    allowed, _, error_msg = get_customer_refund_eligibility(booking.flight)
                    if not allowed:
                        return Response(
                            {"error": error_msg},
                            status=status.HTTP_400_BAD_REQUEST,
                        )
                    booking.booking_status = "CANCELLED"
                    booking.save(update_fields=["booking_status"])

                    if locked_seat and locked_seat.is_booked:
                        locked_seat.is_booked = False
                        locked_seat.save(update_fields=["is_booked"])

                    return Response(
                        {
                            "message": "Unpaid booking cancelled and seat released.",
                            "id": booking.id,
                            "pnr": booking.pnr,
                            "booking_status": booking.booking_status,
                            "refund_percentage": "0.00",
                            "refund_amount": "0.00",
                            "refund_status": None,
                        },
                        status=status.HTTP_200_OK,
                    )

                _, refund = cancel_booking_by_customer(booking)

            return Response(
                {
                    "message": "Booking cancelled successfully.",
                    "id": booking.id,
                    "pnr": booking.pnr,
                    "booking_status": booking.booking_status,
                    "refund_percentage": str(refund.refund_percentage),
                    "refund_amount": str(refund.refund_amount),
                    "refund_status": refund.status,
                    "expected_refund_time": refund.expected_refund_time,
                },
                status=status.HTTP_200_OK,
            )

        except ValueError as exc:
            return Response(
                {"error": str(exc)},
                status=status.HTTP_400_BAD_REQUEST,
            )


class UserRefundListView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        refunds = (
            Refund.objects.filter(user=request.user)
            .select_related("booking", "booking__flight")
            .order_by("-created_at")
        )
        return Response(RefundSerializer(refunds, many=True).data, status=status.HTTP_200_OK)


class UserNotificationListView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        notifications = Notification.objects.filter(user=request.user).order_by("-created_at")
        return Response(
            NotificationSerializer(notifications, many=True).data,
            status=status.HTTP_200_OK,
        )


class NotificationMarkReadView(APIView):
    permission_classes = [IsAuthenticated]

    def post(self, request, pk=None):
        qs = Notification.objects.filter(user=request.user, is_read=False)
        if pk is not None:
            qs = qs.filter(pk=pk)
        updated_count = qs.update(is_read=True)
        return Response(
            {"message": "Notifications marked as read.", "updated_count": updated_count},
            status=status.HTTP_200_OK,
        )
