from django.conf import settings
from django.core.validators import MinValueValidator
from django.db import models

from apps.common.models import UUIDModel


def default_city():
    return settings.PLATFORM_CITY


class Neighborhood(UUIDModel):
    name = models.CharField("название", max_length=100)
    city = models.CharField("город", max_length=100, default=default_city)

    class Meta:
        ordering = ["name"]
        constraints = [models.UniqueConstraint(fields=["city", "name"], name="unique_neighborhood")]
        verbose_name = "район"
        verbose_name_plural = "районы"

    def __str__(self):
        return self.name


class Property(UUIDModel):
    class Type(models.TextChoices):
        APARTMENT = "apartment", "Квартира целиком"
        ROOM = "room", "Комнаты"
        SHARED_ROOM = "shared_room", "Места в комнате"

    class Status(models.TextChoices):
        DRAFT = "draft", "Черновик"
        PENDING_MODERATION = "pending_moderation", "На модерации"
        ACTIVE = "active", "Опубликовано"
        REJECTED = "rejected", "Отклонено"
        ARCHIVED = "archived", "В архиве"
        UNAVAILABLE = "unavailable", "Недоступно"

    PUBLIC_STATUSES = (Status.ACTIVE, Status.UNAVAILABLE, Status.ARCHIVED)
    # Какой ресурс арендуется для каждого типа объекта.
    RESOURCE_FOR_TYPE = {Type.APARTMENT: "property", Type.ROOM: "room", Type.SHARED_ROOM: "bed"}

    agency = models.ForeignKey("agencies.Agency", on_delete=models.PROTECT, related_name="properties")
    title = models.CharField("заголовок", max_length=200)
    description = models.TextField("описание", blank=True)
    address = models.CharField("адрес", max_length=255)
    city = models.CharField("город", max_length=100, default=default_city)
    neighborhood = models.CharField("район", max_length=100, db_index=True)
    latitude = models.FloatField("широта")
    longitude = models.FloatField("долгота")
    price = models.DecimalField("цена / мес", max_digits=10, decimal_places=2, validators=[MinValueValidator(0)])
    deposit = models.DecimalField("депозит", max_digits=10, decimal_places=2, null=True, blank=True)
    property_type = models.CharField("тип", max_length=20, choices=Type.choices)
    area_m2 = models.FloatField("площадь, м²", default=0)
    floor = models.SmallIntegerField("этаж", default=0)
    total_floors = models.SmallIntegerField("этажей в доме", default=0)
    furnished = models.BooleanField("с мебелью", default=False)
    utilities_included = models.BooleanField("коммуналка включена", default=False)
    amenities = models.JSONField("удобства", default=list, blank=True)
    images = models.JSONField("фото (URL)", default=list, blank=True)
    min_stay_months = models.PositiveSmallIntegerField("мин. срок, мес", default=1)
    rental_terms = models.TextField("условия аренды", blank=True)
    show_agency_contacts = models.BooleanField("показывать контакты агентства", default=True)
    status = models.CharField(
        "статус", max_length=20, choices=Status.choices, default=Status.PENDING_MODERATION, db_index=True
    )
    external_id = models.CharField("внешний id", max_length=100, null=True, blank=True)  # noqa: DJ001 — фронт ждёт null / уникальность только среди непустых
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["-created_at"]
        constraints = [
            models.UniqueConstraint(
                fields=["agency", "external_id"],
                condition=models.Q(external_id__isnull=False),
                name="unique_external_id",
            )
        ]
        verbose_name = "объект"
        verbose_name_plural = "объекты"

    def __str__(self):
        return self.title

    @property
    def resource_type(self) -> str:
        return self.RESOURCE_FOR_TYPE[self.property_type]


class Room(UUIDModel):
    property = models.ForeignKey(Property, on_delete=models.CASCADE, related_name="rooms")
    name = models.CharField("название", max_length=50)
    area_m2 = models.FloatField("площадь, м²", null=True, blank=True)
    price = models.DecimalField("цена / мес", max_digits=10, decimal_places=2, null=True, blank=True)
    position = models.PositiveSmallIntegerField(default=0)

    class Meta:
        ordering = ["position", "name"]
        verbose_name = "комната"
        verbose_name_plural = "комнаты"

    def __str__(self):
        return f"{self.property} · {self.name}"


class Bed(UUIDModel):
    room = models.ForeignKey(Room, on_delete=models.CASCADE, related_name="beds")
    name = models.CharField("название", max_length=20)
    # Ручная блокировка места агентством/оператором (занято вне платформы).
    is_blocked = models.BooleanField("занято вручную", default=False)
    position = models.PositiveSmallIntegerField(default=0)

    class Meta:
        ordering = ["position", "name"]
        verbose_name = "место"
        verbose_name_plural = "места"

    def __str__(self):
        return f"{self.room} · {self.name}"
