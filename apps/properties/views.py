from datetime import date

from django.db import transaction
from django.db.models import Q
from django.shortcuts import get_object_or_404
from django.utils import timezone
from drf_spectacular.types import OpenApiTypes
from drf_spectacular.utils import OpenApiParameter, extend_schema
from rest_framework import generics, permissions, viewsets
from rest_framework.decorators import action
from rest_framework.exceptions import NotAuthenticated, NotFound, PermissionDenied, ValidationError
from rest_framework.response import Response

from apps.agencies.models import Agency
from apps.common.exceptions import UUID_LOOKUP, BadRequest
from apps.common.pagination import StandardPagination
from apps.common.permissions import ADMIN, AGENCY, has_role, is_staff_role
from apps.common.services import audit
from apps.notifications.services import notify, notify_role

from .availability import compute_many, compute_one
from .models import Bed, Neighborhood, Property
from .serializers import (
    BedStateSerializer,
    ModerateSerializer,
    NeighborhoodSerializer,
    PropertyMapSerializer,
    PropertySerializer,
    PropertyWriteSerializer,
)
from .services import can_manage, save_rooms

FILTER_PARAMS = [
    OpenApiParameter("search", str),
    OpenApiParameter("neighborhood", str),
    OpenApiParameter("property_type", str, enum=Property.Type.values),
    OpenApiParameter("price_min", float),
    OpenApiParameter("price_max", float),
    OpenApiParameter("rooms_min", int),
    OpenApiParameter("beds_min", int),
    OpenApiParameter("has_free_rooms", bool),
    OpenApiParameter("has_free_beds", bool),
    OpenApiParameter("furnished", bool),
    OpenApiParameter("utilities_included", bool),
    OpenApiParameter("available_from", OpenApiTypes.DATE),
    OpenApiParameter("available_to", OpenApiTypes.DATE),
    OpenApiParameter("ordering", str, enum=["price", "-price", "-available_beds", "-created_at"]),
]


def _num(q, key, cast=float):
    raw = q.get(key)
    if raw in (None, ""):
        return None
    try:
        return cast(raw)
    except ValueError as exc:
        raise ValidationError({key: ["Некорректное значение."]}) from exc


def _date(q, key):
    raw = q.get(key)
    if not raw:
        return None
    try:
        return date.fromisoformat(raw)
    except ValueError as exc:
        raise ValidationError({key: ["Дата в формате YYYY-MM-DD."]}) from exc


def _flag(q, key) -> bool:
    return q.get(key) == "true"


def filter_and_compute(qs, q, keep_inactive: bool) -> list[Property]:
    """Фильтры каталога/карты: часть в SQL, часть — по вычисленной занятости."""
    if search := q.get("search", "").strip():
        qs = qs.filter(
            Q(title__icontains=search)
            | Q(address__icontains=search)
            | Q(neighborhood__icontains=search)
            | Q(description__icontains=search)
        )
    if nb := q.get("neighborhood"):
        qs = qs.filter(neighborhood=nb)
    if ptype := q.get("property_type"):
        qs = qs.filter(property_type=ptype)
    if (v := _num(q, "price_min")) is not None:
        qs = qs.filter(price__gte=v)
    if (v := _num(q, "price_max")) is not None:
        qs = qs.filter(price__lte=v)
    if _flag(q, "furnished"):
        qs = qs.filter(furnished=True)
    if _flag(q, "utilities_included"):
        qs = qs.filter(utilities_included=True)
    if not keep_inactive:
        qs = qs.filter(status=Property.Status.ACTIVE)

    date_from = _date(q, "available_from") or timezone.localdate()
    date_to = _date(q, "available_to") or date_from
    if date_to < date_from:
        raise ValidationError({"available_to": ["Дата окончания раньше даты начала."]})
    props = compute_many(qs, date_from, date_to)

    rooms_min, beds_min = _num(q, "rooms_min", int), _num(q, "beds_min", int)
    out = [
        p
        for p in props
        if (rooms_min is None or p.total_rooms >= rooms_min)
        and (beds_min is None or p.total_beds >= beds_min)
        and (not _flag(q, "has_free_rooms") or p.available_rooms > 0)
        and (not _flag(q, "has_free_beds") or p.available_beds > 0)
        and (not q.get("available_from") or p.available_beds > 0 or p.status != Property.Status.ACTIVE)
    ]
    ordering = q.get("ordering")
    if ordering == "price":
        out.sort(key=lambda p: p.price)
    elif ordering == "-price":
        out.sort(key=lambda p: -p.price)
    elif ordering == "-available_beds":
        out.sort(key=lambda p: (-p.available_beds, -p.created_at.timestamp()))
    else:
        out.sort(key=lambda p: p.created_at, reverse=True)
    return out


def base_queryset():
    return Property.objects.select_related("agency").prefetch_related("rooms__beds")


class PropertyViewSet(viewsets.GenericViewSet):
    lookup_value_regex = UUID_LOOKUP
    queryset = Property.objects.none()
    serializer_class = PropertySerializer
    pagination_class = StandardPagination
    permission_classes = [permissions.AllowAny]  # права проверяются по действию ниже
    http_method_names = ["get", "post", "patch", "head", "options"]

    def _require_auth(self):
        if not self.request.user.is_authenticated:
            raise NotAuthenticated("Требуется авторизация.")
        return self.request.user

    def _get_property(self, pk) -> Property:
        try:
            return base_queryset().get(pk=pk)
        except (Property.DoesNotExist, ValidationError, ValueError) as exc:
            raise NotFound("Объект не найден.") from exc

    def _visible(self, prop) -> bool:
        me = self.request.user
        return prop.status in Property.PUBLIC_STATUSES or can_manage(me, prop) or is_staff_role(me)

    def _out(self, prop, status=200):
        return Response(PropertySerializer(compute_one(prop)).data, status=status)

    # ---------- чтение ----------

    @extend_schema(
        parameters=[
            *FILTER_PARAMS,
            OpenApiParameter("mine", bool, description="Объекты моего агентства (агентство/админ), все статусы"),
            OpenApiParameter(
                "status", str, enum=Property.Status.values, description="Фильтр по статусу (оператор/админ)"
            ),
            OpenApiParameter("page", int),
            OpenApiParameter("page_size", int),
        ],
        responses=PropertySerializer(many=True),
    )
    def list(self, request):
        q = request.query_params
        qs = base_queryset()
        keep_inactive = False
        if q.get("mine") == "true":
            me = self._require_auth()
            if not has_role(me, AGENCY, ADMIN):
                raise PermissionDenied("Недостаточно прав для выполнения действия.")
            if me.role == AGENCY:
                qs = qs.filter(agency_id=me.agency_id) if me.agency_id else qs.none()
            keep_inactive = True
        elif status := q.get("status"):
            if not is_staff_role(self._require_auth()):
                raise PermissionDenied("Недостаточно прав для выполнения действия.")
            qs = qs.filter(status=status)
            keep_inactive = True
        props = filter_and_compute(qs, q, keep_inactive)
        page = self.paginate_queryset(props)
        return self.get_paginated_response(PropertySerializer(page, many=True).data)

    @extend_schema(parameters=FILTER_PARAMS, responses=PropertyMapSerializer(many=True))
    @action(detail=False, methods=["get"], url_path="map")
    def map(self, request):
        qs = base_queryset().filter(status__in=Property.PUBLIC_STATUSES)
        props = filter_and_compute(qs, request.query_params, keep_inactive=True)
        return Response(PropertyMapSerializer(props, many=True).data)

    def retrieve(self, request, pk=None):
        prop = self._get_property(pk)
        if not self._visible(prop):
            raise NotFound("Объект не найден.")
        return self._out(prop)

    @extend_schema(
        parameters=[OpenApiParameter("from", OpenApiTypes.DATE), OpenApiParameter("to", OpenApiTypes.DATE)],
        responses=OpenApiTypes.OBJECT,
    )
    @action(detail=True, methods=["get"])
    def availability(self, request, pk=None):
        """Занятость комнат/мест на период + слоты просмотра."""
        from apps.bookings.models import ViewingSlot
        from apps.bookings.serializers import ViewingSlotSerializer

        prop = self._get_property(pk)
        if not self._visible(prop):
            raise NotFound("Объект не найден.")
        date_from = _date(request.query_params, "from") or timezone.localdate()
        date_to = _date(request.query_params, "to") or date_from
        compute_one(prop, date_from, date_to)
        slots = ViewingSlot.objects.with_booked().filter(property=prop, date__gte=timezone.localdate())
        return Response(
            {
                "from": date_from,
                "to": date_to,
                "available_rooms": prop.available_rooms,
                "available_beds": prop.available_beds,
                "rooms": PropertySerializer(prop).data["rooms"],
                "slots": ViewingSlotSerializer(slots, many=True).data,
            }
        )

    # ---------- запись ----------

    @extend_schema(request=PropertyWriteSerializer, responses=PropertySerializer)
    @transaction.atomic
    def create(self, request):
        me = self._require_auth()
        if not has_role(me, AGENCY, ADMIN):
            raise PermissionDenied("Недостаточно прав для выполнения действия.")
        serializer = PropertyWriteSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        data = dict(serializer.validated_data)
        rooms = data.pop("rooms")
        agency_id = data.pop("agency_id", None)
        data.pop("status", None)

        if me.role == AGENCY:
            agency = me.agency
            if agency is None or agency.status != Agency.Status.APPROVED:
                raise PermissionDenied("Агентство ещё не прошло проверку.")
            if agency.mode != Agency.Mode.MANAGED:
                raise PermissionDenied("Агентство в режиме «Только контакты» не может размещать объявления.")
            status = Property.Status.PENDING_MODERATION
        else:
            agency = (
                Agency.objects.filter(pk=agency_id).first()
                if agency_id
                else Agency.objects.filter(status=Agency.Status.APPROVED).order_by("created_at").first()
            )
            if agency is None:
                raise ValidationError({"agency_id": ["Выберите агентство."]})
            status = Property.Status.ACTIVE

        prop = Property.objects.create(agency=agency, status=status, **data)
        save_rooms(prop, rooms)
        audit(me, "property.created", prop.title)
        if status == Property.Status.PENDING_MODERATION:
            notify_role(ADMIN, "Объявление на модерации", prop.title, "warning", "/admin")
        return self._out(self._get_property(prop.pk), status=201)

    @extend_schema(request=PropertyWriteSerializer, responses=PropertySerializer)
    @transaction.atomic
    def partial_update(self, request, pk=None):
        me = self._require_auth()
        prop = self._get_property(pk)
        if not can_manage(me, prop):
            raise PermissionDenied("Можно изменять только собственные объекты.")
        serializer = PropertyWriteSerializer(prop, data=request.data, partial=True)
        serializer.is_valid(raise_exception=True)
        data = dict(serializer.validated_data)
        rooms = data.pop("rooms", None)
        agency_id = data.pop("agency_id", None)
        new_status = data.pop("status", None)

        if new_status:
            if me.role != ADMIN:
                allowed = {Property.Status.ARCHIVED, Property.Status.UNAVAILABLE, Property.Status.PENDING_MODERATION}
                if new_status not in allowed:
                    raise PermissionDenied("Публикация возможна только после модерации.")
                if new_status == Property.Status.PENDING_MODERATION and prop.status == Property.Status.ACTIVE:
                    raise BadRequest("Объект уже опубликован.")
            prop.status = new_status
        if agency_id and me.role == ADMIN:
            prop.agency = get_object_or_404(Agency, pk=agency_id)
        for k, v in data.items():
            setattr(prop, k, v)
        prop.save()
        if rooms is not None:
            save_rooms(prop, rooms)
        audit(me, f"property.{new_status}" if new_status else "property.updated", prop.title)
        if new_status == Property.Status.PENDING_MODERATION:
            notify_role(ADMIN, "Объявление на модерации", prop.title, "warning", "/admin")
        return self._out(self._get_property(prop.pk))

    @extend_schema(request=ModerateSerializer, responses=PropertySerializer)
    @action(detail=True, methods=["post"])
    def moderate(self, request, pk=None):
        me = self._require_auth()
        if not has_role(me, ADMIN):
            raise PermissionDenied("Недостаточно прав для выполнения действия.")
        prop = self._get_property(pk)
        serializer = ModerateSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        approve = serializer.validated_data["decision"] == "approve"
        reason = serializer.validated_data.get("reason") or "не соответствует правилам"
        prop.status = Property.Status.ACTIVE if approve else Property.Status.REJECTED
        prop.save(update_fields=["status", "updated_at"])
        audit(me, "property.approved" if approve else "property.rejected", prop.title)
        for member in prop.agency.members.filter(role=AGENCY, is_active=True):
            if approve:
                notify(member, "Объявление опубликовано", prop.title, "success", "/agency")
            else:
                notify(member, "Объявление отклонено", f"{prop.title}: {reason}", "warning", "/agency")
        return self._out(prop)

    @extend_schema(request=BedStateSerializer, responses=PropertySerializer)
    @action(detail=True, methods=["patch"], url_path=r"beds/(?P<bed_id>[0-9a-fA-F-]+)")
    def bed(self, request, pk=None, bed_id=None):
        """Ручная блокировка/освобождение места (занято вне платформы)."""
        me = self._require_auth()
        prop = self._get_property(pk)
        if not can_manage(me, prop) and not is_staff_role(me):
            raise PermissionDenied("Можно изменять только собственные объекты.")
        bed = Bed.objects.filter(pk=bed_id, room__property=prop).first()
        if bed is None:
            raise NotFound("Место не найдено.")
        serializer = BedStateSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        bed.is_blocked = serializer.validated_data["is_occupied"]
        bed.save(update_fields=["is_blocked"])
        audit(me, "availability.bed_blocked" if bed.is_blocked else "availability.bed_released", prop.title)
        return self._out(self._get_property(prop.pk))


class NeighborhoodListView(generics.ListAPIView):
    permission_classes = [permissions.AllowAny]
    serializer_class = NeighborhoodSerializer
    pagination_class = None
    queryset = Neighborhood.objects.all()
