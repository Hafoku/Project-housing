from drf_spectacular.utils import extend_schema_field
from rest_framework import serializers

from apps.users.serializers import UserShortSerializer

from .models import Chat, Message


class MessageSerializer(serializers.ModelSerializer):
    chat_id = serializers.UUIDField(read_only=True)
    sender_id = serializers.UUIDField(read_only=True)

    class Meta:
        model = Message
        fields = ["id", "chat_id", "sender_id", "text", "sent_at", "read_at"]
        read_only_fields = ["id", "chat_id", "sender_id", "sent_at", "read_at"]
        extra_kwargs = {
            "text": {
                "error_messages": {
                    "blank": "Сообщение не может быть пустым.",
                    "required": "Сообщение не может быть пустым.",
                    "max_length": "Максимум 2000 символов.",
                }
            }
        }

    def validate_text(self, value):
        value = value.strip()
        if not value:
            raise serializers.ValidationError("Сообщение не может быть пустым.")
        if len(value) > 2000:
            raise serializers.ValidationError("Максимум 2000 символов.")
        return value


class RelatedRequestSerializer(serializers.Serializer):
    type = serializers.ChoiceField(choices=Chat.Related.choices)
    id = serializers.UUIDField()
    label = serializers.CharField()


class ChatSerializer(serializers.ModelSerializer):
    participants = UserShortSerializer(many=True, read_only=True)
    operator_id = serializers.UUIDField(read_only=True)
    related_request = serializers.SerializerMethodField()
    last_message = serializers.SerializerMethodField()
    unread_count = serializers.SerializerMethodField()

    class Meta:
        model = Chat
        fields = [
            "id",
            "title",
            "participants",
            "operator_id",
            "related_request",
            "last_message",
            "unread_count",
            "updated_at",
        ]
        read_only_fields = fields

    @extend_schema_field(RelatedRequestSerializer(allow_null=True))
    def get_related_request(self, obj):
        if not obj.related_type:
            return None
        return {"type": obj.related_type, "id": obj.related_id, "label": obj.related_label}

    @extend_schema_field(MessageSerializer(allow_null=True))
    def get_last_message(self, obj):
        msg = getattr(obj, "last_message_obj", None)
        return MessageSerializer(msg).data if msg else None

    def get_unread_count(self, obj) -> int:
        return getattr(obj, "unread", 0)


class ChatCreateSerializer(serializers.Serializer):
    property_id = serializers.UUIDField(required=False, allow_null=True)
    subject = serializers.CharField(required=False, allow_blank=True, max_length=200)


class ChatTransferSerializer(serializers.Serializer):
    operator_id = serializers.UUIDField()
