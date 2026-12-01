from django.contrib import admin

from .models import AuditLog, ContactMessage


@admin.register(AuditLog)
class AuditLogAdmin(admin.ModelAdmin):
    list_display = ["created_at", "actor_email", "action", "target"]
    list_filter = ["action"]
    search_fields = ["actor_email", "action", "target"]
    readonly_fields = [f.name for f in AuditLog._meta.fields]

    def has_add_permission(self, request):
        return False


@admin.register(ContactMessage)
class ContactMessageAdmin(admin.ModelAdmin):
    list_display = ["created_at", "name", "email", "subject"]
    search_fields = ["name", "email", "subject", "message"]
