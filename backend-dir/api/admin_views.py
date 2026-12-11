from django.contrib.auth.models import User
from django.core.mail import send_mail
from django.conf import settings
from rest_framework import generics, status
from rest_framework.permissions import IsAdminUser
from rest_framework.response import Response
from rest_framework.views import APIView

from accounts.models import UserProfile
from accounts.serializers import UserSerializer
from flights.models import Flight
from flights.serializers import FlightSerializer


class PendingUsersView(APIView):
    permission_classes = [IsAdminUser]

    def get(self, request):
        profiles = UserProfile.objects.filter(approval_status="PENDING")
        users = [p.user for p in profiles]
        return Response(UserSerializer(users, many=True).data, status=status.HTTP_200_OK)


class ApproveUserView(APIView):
    permission_classes = [IsAdminUser]

    def post(self, request, user_id):
        try:
            user = User.objects.get(id=user_id)
            profile, _ = UserProfile.objects.get_or_create(
                user=user,
                defaults={"phone": f"TEMP-{user.id}", "approval_status": "PENDING"},
            )
        except User.DoesNotExist:
            return Response({"error": "User not found"}, status=status.HTTP_404_NOT_FOUND)

        action = request.data.get("action", "APPROVED").upper()
        profile.approval_status = "REJECTED" if action == "REJECTED" else "APPROVED"
        profile.save()

        if profile.approval_status == "APPROVED" and user.email:
            send_mail(
                subject="AirBooking Account Approved",
                message=f"Hello {user.username}, your account is now approved. You can log in now.",
                from_email=getattr(settings, "DEFAULT_FROM_EMAIL", "noreply@airbooking.com"),
                recipient_list=[user.email],
                fail_silently=True,
            )

        return Response({"status": profile.approval_status, "user_id": user.id}, status=status.HTTP_200_OK)


class AdminFlightListCreateView(generics.ListCreateAPIView):
    permission_classes = [IsAdminUser]
    queryset = Flight.objects.all()
    serializer_class = FlightSerializer


class AdminFlightStatusView(APIView):
    permission_classes = [IsAdminUser]

    def put(self, request, pk):
        try:
            flight = Flight.objects.get(pk=pk)
        except Flight.DoesNotExist:
            return Response({"error": "Flight not found"}, status=status.HTTP_404_NOT_FOUND)

        new_status = request.data.get("status")
        if new_status:
            flight.status = new_status
            flight.save()

        return Response(FlightSerializer(flight).data, status=status.HTTP_200_OK)
