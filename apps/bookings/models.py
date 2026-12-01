import builtins

from django.conf import settings
from django.core.validators import MinValueValidator
from django.db import models
from django.db.models import Count, F, Q

from apps.common.models import UUIDModel


class ResourceType(models.TextChoices):
    PROPERTY = "property", "Объект целиком"
    ROOM = "room", "Комната"
    BED = "bed", "Место"


class ApiQuerySet(models.QuerySet):
    def for_api(self):
        return self.select_related("user", "property")


class ResourceMixin(models.Model):
    """Арендуемый ресурс: объект целиком / комната / место. Для места room тоже заполнен."""

    property = models.ForeignKey("properties.Property", on_delete=models.PROTECT, related_name="+")
    resource_type = models.CharField(max_length=10, choices=ResourceType.choices)
    room = models.ForeignKey("properties.Room", on_delete=models.PROTECT, null=True, blank=True, related_name="+")
    bed = models.ForeignKey("properties.Bed", on_delete=models.PROTECT, null=True, blank=True, related_name="+")
    resource_label = models.CharField(max_length=100)
    start_date = models.DateField()
    end_date = models.DateField()

    class Meta:
        abstract = True

    @builtins.property  # поле `property` перекрывает встроенный декоратор
    def resource_id(self):
        return {"property": self.property_id, "room": self.room_id}.get(self.resource_type, self.bed_id)


# ---------------------------------------------------------------- просмотры


class SlotQuerySet(models.QuerySet):
    def with_booked(self):
        return self.annotate(
            booked=Count("viewings", filter=Q(viewings__status__in=ViewingRequest.SLOT_TAKING_STATUSES))
        ).order_by("date", "start_time")


class ViewingSlot(UUIDModel):
    property = models.ForeignKey("properties.Property", on_delete=models.CASCADE, related_name="viewing_slots")
    date = models.DateField(db_index=True)
    start_time = models.TimeField()
    end_time = models.TimeField()
    capacity = models.PositiveSmallIntegerField(default=1, validators=[MinValueValidator(1)])

    objects = SlotQuerySet.as_manager()

    class Meta:
        ordering = ["date", "start_time"]
        constraints = [models.CheckConstraint(condition=Q(end_time__gt=F("start_time")), name="slot_time_order")]
        verbose_name = "слот просмотра"
        verbose_name_plural = "слоты просмотров"

    def __str__(self):
        return f"{self.property} {self.date} {self.start_time:%H:%M}"


class ViewingRequest(UUIDModel):
    class Status(models.TextChoices):
        PENDING = "pending", "Ожидает"
        CONFIRMED = "confirmed", "Подтверждён"
        REJECTED = "rejected", "Отклонён"
        CANCELLED = "cancelled", "Отменён"
        COMPLETED = "completed", "Состоялся"

    SLOT_TAKING_STATUSES = (Status.PENDING, Status.CONFIRMED, Status.COMPLETED)
    OPEN_STATUSES = (Status.PENDING, Status.CONFIRMED)
    CLOSED_STATUSES = (Status.CANCELLED, Status.REJECTED, Status.COMPLETED)

    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="viewings")
    property = models.ForeignKey("properties.Property", on_delete=models.CASCADE, related_name="viewings")
    slot = models.ForeignKey(ViewingSlot, on_delete=models.PROTECT, null=True, blank=True, related_name="viewings")
    preferred_date = models.DateField()
    preferred_time = models.TimeField()
    status = models.CharField(max_length=10, choices=Status.choices, default=Status.PENDING, db_index=True)
    operator = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.SET_NULL, null=True, blank=True, related_name="+"
    )
    phone = models.CharField(max_length=32, blank=True)
    comment = models.TextField(blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    objects = ApiQuerySet.as_manager()

    class Meta:
        ordering = ["-created_at"]
        verbose_name = "запись на просмотр"
        verbose_name_plural = "записи на просмотр"

    def __str__(self):
        return f"{self.property} · {self.preferred_date} {self.preferred_time:%H:%M}"


# ---------------------------------------------------------------- аренда


class RentalRequest(UUIDModel, ResourceMixin):
    class Status(models.TextChoices):
        PENDING = "pending", "Новая"
        UNDER_REVIEW = "under_review", "На рассмотрении"
        APPROVED = "approved", "Одобрена"
        REJECTED = "rejected", "Отклонена"
        CANCELLED = "cancelled", "Отменена"

    OPEN_STATUSES = (Status.PENDING, Status.UNDER_REVIEW)

    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="rental_requests")
    status = models.CharField(max_length=15, choices=Status.choices, default=Status.PENDING, db_index=True)
    operator = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.SET_NULL, null=True, blank=True, related_name="+"
    )
    message = models.TextField(blank=True)
    chat = models.ForeignKey("chat.Chat", on_delete=models.SET_NULL, null=True, blank=True, related_name="+")
    created_at = models.DateTimeField(auto_now_add=True)

    objects = ApiQuerySet.as_manager()

    class Meta:
        ordering = ["-created_at"]
        verbose_name = "заявка на аренду"
        verbose_name_plural = "заявки на аренду"

    def __str__(self):
        return f"{self.property} · {self.resource_label} ({self.status})"


class Reservation(UUIDModel, ResourceMixin):
    class Status(models.TextChoices):
        PENDING_CONFIRMATION = "pending_confirmation", "Ожидает подтверждения"
        CONFIRMED = "confirmed", "Подтверждена"
        CANCELLED = "cancelled", "Отменена"
        EXPIRED = "expired", "Истекла"

    rental_request = models.ForeignKey(
        RentalRequest, on_delete=models.SET_NULL, null=True, blank=True, related_name="reservations"
    )
    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="reservations")
    status = models.CharField(max_length=25, choices=Status.choices, default=Status.CONFIRMED, db_index=True)
    created_at = models.DateTimeField(auto_now_add=True)

    objects = ApiQuerySet.as_manager()

    class Meta:
        ordering = ["-created_at"]
        indexes = [models.Index(fields=["property", "start_date", "end_date"])]
        verbose_name = "резервация"
        verbose_name_plural = "резервации"

    def __str__(self):
        return f"{self.property} · {self.resource_label} {self.start_date}–{self.end_date}"


class Occupancy(UUIDModel, ResourceMixin):
    class Status(models.TextChoices):
        SCHEDULED = "scheduled", "Запланировано"
        ACTIVE = "active", "Проживает"
        COMPLETED = "completed", "Выехал"
        CANCELLED = "cancelled", "Отменено"

    BLOCKING_STATUSES = (Status.SCHEDULED, Status.ACTIVE)

    reservation = models.ForeignKey(
        Reservation, on_delete=models.SET_NULL, null=True, blank=True, related_name="occupancies"
    )
    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="occupancies")
    status = models.CharField(max_length=10, choices=Status.choices, default=Status.SCHEDULED, db_index=True)
    created_at = models.DateTimeField(auto_now_add=True)

    objects = ApiQuerySet.as_manager()

    class Meta:
        ordering = ["-start_date"]
        indexes = [models.Index(fields=["property", "start_date", "end_date"])]
        verbose_name = "заселение"
        verbose_name_plural = "заселения"

    def __str__(self):
        return f"{self.user} · {self.resource_label} {self.start_date}–{self.end_date}"
