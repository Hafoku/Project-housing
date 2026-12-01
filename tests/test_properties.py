import pytest

from apps.bookings.models import Occupancy, RentalRequest
from apps.notifications.models import Notification
from apps.properties.models import Property

from .conftest import Client, days, make_agency, make_property, make_user

pytestmark = pytest.mark.django_db
URL = "/api/v1/properties/"


def occupy(prop, user, room=None, bed=None, rtype="room", start=-10, end=100, status="active"):
    return Occupancy.objects.create(
        user=user,
        property=prop,
        resource_type=rtype,
        room=room,
        bed=bed,
        resource_label="x",
        start_date=days(start),
        end_date=days(end),
        status=status,
    )


def test_public_list_shape_and_pagination():
    for i in range(3):
        make_property(title=f"P{i}")
    make_property(status="pending_moderation")
    body = Client().get(URL + "?page_size=2").json()
    assert body["count"] == 3 and len(body["results"]) == 2 and body["next"]
    p = body["results"][0]
    for key in (
        "availableBeds",
        "totalRooms",
        "residentsByCountry",
        "showAgencyContacts",
        "minStayMonths",
        "agency",
        "rooms",
    ):
        assert key in p
    assert isinstance(p["price"], (int, float))
    assert set(p["rooms"][0]) == {"id", "propertyId", "name", "areaM2", "price", "beds", "isOccupied", "availableBeds"}
    assert set(p["agency"]) == {"id", "name", "mode", "phone", "email", "website", "officeAddress"}


def test_availability_is_computed_from_occupancies(student):
    prop = make_property(rooms=4)
    rooms = list(prop.rooms.all())
    for r in rooms[:3]:
        occupy(prop, student, room=r)
    occupy(prop, student, room=rooms[3], start=200, end=300)  # в будущем — сейчас не мешает
    occupy(prop, student, room=rooms[3], start=-100, end=-50, status="completed")
    p = Client().get(f"{URL}{prop.id}/").json()
    assert (p["totalBeds"], p["availableBeds"], p["availableRooms"], p["availability"]) == (4, 1, 1, "limited")
    assert p["residentsByCountry"] == [{"country": "KZ", "count": 3}]
    r = Client().get(f"{URL}{prop.id}/availability/?from={days(250)}&to={days(260)}").json()
    assert r["availableBeds"] == 3 and r["from"] == str(days(250))


def test_apartment_partially_occupied_has_no_free_rooms(student):
    prop = make_property(ptype="apartment", rooms=2)
    bed = prop.rooms.first().beds.first()
    bed.is_blocked = True
    bed.save()
    p = Client().get(f"{URL}{prop.id}/").json()
    assert p["availableRooms"] == 0 and p["availability"] == "full"


def test_shared_room_counts_beds(student):
    prop = make_property(ptype="shared_room", rooms=1, beds=2)
    room = prop.rooms.get()
    occupy(prop, student, room=room, bed=room.beds.first(), rtype="bed")
    p = Client().get(f"{URL}{prop.id}/").json()
    assert (p["availableBeds"], p["availableRooms"]) == (1, 1)
    assert [b["isOccupied"] for b in p["rooms"][0]["beds"]] == [True, False]


def test_filters_and_ordering(student):
    full = make_property(title="Full", price=300, rooms=1)
    occupy(full, student, room=full.rooms.get())
    make_property(title="Cheap", price=350, rooms=3, furnished=True, neighborhood="Gazzi")
    make_property(title="Pricey", price=900, rooms=2)

    def titles(q):
        return [p["title"] for p in Client().get(f"{URL}?{q}").json()["results"]]

    assert titles("has_free_beds=true&ordering=price") == ["Cheap", "Pricey"]
    assert titles("ordering=-price") == ["Pricey", "Cheap", "Full"]
    assert titles("ordering=-available_beds")[0] == "Cheap"
    assert titles("price_max=400&ordering=price") == ["Full", "Cheap"]
    assert titles("neighborhood=Gazzi") == ["Cheap"]
    assert titles("furnished=true") == ["Cheap"]
    assert titles("rooms_min=3") == ["Cheap"]
    assert titles("search=price") == ["Pricey"]
    assert "Full" not in titles(f"available_from={days(1)}&available_to={days(30)}")
    assert "Full" in titles(f"available_from={days(200)}&available_to={days(230)}")
    assert Client().get(f"{URL}?price_min=abc").status_code == 400


def test_map_includes_public_inactive():
    make_property(title="A")
    make_property(title="Archived", status="archived")
    make_property(title="Hidden", status="pending_moderation")
    items = Client().get(URL + "map/").json()
    assert {i["title"] for i in items} == {"A", "Archived"}
    assert {i["availability"] for i in items} == {"available", "inactive"}
    assert set(items[0]) >= {"image", "availableBeds", "totalBeds", "propertyType"}


def test_detail_visibility(agency_user, operator):
    prop = make_property(agency=agency_user.agency, status="pending_moderation")
    assert Client().get(f"{URL}{prop.id}/").status_code == 404
    assert Client(make_user()).get(f"{URL}{prop.id}/").status_code == 404
    assert Client(agency_user).get(f"{URL}{prop.id}/").status_code == 200
    assert Client(operator).get(f"{URL}{prop.id}/").status_code == 200
    assert Client().get(f"{URL}not-a-uuid/").status_code == 404


def test_mine_and_status_listing(agency_user, operator, student):
    make_property(agency=agency_user.agency, status="draft")
    make_property(status="pending_moderation")
    assert Client(agency_user).get(URL + "?mine=true").json()["count"] == 1
    assert Client(student).get(URL + "?mine=true").status_code == 403
    assert Client().get(URL + "?mine=true").status_code == 401
    assert Client(operator).get(URL + "?status=pending_moderation").json()["count"] == 1
    assert Client(student).get(URL + "?status=pending_moderation").status_code == 403


PAYLOAD = {
    "title": "Новая квартира",
    "description": "",
    "address": "Via Roma 1",
    "neighborhood": "Centro",
    "latitude": 38.19,
    "longitude": 15.55,
    "price": 600,
    "deposit": 1200,
    "propertyType": "room",
    "areaM2": 70,
    "floor": 2,
    "totalFloors": 5,
    "furnished": True,
    "utilitiesIncluded": False,
    "amenities": ["wifi"],
    "images": ["https://img/1.jpg"],
    "minStayMonths": 3,
    "showAgencyContacts": True,
    "rooms": [{"name": "K1", "areaM2": 12, "price": 600, "beds": [{"name": "A"}]}, {"name": "K2", "beds": []}],
}


def test_agency_creates_property_for_moderation(agency_user, admin_user):
    r = Client(agency_user).post(URL, PAYLOAD)
    assert r.status_code == 201, r.content
    p = r.json()
    assert p["status"] == "pending_moderation" and p["agency"]["id"] == str(agency_user.agency_id)
    assert p["totalRooms"] == 2 and p["rooms"][1]["beds"][0]["name"] == "A"  # пустые места → одно место «A»
    assert Notification.objects.filter(user=admin_user, title="Объявление на модерации").exists()


def test_admin_creates_active_property(admin_user, agency):
    p = Client(admin_user).post(URL, PAYLOAD).json()
    assert p["status"] == "active" and p["agency"]["id"] == str(agency.id)


@pytest.mark.parametrize(
    "agency_kw,detail",
    [
        ({"status": "pending"}, "Агентство ещё не прошло проверку."),
        ({"mode": "contact_only"}, "Агентство в режиме «Только контакты» не может размещать объявления."),
    ],
)
def test_agency_create_restrictions(agency_kw, detail):
    user = make_user("agency", agency=make_agency(**agency_kw))
    r = Client(user).post(URL, PAYLOAD)
    assert r.status_code == 403 and r.json()["detail"] == detail


def test_create_validation(agency_user, student):
    assert Client(student).post(URL, PAYLOAD).status_code == 403
    bad = {**PAYLOAD, "latitude": 45.0, "price": 0, "rooms": [], "title": ""}
    errors = Client(agency_user).post(URL, bad).json()
    assert set(errors) == {"latitude", "price", "rooms", "title"}
    assert errors["price"] == ["Цена должна быть больше нуля."]


def test_update_rules(agency_user):
    prop = make_property(agency=agency_user.agency)
    other = make_user("agency", agency=make_agency(name="Other"))
    url = f"{URL}{prop.id}/"
    assert Client(other).patch(url, {"title": "x"}).status_code == 403
    c = Client(agency_user)
    assert c.patch(url, {"status": "active"}).status_code == 403
    r = c.patch(url, {"status": "pending_moderation"})
    assert r.status_code == 400 and r.json()["detail"] == "Объект уже опубликован."
    r = c.patch(url, {"status": "archived", "price": 700})
    assert r.json()["status"] == "archived" and r.json()["price"] == 700


def test_rooms_update_keeps_ids_and_protects_booked_rooms(agency_user, student):
    prop = make_property(agency=agency_user.agency, rooms=2)
    k1, k2 = prop.rooms.all()
    c = Client(agency_user)
    rooms = [{"id": str(k1.id), "name": "K1-new", "beds": [{"id": str(k1.beds.get().id), "name": "A"}]}]
    p = c.patch(f"{URL}{prop.id}/", {"rooms": rooms + [{"name": "K3", "beds": [{"name": "A"}]}]}).json()
    assert [r["name"] for r in p["rooms"]] == ["K1-new", "K3"] and p["rooms"][0]["id"] == str(k1.id)

    RentalRequest.objects.create(
        user=student,
        property=prop,
        resource_type="room",
        room=k1,
        resource_label="K1",
        start_date=days(1),
        end_date=days(30),
    )
    r = c.patch(f"{URL}{prop.id}/", {"rooms": [{"name": "Only"}]})
    assert r.status_code == 400 and "Нельзя удалить комнату" in r.json()["detail"]
    assert prop.rooms.count() == 2  # транзакция откатилась


def test_moderation(admin_user, agency_user):
    prop = make_property(agency=agency_user.agency, status="pending_moderation")
    assert Client(agency_user).post(f"{URL}{prop.id}/moderate/", {"decision": "approve"}).status_code == 403
    r = Client(admin_user).post(f"{URL}{prop.id}/moderate/", {"decision": "reject", "reason": "Нет фото"})
    assert r.json()["status"] == "rejected"
    assert Notification.objects.get(user=agency_user).body.endswith("Нет фото")
    assert Client(admin_user).post(f"{URL}{prop.id}/moderate/", {"decision": "approve"}).json()["status"] == "active"


def test_bed_block_toggle(agency_user, operator, student):
    prop = make_property(agency=agency_user.agency, rooms=1)
    bed = prop.rooms.get().beds.get()
    url = f"{URL}{prop.id}/beds/{bed.id}/"
    assert Client(student).patch(url, {"isOccupied": True}).status_code == 403
    assert Client(operator).patch(url, {"isOccupied": True}).json()["availableBeds"] == 0
    assert Client(agency_user).patch(url, {"isOccupied": False}).json()["availableBeds"] == 1
    assert Client(operator).patch(f"{URL}{prop.id}/beds/{prop.id}/", {"isOccupied": True}).status_code == 404


def test_neighborhoods_seeded():
    names = [n["name"] for n in Client().get("/api/v1/neighborhoods/").json()]
    assert "Centro" in names and len(names) == 8


def test_property_model_resource_type():
    assert Property(property_type="shared_room").resource_type == "bed"


def test_image_upload(agency_user, student, settings, tmp_path):
    import io

    from PIL import Image

    settings.MEDIA_ROOT = tmp_path
    buf = io.BytesIO()
    Image.new("RGB", (20, 20), "red").save(buf, "PNG")
    buf.name = "room.png"
    buf.seek(0)
    url = "/api/v1/uploads/images/"
    assert Client(student).post(url).status_code == 403
    c = Client(agency_user)
    r = c.post(url, {"file": buf}, format="multipart")
    assert r.status_code == 201, r.content
    assert r.json()["url"].startswith("/media/properties/") and r.json()["url"].endswith(".png")
    fake = io.BytesIO(b"not an image")
    fake.name = "x.jpg"
    assert c.post(url, {"file": fake}, format="multipart").json() == {"file": ["Это не изображение."]}
    # загруженный URL принимается в объявлении
    p = c.post(URL, {**PAYLOAD, "images": [r.json()["url"]]}).json()
    assert p["images"] == [r.json()["url"]]
