import asyncio
import json

import pytest
from asgiref.sync import sync_to_async
from channels.testing import WebsocketCommunicator
from rest_framework_simplejwt.tokens import AccessToken

from apps.chat.models import Chat
from apps.notifications.models import Notification

from .conftest import Client, make_property, make_user

pytestmark = pytest.mark.django_db


def test_support_chat_and_property_chat_reuse(student, operator):
    c = Client(student)
    r = c.post("/api/v1/chats/", {"subject": "Документы"})
    assert r.status_code == 201 and r.json()["title"] == "Документы"
    assert Notification.objects.filter(user=operator, title="Новый диалог").exists()

    prop = make_property()
    first = c.post("/api/v1/chats/", {"propertyId": str(prop.id)}).json()
    again = c.post("/api/v1/chats/", {"propertyId": str(prop.id)})
    assert again.status_code == 200 and again.json()["id"] == first["id"]
    assert set(first) == {
        "id",
        "title",
        "participants",
        "operatorId",
        "relatedRequest",
        "lastMessage",
        "unreadCount",
        "updatedAt",
    }


def test_messages_unread_and_read(student, operator):
    chat_id = Client(student).post("/api/v1/chats/", {"subject": "Вопрос"}).json()["id"]
    url = f"/api/v1/chats/{chat_id}/messages/"
    assert Client(student).post(url, {"text": "   "}).json() == {"text": ["Сообщение не может быть пустым."]}
    assert Client(student).post(url, {"text": "x" * 2001}).status_code == 400
    m = Client(student).post(url, {"text": "Здравствуйте"}).json()
    assert set(m) == {"id", "chatId", "senderId", "text", "sentAt", "readAt"}

    # оператор видит неназначенный диалог, отвечает и становится его оператором
    op_chats = Client(operator).get("/api/v1/chats/").json()
    assert op_chats[0]["unreadCount"] == 1 and op_chats[0]["lastMessage"]["text"] == "Здравствуйте"
    Client(operator).post(url, {"text": "Добрый день!"})
    chat = Client(student).get("/api/v1/chats/").json()[0]
    assert chat["operatorId"] == str(operator.id) and chat["unreadCount"] == 1
    assert Notification.objects.filter(user=student, title="Новое сообщение").exists()

    msgs = Client(student).get(url).json()  # чтение помечает прочитанным
    assert [x["text"] for x in msgs] == ["Здравствуйте", "Добрый день!"]
    assert Client(student).get("/api/v1/chats/").json()[0]["unreadCount"] == 0
    assert Client(operator).post(f"/api/v1/chats/{chat_id}/read/").status_code == 200
    assert Client(make_user()).get(url).status_code == 403


def test_chat_visibility_and_transfer(student, operator, admin_user):
    other_op = make_user("operator")
    chat_id = Client(student).post("/api/v1/chats/", {"subject": "Q"}).json()["id"]
    Client(operator).post(f"/api/v1/chats/{chat_id}/messages/", {"text": "Беру"})  # назначился operator
    assert Client(other_op).get("/api/v1/chats/").json() == []
    assert len(Client(admin_user).get("/api/v1/chats/").json()) == 1
    assert len(Client(make_user()).get("/api/v1/chats/").json()) == 0

    assert Client(student).patch(f"/api/v1/chats/{chat_id}/", {"operatorId": str(other_op.id)}).status_code == 403
    assert Client(operator).patch(f"/api/v1/chats/{chat_id}/", {"operatorId": str(student.id)}).status_code == 400
    r = Client(operator).patch(f"/api/v1/chats/{chat_id}/", {"operatorId": str(other_op.id)})
    assert r.json()["operatorId"] == str(other_op.id)
    assert Notification.objects.filter(user=other_op, title="Вам передан диалог").exists()
    assert len(Client(other_op).get("/api/v1/chats/").json()) == 1


def test_notifications_endpoints(student):
    for i in range(35):
        Notification.objects.create(user=student, title=f"N{i}")
    c = Client(student)
    items = c.get("/api/v1/notifications/").json()
    assert len(items) == 30 and set(items[0]) == {"id", "title", "body", "type", "link", "isRead", "createdAt"}
    assert (
        c.patch(f"/api/v1/notifications/{items[0]['id']}/", {"isRead": True, "title": "hack"}).json()["title"]
        == items[0]["title"]
    )
    c.post("/api/v1/notifications/read-all/")
    assert not Notification.objects.filter(user=student, is_read=False).exists()
    other = Notification.objects.create(user=make_user(), title="чужое")
    assert c.patch(f"/api/v1/notifications/{other.id}/", {"isRead": True}).status_code == 404


# ---------------------------------------------------------------- WebSocket


@pytest.mark.django_db(transaction=True)
def test_websocket_delivers_message_and_notification():
    from core.asgi import application

    async def scenario():
        student = await sync_to_async(make_user)("student")
        operator = await sync_to_async(make_user)("operator")
        chat_id = await sync_to_async(lambda: Client(student).post("/api/v1/chats/", {"subject": "WS"}).json()["id"])()

        ws = WebsocketCommunicator(application, f"/ws/events/?token={AccessToken.for_user(student)}")
        connected, _ = await ws.connect()
        assert connected
        await sync_to_async(lambda: Client(operator).post(f"/api/v1/chats/{chat_id}/messages/", {"text": "Привет!"}))()
        events = [json.loads(await ws.receive_from(timeout=2)) for _ in range(2)]
        await ws.disconnect()
        return events

    events = asyncio.run(scenario())
    types = sorted(e["type"] for e in events)
    assert types == ["message", "notification"]
    msg = next(e for e in events if e["type"] == "message")["message"]
    assert msg["text"] == "Привет!" and "chatId" in msg and "senderId" in msg


@pytest.mark.django_db(transaction=True)
def test_websocket_rejects_bad_token():
    from core.asgi import application

    async def scenario():
        ws = WebsocketCommunicator(application, "/ws/events/?token=garbage")
        connected, code = await ws.connect()
        return connected, code

    assert asyncio.run(scenario()) == (False, 4401)


def test_sender_does_not_get_own_message_event(student, operator, monkeypatch):
    sent = []
    monkeypatch.setattr("apps.chat.services.send_to_users", lambda ids, payload: sent.append((set(ids), payload)))
    chat_id = Client(student).post("/api/v1/chats/", {"subject": "x"}).json()["id"]
    Client(student).post(f"/api/v1/chats/{chat_id}/messages/", {"text": "hi"})
    recipients, payload = sent[-1]
    assert student.pk not in recipients and operator.pk in recipients
    assert Chat.objects.get().operator is None
