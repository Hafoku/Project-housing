from celery import shared_task

from .services import refresh_occupancy_statuses as _refresh


@shared_task
def refresh_occupancy_statuses():
    return _refresh()
