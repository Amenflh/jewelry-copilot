"""Jewelry Intelligence Copilot API entry point (fictional demo data, read-only analytics)."""
import logging
import uuid
from contextlib import asynccontextmanager

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from sqlalchemy import inspect

from . import models  # noqa: F401
from .api import integration, routes
from .core.config import get_settings
from .core.db import engine
from .core.migrate import upgrade

log = logging.getLogger("jic")


@asynccontextmanager
async def lifespan(_: FastAPI):
    if get_settings().auto_migrate and not inspect(engine).has_table("alembic_version"):
        upgrade()  # schema is managed by Alembic migrations only
    try:  # warm the analytical cache (imports scikit-learn once) so the first dashboard load is fast
        from .core.db import SessionLocal
        from .services.anomalies import detect_all
        from .services.dataset import Dataset
        with SessionLocal() as db:
            detect_all(Dataset.cached(db))
    except Exception:  # noqa: BLE001 - empty database before seeding
        log.warning("analytical warm-up skipped")
    import threading
    from .services import forecast  # train the forecasting model in the background so the first /forecast view is instant
    threading.Thread(target=forecast.warm, args=(get_settings().as_of_date,), daemon=True).start()
    yield


app = FastAPI(title="Jewelry Intelligence Copilot", version=routes.VERSION, lifespan=lifespan,
              description="Read-only manufacturing intelligence on fictional DEMO DATA. Complements Odoo 18 / Aristote / Ptolemee / Darwin; does not replace them.")
cfg = get_settings()
app.add_middleware(CORSMiddleware, allow_origins=[o.strip() for o in cfg.cors_origins.split(",") if o.strip()], allow_origin_regex=r"^http://(localhost|127\.0\.0\.1|10(\.\d{1,3}){3}|192\.168(\.\d{1,3}){2}|172\.(1[6-9]|2\d|3[01])(\.\d{1,3}){2})(:\d+)?$", allow_credentials=False,
                   allow_methods=["GET", "POST"], allow_headers=["Content-Type", "X-API-Key"])


@app.middleware("http")
async def security_headers(request: Request, call_next):
    response = await call_next(request)
    response.headers.setdefault("X-Content-Type-Options", "nosniff")
    response.headers.setdefault("Cache-Control", "no-store")
    return response


@app.exception_handler(Exception)
async def unhandled(_: Request, exc: Exception):
    rid = uuid.uuid4().hex[:8]
    log.exception("unhandled error %s", rid)
    return JSONResponse({"detail": "Internal error", "request_id": rid}, status_code=500)


app.include_router(routes.public, prefix="/api/v1")
app.include_router(routes.router, prefix="/api/v1")
app.include_router(integration.router, prefix="/api/v1")
