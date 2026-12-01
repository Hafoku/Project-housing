from django.core.management.base import BaseCommand

from apps.bookings.services import refresh_occupancy_statuses


class Command(BaseCommand):
    help = "Обновляет статусы заселений по датам (для запуска по cron без Celery)."

    def handle(self, *args, **options):
        started, finished = refresh_occupancy_statuses()
        self.stdout.write(self.style.SUCCESS(f"Заселились: {started}, выехали: {finished}"))
