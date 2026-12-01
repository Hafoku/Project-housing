from django.conf import settings
from google.auth.transport import requests as google_requests
from google.oauth2 import id_token

_request = google_requests.Request()


class GoogleTokenError(Exception):
    pass


def verify_google_credential(credential: str) -> dict:
    """Проверяет подпись/aud/срок Google ID-токена. Возвращает claims (sub, email, given_name, ...)."""
    if not settings.GOOGLE_CLIENT_ID:
        raise GoogleTokenError("Вход через Google не настроен на сервере (GOOGLE_CLIENT_ID).")
    try:
        claims = id_token.verify_oauth2_token(credential, _request, settings.GOOGLE_CLIENT_ID)
    except ValueError as exc:
        raise GoogleTokenError("Недействительный токен Google.") from exc
    if not claims.get("email") or not claims.get("email_verified"):
        raise GoogleTokenError("Email Google-аккаунта не подтверждён.")
    return claims
