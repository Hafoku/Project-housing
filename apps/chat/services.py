from django.contrib.auth import get_user_model
from django.db.models import Count, OuterRef, Q, Subquery
from django.utils import timezone

from apps.common.permissions import ADMIN, OPERATOR, STAFF_ROLES
from apps.notifications.realtime import send_to_users
from apps.notifications.services import notify

from .models import Chat, Message

User = get_user_model()


def visible_chats(user):
    qs = Chat.objects.all()
    if user.role == ADMIN:
        return qs
    if user.role == OPERATOR:
        return qs.filter(Q(participants=user) | Q(operator__isnull=True) | Q(operator=user)).distinct()
    return qs.filter(participants=user)


def can_access(user, chat) -> bool:
    return user.role in STAFF_ROLES or chat.participants.filter(pk=user.pk).exists()


def with_meta(chats, user) -> list[Chat]:
    """Добавляет last_message_obj и unread (непрочитанные чужие сообщения) без N+1."""
    last_id = Message.objects.filter(chat=OuterRef("pk")).order_by("-sent_at").values("id")[:1]
    chats = list(chats.annotate(last_id=Subquery(last_id)).prefetch_related("participants"))
    ids = [c.id for c in chats]
    last = {m.id: m for m in Message.objects.filter(id__in=[c.last_id for c in chats if c.last_id])}
    unread = dict(
        Message.objects.filter(chat_id__in=ids, read_at__isnull=True)
        .exclude(sender=user)
        .values("chat_id")
        .annotate(n=Count("id"))
        .values_list("chat_id", "n")
    )
    for c in chats:
        c.last_message_obj = last.get(c.last_id)
        c.unread = unread.get(c.id, 0)
    return chats


def chat_meta(chat, user) -> Chat:
    return with_meta(Chat.objects.filter(pk=chat.pk), user)[0]


def mark_read(chat, user) -> None:
    Message.objects.filter(chat=chat, read_at__isnull=True).exclude(sender=user).update(read_at=timezone.now())


def create_request_chat(*, user, prop, related_type, related_id, label, first_message=""):
    chat = Chat.objects.create(
        title=prop.title,
        property=prop,
        related_type=related_type,
        related_id=related_id,
        related_label=label,
        updated_at=timezone.now(),
    )
    chat.participants.add(user)
    if first_message:
        Message.objects.create(chat=chat, sender=user, text=first_message)
    return chat


def join_as_operator(chat, staff_user) -> None:
    chat.participants.add(staff_user)
    if chat.operator_id is None:
        chat.operator = staff_user
        chat.save(update_fields=["operator"])


def post_message(chat, sender, text) -> Message:
    msg = Message.objects.create(chat=chat, sender=sender, text=text)
    chat.participants.add(sender)
    if sender.role in STAFF_ROLES and chat.operator_id is None:
        chat.operator = sender
    chat.updated_at = msg.sent_at
    chat.save(update_fields=["operator", "updated_at"])

    from .serializers import MessageSerializer

    recipients = set(chat.participants.exclude(pk=sender.pk).values_list("pk", flat=True))
    for user in User.objects.filter(pk__in=recipients):
        notify(user, "Новое сообщение", text[:80], "info", f"/chat/{chat.pk}")
    if chat.operator_id is None:
        # Неназначенный диалог видят все операторы — им тоже прилетает сообщение.
        recipients |= set(
            User.objects.filter(role__in=STAFF_ROLES, is_active=True).exclude(pk=sender.pk).values_list("pk", flat=True)
        )
    # Отправителю событие не шлём: он получает сообщение в ответе на POST (иначе на фронте будет дубль).
    send_to_users(recipients, {"type": "message", "message": MessageSerializer(msg).data})
    return msg
