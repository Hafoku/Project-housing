import re

PHONE_RE = re.compile(r"^\+?[0-9 ()-]{7,20}$")
PHONE_ERROR = "Некорректный номер телефона."


def is_valid_phone(value: str) -> bool:
    return bool(PHONE_RE.match(value or ""))
