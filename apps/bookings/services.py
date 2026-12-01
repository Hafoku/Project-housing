"""Правила бронирования (§5). Повторяют исполняемую спецификацию фронта (mock-backend.interceptor.ts)."""

from django.contrib.auth import get_user_model
from django.db import transaction
from django.utils import timezone
from rest_framework.exceptions import NotFound, PermissionDenied, ValidationError

from apps.chat.models import Chat
from apps.chat.services import create_request_chat, join_as_operator
from apps.common.exceptions import BadRequest, Conflict
from apps.common.permissions import OPERATOR, is_staff_role
from apps.common.services import audit
from apps.common.validators import PHONE_ERROR, is_valid_phone
from apps.notifications.services import notify, notify_role
from apps.properties.availability import has_conflict
from apps.properties.models import Property
from apps.properties.services import resolve_resource, resource_label

from .models import Occupancy, RentalRequest, Reservation, ViewingRequest, ViewingSlot

User = get_user_model()


def _property(pk) -> Property:
    prop = Property.objects.filter(pk=pk).first()
    if prop is None:
        raise NotFound("Объект не найден.")
    return prop


def _lock(prop: Property) -> Property:
    """Блокировка строки объекта: все проверки пересечений по его дереву ресурсов сериализуются."""
    return Property.objects.select_for_update().get(pk=prop.pk)


def _check_owner_can_only_cancel(me, obj, status, cancel_value) -> None:
    if is_staff_role(me):
        return
    if obj.user_id != me.pk:
        raise PermissionDenied("Нет доступа к заявке.")
    if status != cancel_value:
        raise PermissionDenied("Студент может только отменить заявку.")


# ---------------------------------------------------------------- просмотры


@transaction.atomic
def create_viewing(me, *, property_id, slot_id=None, phone="", comment=""):
    prop = _property(property_id)
    if prop.status != Property.Status.ACTIVE:
        raise BadRequest("Объект недоступен для просмотра.")
    if phone and not is_valid_phone(phone):
        raise ValidationError({"phone": [PHONE_ERROR]})
    slot = (
        ViewingSlot.objects.select_for_update()
        .filter(pk=slot_id, property=prop, date__gte=timezone.localdate())
        .first()
        if slot_id
        else None
    )
    if slot is None:
        raise ValidationError({"slot_id": ["Выберите доступное время."]})
    if slot.viewings.filter(status__in=ViewingRequest.SLOT_TAKING_STATUSES).count() >= slot.capacity:
        raise Conflict("Это время уже занято. Выберите другой слот.")
    if ViewingRequest.objects.filter(user=me, property=prop, status__in=ViewingRequest.OPEN_STATUSES).exists():
        raise Conflict("У вас уже есть активная запись на просмотр этого объекта.")
    v = ViewingRequest.objects.create(
        user=me,
        property=prop,
        slot=slot,
        preferred_date=slot.date,
        preferred_time=slot.start_time,
        phone=phone or me.phone,
        comment=comment or "",
    )
    notify_role(
        OPERATOR,
        "Новая запись на просмотр",
        f"{prop.title} · {v.preferred_date} {v.preferred_time:%H:%M}",
        "info",
        "/operator",
    )
    audit(me, "viewing.created", prop.title)
    return v


VIEWING_TITLES = {
    "confirmed": "Просмотр подтверждён",
    "rejected": "Просмотр отклонён",
    "completed": "Просмотр завершён",
    "cancelled": "Просмотр отменён",
    "pending": "Просмотр ожидает подтверждения",
}


@transaction.atomic
def update_viewing(me, v: ViewingRequest, status: str) -> ViewingRequest:
    _check_owner_can_only_cancel(me, v, status, ViewingRequest.Status.CANCELLED)
    if v.status in ViewingRequest.CLOSED_STATUSES:
        raise BadRequest("Заявка уже закрыта.")
    v.status = status
    staff = is_staff_role(me)
    if staff:
        v.operator = me
    v.save(update_fields=["status", "operator"])
    if staff:
        notify(
            v.user,
            VIEWING_TITLES[status],
            f"{v.property.title} · {v.preferred_date} {v.preferred_time:%H:%M}",
            "success" if status == "confirmed" else "info",
            "/bookings",
        )
    audit(me, f"viewing.{status}", v.property.title)
    return v


# ---------------------------------------------------------------- аренда


@transaction.atomic
def create_rental(me, *, property_id, resource_type=None, resource_id=None, start_date=None, end_date=None, message=""):
    prop = _property(property_id)
    if prop.status != Property.Status.ACTIVE:
        raise BadRequest("Объект недоступен для аренды.")
    errors = {}
    if not start_date:
        errors["start_date"] = ["Укажите дату начала."]
    elif start_date < timezone.localdate():
        errors["start_date"] = ["Дата начала не может быть в прошлом."]
    if not end_date:
        errors["end_date"] = ["Укажите дату окончания."]
    elif start_date and end_date <= start_date:
        errors["end_date"] = ["Дата окончания должна быть позже даты начала."]
    if resource_type != prop.resource_type:
        errors["resource_type"] = ["Этот тип аренды недоступен для объекта."]
    resolved = resolve_resource(prop, resource_type, resource_id) if resource_type == prop.resource_type else None
    if resolved is None:
        errors["resource_id"] = ["Выберите комнату или место."]
    if errors:
        raise ValidationError(errors)
    room, bed = resolved

    prop = _lock(prop)
    if has_conflict(prop, resource_type, room, bed, start_date, end_date):
        raise Conflict("Выбранный ресурс занят на указанный период.")
    if RentalRequest.objects.filter(
        user=me, property=prop, resource_type=resource_type, room=room, bed=bed, status__in=RentalRequest.OPEN_STATUSES
    ).exists():
        raise Conflict("У вас уже есть активная заявка на этот ресурс.")

    label = resource_label(resource_type, room, bed)
    r = RentalRequest.objects.create(
        user=me,
        property=prop,
        resource_type=resource_type,
        room=room,
        bed=bed,
        resource_label=label,
        start_date=start_date,
        end_date=end_date,
        message=message or "",
    )
    # Чат, привязанный к заявке (§7).
    r.chat = create_request_chat(
        user=me,
        prop=prop,
        related_type=Chat.Related.RENTAL,
        related_id=r.pk,
        label=f"Заявка на аренду · {label}",
        first_message=message or "",
    )
    r.save(update_fields=["chat"])
    notify_role(OPERATOR, "Новая заявка на аренду", f"{prop.title} · {label}", "info", "/operator")
    audit(me, "rental.created", f"{prop.title} · {label}")
    return r


RENTAL_TITLES = {
    "approved": "Аренда одобрена",
    "rejected": "Заявка отклонена",
    "under_review": "Заявка на рассмотрении",
    "cancelled": "Заявка отменена",
    "pending": "Заявка ожидает рассмотрения",
}


@transaction.atomic
def update_rental(me, r: RentalRequest, status: str) -> RentalRequest:
    _check_owner_can_only_cancel(me, r, status, RentalRequest.Status.CANCELLED)
    if r.status not in RentalRequest.OPEN_STATUSES:
        raise BadRequest("Заявка уже закрыта.")
    prop = r.property
    if status == RentalRequest.Status.APPROVED:
        # §5.4 — повторная проверка прямо перед подтверждением, под блокировкой.
        prop = _lock(prop)
        if has_conflict(prop, r.resource_type, r.room, r.bed, r.start_date, r.end_date):
            raise Conflict("Невозможно подтвердить: ресурс уже забронирован на пересекающиеся даты.")
        Reservation.objects.create(
            rental_request=r,
            user=r.user,
            property=prop,
            resource_type=r.resource_type,
            room=r.room,
            bed=r.bed,
            resource_label=r.resource_label,
            start_date=r.start_date,
            end_date=r.end_date,
            status=Reservation.Status.CONFIRMED,
        )
        # Остальные открытые заявки, которые теперь конфликтуют, — автоматически отклоняются.
        others = (
            RentalRequest.objects.select_related("user", "room", "bed")
            .filter(property=prop, status__in=RentalRequest.OPEN_STATUSES)
            .exclude(pk=r.pk)
        )
        for o in others:
            if has_conflict(prop, o.resource_type, o.room, o.bed, o.start_date, o.end_date):
                o.status = RentalRequest.Status.REJECTED
                o.save(update_fields=["status"])
                notify(
                    o.user,
                    "Заявка отклонена",
                    f"{prop.title} · {o.resource_label}: ресурс уже забронирован.",
                    "warning",
                    "/bookings",
                )

    r.status = status
    staff = is_staff_role(me)
    if staff:
        r.operator = me
        if r.chat_id:
            join_as_operator(r.chat, me)
    r.save(update_fields=["status", "operator"])
    if staff:
        notify(
            r.user,
            RENTAL_TITLES[status],
            f"{prop.title} · {r.resource_label}",
            "success" if status == "approved" else "info",
            "/bookings",
        )
    audit(me, f"rental.{status}", f"{prop.title} · {r.resource_label}")
    return r


# ---------------------------------------------------------------- резервации


@transaction.atomic
def create_reservation(me, *, user_id, property_id, resource_type, resource_id, start_date, end_date):
    user = User.objects.filter(pk=user_id).first()
    if user is None:
        raise ValidationError({"user_id": ["Пользователь не найден."]})
    prop = _property(property_id)
    resolved = resolve_resource(prop, resource_type, resource_id)
    if resolved is None:
        raise BadRequest("Некорректный ресурс.")
    room, bed = resolved
    prop = _lock(prop)
    if has_conflict(prop, resource_type, room, bed, start_date, end_date):
        raise Conflict("Ресурс уже забронирован на эти даты.")
    res = Reservation.objects.create(
        user=user,
        property=prop,
        resource_type=resource_type,
        room=room,
        bed=bed,
        resource_label=resource_label(resource_type, room, bed),
        start_date=start_date,
        end_date=end_date,
        status=Reservation.Status.CONFIRMED,
    )
    audit(me, "reservation.created", prop.title)
    return res


@transaction.atomic
def update_reservation(me, r: Reservation, status: str) -> Reservation:
    if not is_staff_role(me) and (r.user_id != me.pk or status != Reservation.Status.CANCELLED):
        raise PermissionDenied("Недостаточно прав.")
    if status == Reservation.Status.CONFIRMED and r.status != Reservation.Status.CONFIRMED:
        prop = _lock(r.property)
        if has_conflict(prop, r.resource_type, r.room, r.bed, r.start_date, r.end_date, exclude_reservation_id=r.pk):
            raise Conflict("Ресурс уже забронирован на эти даты.")
    r.status = status
    r.save(update_fields=["status"])
    if status == Reservation.Status.CANCELLED:
        # Ресурс освобождается автоматически (§5.4).
        r.occupancies.exclude(status=Occupancy.Status.COMPLETED).update(status=Occupancy.Status.CANCELLED)
        notify(r.user, "Резервация отменена", f"{r.property.title} · {r.resource_label}", "warning", "/bookings")
    audit(me, f"reservation.{status}", r.resource_label)
    return r


# ---------------------------------------------------------------- заселения


@transaction.atomic
def create_occupancy(me, reservation_id) -> Occupancy:
    res = Reservation.objects.select_for_update().select_related("property").filter(pk=reservation_id).first()
    if res is None:
        raise NotFound("Резервация не найдена.")
    if res.status != Reservation.Status.CONFIRMED:
        raise BadRequest("Заселение возможно только по подтверждённой резервации.")
    if res.occupancies.exclude(status=Occupancy.Status.CANCELLED).exists():
        raise Conflict("Заселение уже зарегистрировано.")
    today = timezone.localdate()
    o = Occupancy.objects.create(
        reservation=res,
        user_id=res.user_id,
        property=res.property,
        resource_type=res.resource_type,
        room_id=res.room_id,
        bed_id=res.bed_id,
        resource_label=res.resource_label,
        start_date=res.start_date,
        end_date=res.end_date,
        status=Occupancy.Status.ACTIVE if res.start_date <= today else Occupancy.Status.SCHEDULED,
    )
    notify(o.user, "Заселение зарегистрировано", f"{res.property.title} · с {o.start_date}", "success", "/bookings")
    audit(me, "occupancy.created", o.resource_label)
    return o


def update_occupancy(me, o: Occupancy, status: str) -> Occupancy:
    o.status = status
    today = timezone.localdate()
    if status == Occupancy.Status.COMPLETED and o.end_date > today:
        o.end_date = today
    o.save(update_fields=["status", "end_date"])
    audit(me, f"occupancy.{status}", o.resource_label)
    return o


def refresh_occupancy_statuses() -> tuple[int, int]:
    """scheduled → active в день заезда; active → completed после выезда."""
    today = timezone.localdate()
    started = Occupancy.objects.filter(status=Occupancy.Status.SCHEDULED, start_date__lte=today).update(
        status=Occupancy.Status.ACTIVE
    )
    finished = Occupancy.objects.filter(status=Occupancy.Status.ACTIVE, end_date__lt=today).update(
        status=Occupancy.Status.COMPLETED
    )
    return started, finished
