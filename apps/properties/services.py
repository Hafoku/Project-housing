from django.db import transaction
from django.db.models import ProtectedError

from apps.common.exceptions import BadRequest

from .availability import BED, PROPERTY, ROOM
from .models import Bed, Property, Room


@transaction.atomic
def save_rooms(prop: Property, rooms_payload: list[dict]) -> None:
    """Синхронизирует комнаты/места с payload: id есть — обновляем, нет — создаём, пропавшие — удаляем."""
    existing_rooms = {r.id: r for r in prop.rooms.prefetch_related("beds")}
    keep_rooms = set()
    for r_pos, r in enumerate(rooms_payload):
        room = existing_rooms.get(r.get("id"))
        if room is None:
            room = Room(property=prop)
        room.name, room.area_m2, room.price, room.position = r["name"], r.get("area_m2"), r.get("price"), r_pos
        room.save()
        keep_rooms.add(room.id)

        beds_payload = r.get("beds") or [{"name": "A"}]
        existing_beds = {b.id: b for b in room.beds.all()} if room.id in existing_rooms else {}
        keep_beds = set()
        for b_pos, b in enumerate(beds_payload):
            bed = existing_beds.get(b.get("id")) or Bed(room=room)
            bed.name, bed.position = b["name"], b_pos
            bed.save()
            keep_beds.add(bed.id)
        try:
            room.beds.exclude(id__in=keep_beds).delete()
        except ProtectedError as exc:
            raise BadRequest(
                f"Нельзя удалить место в комнате {room.name}: по нему есть заявки или бронирования."
            ) from exc
    try:
        prop.rooms.exclude(id__in=keep_rooms).delete()
    except ProtectedError as exc:
        raise BadRequest("Нельзя удалить комнату, по которой есть заявки или бронирования.") from exc


def create_default_rooms(prop: Property) -> None:
    save_rooms(prop, [{"name": "K1", "beds": [{"name": "A"}]}])


def resolve_resource(prop: Property, resource_type: str, resource_id):
    """(room, bed) для ресурса объекта или None, если ресурс не принадлежит объекту."""
    if resource_type == PROPERTY:
        return (None, None) if str(resource_id) == str(prop.pk) else None
    try:
        if resource_type == ROOM:
            return Room.objects.get(pk=resource_id, property=prop), None
        if resource_type == BED:
            bed = Bed.objects.select_related("room").get(pk=resource_id, room__property=prop)
            return bed.room, bed
    except Room.DoesNotExist, Bed.DoesNotExist, ValueError, TypeError:
        return None
    return None


def resource_label(resource_type: str, room, bed) -> str:
    if resource_type == PROPERTY:
        return "Вся квартира"
    if resource_type == ROOM:
        return f"Комната {room.name}"
    return f"Комната {room.name}, место {bed.name}"


def can_manage(user, prop: Property) -> bool:
    if not user or not user.is_authenticated:
        return False
    return user.role == "admin" or (user.role == "agency" and user.agency_id == prop.agency_id)
