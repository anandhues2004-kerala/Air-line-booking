from django.urls import path
from api.admin_views import (
    AdminApproveUserView,
    AdminBookingListView,
    AdminFlightDeleteView,
    AdminFlightListCreateView,
    AdminFlightStatusUpdateView,
    AdminPaymentListView,
    AdminPendingUsersView,
    AdminSeatCreateView,
)
from api.auth_views import LoginView, MeView, RefreshView, RegisterView
from api.booking_views import BookingCancelView, BookingDetailView, BookingView
from api.flight_views import FlightDetailView, FlightSearchView
from api.password_reset_views import ForgotPasswordView, ResetPasswordConfirmView
from api.payment_views import CreateRazorpayOrderView, VerifyRazorpayPaymentView

urlpatterns = [
    path("auth/register/", RegisterView.as_view(), name="register"),
    path("auth/login/", LoginView.as_view(), name="login"),
    path("auth/refresh/", RefreshView.as_view(), name="token_refresh"),
    path("auth/me/", MeView.as_view(), name="me"),
    path("auth/forgot-password/", ForgotPasswordView.as_view(), name="forgot-password"),
    path(
        "auth/reset-password/confirm/",
        ResetPasswordConfirmView.as_view(),
        name="reset-password-confirm",
    ),

    path("flights/search/", FlightSearchView.as_view(), name="flight-search"),
    path("flights/<int:pk>/", FlightDetailView.as_view(), name="flight-detail"),

    path("bookings/", BookingView.as_view(), name="booking-list-create"),
    path("bookings/<int:pk>/", BookingDetailView.as_view(), name="booking-detail"),
    path("bookings/<int:pk>/cancel/", BookingCancelView.as_view(), name="booking-cancel"),

    path("payments/create-order/", CreateRazorpayOrderView.as_view(), name="create-razorpay-order"),
    path("payments/verify/", VerifyRazorpayPaymentView.as_view(), name="verify-razorpay-payment"),

    path("admin/users/pending/", AdminPendingUsersView.as_view(), name="admin-pending-users"),
    path("admin/users/<int:user_id>/approve/", AdminApproveUserView.as_view(), name="admin-approve-user"),
    path("admin/flights/", AdminFlightListCreateView.as_view(), name="admin-flights"),
    path("admin/flights/<int:flight_id>/", AdminFlightDeleteView.as_view(), name="admin-flight-delete"),
    path(
        "admin/flights/<int:flight_id>/status/",
        AdminFlightStatusUpdateView.as_view(),
        name="admin-flight-status",
    ),
    path("admin/seats/", AdminSeatCreateView.as_view(), name="admin-seat-create"),
    path("admin/flights/<int:flight_id>/seats/", AdminSeatCreateView.as_view(), name="admin-flight-seat-create"),
    path("admin/bookings/", AdminBookingListView.as_view(), name="admin-bookings"),
    path("admin/payments/", AdminPaymentListView.as_view(), name="admin-payments"),
]
