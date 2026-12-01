import uuid

from django.conf import settings
from django.db import models


class UUIDModel(models.Model):
    """Фронт работает со строковыми id — используем UUID везде."""

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)

    class Meta:
        abstract = True


class AuditLog(UUIDModel):
    actor = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.SET_NULL, null=True, blank=True)
    actor_email = models.CharField(max_length=254, default="system")
    action = models.CharField(max_length=100, db_index=True)
    target = models.CharField(max_length=500, blank=True)
    created_at = models.DateTimeField(auto_now_add=True, db_index=True)

    class Meta:
        ordering = ["-created_at"]
        verbose_name = "запись аудита"
        verbose_name_plural = "журнал аудита"

    def __str__(self):
        return f"{self.actor_email} {self.action} {self.target}"


class ContactMessage(UUIDModel):
    name = models.CharField(max_length=200)
    email = models.EmailField()
    subject = models.CharField(max_length=200, blank=True)
    message = models.TextField()
    consent = models.BooleanField(default=False)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-created_at"]
        verbose_name = "обращение"
        verbose_name_plural = "обращения с сайта"

    def __str__(self):
        return f"{self.name} <{self.email}>"
