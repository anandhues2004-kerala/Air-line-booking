from django.contrib.auth import get_user_model
from django.db import transaction
from django.shortcuts import get_object_or_404
from rest_framework import status
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from bookings.models import Booking
from flights.models import Flight, Seat
from flights.serializers import FlightSerializer

try:
    from payments.models import Payment
except ImportError:
    Payment = None

User = get_user_model()


class IsStaffAdmin(IsAuthenticated):
    def has_permission(self, request, view):
        return bool(
            super().has_permission(request, view)
            and (request.user.is_staff or request.user.is_superuser)
        )


class AdminPendingUsersView(APIView):
    permission_classes = [IsStaffAdmin]

    def get(self, request):
        qs = User.objects.filter(is_staff=False, is_superuser=False)
        if hasattr(User, "is_approved"):
            qs = qs.filter(is_approved=False)
        else:
            qs = qs.filter(is_active=False)

        data = [
            {
                "user_id": u.id,
                "username": u.username,
                "email": u.email,
                "phone": getattr(u, "phone", ""),
            }
            for u in qs.order_by("-id")
        ]
        return Response(data, status=status.HTTP_200_OK)


class AdminApproveUserView(APIView):
    permission_classes = [IsStaffAdmin]

    def post(self, request, user_id):
        action = str(request.data.get("action", "APPROVE")).upper()
        user = get_object_or_404(User, pk=user_id)

        if action == "APPROVE":
            if hasattr(user, "is_approved"):
                user.is_approved = True
            user.is_active = True
            user.save()
            return Response({"status": "APPROVED", "user_id": user.id})

        if action == "REJECT":
            if hasattr(user, "is_approved"):
                user.is_approved = False
            user.is_active = False
            user.save()
            return Response({"status": "REJECTED", "user_id": user.id})

        return Response(
            {"error": "Invalid action. Use APPROVE or REJECT."},
            status=status.HTTP_400_BAD_REQUEST,
        )


class AdminFlightListCreateView(APIView):
    permission_classes = [IsStaffAdmin]

    def get(self, request):
        flights = Flight.objects.prefetch_related("seats").order_by("-id")
        serializer = FlightSerializer(flights, many=True)
        return Response(serializer.data, status=status.HTTP_200_OK)

    def post(self, request):
        serializer = FlightSerializer(data=request.data)
        if serializer.is_valid():
            flight = serializer.save()
            return Response(
                FlightSerializer(flight).data,
                status=status.HTTP_201_CREATED,
            )
        return Response(serializer.errors, status=status.HTTP_400_BAD_REQUEST)


class AdminFlightDeleteView(APIView):
    permission_classes = [IsStaffAdmin]

    def delete(self, request, flight_id):
        with transaction.atomic():
            flight = get_object_or_404(Flight, pk=flight_id)
            seat_ids = list(flight.seats.values_list("id", flat=True))
            flight.delete()
            if seat_ids:
                Seat.objects.filter(id__in=seat_ids).update(is_booked=False)
        return Response(
            {"message": f"Flight #{flight_id} deleted."},
            status=status.HTTP_200_OK,
        )


class AdminBookingListView(APIView):
    permission_classes = [IsStaffAdmin]

    def get(self, request):
        bookings = (
            Booking.objects.select_related("user", "flight", "seat", "seat__seat_category")
            .order_by("-id")
        )
        data = [
            {
                "id": b.id,
                "pnr": getattr(b, "pnr", "") or getattr(b, "booking_reference", ""),
                "username": getattr(b.user, "username", ""),
                "email": getattr(b.user, "email", ""),
                "flight_name": getattr(b.flight, "flight_name", ""),
                "origin": getattr(b.flight, "origin", ""),
                "destination": getattr(b.flight, "destination", ""),
                "travel_date": getattr(b.flight, "travel_date", ""),
                "seat_number": getattr(b.seat, "seat_number", ""),
                "amount": str(
                    getattr(b, "amount", None)
                    or getattr(b, "total_price", None)
                    or getattr(b.seat, "price", None)
                    or getattr(b.flight, "price", 0)
                ),
                "booking_status": getattr(b, "booking_status", getattr(b, "status", "")),
                "payment_status": getattr(b, "payment_status", ""),
                "created_at": getattr(b, "booking_time", getattr(b, "created_at", "")),
            }
            for b in bookings
        ]
        return Response(data, status=status.HTTP_200_OK)


class AdminPaymentListView(APIView):
    permission_classes = [IsStaffAdmin]

    def get(self, request):
        if Payment is not None:
            payments = (
                Payment.objects.select_related(
                    "booking", "booking__user", "booking__flight", "booking__seat"
                )
                .order_by("-created_at", "-id")
            )
            data = []
            for p in payments:
                b = getattr(p, "booking", None)
                pnr = getattr(b, "pnr", "") if b else ""
                user_name = getattr(getattr(b, "user", None), "username", "") if b else ""
                flight_name = getattr(getattr(b, "flight", None), "flight_name", "") if b else ""
                seat_num = getattr(getattr(b, "seat", None), "seat_number", "") if b else ""
                booking_label = " - ".join(
                    [part for part in [pnr, user_name, flight_name, seat_num] if part]
                ) or (f"Booking #{b.id}" if b else "—")

                is_paid_val = getattr(p, "is_paid", None)
                if is_paid_val is None:
                    raw_status = str(getattr(p, "status", "")).upper()
                    is_paid_val = raw_status in {"PAID", "CAPTURED", "SUCCESS", "COMPLETED"}

                created_val = getattr(p, "created_at", None)
                created_iso = (
                    created_val.isoformat()
                    if hasattr(created_val, "isoformat")
                    else str(created_val or "")
                )

                data.append(
                    {
                        "id": p.id,
                        "booking_id": getattr(p, "booking_id", None),
                        "booking_label": booking_label,
                        "username": user_name,
                        "flight_name": flight_name,
                        "seat_number": seat_num,
                        "razorpay_order_id": getattr(p, "razorpay_order_id", "") or "-",
                        "razorpay_payment_id": getattr(p, "razorpay_payment_id", "") or "-",
                        "amount": str(getattr(p, "amount", 0)),
                        "is_paid": bool(is_paid_val),
                        "status": "PAID" if is_paid_val else "UNPAID",
                        "created_at": created_iso,
                    }
                )
            return Response(data, status=status.HTTP_200_OK)

        bookings = Booking.objects.select_related("user", "flight", "seat").order_by("-id")
        data = [
            {
                "id": b.id,
                "booking_id": b.id,
                "booking_label": f"Booking #{b.id}",
                "username": getattr(b.user, "username", ""),
                "flight_name": getattr(b.flight, "flight_name", ""),
                "seat_number": getattr(b.seat, "seat_number", ""),
                "razorpay_order_id": getattr(b, "razorpay_order_id", "") or "-",
                "razorpay_payment_id": getattr(b, "razorpay_payment_id", "") or "-",
                "amount": str(
                    getattr(b, "amount", None)
                    or getattr(b.seat, "price", None)
                    or getattr(b.flight, "price", 0)
                ),
                "is_paid": str(getattr(b, "payment_status", "")).upper() == "PAID",
                "status": getattr(b, "payment_status", "PENDING"),
                "created_at": getattr(b, "booking_time", getattr(b, "created_at", "")),
            }
            for b in bookings
        ]
        return Response(data, status=status.HTTP_200_OK)
