import json
from unittest import mock

import pytest
from django.core.management import call_command

from apps.agencies.integrations import SourceError
from apps.agencies.models import Agency, Integration
from apps.common.models import ContactMessage
from apps.notifications.models import Notification
from apps.properties.models import Property
from apps.users.models import User

from .conftest import Client, make_agency, make_property, make_user

pytestmark = pytest.mark.django_db

AGENCY = {
    "name": "Nuova Casa",
    "mode": "managed",
    "phone": "+39 090 111 2222",
    "email": "info@nuova.it",
    "officeAddress": "Via Roma 5",
}


def test_agency_registration_and_approval(student, admin_user):
    r = Client(student).post("/api/v1/agencies/", AGENCY)
    assert r.status_code == 201, r.content
    body = r.json()
    assert (body["status"], body["verified"], body["propertiesCount"]) == ("pending", False, 0)
    assert Notification.objects.filter(user=admin_user, title="Новое агентство").exists()

    assert Client().get("/api/v1/agencies/").json() == []
    assert len(Client(admin_user).get("/api/v1/agencies/").json()) == 1
    assert Client().get(f"/api/v1/agencies/{body['id']}/").status_code == 404
    assert Client(student).get(f"/api/v1/agencies/{body['id']}/").status_code == 200  # заявитель видит свою заявку

    assert Client(student).patch(f"/api/v1/agencies/{body['id']}/", {"status": "approved"}).status_code == 403
    r = Client(admin_user).patch(f"/api/v1/agencies/{body['id']}/", {"status": "approved"})
    assert r.json()["status"] == "approved" and r.json()["verified"] is True
    student.refresh_from_db()
    assert student.role == "agency" and str(student.agency_id) == body["id"]
    assert Notification.objects.filter(user=student, title="Агентство одобрено").exists()

    # владелец меняет только разрешённые поля
    r = Client(student).patch(
        f"/api/v1/agencies/{body['id']}/", {"website": "https://nuova.it", "name": "Hack", "status": "rejected"}
    )
    assert (
        r.json()["website"] == "https://nuova.it"
        and r.json()["name"] == "Nuova Casa"
        and r.json()["status"] == "approved"
    )


def test_agency_validation(student):
    r = Client(student).post("/api/v1/agencies/", {**AGENCY, "name": " ", "email": "bad", "phone": "x"})
    assert r.status_code == 400 and set(r.json()) == {"name", "email", "phone"}


def test_properties_count_only_active():
    a = make_agency()
    make_property(agency=a)
    make_property(agency=a, status="archived")
    assert Client().get("/api/v1/agencies/").json()[0]["propertiesCount"] == 1


FEED = [
    {
        "externalId": "X-1",
        "title": "Импорт 1",
        "address": "Via A 1",
        "neighborhood": "Centro",
        "price": 400,
        "propertyType": "room",
        "latitude": 38.19,
        "longitude": 15.55,
        "amenities": ["wifi"],
    },
    {"externalId": "X-2", "title": "Без координат", "price": 300, "propertyType": "room", "address": "B"},
    {"title": "Без id"},
]


def test_integration_sync(admin_user):
    agency = make_agency()
    stale = make_property(agency=agency, external_id="OLD-1")
    existing = make_property(agency=agency, external_id="X-1", title="Старое название")
    c = Client(admin_user)
    it = c.post(
        "/api/v1/integrations/", {"agencyId": str(agency.id), "kind": "json", "endpoint": "https://feed.example/x.json"}
    ).json()
    assert it["agencyName"] == agency.name and it["status"] == "active"

    with mock.patch("apps.agencies.integrations.fetch", return_value=json.dumps(FEED).encode()):
        log = c.post(f"/api/v1/integrations/{it['id']}/sync/").json()
    assert (log["status"], log["created"], log["updated"], log["archived"]) == ("partial", 0, 1, 1)
    existing.refresh_from_db()
    stale.refresh_from_db()
    assert existing.title == "Импорт 1" and existing.amenities == ["wifi"] and stale.status == "archived"
    assert "X-2: нет полей latitude, longitude, neighborhood" in log["message"]

    feed2 = [
        {
            "external_id": "NEW",
            "title": "Новый",
            "address": "C",
            "price": "500",
            "property_type": "shared_room",
            "latitude": 38.2,
            "longitude": 15.56,
            "neighborhood": "Gazzi",
        }
    ]
    with mock.patch("apps.agencies.integrations.fetch", return_value=json.dumps({"results": feed2}).encode()):
        log = c.post(f"/api/v1/integrations/{it['id']}/sync/").json()
    assert log["created"] == 1
    new = Property.objects.get(external_id="NEW")
    assert new.status == "pending_moderation" and new.rooms.count() == 1

    with mock.patch("apps.agencies.integrations.fetch", side_effect=SourceError("Источник недоступен (timeout).")):
        log = c.post(f"/api/v1/integrations/{it['id']}/sync/").json()
    assert log["status"] == "failed" and "не изменены" in log["message"]
    assert c.get("/api/v1/integrations/").json()[0]["status"] == "error"
    assert len(c.get(f"/api/v1/integrations/{it['id']}/logs/").json()) == 3


def test_integration_rejects_non_http_and_webhook(admin_user):
    agency = make_agency()
    sftp = Integration.objects.create(agency=agency, kind="csv", endpoint="sftp://feeds/x.csv")
    hook = Integration.objects.create(agency=agency, kind="webhook")
    c = Client(admin_user)
    assert "http(s)" in c.post(f"/api/v1/integrations/{sftp.id}/sync/").json()["message"]
    assert c.post(f"/api/v1/integrations/{hook.id}/sync/").json()["status"] == "failed"


def test_integration_csv(admin_user):
    agency = make_agency()
    it = Integration.objects.create(agency=agency, kind="csv", endpoint="https://x/feed.csv")
    csv_data = "externalId,title,address,neighborhood,price,propertyType,latitude,longitude,furnished,images\nC-1,CSV,Via,Centro,350,room,38.2,15.55,да,https://i/1.jpg|https://i/2.jpg\n"
    with mock.patch("apps.agencies.integrations.fetch", return_value=csv_data.encode()):
        log = Client(admin_user).post(f"/api/v1/integrations/{it.id}/sync/").json()
    assert log["status"] == "success" and log["created"] == 1, log["message"]
    p = Property.objects.get(external_id="C-1")
    assert p.furnished is True and p.images == ["https://i/1.jpg", "https://i/2.jpg"]


def test_admin_stats_and_permissions(admin_user, operator):
    make_property(rooms=3)
    make_property(status="pending_moderation")
    assert Client(operator).get("/api/v1/admin/stats/").status_code == 403
    stats = Client(admin_user).get("/api/v1/admin/stats/").json()
    assert stats["activeProperties"] == 1 and stats["pendingModeration"] == 1
    assert stats["freeBeds"] == stats["totalBeds"] == 3
    assert set(stats) == {
        "users",
        "students",
        "agencies",
        "activeProperties",
        "pendingModeration",
        "freeBeds",
        "totalBeds",
        "pendingRentals",
        "pendingViewings",
        "activeOccupancies",
    }


def test_contact_form(operator):
    url = "/api/v1/contact/"
    r = Client().post(url, {"name": "", "email": "x", "subject": "", "message": "коротко", "consent": False})
    assert r.status_code == 400 and set(r.json()) == {"name", "email", "message", "consent"}
    r = Client().post(
        url,
        {
            "name": "Анна",
            "email": "anna@example.com",
            "subject": "Вопрос",
            "message": "Как оплатить депозит?",
            "consent": True,
        },
    )
    assert r.status_code == 201 and r.json() == {"ok": True}
    assert ContactMessage.objects.count() == 1
    assert Notification.objects.filter(user=operator, title="Обращение с сайта").exists()


def test_seed_and_reset_demo(admin_user, settings):
    call_command("seed_demo")
    assert Property.objects.count() == 12 and Agency.objects.count() == 4
    login = Client().post("/api/v1/auth/google/", {"credential": "demo:agency"}).json()
    assert login["user"]["email"] == "giulia@casapeloro.it"
    assert Client(admin_user).post("/api/v1/admin/reset-demo/").status_code == 200
    assert User.objects.filter(pk=admin_user.pk).exists() and Property.objects.count() == 12
    settings.DEMO_MODE = False
    assert Client(admin_user).post("/api/v1/admin/reset-demo/").status_code == 403


def test_seeded_catalog_matches_frontend_expectations():
    call_command("seed_demo")
    home = Client().get("/api/v1/properties/?page_size=6&has_free_beds=true&ordering=-available_beds").json()
    assert home["count"] >= 6 and all(p["availableBeds"] > 0 for p in home["results"])
    assert {p["availability"] for p in Client().get("/api/v1/properties/?page_size=100").json()["results"]} >= {
        "available",
        "limited",
        "full",
    }
    student = Client().post("/api/v1/auth/google/", {"credential": "demo:student"}).json()
    c = Client()
    c.credentials(HTTP_AUTHORIZATION=f"Bearer {student['access']}")
    assert len(c.get("/api/v1/rentals/").json()) == 1 and len(c.get("/api/v1/chats/").json()) == 1


def test_audit_trail_for_key_actions(admin_user, student):
    prop = make_property(status="pending_moderation")
    Client(admin_user).post(f"/api/v1/properties/{prop.id}/moderate/", {"decision": "approve"})
    log = Client(admin_user).get("/api/v1/audit-logs/").json()[0]
    assert (log["actor"], log["action"], log["target"]) == (admin_user.email, "property.approved", prop.title)
    assert Client(student).get("/api/v1/audit-logs/").status_code == 403


def test_unknown_role_and_anon_access():
    assert Client().get("/api/v1/viewings/").status_code == 401
    assert Client().post("/api/v1/auth/google/", {"credential": "demo:ghost"}).status_code == 400
    assert Client(make_user()).get("/api/v1/viewing-slots/").status_code == 403
