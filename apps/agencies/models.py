from django.conf import settings
from django.db import models

from apps.common.models import UUIDModel


class Agency(UUIDModel):
    class Mode(models.TextChoices):
        MANAGED = "managed", "Управление объявлениями"
        CONTACT_ONLY = "contact_only", "Только контакты"

    class Status(models.TextChoices):
        PENDING = "pending", "На проверке"
        APPROVED = "approved", "Одобрено"
        REJECTED = "rejected", "Отклонено"

    name = models.CharField("название", max_length=200)
    mode = models.CharField("режим", max_length=20, choices=Mode.choices, default=Mode.MANAGED)
    phone = models.CharField("телефон", max_length=32)
    email = models.EmailField("email")
    website = models.URLField("сайт", blank=True)
    office_address = models.CharField("адрес офиса", max_length=255, blank=True)
    description = models.TextField("описание", blank=True)
    verified = models.BooleanField("проверено", default=False)
    status = models.CharField("статус", max_length=10, choices=Status.choices, default=Status.PENDING, db_index=True)
    created_by = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.SET_NULL, null=True, blank=True, related_name="+"
    )
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["name"]
        verbose_name = "агентство"
        verbose_name_plural = "агентства"

    def __str__(self):
        return self.name


class Integration(UUIDModel):
    class Kind(models.TextChoices):
        REST_API = "rest_api", "REST API"
        WEBHOOK = "webhook", "Webhook"
        CSV = "csv", "CSV"
        JSON = "json", "JSON"

    class Status(models.TextChoices):
        ACTIVE = "active"
        PAUSED = "paused"
        ERROR = "error"

    agency = models.ForeignKey(Agency, on_delete=models.CASCADE, related_name="integrations")
    kind = models.CharField(max_length=10, choices=Kind.choices)
    endpoint = models.CharField(max_length=500, blank=True)
    status = models.CharField(max_length=10, choices=Status.choices, default=Status.ACTIVE)
    last_sync_at = models.DateTimeField(null=True, blank=True)
    last_sync_status = models.CharField(max_length=10, blank=True, null=True)  # noqa: DJ001 — фронт ждёт null / уникальность только среди непустых
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["created_at"]
        verbose_name = "интеграция"
        verbose_name_plural = "интеграции"

    def __str__(self):
        return f"{self.agency} ({self.kind})"


class SyncLog(UUIDModel):
    class Status(models.TextChoices):
        SUCCESS = "success"
        PARTIAL = "partial"
        FAILED = "failed"

    integration = models.ForeignKey(Integration, on_delete=models.CASCADE, related_name="logs")
    started_at = models.DateTimeField()
    finished_at = models.DateTimeField()
    status = models.CharField(max_length=10, choices=Status.choices)
    created = models.PositiveIntegerField(default=0)
    updated = models.PositiveIntegerField(default=0)
    archived = models.PositiveIntegerField(default=0)
    message = models.TextField(blank=True)

    class Meta:
        ordering = ["-started_at"]
        verbose_name = "лог синхронизации"
        verbose_name_plural = "логи синхронизации"
