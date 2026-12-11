from django.urls import path
from .auth_views import RegisterView, LoginView, RefreshView, MeView
from .flight_views import FlightSearchView, FlightDetailView
from .booking_views import BookingView, BookingDetailView
from .payment_views import CreateOrderView, VerifyPaymentView
from .admin_views import (
    PendingUsersView,
    ApproveUserView,
    AdminFlightListCreateView,
    AdminFlightStatusView,
)

urlpatterns = [
    path("auth/register/", RegisterView.as_view(), name="register"),
    path("auth/login/", LoginView.as_view(), name="login"),
    path("auth/token/refresh/", RefreshView.as_view(), name="token_refresh"),
    path("auth/me/", MeView.as_view(), name="me"),

    path("flights/search/", FlightSearchView.as_view(), name="flight-search"),
    path("flights/<int:pk>/", FlightDetailView.as_view(), name="flight-detail"),

    path("bookings/", BookingView.as_view(), name="booking"),
    path("bookings/<int:pk>/", BookingDetailView.as_view(), name="booking-detail"),

    path("payments/create-order/", CreateOrderView.as_view(), name="create-order"),
    path("payments/verify/", VerifyPaymentView.as_view(), name="verify-payment"),

    path("admin/users/pending/", PendingUsersView.as_view(), name="admin-pending-users"),
    path("admin/users/<int:user_id>/approve/", ApproveUserView.as_view(), name="admin-approve-user"),
    path("admin/flights/", AdminFlightListCreateView.as_view(), name="admin-flights"),
    path("admin/flights/<int:pk>/status/", AdminFlightStatusView.as_view(), name="admin-flight-status"),
]
