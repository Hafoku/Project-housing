from django.db import transaction
from django.db.models import Count, Q
from drf_spectacular.utils import extend_schema
from rest_framework import mixins, permissions, viewsets
from rest_framework.decorators import action
from rest_framework.exceptions import NotFound, PermissionDenied
from rest_framework.response import Response

from apps.common.exceptions import UUID_LOOKUP
from apps.common.permissions import ADMIN, AGENCY, STUDENT, IsAdminRole, has_role, is_staff_role
from apps.common.services import audit
from apps.notifications.services import notify, notify_role

from .integrations import run_sync
from .models import Agency, Integration
from .serializers import AgencySerializer, IntegrationSerializer, SyncLogSerializer


def with_counts(qs):
    return qs.annotate(properties_count=Count("properties", filter=Q(properties__status="active")))


class AgencyViewSet(mixins.ListModelMixin, mixins.RetrieveModelMixin, mixins.CreateModelMixin, viewsets.GenericViewSet):
    lookup_value_regex = UUID_LOOKUP
    serializer_class = AgencySerializer
    pagination_class = None
    http_method_names = ["get", "post", "patch", "head", "options"]

    def get_permissions(self):
        if self.action in ("list", "retrieve"):
            return [permissions.AllowAny()]
        return [permissions.IsAuthenticated()]

    def get_queryset(self):
        qs = with_counts(Agency.objects.all())
        if self.action == "list" and not is_staff_role(self.request.user):
            qs = qs.filter(status=Agency.Status.APPROVED)
        return qs

    def retrieve(self, request, *args, **kwargs):
        agency = self.get_object()
        me = request.user
        visible = (
            agency.status == Agency.Status.APPROVED
            or is_staff_role(me)
            or (me.is_authenticated and (me.agency_id == agency.pk or agency.created_by_id == me.pk))
        )
        if not visible:
            raise NotFound("Агентство не найдено.")
        return Response(self.get_serializer(agency).data)

    def perform_create(self, serializer):
        agency = serializer.save(created_by=self.request.user, status=Agency.Status.PENDING, verified=False)
        notify_role(ADMIN, "Новое агентство", f"{agency.name} ожидает проверки", "warning", "/admin")
        audit(self.request.user, "agency.registered", agency.name)

    @transaction.atomic
    def partial_update(self, request, pk=None):
        agency = self.get_object()
        me = request.user
        is_admin = has_role(me, ADMIN)
        if not is_admin and not (has_role(me, AGENCY) and me.agency_id == agency.pk):
            raise PermissionDenied("Недостаточно прав.")
        allowed = AgencySerializer.ADMIN_FIELDS if is_admin else AgencySerializer.OWNER_FIELDS
        serializer = AgencySerializer(agency, data=request.data, partial=True, admin=is_admin)
        serializer.is_valid(raise_exception=True)
        data = {k: v for k, v in serializer.validated_data.items() if k in allowed}
        old_status = agency.status
        for k, v in data.items():
            setattr(agency, k, v)
        if data.get("status") == Agency.Status.APPROVED:
            agency.verified = True
        agency.save()
        if "status" in data and data["status"] != old_status:
            self._on_status_change(agency)
        audit(me, f"agency.{data['status']}" if "status" in data else "agency.updated", agency.name)
        return Response(AgencySerializer(with_counts(Agency.objects.filter(pk=agency.pk)).get()).data)

    def _on_status_change(self, agency):
        creator = agency.created_by
        if creator is None:
            return
        if agency.status == Agency.Status.APPROVED:
            # Заявитель получает доступ к кабинету агентства.
            if creator.role == STUDENT:
                creator.role = AGENCY
            if creator.role == AGENCY and creator.agency_id is None:
                creator.agency = agency
            creator.save(update_fields=["role", "agency"])
            notify(creator, "Агентство одобрено", agency.name, "success", "/agency")
        elif agency.status == Agency.Status.REJECTED:
            notify(creator, "Заявка агентства отклонена", agency.name, "warning")


class IntegrationViewSet(mixins.ListModelMixin, mixins.CreateModelMixin, viewsets.GenericViewSet):
    lookup_value_regex = UUID_LOOKUP
    permission_classes = [IsAdminRole]
    serializer_class = IntegrationSerializer
    pagination_class = None
    queryset = Integration.objects.select_related("agency")

    def perform_create(self, serializer):
        it = serializer.save()
        audit(self.request.user, "integration.created", f"{it.agency.name} ({it.kind})")

    @extend_schema(request=None, responses=SyncLogSerializer)
    @action(detail=True, methods=["post"])
    def sync(self, request, pk=None):
        integration = self.get_object()
        log = run_sync(integration)
        audit(request.user, "integration.sync", integration.agency.name)
        return Response(SyncLogSerializer(log).data)

    @extend_schema(responses=SyncLogSerializer(many=True))
    @action(detail=True, methods=["get"])
    def logs(self, request, pk=None):
        return Response(SyncLogSerializer(self.get_object().logs.all()[:50], many=True).data)
