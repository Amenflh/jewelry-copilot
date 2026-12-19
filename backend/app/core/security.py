"""API-key roles (viewer < manager < admin) and audit logging.

With no key configured the API runs in explicit open DEMO mode using JIC_DEMO_ROLE. As soon as at least
one key is configured, every protected route requires a valid X-API-Key."""
import secrets

from fastapi import Depends, Header, HTTPException
from sqlalchemy.orm import Session

from ..models import AuditLog
from .config import get_settings
from .db import get_db

ROLE_RANK = {"viewer": 1, "manager": 2, "admin": 3}


def auth_mode() -> str:
    cfg = get_settings()
    return "api_key" if any((cfg.api_key_viewer, cfg.api_key_manager, cfg.api_key_admin)) else "open_demo"


def current_role(x_api_key: str | None = Header(default=None)) -> str:
    cfg = get_settings()
    keys = {"viewer": cfg.api_key_viewer, "manager": cfg.api_key_manager, "admin": cfg.api_key_admin}
    keys = {role: key for role, key in keys.items() if key}
    if not keys:
        role = cfg.demo_role if cfg.demo_role in ROLE_RANK else "viewer"
        return role
    supplied = (x_api_key or "").encode()
    for role, secret in keys.items():
        if secrets.compare_digest(supplied, secret.encode()):
            return role
    raise HTTPException(status_code=401, detail="Valid API key required")


def require_role(minimum: str):
    def dependency(role: str = Depends(current_role)) -> str:
        if ROLE_RANK[role] < ROLE_RANK[minimum]:
            raise HTTPException(status_code=403, detail=f"Role '{minimum}' or higher required")
        return role
    return dependency


def audit(db: Session, role: str, action: str, detail: dict | None = None) -> None:
    db.add(AuditLog(role=role, action=action, detail=detail or {}))
    db.commit()


def audit_dep(db: Session = Depends(get_db)) -> Session:
    return db
