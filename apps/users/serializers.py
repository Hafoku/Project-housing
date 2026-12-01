from django.contrib.auth import get_user_model
from rest_framework import serializers

from apps.agencies.models import Agency
from apps.common.validators import PHONE_ERROR, is_valid_phone

User = get_user_model()


class UserSerializer(serializers.ModelSerializer):
    agency_id = serializers.PrimaryKeyRelatedField(source="agency", read_only=True)

    class Meta:
        model = User
        fields = [
            "id",
            "email",
            "first_name",
            "last_name",
            "role",
            "phone",
            "university",
            "nationality",
            "avatar_url",
            "agency_id",
            "is_active",
            "date_joined",
        ]
        read_only_fields = fields


class UserShortSerializer(serializers.ModelSerializer):
    class Meta:
        model = User
        fields = ["id", "first_name", "last_name", "email", "nationality", "role"]
        read_only_fields = fields


class MeUpdateSerializer(serializers.ModelSerializer):
    class Meta:
        model = User
        fields = ["first_name", "last_name", "phone", "university", "nationality"]

    def validate_first_name(self, value):
        if not value.strip():
            raise serializers.ValidationError("Обязательное поле.")
        return value.strip()

    def validate_phone(self, value):
        if value and not is_valid_phone(value):
            raise serializers.ValidationError(PHONE_ERROR)
        return value

    def validate_nationality(self, value):
        return value.upper()


class GoogleLoginSerializer(serializers.Serializer):
    credential = serializers.CharField()


class AuthResponseSerializer(serializers.Serializer):
    access = serializers.CharField()
    user = UserSerializer()


class AdminUserCreateSerializer(serializers.ModelSerializer):
    agency_id = serializers.PrimaryKeyRelatedField(
        source="agency", queryset=Agency.objects.all(), required=False, allow_null=True
    )

    class Meta:
        model = User
        fields = ["email", "first_name", "last_name", "role", "agency_id"]
        extra_kwargs = {
            "email": {"validators": [], "error_messages": {"invalid": "Некорректный email."}},
            "role": {"required": False},
        }

    def validate_email(self, value):
        return value.lower()


class AdminUserUpdateSerializer(serializers.ModelSerializer):
    agency_id = serializers.PrimaryKeyRelatedField(
        source="agency", queryset=Agency.objects.all(), required=False, allow_null=True
    )

    class Meta:
        model = User
        fields = ["role", "is_active", "agency_id"]

    def validate(self, attrs):
        me = self.context["request"].user
        if self.instance.pk == me.pk and (
            ("role" in attrs and attrs["role"] != User.Role.ADMIN) or attrs.get("is_active") is False
        ):
            raise serializers.ValidationError({"detail": "Нельзя понизить или заблокировать самого себя."})
        return attrs
