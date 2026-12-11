from rest_framework import generics, status
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from flights.models import Flight
from flights.serializers import FlightSerializer


class FlightSearchView(APIView):
    permission_classes = [AllowAny]

    def get(self, request):
        flights = Flight.objects.prefetch_related("seats").all()
        origin = request.query_params.get("origin")
        destination = request.query_params.get("destination")
        flight_date = request.query_params.get("date")
        available = request.query_params.get("available")

        if origin:
            flights = flights.filter(origin__icontains=origin.strip())
        if destination:
            flights = flights.filter(destination__icontains=destination.strip())
        if flight_date:
            flights = flights.filter(travel_date=flight_date)
        if available and available.lower() in ("true", "1"):
            flights = flights.filter(seats__is_booked=False).distinct()

        serializer = FlightSerializer(flights, many=True)
        return Response(serializer.data, status=status.HTTP_200_OK)


class FlightDetailView(generics.RetrieveAPIView):
    permission_classes = [AllowAny]
    queryset = Flight.objects.prefetch_related("seats").all()
    serializer_class = FlightSerializer
