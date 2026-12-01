from celery import shared_task

from .integrations import run_sync
from .models import Integration


@shared_task
def sync_all_integrations():
    for integration in Integration.objects.exclude(status=Integration.Status.PAUSED).exclude(
        kind=Integration.Kind.WEBHOOK
    ):
        run_sync(integration)
