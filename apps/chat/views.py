from django.contrib.auth import get_user_model
from django.db import transaction
from django.utils import timezone
from drf_spectacular.utils import extend_schema
from rest_framework import viewsets
from rest_framework.decorators import action
from rest_framework.exceptions import NotFound, PermissionDenied, ValidationError
from rest_framework.response import Response

from apps.common.exceptions import UUID_LOOKUP
from apps.common.permissions import OPERATOR, is_staff_role
from apps.common.services import audit
from apps.notifications.services import notify, notify_role
from apps.properties.models import Property

from . import services
from .models import Chat
from .serializers import ChatCreateSerializer, ChatSerializer, ChatTransferSerializer, MessageSerializer

User = get_user_model()


class ChatViewSet(viewsets.GenericViewSet):
    lookup_value_regex = UUID_LOOKUP
    serializer_class = ChatSerializer
    pagination_class = None
    http_method_names = ["get", "post", "patch", "head", "options"]

    def get_queryset(self):
        if getattr(self, "swagger_fake_view", False):
            return Chat.objects.none()
        return services.visible_chats(self.request.user)

    def _chat_for_messages(self, pk) -> Chat:
        chat = Chat.objects.filter(pk=pk).first()
        if chat is None:
            raise NotFound("Диалог не найден.")
        if not services.can_access(self.request.user, chat):
            raise PermissionDenied("Нет доступа к диалогу.")
        return chat

    def list(self, request):
        chats = services.with_meta(self.get_queryset(), request.user)
        return Response(ChatSerializer(chats, many=True).data)

    @extend_schema(request=ChatCreateSerializer, responses=ChatSerializer)
    @transaction.atomic
    def create(self, request):
        """Открыть (или переиспользовать) диалог с оператором, опционально — по объекту."""
        serializer = ChatCreateSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        me = request.user
        prop = None
        if pid := serializer.validated_data.get("property_id"):
            prop = Property.objects.filter(pk=pid).first()
            if prop is None:
                raise NotFound("Объект не найден.")
            existing = Chat.objects.filter(participants=me, property=prop, related_type__isnull=True).first()
            if existing:
                return Response(ChatSerializer(services.chat_meta(existing, me)).data, status=200)
        title = prop.title if prop else (serializer.validated_data.get("subject") or "Вопрос в поддержку")
        chat = Chat.objects.create(title=title, property=prop, updated_at=timezone.now())
        chat.participants.add(me)
        notify_role(OPERATOR, "Новый диалог", chat.title, "info", f"/chat/{chat.pk}")
        return Response(ChatSerializer(services.chat_meta(chat, me)).data, status=201)

    @extend_schema(request=ChatTransferSerializer, responses=ChatSerializer)
    def partial_update(self, request, pk=None):
        """Передать диалог другому оператору."""
        me = request.user
        if not is_staff_role(me):
            raise PermissionDenied("Недостаточно прав для выполнения действия.")
        chat = Chat.objects.filter(pk=pk).first()
        if chat is None:
            raise NotFound("Диалог не найден.")
        serializer = ChatTransferSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        op = User.objects.filter(pk=serializer.validated_data["operator_id"], role=OPERATOR, is_active=True).first()
        if op is None:
            raise ValidationError({"operator_id": ["Оператор не найден."]})
        chat.operator = op
        chat.save(update_fields=["operator"])
        chat.participants.add(op)
        if op.pk != me.pk:
            notify(op, "Вам передан диалог", chat.title, "info", f"/chat/{chat.pk}")
        audit(me, "chat.transferred", f"{chat.title} → {op.email}")
        return Response(ChatSerializer(services.chat_meta(chat, me)).data)

    @extend_schema(methods=["get"], responses=MessageSerializer(many=True))
    @extend_schema(methods=["post"], request=MessageSerializer, responses=MessageSerializer)
    @action(detail=True, methods=["get", "post"])
    def messages(self, request, pk=None):
        chat = self._chat_for_messages(pk)
        if request.method == "GET":
            services.mark_read(chat, request.user)
            return Response(MessageSerializer(chat.messages.all(), many=True).data)
        serializer = MessageSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        with transaction.atomic():
            msg = services.post_message(chat, request.user, serializer.validated_data["text"])
        return Response(MessageSerializer(msg).data, status=201)

    @extend_schema(request=None, responses={200: None})
    @action(detail=True, methods=["post"])
    def read(self, request, pk=None):
        services.mark_read(self._chat_for_messages(pk), request.user)
        return Response(None)
