from datetime import time

import pytest

from apps.bookings.models import Occupancy, RentalRequest, Reservation, ViewingSlot
from apps.bookings.services import refresh_occupancy_statuses
from apps.chat.models import Chat
from apps.notifications.models import Notification

from .conftest import Client, days, make_property, make_user

pytestmark = pytest.mark.django_db


def slot(prop, day=3, capacity=1, hour=10):
    return ViewingSlot.objects.create(
        property=prop, date=days(day), start_time=time(hour), end_time=time(hour, 30), capacity=capacity
    )


# ---------------------------------------------------------------- просмотры


def test_viewing_flow(student, operator):
    prop = make_property()
    s = slot(prop)
    c = Client(student)
    r = c.post(
        "/api/v1/viewings/",
        {"propertyId": str(prop.id), "slotId": str(s.id), "phone": "+39 345 000 1111", "comment": "Привет"},
    )
    assert r.status_code == 201, r.content
    v = r.json()
    assert (v["status"], v["preferredTime"], v["preferredDate"]) == ("pending", "10:00", str(days(3)))
    assert v["property"]["image"] == "https://img/1.jpg" and v["user"]["id"] == str(student.id)
    assert Notification.objects.filter(user=operator, title="Новая запись на просмотр").exists()

    # слот занят, повтор — 409
    assert (
        Client(make_user()).post("/api/v1/viewings/", {"propertyId": str(prop.id), "slotId": str(s.id)}).status_code
        == 409
    )
    s2 = slot(prop, hour=11)
    r = c.post("/api/v1/viewings/", {"propertyId": str(prop.id), "slotId": str(s2.id)})
    assert r.status_code == 409 and "активная запись" in r.json()["detail"]

    url = f"/api/v1/viewings/{v['id']}/"
    assert c.patch(url, {"status": "confirmed"}).json()["detail"] == "Студент может только отменить заявку."
    assert Client(make_user()).patch(url, {"status": "cancelled"}).status_code == 403
    r = Client(operator).patch(url, {"status": "confirmed"})
    assert r.json()["status"] == "confirmed" and r.json()["operatorId"] == str(operator.id)
    assert Notification.objects.filter(user=student, title="Просмотр подтверждён").exists()

    assert c.patch(url, {"status": "cancelled"}).json()["status"] == "cancelled"
    assert c.patch(url, {"status": "cancelled"}).json() == {"detail": "Заявка уже закрыта."}
    # отмена освободила слот
    assert Client(operator).get(f"/api/v1/viewing-slots/?property={prop.id}").json()[0]["isAvailable"] is True


def test_viewing_validation(student):
    prop = make_property()
    r = Client(student).post("/api/v1/viewings/", {"propertyId": str(prop.id)})
    assert r.status_code == 400 and r.json() == {"slotId": ["Выберите доступное время."]}
    hidden = make_property(status="archived")
    r = Client(student).post("/api/v1/viewings/", {"propertyId": str(hidden.id), "slotId": str(slot(hidden).id)})
    assert r.json() == {"detail": "Объект недоступен для просмотра."}


def test_slots_management(operator, student):
    prop = make_property()
    url = "/api/v1/viewing-slots/"
    body = {"propertyId": str(prop.id), "date": str(days(5)), "startTime": "10:00", "endTime": "10:30", "capacity": 2}
    assert Client(student).post(url, body).status_code == 403
    c = Client(operator)
    r = c.post(url, body)
    assert r.status_code == 201 and r.json()["startTime"] == "10:00" and r.json()["booked"] == 0
    assert c.post(url, {**body, "startTime": "10:15", "endTime": "11:00"}).status_code == 409
    assert c.post(url, {**body, "startTime": "11:00", "endTime": "10:00"}).json() == {
        "endTime": ["Время окончания должно быть позже начала."]
    }
    assert c.post(url, {**body, "date": str(days(-1))}).json() == {"date": ["Дата в прошлом."]}
    assert len(c.get(f"{url}?property={prop.id}&date={days(5)}").json()) == 1

    slot_id = r.json()["id"]
    Client(student).post("/api/v1/viewings/", {"propertyId": str(prop.id), "slotId": slot_id})
    assert c.delete(f"{url}{slot_id}/").status_code == 409
    assert c.delete(f"{url}{slot(prop, day=6).id}/").status_code == 204


# ---------------------------------------------------------------- аренда


def rent(user, prop, rtype, rid, start=10, end=200, message="Хочу снять"):
    return Client(user).post(
        "/api/v1/rentals/",
        {
            "propertyId": str(prop.id),
            "resourceType": rtype,
            "resourceId": str(rid),
            "startDate": str(days(start)),
            "endDate": str(days(end)),
            "message": message,
        },
    )


def test_rental_create_with_chat(student, operator):
    prop = make_property(rooms=2)
    room = prop.rooms.first()
    r = rent(student, prop, "room", room.id)
    assert r.status_code == 201, r.content
    body = r.json()
    assert body["resourceLabel"] == "Комната K1" and body["roomId"] == str(room.id) and body["bedId"] is None
    chat = Chat.objects.get(pk=body["chatId"])
    assert chat.related_type == "rental" and chat.messages.get().text == "Хочу снять"
    assert Notification.objects.filter(user=operator, title="Новая заявка на аренду").exists()
    assert (
        rent(student, prop, "room", room.id, start=20).json()["detail"]
        == "У вас уже есть активная заявка на этот ресурс."
    )


def test_rental_validation_messages(student):
    prop = make_property(rooms=1)
    r = Client(student).post(
        "/api/v1/rentals/", {"propertyId": str(prop.id), "resourceType": "bed", "resourceId": str(prop.id)}
    )
    assert r.status_code == 400
    assert r.json() == {
        "startDate": ["Укажите дату начала."],
        "endDate": ["Укажите дату окончания."],
        "resourceType": ["Этот тип аренды недоступен для объекта."],
        "resourceId": ["Выберите комнату или место."],
    }
    errors = rent(student, prop, "room", prop.rooms.get().id, start=-1, end=-2).json()
    assert errors == {
        "startDate": ["Дата начала не может быть в прошлом."],
        "endDate": ["Дата окончания должна быть позже даты начала."],
    }
    other_room = make_property().rooms.first()
    assert rent(student, prop, "room", other_room.id).json() == {"resourceId": ["Выберите комнату или место."]}


def test_rental_conflicts_with_occupancy_inclusive_dates(student):
    prop = make_property(rooms=1)
    room = prop.rooms.get()
    Occupancy.objects.create(
        user=make_user(),
        property=prop,
        resource_type="room",
        room=room,
        resource_label="K1",
        start_date=days(-30),
        end_date=days(10),
        status="active",
    )
    r = rent(
        student, prop, "room", room.id, start=10, end=100
    )  # день выезда = день заезда → пересечение (включительно)
    assert r.status_code == 409 and r.json()["detail"] == "Выбранный ресурс занят на указанный период."
    assert rent(student, prop, "room", room.id, start=11, end=100).status_code == 201


def test_approve_creates_reservation_and_rejects_competitors(student, operator):
    prop = make_property(rooms=2)
    k1, k2 = prop.rooms.all()
    mine = rent(student, prop, "room", k1.id, 10, 100).json()
    rival = rent(make_user(), prop, "room", k1.id, 50, 150).json()
    later = rent(make_user(), prop, "room", k1.id, 101, 150).json()
    other_room = rent(make_user(), prop, "room", k2.id, 10, 100).json()

    c = Client(operator)
    assert c.patch(f"/api/v1/rentals/{mine['id']}/", {"status": "under_review"}).json()["status"] == "under_review"
    r = c.patch(f"/api/v1/rentals/{mine['id']}/", {"status": "approved"})
    assert r.status_code == 200 and r.json()["operatorId"] == str(operator.id)

    res = Reservation.objects.get(rental_request_id=mine["id"])
    assert (res.status, res.room_id, res.start_date) == ("confirmed", k1.id, days(10))
    statuses = dict(RentalRequest.objects.values_list("id", "status"))
    assert statuses[__import__("uuid").UUID(rival["id"])] == "rejected"
    assert statuses[__import__("uuid").UUID(later["id"])] == "pending"
    assert statuses[__import__("uuid").UUID(other_room["id"])] == "pending"
    assert Notification.objects.filter(title="Заявка отклонена", body__contains="уже забронирован").count() == 1
    assert Chat.objects.get(pk=mine["chatId"]).operator == operator  # оператор подключился к чату заявки

    # и сама заявка теперь закрыта
    assert c.patch(f"/api/v1/rentals/{mine['id']}/", {"status": "rejected"}).json() == {"detail": "Заявка уже закрыта."}


def test_approve_rechecks_conflict(student, operator):
    prop = make_property(rooms=1)
    room = prop.rooms.get()
    req = rent(student, prop, "room", room.id).json()
    Reservation.objects.create(
        user=make_user(),
        property=prop,
        resource_type="property",
        resource_label="Вся",
        start_date=days(150),
        end_date=days(400),
    )
    r = Client(operator).patch(f"/api/v1/rentals/{req['id']}/", {"status": "approved"})
    assert r.status_code == 409 and r.json()["detail"].startswith("Невозможно подтвердить")


def test_bed_level_tree_conflicts(operator):
    prop = make_property(ptype="shared_room", rooms=1, beds=2)
    room = prop.rooms.get()
    a, b = room.beds.all()
    s1, s2 = make_user(), make_user()
    ra = rent(s1, prop, "bed", a.id).json()
    Client(operator).patch(f"/api/v1/rentals/{ra['id']}/", {"status": "approved"})
    assert rent(s2, prop, "bed", b.id).status_code == 201  # соседнее место свободно
    assert rent(make_user(), prop, "bed", a.id).status_code == 409
    p = Client().get(f"/api/v1/properties/{prop.id}/").json()
    assert p["availableBeds"] == 2  # резервация на будущее; сегодня оба свободны
    p = Client().get(f"/api/v1/properties/{prop.id}/availability/?from={days(20)}&to={days(30)}").json()
    assert p["availableBeds"] == 1


def test_student_only_cancels_own_rental(student, operator):
    prop = make_property()
    req = rent(student, prop, "room", prop.rooms.first().id).json()
    url = f"/api/v1/rentals/{req['id']}/"
    assert Client(student).patch(url, {"status": "approved"}).status_code == 403
    assert Client(make_user()).patch(url, {"status": "cancelled"}).status_code == 403
    assert Client(student).patch(url, {"status": "cancelled"}).json()["status"] == "cancelled"
    assert Client(student).patch(url, {"status": "nonsense"}).status_code == 400


def test_lists_are_scoped(student, operator):
    prop = make_property()
    rent(student, prop, "room", prop.rooms.first().id)
    rent(make_user(), prop, "room", prop.rooms.last().id)
    assert len(Client(student).get("/api/v1/rentals/").json()) == 1
    assert len(Client(operator).get("/api/v1/rentals/").json()) == 2


# ---------------------------------------------------------------- резервации и заселения


def test_reservation_and_occupancy_lifecycle(student, operator):
    prop = make_property(rooms=1)
    room = prop.rooms.get()
    c = Client(operator)
    body = {
        "userId": str(student.id),
        "propertyId": str(prop.id),
        "resourceType": "room",
        "resourceId": str(room.id),
        "startDate": str(days(-1)),
        "endDate": str(days(90)),
    }
    assert Client(student).post("/api/v1/reservations/", body).status_code == 403
    res = c.post("/api/v1/reservations/", body).json()
    assert res["status"] == "confirmed" and res["resourceId"] == str(room.id)
    assert c.post("/api/v1/reservations/", body).status_code == 409

    occ = c.post("/api/v1/occupancies/", {"reservationId": res["id"]})
    assert occ.status_code == 201 and occ.json()["status"] == "active"
    assert c.post("/api/v1/occupancies/", {"reservationId": res["id"]}).status_code == 409
    assert Client(student).get("/api/v1/occupancies/").json()[0]["id"] == occ.json()["id"]
    assert Client().get(f"/api/v1/properties/{prop.id}/").json()["availableBeds"] == 0

    # студент отменяет резервацию → заселение отменяется, ресурс освобождается
    r = Client(student).patch(f"/api/v1/reservations/{res['id']}/", {"status": "cancelled"})
    assert r.json()["status"] == "cancelled"
    assert Occupancy.objects.get().status == "cancelled"
    assert Client().get(f"/api/v1/properties/{prop.id}/").json()["availableBeds"] == 1
    assert Client(student).patch(f"/api/v1/reservations/{res['id']}/", {"status": "confirmed"}).status_code == 403

    # повторное подтверждение — с проверкой конфликтов (себя не считает)
    assert c.patch(f"/api/v1/reservations/{res['id']}/", {"status": "confirmed"}).json()["status"] == "confirmed"
    r = c.post("/api/v1/occupancies/", {"reservationId": res["id"]}).json()
    r = c.patch(f"/api/v1/occupancies/{r['id']}/", {"status": "completed"}).json()
    assert r["status"] == "completed" and r["endDate"] == str(days(0))
    assert Client(student).patch(f"/api/v1/occupancies/{r['id']}/", {"status": "active"}).status_code == 403


def test_occupancy_requires_confirmed_reservation(operator, student):
    prop = make_property()
    res = Reservation.objects.create(
        user=student,
        property=prop,
        resource_type="property",
        resource_label="x",
        start_date=days(1),
        end_date=days(5),
        status="cancelled",
    )
    r = Client(operator).post("/api/v1/occupancies/", {"reservationId": str(res.id)})
    assert r.json() == {"detail": "Заселение возможно только по подтверждённой резервации."}


def test_refresh_occupancy_statuses(student):
    prop = make_property()
    starts = Occupancy.objects.create(
        user=student,
        property=prop,
        resource_type="property",
        resource_label="x",
        start_date=days(0),
        end_date=days(10),
        status="scheduled",
    )
    ends = Occupancy.objects.create(
        user=student,
        property=prop,
        resource_type="property",
        resource_label="x",
        start_date=days(-10),
        end_date=days(-1),
        status="active",
    )
    assert refresh_occupancy_statuses() == (1, 1)
    starts.refresh_from_db()
    ends.refresh_from_db()
    assert (starts.status, ends.status) == ("active", "completed")
