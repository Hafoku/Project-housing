from rest_framework import serializers

from .models import AuditLog, ContactMessage


class AuditLogSerializer(serializers.ModelSerializer):
    actor = serializers.CharField(source="actor_email")

    class Meta:
        model = AuditLog
        fields = ["id", "actor", "action", "target", "created_at"]


class ContactMessageSerializer(serializers.ModelSerializer):
    class Meta:
        model = ContactMessage
        fields = ["name", "email", "subject", "message", "consent"]
        extra_kwargs = {"email": {"error_messages": {"invalid": "Некорректный email."}}}

    def validate_name(self, value):
        if not value.strip():
            raise serializers.ValidationError("Обязательное поле.")
        return value.strip()

    def validate_message(self, value):
        if len(value.strip()) < 10:
            raise serializers.ValidationError("Минимум 10 символов.")
        return value.strip()

    def validate_consent(self, value):
        if not value:
            raise serializers.ValidationError("Необходимо согласие на обработку данных.")
        return value
