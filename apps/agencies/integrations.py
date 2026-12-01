"""Импорт объявлений агентства из внешнего источника (§6.1).

Источник отдаёт список объектов (JSON-массив, {"results": [...]} или CSV с заголовком).
Поля — как в PropertyPayload (camelCase или snake_case), ключ сопоставления — externalId.
Новые объекты попадают на модерацию, существующие обновляются, пропавшие из выгрузки — архивируются.
При ошибке источника ничего не меняется.
"""

import csv
import io
import json
import urllib.request
from urllib.parse import urlparse

from django.conf import settings
from django.db import transaction
from django.utils import timezone
from djangorestframework_camel_case.util import underscoreize

from .models import Integration, SyncLog

MAX_BYTES = 5 * 1024 * 1024
SIMPLE_FIELDS = {
    "title",
    "description",
    "address",
    "neighborhood",
    "latitude",
    "longitude",
    "price",
    "deposit",
    "property_type",
    "area_m2",
    "floor",
    "total_floors",
    "furnished",
    "utilities_included",
    "amenities",
    "images",
    "min_stay_months",
    "rental_terms",
}
BOOL_FIELDS = {"furnished", "utilities_included"}
LIST_FIELDS = {"amenities", "images"}


class SourceError(Exception):
    pass


def fetch(endpoint: str) -> bytes:
    if urlparse(endpoint).scheme not in ("http", "https"):
        raise SourceError("Поддерживаются только http(s)-источники.")
    req = urllib.request.Request(endpoint, headers={"User-Agent": "domik-sync/1.0", "Accept": "*/*"})
    try:
        with urllib.request.urlopen(req, timeout=settings.INTEGRATION_TIMEOUT) as resp:  # noqa: S310 — схема проверена
            data = resp.read(MAX_BYTES + 1)
    except OSError as exc:
        raise SourceError(f"Источник недоступен ({exc.__class__.__name__}).") from exc
    if len(data) > MAX_BYTES:
        raise SourceError("Выгрузка больше 5 МБ.")
    return data


def parse(kind: str, raw: bytes) -> list[dict]:
    try:
        if kind == Integration.Kind.CSV:
            rows = list(csv.DictReader(io.StringIO(raw.decode("utf-8-sig"))))
        else:
            payload = json.loads(raw)
            rows = payload.get("results", payload.get("items")) if isinstance(payload, dict) else payload
    except (ValueError, UnicodeDecodeError) as exc:
        raise SourceError("Не удалось разобрать выгрузку.") from exc
    if not isinstance(rows, list):
        raise SourceError("Ожидался список объектов.")
    return [underscoreize(r) for r in rows if isinstance(r, dict)]


def normalize(row: dict) -> dict:
    data = {k: v for k, v in row.items() if k in SIMPLE_FIELDS and v not in (None, "")}
    for k in BOOL_FIELDS & data.keys():
        if isinstance(data[k], str):
            data[k] = data[k].strip().lower() in ("1", "true", "yes", "да")
    for k in LIST_FIELDS & data.keys():
        if isinstance(data[k], str):
            data[k] = [x.strip() for x in data[k].split("|") if x.strip()]
    return data


def run_sync(integration: Integration) -> SyncLog:
    from apps.properties.models import Property
    from apps.properties.services import create_default_rooms

    started = timezone.now()
    log = SyncLog(integration=integration, started_at=started)
    try:
        if integration.kind == Integration.Kind.WEBHOOK:
            raise SourceError("Webhook-интеграция не опрашивается — источник присылает данные сам.")
        rows = parse(integration.kind, fetch(integration.endpoint))
        errors = []
        with transaction.atomic():
            seen = set()
            existing = {
                p.external_id: p for p in Property.objects.filter(agency=integration.agency).exclude(external_id=None)
            }
            for i, row in enumerate(rows, 1):
                ext = str(row.get("external_id") or row.get("id") or "").strip()
                data = normalize(row)
                if not ext:
                    errors.append(f"строка {i}: нет externalId")
                    continue
                seen.add(ext)
                prop = existing.get(ext)
                try:
                    if prop is None:
                        missing = {
                            "title",
                            "address",
                            "neighborhood",
                            "price",
                            "property_type",
                            "latitude",
                            "longitude",
                        } - data.keys()
                        if missing:
                            errors.append(f"{ext}: нет полей {', '.join(sorted(missing))}")
                            continue
                        with transaction.atomic():
                            prop = Property(
                                agency=integration.agency,
                                external_id=ext,
                                status=Property.Status.PENDING_MODERATION,
                                **data,
                            )
                            prop.full_clean()
                            prop.save()
                            create_default_rooms(prop)
                        log.created += 1
                    else:
                        with transaction.atomic():
                            for k, v in data.items():
                                setattr(prop, k, v)
                            prop.full_clean()
                            prop.save()
                        log.updated += 1
                except Exception as exc:  # noqa: BLE001 — одна битая строка не должна ронять всю синхронизацию
                    errors.append(f"{ext}: {exc}"[:200])
            log.archived = (
                Property.objects.filter(
                    agency=integration.agency, status__in=[Property.Status.ACTIVE, Property.Status.UNAVAILABLE]
                )
                .exclude(external_id=None)
                .exclude(external_id__in=seen)
                .update(status=Property.Status.ARCHIVED, updated_at=timezone.now())
            )
        log.status = SyncLog.Status.PARTIAL if errors else SyncLog.Status.SUCCESS
        summary = f"Создано {log.created}, обновлено {log.updated}, в архив {log.archived}."
        log.message = summary + (" Ошибки: " + "; ".join(errors[:10]) if errors else "")
    except SourceError as exc:
        log.status = SyncLog.Status.FAILED
        log.message = f"{exc} Существующие объявления не изменены."
    log.finished_at = timezone.now()
    log.save()
    integration.last_sync_at = log.finished_at
    integration.last_sync_status = log.status
    integration.status = Integration.Status.ERROR if log.status == SyncLog.Status.FAILED else Integration.Status.ACTIVE
    integration.save(update_fields=["last_sync_at", "last_sync_status", "status"])
    return log
