from django.conf import settings
from rest_framework import serializers

from apps.agencies.serializers import AgencySummarySerializer

from .models import Neighborhood, Property


class NeighborhoodSerializer(serializers.ModelSerializer):
    class Meta:
        model = Neighborhood
        fields = ["id", "name", "city"]


# ---------- чтение (вычисляемые поля навешивает availability.compute) ----------


class BedOutSerializer(serializers.Serializer):
    id = serializers.UUIDField()
    room_id = serializers.UUIDField()
    name = serializers.CharField()
    is_occupied = serializers.BooleanField()


class RoomOutSerializer(serializers.Serializer):
    id = serializers.UUIDField()
    property_id = serializers.UUIDField()
    name = serializers.CharField()
    area_m2 = serializers.FloatField(allow_null=True)
    price = serializers.DecimalField(max_digits=10, decimal_places=2, allow_null=True)
    beds = BedOutSerializer(many=True)
    is_occupied = serializers.BooleanField()
    available_beds = serializers.IntegerField()


class CountryCountSerializer(serializers.Serializer):
    country = serializers.CharField()
    count = serializers.IntegerField()


AVAILABILITY_CHOICES = ["available", "limited", "full", "inactive"]


class PropertySerializer(serializers.ModelSerializer):
    rooms = RoomOutSerializer(source="rooms_data", many=True, read_only=True)
    agency = AgencySummarySerializer(read_only=True)
    total_rooms = serializers.IntegerField(read_only=True)
    total_beds = serializers.IntegerField(read_only=True)
    available_rooms = serializers.IntegerField(read_only=True)
    available_beds = serializers.IntegerField(read_only=True)
    availability = serializers.ChoiceField(choices=AVAILABILITY_CHOICES, read_only=True)
    residents_by_country = CountryCountSerializer(many=True, read_only=True)

    class Meta:
        model = Property
        fields = [
            "id",
            "title",
            "description",
            "address",
            "city",
            "neighborhood",
            "latitude",
            "longitude",
            "price",
            "deposit",
            "property_type",
            "total_rooms",
            "total_beds",
            "available_rooms",
            "available_beds",
            "area_m2",
            "floor",
            "total_floors",
            "furnished",
            "utilities_included",
            "amenities",
            "images",
            "rooms",
            "agency",
            "show_agency_contacts",
            "status",
            "availability",
            "residents_by_country",
            "min_stay_months",
            "rental_terms",
            "external_id",
            "created_at",
            "updated_at",
        ]
        read_only_fields = fields


class PropertyMapSerializer(serializers.ModelSerializer):
    total_rooms = serializers.IntegerField(read_only=True)
    total_beds = serializers.IntegerField(read_only=True)
    available_rooms = serializers.IntegerField(read_only=True)
    available_beds = serializers.IntegerField(read_only=True)
    availability = serializers.ChoiceField(choices=AVAILABILITY_CHOICES, read_only=True)
    image = serializers.SerializerMethodField()

    class Meta:
        model = Property
        fields = [
            "id",
            "title",
            "latitude",
            "longitude",
            "price",
            "property_type",
            "neighborhood",
            "available_rooms",
            "total_rooms",
            "available_beds",
            "total_beds",
            "availability",
            "image",
        ]
        read_only_fields = fields

    def get_image(self, obj) -> str:
        return obj.images[0] if obj.images else ""


class PropertyShortSerializer(serializers.ModelSerializer):
    image = serializers.SerializerMethodField()

    class Meta:
        model = Property
        fields = ["id", "title", "image", "price", "address"]
        read_only_fields = fields

    def get_image(self, obj) -> str:
        return obj.images[0] if obj.images else ""


# ---------- запись ----------


class BedWriteSerializer(serializers.Serializer):
    id = serializers.UUIDField(required=False)
    name = serializers.CharField(max_length=20)


class RoomWriteSerializer(serializers.Serializer):
    id = serializers.UUIDField(required=False)
    name = serializers.CharField(max_length=50)
    area_m2 = serializers.FloatField(required=False, allow_null=True, min_value=0)
    price = serializers.DecimalField(max_digits=10, decimal_places=2, required=False, allow_null=True, min_value=0)
    beds = BedWriteSerializer(many=True, required=False)


class ImageUrlField(serializers.CharField):
    def to_internal_value(self, data):
        value = super().to_internal_value(data)
        if not value.startswith(("http://", "https://", "/")):
            raise serializers.ValidationError("Некорректный URL изображения.")
        return value


class PropertyWriteSerializer(serializers.ModelSerializer):
    amenities = serializers.ListField(child=serializers.CharField(max_length=50), required=False)
    images = serializers.ListField(child=ImageUrlField(max_length=1000), required=False, max_length=30)
    rooms = RoomWriteSerializer(many=True, required=False)
    agency_id = serializers.UUIDField(required=False, write_only=True)
    status = serializers.ChoiceField(choices=Property.Status.choices, required=False)

    class Meta:
        model = Property
        fields = [
            "title",
            "description",
            "address",
            "neighborhood",
            "latitude",
            "longitude",
            "price",
            "deposit",
            "property_type",
            "area_m2",
            "floor",
            "total_floors",
            "furnished",
            "utilities_included",
            "amenities",
            "images",
            "min_stay_months",
            "rental_terms",
            "show_agency_contacts",
            "rooms",
            "agency_id",
            "status",
        ]

    def validate_price(self, value):
        if value is None or value <= 0:
            raise serializers.ValidationError("Цена должна быть больше нуля.")
        return value

    def validate_latitude(self, value):
        lo, hi = settings.CITY_LAT_RANGE
        if not lo <= value <= hi:
            raise serializers.ValidationError(f"Координаты вне города {settings.PLATFORM_CITY}.")
        return value

    def validate_longitude(self, value):
        lo, hi = settings.CITY_LNG_RANGE
        if not lo <= value <= hi:
            raise serializers.ValidationError(f"Координаты вне города {settings.PLATFORM_CITY}.")
        return value

    def validate_rooms(self, value):
        if not value:
            raise serializers.ValidationError("Добавьте хотя бы одну комнату.")
        return value

    def validate(self, attrs):
        if self.instance is None and "rooms" not in attrs:
            raise serializers.ValidationError({"rooms": ["Добавьте хотя бы одну комнату."]})
        return attrs


class ModerateSerializer(serializers.Serializer):
    decision = serializers.ChoiceField(choices=["approve", "reject"])
    reason = serializers.CharField(required=False, allow_blank=True, allow_null=True)


class BedStateSerializer(serializers.Serializer):
    is_occupied = serializers.BooleanField()
