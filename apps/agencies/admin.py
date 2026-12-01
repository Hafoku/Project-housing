from django.contrib import admin

from .models import Agency, Integration, SyncLog


@admin.register(Agency)
class AgencyAdmin(admin.ModelAdmin):
    list_display = ["name", "mode", "status", "verified", "phone", "email", "created_at"]
    list_filter = ["status", "mode", "verified"]
    search_fields = ["name", "email", "phone"]


class SyncLogInline(admin.TabularInline):
    model = SyncLog
    extra = 0
    readonly_fields = ["started_at", "finished_at", "status", "created", "updated", "archived", "message"]


@admin.register(Integration)
class IntegrationAdmin(admin.ModelAdmin):
    list_display = ["agency", "kind", "endpoint", "status", "last_sync_at", "last_sync_status"]
    list_filter = ["kind", "status"]
    inlines = [SyncLogInline]
