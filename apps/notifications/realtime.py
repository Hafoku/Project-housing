"""Отправка событий в WebSocket /ws/events/ (группа на пользователя)."""

import json

from asgiref.sync import async_to_sync
from channels.layers import get_channel_layer
from django.core.serializers.json import DjangoJSONEncoder
from django.db import transaction
from djangorestframework_camel_case.util import camelize


def user_group(user_id) -> str:
    return f"user_{user_id}"


def send_to_users(user_ids, payload: dict) -> None:
    """Отправить событие после коммита транзакции (чтобы клиент не прочитал ещё не сохранённые данные)."""
    text = json.dumps(camelize(payload), cls=DjangoJSONEncoder, ensure_ascii=False)
    ids = {str(uid) for uid in user_ids}

    def _send():
        layer = get_channel_layer()
        if layer is None:
            return
        for uid in ids:
            async_to_sync(layer.group_send)(user_group(uid), {"type": "event.send", "text": text})

    transaction.on_commit(_send)
