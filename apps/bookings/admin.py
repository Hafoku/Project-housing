from django.contrib import admin

from .models import Occupancy, RentalRequest, Reservation, ViewingRequest, ViewingSlot

RESOURCE_FIELDS = ["property", "room", "bed", "user"]


@admin.register(ViewingSlot)
class ViewingSlotAdmin(admin.ModelAdmin):
    list_display = ["property", "date", "start_time", "end_time", "capacity"]
    list_filter = ["date"]
    raw_id_fields = ["property"]


@admin.register(ViewingRequest)
class ViewingRequestAdmin(admin.ModelAdmin):
    list_display = ["property", "user", "preferred_date", "preferred_time", "status", "created_at"]
    list_filter = ["status"]
    raw_id_fields = ["property", "user", "slot", "operator"]


@admin.register(RentalRequest)
class RentalRequestAdmin(admin.ModelAdmin):
    list_display = ["property", "resource_label", "user", "start_date", "end_date", "status", "created_at"]
    list_filter = ["status", "resource_type"]
    raw_id_fields = RESOURCE_FIELDS + ["operator", "chat"]


@admin.register(Reservation)
class ReservationAdmin(admin.ModelAdmin):
    list_display = ["property", "resource_label", "user", "start_date", "end_date", "status"]
    list_filter = ["status", "resource_type"]
    raw_id_fields = RESOURCE_FIELDS + ["rental_request"]


@admin.register(Occupancy)
class OccupancyAdmin(admin.ModelAdmin):
    list_display = ["property", "resource_label", "user", "start_date", "end_date", "status"]
    list_filter = ["status", "resource_type"]
    raw_id_fields = RESOURCE_FIELDS + ["reservation"]
