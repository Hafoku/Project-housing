from rest_framework.permissions import BasePermission

STUDENT, AGENCY, OPERATOR, ADMIN = "student", "agency", "operator", "admin"
STAFF_ROLES = (OPERATOR, ADMIN)


def is_staff_role(user) -> bool:
    return bool(user and user.is_authenticated and user.role in STAFF_ROLES)


def has_role(user, *roles) -> bool:
    return bool(user and user.is_authenticated and user.role in roles)


def role_permission(*roles):
    """Permission-класс «пользователь с одной из ролей»."""

    class HasRole(BasePermission):
        message = "Недостаточно прав для выполнения действия."

        def has_permission(self, request, view):
            return has_role(request.user, *roles)

    HasRole.__name__ = f"HasRole_{'_'.join(roles)}"
    return HasRole


IsStaffRole = role_permission(*STAFF_ROLES)
IsAdminRole = role_permission(ADMIN)
