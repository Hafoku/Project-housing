from rest_framework import serializers

from apps.properties.serializers import PropertyShortSerializer
from apps.users.serializers import UserShortSerializer

from .models import Occupancy, RentalRequest, Reservation, ResourceType, ViewingRequest, ViewingSlot

HHMM = "%H:%M"


class ViewingSlotSerializer(serializers.ModelSerializer):
    property_id = serializers.UUIDField()
    start_time = serializers.TimeField(format=HHMM)
    end_time = serializers.TimeField(format=HHMM)
    booked = serializers.IntegerField(read_only=True, default=0)
    is_available = serializers.SerializerMethodField()

    class Meta:
        model = ViewingSlot
        fields = ["id", "property_id", "date", "start_time", "end_time", "capacity", "booked", "is_available"]
        read_only_fields = ["id", "booked", "is_available"]
        extra_kwargs = {"capacity": {"required": False}}

    def get_is_available(self, obj) -> bool:
        return getattr(obj, "booked", 0) < obj.capacity


class _WithUserProperty(serializers.ModelSerializer):
    user_id = serializers.UUIDField(read_only=True)
    user = UserShortSerializer(read_only=True)
    property_id = serializers.UUIDField(read_only=True)
    property = PropertyShortSerializer(read_only=True)


class ViewingRequestSerializer(_WithUserProperty):
    slot_id = serializers.UUIDField(read_only=True)
    operator_id = serializers.UUIDField(read_only=True)
    preferred_time = serializers.TimeField(format=HHMM, read_only=True)

    class Meta:
        model = ViewingRequest
        fields = [
            "id",
            "user_id",
            "user",
            "property_id",
            "property",
            "slot_id",
            "preferred_date",
            "preferred_time",
            "status",
            "operator_id",
            "phone",
            "comment",
            "created_at",
        ]
        read_only_fields = fields


class ViewingCreateSerializer(serializers.Serializer):
    property_id = serializers.UUIDField()
    slot_id = serializers.UUIDField(required=False, allow_null=True)
    phone = serializers.CharField(required=False, allow_blank=True, max_length=32)
    comment = serializers.CharField(required=False, allow_blank=True, max_length=1000)


class RentalRequestSerializer(_WithUserProperty):
    room_id = serializers.UUIDField(read_only=True)
    bed_id = serializers.UUIDField(read_only=True)
    operator_id = serializers.UUIDField(read_only=True)
    chat_id = serializers.UUIDField(read_only=True)

    class Meta:
        model = RentalRequest
        fields = [
            "id",
            "user_id",
            "user",
            "property_id",
            "property",
            "resource_type",
            "room_id",
            "bed_id",
            "resource_label",
            "start_date",
            "end_date",
            "status",
            "operator_id",
            "message",
            "chat_id",
            "created_at",
        ]
        read_only_fields = fields


class RentalCreateSerializer(serializers.Serializer):
    property_id = serializers.UUIDField()
    resource_type = serializers.ChoiceField(choices=ResourceType.choices, required=False, allow_null=True)
    resource_id = serializers.UUIDField(required=False, allow_null=True)
    start_date = serializers.DateField(required=False, allow_null=True)
    end_date = serializers.DateField(required=False, allow_null=True)
    message = serializers.CharField(required=False, allow_blank=True, max_length=2000)


class ReservationSerializer(_WithUserProperty):
    rental_request_id = serializers.UUIDField(read_only=True)
    resource_id = serializers.UUIDField(read_only=True)

    class Meta:
        model = Reservation
        fields = [
            "id",
            "rental_request_id",
            "user_id",
            "user",
            "property_id",
            "property",
            "resource_type",
            "resource_id",
            "resource_label",
            "start_date",
            "end_date",
            "status",
            "created_at",
        ]
        read_only_fields = fields


class ReservationCreateSerializer(serializers.Serializer):
    user_id = serializers.UUIDField()
    property_id = serializers.UUIDField()
    resource_type = serializers.ChoiceField(choices=ResourceType.choices)
    resource_id = serializers.UUIDField()
    start_date = serializers.DateField()
    end_date = serializers.DateField()

    def validate(self, attrs):
        if attrs["end_date"] <= attrs["start_date"]:
            raise serializers.ValidationError({"end_date": ["Дата окончания должна быть позже даты начала."]})
        return attrs


class OccupancySerializer(_WithUserProperty):
    reservation_id = serializers.UUIDField(read_only=True)
    resource_id = serializers.UUIDField(read_only=True)

    class Meta:
        model = Occupancy
        fields = [
            "id",
            "reservation_id",
            "user_id",
            "user",
            "property_id",
            "property",
            "resource_type",
            "resource_id",
            "resource_label",
            "start_date",
            "end_date",
            "status",
        ]
        read_only_fields = fields


class OccupancyCreateSerializer(serializers.Serializer):
    reservation_id = serializers.UUIDField()


class ViewingStatusSerializer(serializers.Serializer):
    status = serializers.ChoiceField(choices=ViewingRequest.Status.choices)


class RentalStatusSerializer(serializers.Serializer):
    status = serializers.ChoiceField(choices=RentalRequest.Status.choices)


class ReservationStatusSerializer(serializers.Serializer):
    status = serializers.ChoiceField(choices=Reservation.Status.choices)


class OccupancyStatusSerializer(serializers.Serializer):
    status = serializers.ChoiceField(choices=Occupancy.Status.choices)
