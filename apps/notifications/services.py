from django.contrib.auth import get_user_model

from .models import Notification
from .realtime import send_to_users


def notify(user, title: str, body: str = "", type: str = "info", link: str = "") -> Notification:
    n = Notification.objects.create(user=user, title=title, body=body[:500], type=type, link=link)
    send_to_users([user.pk], {"type": "notification"})
    return n


def notify_role(role: str, title: str, body: str = "", type: str = "info", link: str = "") -> None:
    users = list(get_user_model().objects.filter(role=role, is_active=True))
    Notification.objects.bulk_create(
        Notification(user=u, title=title, body=body[:500], type=type, link=link) for u in users
    )
    send_to_users([u.pk for u in users], {"type": "notification"})
