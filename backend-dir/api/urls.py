from django.urls import path
from api.auth_views import LoginView, MeView, RefreshView, RegisterView
from api.booking_views import BookingDetailView, BookingView
from api.flight_views import FlightDetailView, FlightSearchView
from api.payment_views import CreateRazorpayOrderView, VerifyRazorpayPaymentView

urlpatterns = [
    path("auth/register/", RegisterView.as_view(), name="register"),
    path("auth/login/", LoginView.as_view(), name="login"),
    path("auth/refresh/", RefreshView.as_view(), name="token_refresh"),
    path("auth/me/", MeView.as_view(), name="me"),

    path("flights/search/", FlightSearchView.as_view(), name="flight-search"),
    path("flights/<int:pk>/", FlightDetailView.as_view(), name="flight-detail"),

    path("bookings/", BookingView.as_view(), name="booking-list-create"),
    path("bookings/<int:pk>/", BookingDetailView.as_view(), name="booking-detail"),

    path("payments/create-order/", CreateRazorpayOrderView.as_view(), name="create-razorpay-order"),
    path("payments/verify/", VerifyRazorpayPaymentView.as_view(), name="verify-razorpay-payment"),
]
