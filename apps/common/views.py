from drf_spectacular.types import OpenApiTypes
from drf_spectacular.utils import extend_schema
from rest_framework import permissions
from rest_framework.exceptions import PermissionDenied
from rest_framework.generics import ListAPIView
from rest_framework.response import Response
from rest_framework.throttling import ScopedRateThrottle
from rest_framework.views import APIView

from apps.notifications.services import notify_role

from .models import AuditLog
from .permissions import OPERATOR, IsAdminRole
from .serializers import AuditLogSerializer, ContactMessageSerializer


class ContactView(APIView):
    permission_classes = [permissions.AllowAny]
    throttle_classes = [ScopedRateThrottle]
    throttle_scope = "contact"
    serializer_class = ContactMessageSerializer

    def post(self, request):
        serializer = ContactMessageSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        msg = serializer.save()
        notify_role(OPERATOR, "Обращение с сайта", f"{msg.name}: {(msg.subject or msg.message)[:60]}")
        return Response({"ok": True}, status=201)


class AuditLogListView(ListAPIView):
    permission_classes = [IsAdminRole]
    serializer_class = AuditLogSerializer

    def get_queryset(self):
        return AuditLog.objects.all()[:100]


class AdminStatsView(APIView):
    permission_classes = [IsAdminRole]

    @extend_schema(responses=OpenApiTypes.OBJECT)
    def get(self, request):
        from django.contrib.auth import get_user_model

        from apps.agencies.models import Agency
        from apps.bookings.models import Occupancy, RentalRequest, ViewingRequest
        from apps.properties.availability import compute_many
        from apps.properties.models import Property

        User = get_user_model()
        active = compute_many(Property.objects.filter(status=Property.Status.ACTIVE).prefetch_related("rooms__beds"))
        return Response(
            {
                "users": User.objects.count(),
                "students": User.objects.filter(role="student").count(),
                "agencies": Agency.objects.filter(status=Agency.Status.APPROVED).count(),
                "active_properties": len(active),
                "pending_moderation": Property.objects.filter(status=Property.Status.PENDING_MODERATION).count(),
                "free_beds": sum(p.available_beds for p in active),
                "total_beds": sum(p.total_beds for p in active),
                "pending_rentals": RentalRequest.objects.filter(status__in=RentalRequest.OPEN_STATUSES).count(),
                "pending_viewings": ViewingRequest.objects.filter(status=ViewingRequest.Status.PENDING).count(),
                "active_occupancies": Occupancy.objects.filter(status=Occupancy.Status.ACTIVE).count(),
            }
        )


class ResetDemoView(APIView):
    """Пересоздать демо-данные. Работает только при DEMO_MODE=True."""

    permission_classes = [IsAdminRole]

    @extend_schema(request=None, responses={200: None})
    def post(self, request):
        from django.conf import settings
        from django.core.management import call_command

        if not settings.DEMO_MODE:
            raise PermissionDenied("Сброс демо-данных отключён на этом сервере.")
        call_command("seed_demo", reset=True, keep_user=str(request.user.pk))
        return Response(None)
