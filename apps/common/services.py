from .models import AuditLog


def audit(actor, action: str, target: str = "") -> AuditLog:
    return AuditLog.objects.create(
        actor=actor if actor and actor.is_authenticated else None,
        actor_email=getattr(actor, "email", None) or "system",
        action=action,
        target=str(target)[:500],
    )
