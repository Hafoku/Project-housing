from django.conf import settings
from django.contrib.auth import get_user_model
from django.db import transaction
from rest_framework.exceptions import PermissionDenied
from rest_framework_simplejwt.tokens import AccessToken

from apps.common.exceptions import BadRequest
from apps.common.services import audit

from .google import GoogleTokenError, verify_google_credential

User = get_user_model()

DEMO_PREFIX = "demo:"


def _demo_user(role: str):
    if role not in User.Role.values:
        raise BadRequest("Неизвестная роль.")
    user = User.objects.filter(role=role, is_active=True).order_by("date_joined").first()
    if user is None:
        raise BadRequest(f"Нет пользователя с ролью {role}. Запустите `manage.py seed_demo`.")
    return user


@transaction.atomic
def _google_user(claims: dict):
    sub, email = claims["sub"], claims["email"].lower()
    user = User.objects.filter(google_sub=sub).first() or User.objects.filter(email__iexact=email).first()
    if user is None:
        # Роль по умолчанию — студент. Google-аккаунт сам по себе не даёт прав агентства/оператора/админа.
        return User.objects.create_user(
            email=email,
            first_name=claims.get("given_name", ""),
            last_name=claims.get("family_name", ""),
            avatar_url=claims.get("picture", ""),
            google_sub=sub,
        )
    if user.google_sub is None:
        user.google_sub = sub
        if not user.avatar_url:
            user.avatar_url = claims.get("picture", "")
        user.save(update_fields=["google_sub", "avatar_url"])
    return user


def login_with_credential(credential: str):
    if credential.startswith(DEMO_PREFIX):
        if not settings.DEMO_MODE:
            raise BadRequest("Демо-вход отключён.")
        user = _demo_user(credential[len(DEMO_PREFIX) :])
    else:
        try:
            claims = verify_google_credential(credential)
        except GoogleTokenError as exc:
            raise BadRequest(str(exc)) from exc
        user = _google_user(claims)
    if not user.is_active:
        raise PermissionDenied("Аккаунт заблокирован.")
    audit(user, "auth.login", user.email)
    return str(AccessToken.for_user(user)), user


@transaction.atomic
def anonymize_user(user) -> None:
    """GDPR: обезличиваем вместо удаления, чтобы история бронирований оставалась консистентной."""
    short = str(user.pk)[:8]
    user.first_name, user.last_name = "Удалённый", "пользователь"
    user.email = f"deleted-{short}@anon.invalid"
    user.phone = user.university = user.avatar_url = ""
    user.google_sub = None
    user.is_active = False
    user.set_unusable_password()
    user.save()
    audit(user, "user.anonymized", str(user.pk))
