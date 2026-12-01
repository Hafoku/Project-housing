from rest_framework import status
from rest_framework.exceptions import APIException


class Conflict(APIException):
    """409 — ресурс занят / дубликат. Тело: {"detail": "..."}."""

    status_code = status.HTTP_409_CONFLICT
    default_detail = "Конфликт с текущим состоянием."
    default_code = "conflict"


class BadRequest(APIException):
    """400 с одной строкой {"detail": "..."} (в отличие от ValidationError, который отдаёт список)."""

    status_code = status.HTTP_400_BAD_REQUEST
    default_detail = "Некорректный запрос."
    default_code = "bad_request"


def exception_handler(exc, context):
    """DRF-обработчик + страховка: Django ValidationError (например, кривой UUID в фильтре) → 400, а не 500."""
    from django.core.exceptions import ValidationError as DjangoValidationError
    from rest_framework.views import exception_handler as drf_handler

    if isinstance(exc, DjangoValidationError):
        exc = BadRequest("; ".join(exc.messages))
    return drf_handler(exc, context)


UUID_LOOKUP = "[0-9a-fA-F-]{36}"
