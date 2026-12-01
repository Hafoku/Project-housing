from django.contrib import admin

from .models import Bed, Neighborhood, Property, Room


class RoomInline(admin.TabularInline):
    model = Room
    extra = 0
    show_change_link = True


@admin.register(Property)
class PropertyAdmin(admin.ModelAdmin):
    list_display = ["title", "neighborhood", "property_type", "price", "agency", "status", "created_at"]
    list_filter = ["status", "property_type", "neighborhood", "agency"]
    search_fields = ["title", "address", "external_id"]
    autocomplete_fields = ["agency"]
    inlines = [RoomInline]


class BedInline(admin.TabularInline):
    model = Bed
    extra = 0


@admin.register(Room)
class RoomAdmin(admin.ModelAdmin):
    list_display = ["name", "property", "price"]
    search_fields = ["name", "property__title"]
    inlines = [BedInline]


@admin.register(Neighborhood)
class NeighborhoodAdmin(admin.ModelAdmin):
    list_display = ["name", "city"]
    search_fields = ["name"]
