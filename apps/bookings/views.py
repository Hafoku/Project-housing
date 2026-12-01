import uuid
from datetime import date

from django.db import transaction
from django.utils import timezone
from drf_spectacular.types import OpenApiTypes
from drf_spectacular.utils import OpenApiParameter, extend_schema
from rest_framework import viewsets
from rest_framework.exceptions import NotFound, ValidationError
from rest_framework.response import Response

from apps.common.exceptions import UUID_LOOKUP, Conflict
from apps.common.permissions import IsStaffRole, is_staff_role
from apps.common.services import audit
from apps.properties.models import Property

from . import services
from .models import Occupancy, RentalRequest, Reservation, ViewingRequest, ViewingSlot
from .serializers import (
    OccupancyCreateSerializer,
    OccupancySerializer,
    OccupancyStatusSerializer,
    RentalCreateSerializer,
    RentalRequestSerializer,
    RentalStatusSerializer,
    ReservationCreateSerializer,
    ReservationSerializer,
    ReservationStatusSerializer,
    ViewingCreateSerializer,
    ViewingRequestSerializer,
    ViewingSlotSerializer,
    ViewingStatusSerializer,
)


class _BookingViewSet(viewsets.GenericViewSet):
    """Общая схема: GET — массив (сотрудник видит всё, студент — своё), POST — создать, PATCH {status}."""

    lookup_value_regex = UUID_LOOKUP
    model = None
    create_serializer = None
    status_serializer = None
    pagination_class = None
    http_method_names = ["get", "post", "patch", "head", "options"]
    not_found = "Заявка не найдена."
    ordering = ["-created_at"]

    def get_queryset(self):
        if getattr(self, "swagger_fake_view", False):
            return self.model.objects.none()
        qs = self.model.objects.for_api().order_by(*self.ordering)
        return qs if is_staff_role(self.request.user) else qs.filter(user=self.request.user)

    def _get(self, pk):
        obj = self.model.objects.for_api().filter(pk=pk).first()
        if obj is None:
            raise NotFound(self.not_found)
        return obj

    def _out(self, obj, status=200):
        return Response(self.get_serializer(obj).data, status=status)

    def list(self, request):
        return Response(self.get_serializer(self.get_queryset(), many=True).data)

    def _validated(self, serializer_class):
        s = serializer_class(data=self.request.data)
        s.is_valid(raise_exception=True)
        return s.validated_data


class ViewingViewSet(_BookingViewSet):
    model = ViewingRequest
    serializer_class = ViewingRequestSerializer

    @extend_schema(request=ViewingCreateSerializer)
    def create(self, request):
        v = services.create_viewing(request.user, **self._validated(ViewingCreateSerializer))
        return self._out(self._get(v.pk), 201)

    @extend_schema(request=ViewingStatusSerializer)
    def partial_update(self, request, pk=None):
        status = self._validated(ViewingStatusSerializer)["status"]
        return self._out(services.update_viewing(request.user, self._get(pk), status))


class RentalViewSet(_BookingViewSet):
    model = RentalRequest
    serializer_class = RentalRequestSerializer

    @extend_schema(request=RentalCreateSerializer)
    def create(self, request):
        r = services.create_rental(request.user, **self._validated(RentalCreateSerializer))
        return self._out(self._get(r.pk), 201)

    @extend_schema(request=RentalStatusSerializer)
    def partial_update(self, request, pk=None):
        status = self._validated(RentalStatusSerializer)["status"]
        return self._out(services.update_rental(request.user, self._get(pk), status))


class ReservationViewSet(_BookingViewSet):
    model = Reservation
    serializer_class = ReservationSerializer
    not_found = "Резервация не найдена."

    @extend_schema(request=ReservationCreateSerializer)
    def create(self, request):
        self.check_staff()
        res = services.create_reservation(request.user, **self._validated(ReservationCreateSerializer))
        return self._out(self._get(res.pk), 201)

    @extend_schema(request=ReservationStatusSerializer)
    def partial_update(self, request, pk=None):
        status = self._validated(ReservationStatusSerializer)["status"]
        return self._out(services.update_reservation(request.user, self._get(pk), status))

    def check_staff(self):
        if not IsStaffRole().has_permission(self.request, self):
            self.permission_denied(self.request, message="Недостаточно прав для выполнения действия.")


class OccupancyViewSet(_BookingViewSet):
    model = Occupancy
    serializer_class = OccupancySerializer
    not_found = "Заселение не найдено."
    ordering = ["-start_date"]

    def get_permissions(self):
        perms = super().get_permissions()
        return perms + [IsStaffRole()] if self.action in ("create", "partial_update") else perms

    @extend_schema(request=OccupancyCreateSerializer)
    def create(self, request):
        o = services.create_occupancy(request.user, self._validated(OccupancyCreateSerializer)["reservation_id"])
        return self._out(self._get(o.pk), 201)

    @extend_schema(request=OccupancyStatusSerializer)
    def partial_update(self, request, pk=None):
        status = self._validated(OccupancyStatusSerializer)["status"]
        return self._out(services.update_occupancy(request.user, self._get(pk), status))


@extend_schema(
    parameters=[OpenApiParameter("property", OpenApiTypes.UUID), OpenApiParameter("date", OpenApiTypes.DATE)]
)
class ViewingSlotViewSet(viewsets.GenericViewSet):
    """Слоты просмотров — управляют операторы."""

    lookup_value_regex = UUID_LOOKUP
    permission_classes = [IsStaffRole]
    serializer_class = ViewingSlotSerializer
    pagination_class = None
    http_method_names = ["get", "post", "delete", "head", "options"]

    def get_queryset(self):
        qs = ViewingSlot.objects.with_booked()
        q = self.request.query_params
        try:
            if pid := q.get("property"):
                qs = qs.filter(property_id=uuid.UUID(pid))
            if d := q.get("date"):
                qs = qs.filter(date=date.fromisoformat(d))
        except ValueError as exc:
            raise ValidationError({"detail": "Некорректные параметры фильтра."}) from exc
        return qs

    def list(self, request):
        return Response(self.get_serializer(self.get_queryset(), many=True).data)

    @transaction.atomic
    def create(self, request):
        s = self.get_serializer(data=request.data)
        s.is_valid(raise_exception=True)
        d = s.validated_data
        prop = Property.objects.filter(pk=d["property_id"]).first()
        if prop is None:
            raise ValidationError({"property_id": ["Объект не найден."]})
        if d["end_time"] <= d["start_time"]:
            raise ValidationError({"end_time": ["Время окончания должно быть позже начала."]})
        if d["date"] < timezone.localdate():
            raise ValidationError({"date": ["Дата в прошлом."]})
        Property.objects.select_for_update().get(pk=prop.pk)
        if ViewingSlot.objects.filter(
            property=prop, date=d["date"], start_time__lt=d["end_time"], end_time__gt=d["start_time"]
        ).exists():
            raise Conflict("Слот пересекается с существующим.")
        slot = ViewingSlot.objects.create(
            property=prop,
            date=d["date"],
            start_time=d["start_time"],
            end_time=d["end_time"],
            capacity=max(1, d.get("capacity") or 1),
        )
        audit(request.user, "slot.created", f"{slot.date} {slot.start_time:%H:%M}")
        return Response(self.get_serializer(ViewingSlot.objects.with_booked().get(pk=slot.pk)).data, status=201)

    def destroy(self, request, pk=None):
        slot = ViewingSlot.objects.with_booked().filter(pk=pk).first()
        if slot is None:
            raise NotFound("Слот не найден.")
        if slot.booked > 0:
            raise Conflict("На слот уже есть запись — сначала отмените её.")
        audit(request.user, "slot.deleted", f"{slot.date} {slot.start_time:%H:%M}")
        ViewingSlot.objects.filter(pk=slot.pk).delete()
        return Response(status=204)
