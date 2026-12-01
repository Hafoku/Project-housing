from urllib.parse import parse_qs

from channels.db import database_sync_to_async
from channels.generic.websocket import AsyncWebsocketConsumer
from django.contrib.auth import get_user_model
from rest_framework_simplejwt.exceptions import TokenError
from rest_framework_simplejwt.tokens import AccessToken

from .realtime import user_group


@database_sync_to_async
def user_from_token(token: str):
    try:
        user_id = AccessToken(token)["user_id"]
    except TokenError, KeyError:
        return None
    return get_user_model().objects.filter(pk=user_id, is_active=True).first()


class EventsConsumer(AsyncWebsocketConsumer):
    """ws://<host>/ws/events/?token=<access> — события {type:'message'} и {type:'notification'}."""

    group = None

    async def connect(self):
        token = parse_qs(self.scope["query_string"].decode()).get("token", [""])[0]
        user = await user_from_token(token) if token else None
        if user is None:
            await self.close(code=4401)
            return
        self.group = user_group(user.pk)
        await self.channel_layer.group_add(self.group, self.channel_name)
        await self.accept()

    async def disconnect(self, code):
        if self.group:
            await self.channel_layer.group_discard(self.group, self.channel_name)

    async def receive(self, text_data=None, bytes_data=None):
        pass  # канал только серверный → клиент

    async def event_send(self, event):
        await self.send(text_data=event["text"])
