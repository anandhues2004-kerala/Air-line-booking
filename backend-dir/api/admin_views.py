from decimal import Decimal
from django.apps import apps
from django.contrib.auth import get_user_model
from django.db import transaction
from django.shortcuts import get_object_or_404
from rest_framework import status
from rest_framework.permissions import IsAdminUser
from rest_framework.response import Response
from rest_framework.views import APIView

from bookings.services import cancel_flight_by_admin
from flights.models import Flight, FlightSeatCategory, FlightStatus, Seat, SeatCategory
from flights.serializers import FlightSerializer, SeatSerializer

User = get_user_model()

ALLOWED_FLIGHT_STATUSES = {choice.value for choice in FlightStatus}

CATEGORY_MULTIPLIERS = {
    SeatCategory.ECONOMY: Decimal("1.00"),
    SeatCategory.BUSINESS: Decimal("1.75"),
    SeatCategory.FIRST: Decimal("2.50"),
}

CATEGORY_PREFIXES = {
    SeatCategory.ECONOMY: "E",
    SeatCategory.BUSINESS: "B",
    SeatCategory.FIRST: "F",
}


def _get_model(app_label, model_name):
    try:
        return apps.get_model(app_label, model_name)
    except LookupError:
        return None


def _normalize_category(raw):
    val = str(raw or SeatCategory.ECONOMY).strip().upper().replace(" ", "_")
    if val in (SeatCategory.FIRST, "FIRST_CLASS"):
        return SeatCategory.FIRST
    if val == SeatCategory.BUSINESS:
        return SeatCategory.BUSINESS
    return SeatCategory.ECONOMY


def _parse_seat_numbers(raw_seats):
    if isinstance(raw_seats, list):
        return [str(s).strip().upper() for s in raw_seats if str(s).strip()]
    return [s.strip().upper() for s in str(raw_seats or "").split(",") if s.strip()]


class AdminPendingUsersView(APIView):
    permission_classes = [IsAdminUser]

    def get(self, request):
        UserProfile = _get_model("accounts", "UserProfile")
        if UserProfile is not None:
            profiles = UserProfile.objects.select_related("user").filter(
                user__is_active=False
            )
            data = [
                {
                    "id": p.id,
                    "user_id": p.user.id,
                    "username": p.user.username,
                    "email": p.user.email,
                    "phone": getattr(p, "phone", "") or "",
                }
                for p in profiles
            ]
        else:
            data = [
                {
                    "id": u.id,
                    "user_id": u.id,
                    "username": u.username,
                    "email": u.email,
                    "phone": "",
                }
                for u in User.objects.filter(is_active=False)
            ]
        return Response(data, status=status.HTTP_200_OK)


class AdminApproveUserView(APIView):
    permission_classes = [IsAdminUser]

    def post(self, request, user_id):
        user = get_object_or_404(User, pk=user_id)
        action = str(request.data.get("action") or "APPROVE").strip().upper()
        is_rejected = action == "REJECT"
        user.is_active = not is_rejected
        user.save(update_fields=["is_active"])
        return Response(
            {
                "detail": f"User #{user.id} {'rejected' if is_rejected else 'approved'}.",
                "user_id": user.id,
            },
            status=status.HTTP_200_OK,
        )


class AdminFlightListCreateView(APIView):
    permission_classes = [IsAdminUser]

    def get(self, request):
        flights = Flight.objects.prefetch_related("seat_categories", "seats").order_by("-id")
        return Response(FlightSerializer(flights, many=True).data, status=status.HTTP_200_OK)

    @transaction.atomic
    def post(self, request):
        data = request.data.copy()
        for field in ("origin", "destination", "status"):
            if data.get(field):
                data[field] = str(data[field]).strip().upper()

        serializer = FlightSerializer(data=data)
        if not serializer.is_valid():
            return Response(serializer.errors, status=status.HTTP_400_BAD_REQUEST)

        flight = serializer.save()

        raw_categories = (
            request.data.get("seat_categories")
            or request.data.get("categories")
            or []
        )
        if isinstance(raw_categories, list):
            for entry in raw_categories:
                cat_code = _normalize_category(
                    entry.get("category") or entry.get("seat_category")
                )
                cat_price = Decimal(str(entry.get("price") or flight.price or 0))
                cat_count = int(entry.get("seat_count") or 0)
                if cat_count > 0:
                    cat_obj, _ = FlightSeatCategory.objects.update_or_create(
                        flight=flight,
                        category=cat_code,
                        defaults={"price": cat_price, "seat_count": cat_count},
                    )
                    prefix = CATEGORY_PREFIXES[cat_code]
                    for idx in range(1, cat_count + 1):
                        Seat.objects.get_or_create(
                            flight=flight,
                            seat_number=f"{prefix}{idx}",
                            defaults={"seat_category": cat_obj, "is_booked": False},
                        )

        return Response(FlightSerializer(flight).data, status=status.HTTP_201_CREATED)


class AdminFlightStatusUpdateView(APIView):
    permission_classes = [IsAdminUser]

    def _update_status(self, request, flight_id):
        flight = get_object_or_404(Flight, pk=flight_id)
        next_status = str(request.data.get("status") or "").strip().upper()

        if next_status not in ALLOWED_FLIGHT_STATUSES:
            return Response(
                {
                    "error": f"Invalid status '{next_status}'. Allowed: {', '.join(sorted(ALLOWED_FLIGHT_STATUSES))}."
                },
                status=status.HTTP_400_BAD_REQUEST,
            )

        if next_status == FlightStatus.CANCELLED:
            summary = cancel_flight_by_admin(flight)
            payload = FlightSerializer(flight).data
            payload.update(summary)
            return Response(payload, status=status.HTTP_200_OK)

        flight.status = next_status
        flight.save(update_fields=["status"])
        return Response(FlightSerializer(flight).data, status=status.HTTP_200_OK)

    def patch(self, request, flight_id):
        return self._update_status(request, flight_id)

    def put(self, request, flight_id):
        return self._update_status(request, flight_id)


class AdminFlightDeleteView(APIView):
    permission_classes = [IsAdminUser]

    @transaction.atomic
    def delete(self, request, flight_id):
        flight = get_object_or_404(Flight, pk=flight_id)

        Booking = _get_model("bookings", "Booking")
        if Booking is not None:
            has_active = (
                Booking.objects.filter(flight=flight)
                .exclude(booking_status__in=["CANCELLED", "CANCELLED_BY_AIRLINE"])
                .exists()
            )
            if has_active:
                return Response(
                    {"error": "Cannot delete flight with active bookings."},
                    status=status.HTTP_400_BAD_REQUEST,
                )

        # Remove seats first so Seat.seat_category (on_delete=PROTECT) does not block deletion
        Seat.objects.filter(flight=flight).delete()
        flight.delete()
        return Response(status=status.HTTP_204_NO_CONTENT)


class AdminSeatCreateView(APIView):
    permission_classes = [IsAdminUser]

    @transaction.atomic
    def post(self, request, flight_id=None):
        resolved_flight_id = (
            flight_id
            or request.data.get("flight_id")
            or request.data.get("flight")
        )
        flight = get_object_or_404(Flight, pk=resolved_flight_id)

        category_code = _normalize_category(
            request.data.get("seat_category") or request.data.get("category")
        )

        raw_price = (
            request.data.get("price")
            if request.data.get("price") not in (None, "")
            else request.data.get("fare")
        )
        existing_cat = FlightSeatCategory.objects.filter(
            flight=flight, category=category_code
        ).first()

        if existing_cat and existing_cat.flight_id != flight.id:
            return Response(
                {"error": "Seat category must belong to the selected flight."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        if raw_price not in (None, ""):
            price = Decimal(str(raw_price))
        elif existing_cat:
            price = existing_cat.price
        elif Decimal(str(flight.price or 0)) > 0:
            price = (
                Decimal(str(flight.price)) * CATEGORY_MULTIPLIERS[category_code]
            ).quantize(Decimal("0.01"))
        else:
            return Response(
                {
                    "error": "Price is required when creating a seat category without a flight base price."
                },
                status=status.HTTP_400_BAD_REQUEST,
            )

        raw_seat_numbers = (
            request.data.get("seat_numbers")
            or request.data.get("seats")
            or request.data.get("seat_number")
            or ""
        )
        seat_codes = _parse_seat_numbers(raw_seat_numbers)

        seat_count = int(request.data.get("seat_count") or len(seat_codes) or 1)
        if seat_count < 1:
            return Response(
                {"error": "seat_count must be at least 1."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        total_capacity = max(seat_count, len(seat_codes))
        cat_obj, _ = FlightSeatCategory.objects.update_or_create(
            flight=flight,
            category=category_code,
            defaults={
                "price": price,
                "seat_count": max(
                    existing_cat.seat_count if existing_cat else 0, total_capacity
                ),
            },
        )

        prefix = CATEGORY_PREFIXES[category_code]
        existing_numbers = set(
            Seat.objects.filter(flight=flight).values_list("seat_number", flat=True)
        )

        if not seat_codes:
            idx = 1
            while len(seat_codes) < seat_count:
                candidate = f"{prefix}{idx}"
                if candidate not in existing_numbers:
                    seat_codes.append(candidate)
                idx += 1

        created_seats = []
        for code in seat_codes:
            if code in existing_numbers:
                return Response(
                    {"error": f"Seat '{code}' already exists on flight #{flight.id}."},
                    status=status.HTTP_400_BAD_REQUEST,
                )
            seat = Seat.objects.create(
                flight=flight,
                seat_category=cat_obj,
                seat_number=code,
                is_booked=False,
            )
            existing_numbers.add(code)
            created_seats.append(seat)

        cat_obj.seat_count = cat_obj.seats.count()
        cat_obj.save(update_fields=["seat_count"])

        return Response(
            {
                "message": f"Added {len(created_seats)} {category_code} seat(s).",
                "seat_category": {
                    "id": cat_obj.id,
                    "category": cat_obj.category,
                    "price": str(cat_obj.price),
                    "seat_count": cat_obj.seat_count,
                },
                "seats": SeatSerializer(created_seats, many=True).data,
                "flight": FlightSerializer(flight).data,
            },
            status=status.HTTP_201_CREATED,
        )


class AdminBookingListView(APIView):
    permission_classes = [IsAdminUser]

    def get(self, request):
        Booking = _get_model("bookings", "Booking")
        if Booking is None:
            return Response([], status=status.HTTP_200_OK)

        rows = [
            {
                "id": b.id,
                "pnr": getattr(b, "pnr", "") or "",
                "username": getattr(b.user, "username", "") if getattr(b, "user", None) else "",
                "email": getattr(b.user, "email", "") if getattr(b, "user", None) else "",
                "flight_name": getattr(b.flight, "flight_name", "") if getattr(b, "flight", None) else "",
                "origin": getattr(b.flight, "origin", "") if getattr(b, "flight", None) else "",
                "destination": getattr(b.flight, "destination", "") if getattr(b, "flight", None) else "",
                "seat_number": getattr(b.seat, "seat_number", "") if getattr(b, "seat", None) else "",
                "booking_status": getattr(b, "booking_status", "PENDING"),
                "payment_status": getattr(b, "payment_status", "PENDING"),
                "price": str(getattr(b, "price", 0) or 0),
                "created_at": getattr(b, "created_at", None),
            }
            for b in Booking.objects.select_related("user", "flight", "seat").order_by("-id")
        ]
        return Response(rows, status=status.HTTP_200_OK)


class AdminPaymentListView(APIView):
    permission_classes = [IsAdminUser]

    def get(self, request):
        Payment = _get_model("payments", "Payment") or _get_model("bookings", "Payment")
        if Payment is None:
            return Response([], status=status.HTTP_200_OK)

        paid_states = {"PAID", "CAPTURED", "SUCCESS", "SUCCESSFUL", "COMPLETED", "VERIFIED"}
        rows = [
            {
                "id": p.id,
                "booking_id": getattr(p, "booking_id", None),
                "booking_label": (
                    f"Booking #{getattr(p, 'booking_id')}"
                    if getattr(p, "booking_id", None)
                    else f"Payment #{p.id}"
                ),
                "razorpay_order_id": getattr(p, "razorpay_order_id", "") or "",
                "razorpay_payment_id": getattr(p, "razorpay_payment_id", "") or "",
                "amount": str(getattr(p, "amount", 0) or 0),
                "is_paid": bool(
                    getattr(p, "is_paid", False)
                    or str(getattr(p, "status", "")).strip().upper() in paid_states
                ),
                "created_at": getattr(p, "created_at", None),
            }
            for p in Payment.objects.order_by("-id")
        ]
        return Response(rows, status=status.HTTP_200_OK)
