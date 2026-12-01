from django.contrib import admin

from .models import Chat, Message


class MessageInline(admin.TabularInline):
    model = Message
    extra = 0
    readonly_fields = ["sender", "text", "sent_at", "read_at"]


@admin.register(Chat)
class ChatAdmin(admin.ModelAdmin):
    list_display = ["title", "operator", "related_type", "updated_at"]
    list_filter = ["related_type"]
    search_fields = ["title"]
    filter_horizontal = ["participants"]
    inlines = [MessageInline]
