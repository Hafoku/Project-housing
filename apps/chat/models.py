from django.conf import settings
from django.db import models
from django.utils import timezone

from apps.common.models import UUIDModel


class Chat(UUIDModel):
    class Related(models.TextChoices):
        VIEWING = "viewing"
        RENTAL = "rental"

    title = models.CharField(max_length=200)
    participants = models.ManyToManyField(settings.AUTH_USER_MODEL, related_name="chats", blank=True)
    operator = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.SET_NULL, null=True, blank=True, related_name="assigned_chats"
    )
    property = models.ForeignKey(
        "properties.Property", on_delete=models.SET_NULL, null=True, blank=True, related_name="+"
    )
    related_type = models.CharField(max_length=10, choices=Related.choices, null=True, blank=True)  # noqa: DJ001 — фронт ждёт null / уникальность только среди непустых
    related_id = models.UUIDField(null=True, blank=True)
    related_label = models.CharField(max_length=200, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(default=timezone.now, db_index=True)

    class Meta:
        ordering = ["-updated_at"]
        verbose_name = "диалог"
        verbose_name_plural = "диалоги"

    def __str__(self):
        return self.title


class Message(UUIDModel):
    chat = models.ForeignKey(Chat, on_delete=models.CASCADE, related_name="messages")
    sender = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="messages")
    text = models.TextField(max_length=2000)
    sent_at = models.DateTimeField(auto_now_add=True, db_index=True)
    read_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        ordering = ["sent_at"]
        verbose_name = "сообщение"
        verbose_name_plural = "сообщения"
