from datetime import timedelta
from decimal import Decimal

import pytest
from django.utils import timezone
from rest_framework.test import APIClient

from apps.agencies.models import Agency
from apps.properties.models import Property
from apps.properties.services import save_rooms
from apps.users.models import User

TODAY = timezone.localdate


def days(n):
    return TODAY() + timedelta(days=n)


class Client(APIClient):
    """Клиент как у фронта: тело JSON в camelCase, ответ читаем через .json()."""

    def __init__(self, user=None):
        super().__init__()
        if user:
            self.force_authenticate(user)

    def _json(self, method, url, data=None):
        return getattr(super(), method)(url, data, format="json")

    def post(self, url, data=None, format="json", **kw):
        return super().post(url, data, format=format)

    def patch(self, url, data=None, **kw):
        return self._json("patch", url, data)


_counter = iter(range(10**6))


def make_user(role="student", **kw):
    n = next(_counter)
    return User.objects.create_user(
        email=kw.pop("email", f"{role}{n}@example.com"), role=role, first_name=f"U{n}", **kw
    )


def make_agency(**kw):
    defaults = dict(
        name="Casa Test", phone="+39 090 000 0000", email="a@example.com", status="approved", mode="managed"
    )
    return Agency.objects.create(**{**defaults, **kw})


def make_property(agency=None, rooms=2, beds=1, ptype="room", status="active", **kw):
    agency = agency or make_agency()
    defaults = dict(
        title="Квартира",
        address="Via Garibaldi 1",
        neighborhood="Centro",
        latitude=38.19,
        longitude=15.55,
        price=Decimal("500"),
        property_type=ptype,
        status=status,
        images=["https://img/1.jpg"],
    )
    p = Property.objects.create(agency=agency, **{**defaults, **kw})
    save_rooms(p, [{"name": f"K{i + 1}", "beds": [{"name": chr(65 + b)} for b in range(beds)]} for i in range(rooms)])
    return p


@pytest.fixture
def api():
    return Client


@pytest.fixture
def student():
    return make_user("student", nationality="KZ")


@pytest.fixture
def operator():
    return make_user("operator")


@pytest.fixture
def admin_user():
    return make_user("admin")


@pytest.fixture
def agency():
    return make_agency()


@pytest.fixture
def agency_user(agency):
    return make_user("agency", agency=agency)
