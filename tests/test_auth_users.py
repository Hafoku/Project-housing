from unittest import mock

import pytest

from apps.users.google import GoogleTokenError
from apps.users.models import User

from .conftest import Client, make_user

pytestmark = pytest.mark.django_db
URL = "/api/v1/auth/google/"


def test_demo_login_returns_camelcase_user_and_working_token(student):
    r = Client().post(URL, {"credential": "demo:student"})
    assert r.status_code == 200, r.content
    body = r.json()
    assert body["user"]["id"] == str(student.id)
    assert set(body["user"]) >= {"firstName", "lastName", "role", "agencyId", "isActive", "dateJoined", "avatarUrl"}
    c = Client()
    c.credentials(HTTP_AUTHORIZATION=f"Bearer {body['access']}")
    assert c.get("/api/v1/users/me/").json()["email"] == student.email


def test_demo_login_disabled_outside_demo_mode(settings, student):
    settings.DEMO_MODE = False
    r = Client().post(URL, {"credential": "demo:student"})
    assert r.status_code == 400 and r.json() == {"detail": "Демо-вход отключён."}


CLAIMS = {
    "sub": "g-123",
    "email": "New.Student@gmail.com",
    "email_verified": True,
    "given_name": "Нова",
    "family_name": "Студентка",
}


def test_google_login_creates_student_then_reuses_account():
    with mock.patch("apps.users.services.verify_google_credential", return_value=CLAIMS):
        first = Client().post(URL, {"credential": "token"}).json()
        second = Client().post(URL, {"credential": "token"}).json()
    assert first["user"]["role"] == "student"
    assert first["user"]["email"] == "new.student@gmail.com"
    assert first["user"]["firstName"] == "Нова"
    assert first["user"]["id"] == second["user"]["id"]
    assert User.objects.count() == 1


def test_google_login_links_existing_staff_account_without_changing_role():
    op = make_user("operator", email="new.student@gmail.com")
    with mock.patch("apps.users.services.verify_google_credential", return_value=CLAIMS):
        body = Client().post(URL, {"credential": "token"}).json()
    assert body["user"]["id"] == str(op.id) and body["user"]["role"] == "operator"
    op.refresh_from_db()
    assert op.google_sub == "g-123"


def test_google_login_errors():
    with mock.patch(
        "apps.users.services.verify_google_credential", side_effect=GoogleTokenError("Недействительный токен Google.")
    ):
        r = Client().post(URL, {"credential": "bad"})
    assert r.status_code == 400 and r.json()["detail"] == "Недействительный токен Google."

    make_user(email="new.student@gmail.com", is_active=False)
    with mock.patch("apps.users.services.verify_google_credential", return_value=CLAIMS):
        r = Client().post(URL, {"credential": "token"})
    assert r.status_code == 403 and r.json()["detail"] == "Аккаунт заблокирован."


def test_me_requires_auth():
    assert Client().get("/api/v1/users/me/").status_code == 401


def test_patch_me_validation_and_readonly_fields(student):
    c = Client(student)
    r = c.patch("/api/v1/users/me/", {"firstName": " ", "phone": "abc"})
    assert r.status_code == 400 and set(r.json()) == {"firstName", "phone"}
    r = c.patch(
        "/api/v1/users/me/", {"firstName": "Алина", "phone": "+39 345 112 2334", "university": "UniME", "role": "admin"}
    )
    assert r.status_code == 200
    assert r.json()["university"] == "UniME" and r.json()["role"] == "student"


def test_gdpr_export_and_delete(student):
    c = Client(student)
    data = c.get("/api/v1/users/me/export/").json()
    assert set(data) == {"profile", "viewings", "rentals", "reservations", "occupancies", "messages", "exportedAt"}
    assert c.delete("/api/v1/users/me/").status_code == 204
    student.refresh_from_db()
    assert not student.is_active and student.email.startswith("deleted-") and student.first_name == "Удалённый"


def test_operators_list_staff_only(student, operator):
    assert Client(student).get("/api/v1/operators/").status_code == 403
    assert [o["id"] for o in Client(operator).get("/api/v1/operators/").json()] == [str(operator.id)]


def test_admin_users(admin_user, student):
    c = Client(admin_user)
    assert Client(student).get("/api/v1/admin/users/").status_code == 403
    assert [u["id"] for u in c.get("/api/v1/admin/users/?role=student").json()] == [str(student.id)]
    assert len(c.get(f"/api/v1/admin/users/?search={student.first_name}").json()) == 1

    r = c.post("/api/v1/admin/users/", {"email": "op@domik.it", "firstName": "Op", "lastName": "X"})
    assert r.status_code == 201 and r.json()["role"] == "operator"
    assert (
        c.post("/api/v1/admin/users/", {"email": "OP@domik.it", "firstName": "a", "lastName": "b"}).status_code == 409
    )

    r = c.patch(f"/api/v1/admin/users/{student.id}/", {"isActive": False})
    assert r.json()["isActive"] is False
    assert c.patch(f"/api/v1/admin/users/{admin_user.id}/", {"role": "student"}).status_code == 400
    assert c.get("/api/v1/audit-logs/").json()[0]["action"] == "user.updated"
