"""Движок занятости (§4, §5.4, §12).

Занятость НЕ хранится — она вычисляется из подтверждённых резерваций, заселений (scheduled/active)
и ручных блокировок мест. Заявки (pending/under_review) занятостью не считаются.

Дерево ресурсов: объект → комнаты → места. Бронь объекта целиком занимает все места,
бронь комнаты — все места комнаты, бронь места — одно место. Диапазоны дат — включительные.
"""

from collections import defaultdict
from datetime import date

from django.db.models import Count, Q
from django.utils import timezone

from .models import Property

PROPERTY, ROOM, BED = "property", "room", "bed"


def _booking_querysets(exclude_reservation_id=None):
    from apps.bookings.models import Occupancy, Reservation

    reservations = Reservation.objects.filter(status=Reservation.Status.CONFIRMED)
    occupancies = Occupancy.objects.filter(status__in=Occupancy.BLOCKING_STATUSES)
    if exclude_reservation_id:
        reservations = reservations.exclude(pk=exclude_reservation_id)
        occupancies = occupancies.exclude(reservation_id=exclude_reservation_id)
    return reservations, occupancies


def _overlap(date_from: date, date_to: date) -> Q:
    return Q(start_date__lte=date_to, end_date__gte=date_from)


def load_bookings(property_ids, date_from: date, date_to: date) -> dict:
    """{property_id: [(resource_type, room_id, bed_id), ...]} — всё, что занимает ресурсы в периоде."""
    out = defaultdict(list)
    for qs in _booking_querysets():
        rows = qs.filter(_overlap(date_from, date_to), property_id__in=property_ids).values_list(
            "property_id", "resource_type", "room_id", "bed_id"
        )
        for pid, rtype, room_id, bed_id in rows:
            out[pid].append((rtype, room_id, bed_id))
    return out


def load_residents(property_ids) -> dict:
    """Страны текущих жильцов (агрегировано, без персональных данных)."""
    from apps.bookings.models import Occupancy

    today = timezone.localdate()
    rows = (
        Occupancy.objects.filter(status=Occupancy.Status.ACTIVE, property_id__in=property_ids)
        .filter(_overlap(today, today))
        .exclude(user__nationality="")
        .values("property_id", "user__nationality")
        .annotate(count=Count("id"))
    )
    out = defaultdict(list)
    for r in rows:
        out[r["property_id"]].append({"country": r["user__nationality"], "count": r["count"]})
    for items in out.values():
        items.sort(key=lambda x: -x["count"])
    return out


def compute(prop: Property, bookings: list, residents: list) -> Property:
    """Навешивает на объект вычисляемые поля (rooms_data, total_*, available_*, availability, residents)."""
    busy_rooms, busy_beds, whole = set(), set(), False
    for rtype, room_id, bed_id in bookings:
        if rtype == PROPERTY:
            whole = True
        elif rtype == ROOM:
            busy_rooms.add(room_id)
        else:
            busy_beds.add(bed_id)

    rooms = []
    for room in prop.rooms.all():  # prefetch_related("rooms__beds")
        beds = [
            {
                "id": b.id,
                "room_id": room.id,
                "name": b.name,
                "is_occupied": whole or b.is_blocked or room.id in busy_rooms or b.id in busy_beds,
            }
            for b in room.beds.all()
        ]
        free = sum(not b["is_occupied"] for b in beds)
        rooms.append(
            {
                "id": room.id,
                "property_id": prop.id,
                "name": room.name,
                "area_m2": room.area_m2,
                "price": room.price,
                "beds": beds,
                "is_occupied": free == 0,
                "available_beds": free,
            }
        )

    total_beds = sum(len(r["beds"]) for r in rooms)
    available_beds = sum(r["available_beds"] for r in rooms)
    if prop.property_type == Property.Type.SHARED_ROOM:
        available_rooms = sum(r["available_beds"] > 0 for r in rooms)
    else:
        available_rooms = sum(r["available_beds"] == len(r["beds"]) for r in rooms)
    if prop.property_type == Property.Type.APARTMENT and available_beds < total_beds:
        available_rooms = 0

    if prop.status != Property.Status.ACTIVE:
        availability = "inactive"
    elif available_beds == 0 or (prop.property_type == Property.Type.APARTMENT and available_rooms == 0):
        availability = "full"
    elif available_beds / max(total_beds, 1) < 0.5:
        availability = "limited"
    else:
        availability = "available"

    prop.rooms_data = rooms
    prop.total_rooms = len(rooms)
    prop.total_beds = total_beds
    prop.available_rooms = available_rooms
    prop.available_beds = available_beds
    prop.availability = availability
    prop.residents_by_country = residents
    return prop


def compute_many(props, date_from: date | None = None, date_to: date | None = None) -> list[Property]:
    props = list(props)
    date_from = date_from or timezone.localdate()
    date_to = date_to or date_from
    ids = [p.id for p in props]
    bookings = load_bookings(ids, date_from, date_to)
    residents = load_residents(ids)
    return [compute(p, bookings.get(p.id, []), residents.get(p.id, [])) for p in props]


def compute_one(prop, date_from=None, date_to=None) -> Property:
    return compute_many([prop], date_from, date_to)[0]


def has_conflict(
    prop: Property, resource_type: str, room, bed, date_from: date, date_to: date, exclude_reservation_id=None
) -> bool:
    """§5.4 — занят ли ресурс (или его родитель/потомок) в периоде [date_from, date_to]."""
    from .models import Bed

    beds = Bed.objects.filter(room__property=prop)
    if resource_type == ROOM:
        beds = beds.filter(room=room)
    elif resource_type == BED:
        beds = beds.filter(pk=bed.pk)
    if beds.filter(is_blocked=True).exists():
        return True

    if resource_type == PROPERTY:
        tree = Q()
    elif resource_type == ROOM:
        tree = Q(resource_type=PROPERTY) | Q(room_id=room.pk)
    else:
        tree = Q(resource_type=PROPERTY) | Q(resource_type=ROOM, room_id=bed.room_id) | Q(bed_id=bed.pk)

    return any(
        qs.filter(tree, _overlap(date_from, date_to), property=prop).exists()
        for qs in _booking_querysets(exclude_reservation_id)
    )
