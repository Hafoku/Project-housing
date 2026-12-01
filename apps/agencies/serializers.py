from rest_framework import serializers

from apps.common.validators import PHONE_ERROR, is_valid_phone

from .models import Agency, Integration, SyncLog


class AgencySummarySerializer(serializers.ModelSerializer):
    class Meta:
        model = Agency
        fields = ["id", "name", "mode", "phone", "email", "website", "office_address"]
        read_only_fields = fields


class AgencySerializer(serializers.ModelSerializer):
    properties_count = serializers.IntegerField(read_only=True, default=0)

    class Meta:
        model = Agency
        fields = [
            "id",
            "name",
            "mode",
            "phone",
            "email",
            "website",
            "office_address",
            "description",
            "verified",
            "status",
            "properties_count",
            "created_at",
        ]
        read_only_fields = ["id", "verified", "status", "properties_count", "created_at"]
        extra_kwargs = {
            "email": {"error_messages": {"invalid": "Некорректный email.", "required": "Некорректный email."}},
            "phone": {"error_messages": {"required": PHONE_ERROR}},
        }

    # Поля, которые агентство может менять само; остальное — только админ.
    OWNER_FIELDS = {"phone", "email", "website", "office_address", "description"}
    ADMIN_FIELDS = OWNER_FIELDS | {"name", "mode", "status", "verified"}

    def __init__(self, *args, admin=False, **kwargs):
        super().__init__(*args, **kwargs)
        if admin:
            self.fields["status"].read_only = False
            self.fields["verified"].read_only = False

    def validate_name(self, value):
        if not value.strip():
            raise serializers.ValidationError("Обязательное поле.")
        return value.strip()

    def validate_phone(self, value):
        if not is_valid_phone(value):
            raise serializers.ValidationError("Некорректный телефон.")
        return value


class IntegrationSerializer(serializers.ModelSerializer):
    agency_id = serializers.PrimaryKeyRelatedField(
        source="agency",
        queryset=Agency.objects.all(),
        error_messages={"required": "Выберите агентство.", "does_not_exist": "Выберите агентство."},
    )
    agency_name = serializers.CharField(source="agency.name", read_only=True)

    class Meta:
        model = Integration
        fields = ["id", "agency_id", "agency_name", "kind", "endpoint", "status", "last_sync_at", "last_sync_status"]
        read_only_fields = ["id", "agency_name", "status", "last_sync_at", "last_sync_status"]


class SyncLogSerializer(serializers.ModelSerializer):
    integration_id = serializers.UUIDField(read_only=True)

    class Meta:
        model = SyncLog
        fields = [
            "id",
            "integration_id",
            "started_at",
            "finished_at",
            "status",
            "created",
            "updated",
            "archived",
            "message",
        ]
        read_only_fields = fields
