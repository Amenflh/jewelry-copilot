"""Data sources / Odoo integration endpoints and the AI copilot endpoints."""
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from ..ai import graph, llm
from ..ai.tools import TOOLS
from ..connectors.odoo import ALLOWED_MODELS, OdooError
from ..core.config import get_settings
from ..core.db import get_db
from ..core.security import audit, current_role, require_role
from ..integration import sync
from ..integration.auth import AuthenticationManager

router = APIRouter(dependencies=[Depends(current_role)])


@router.get("/sources")
def sources(db: Session = Depends(get_db)) -> dict:
    auth = AuthenticationManager()
    real = auth.real_configured
    try:
        ping = auth.connector().ping()
    except (OdooError, FileNotFoundError) as exc:
        ping = {"ok": False, "error": str(exc)[:200]}
    hist = sync.history(db, 1)
    last = sync.run_detail(db, hist["runs"][0]["id"]) if hist["runs"] else None
    return {
        "data_mode": "ODOO CONNECTED (read-only)" if real else "DEMO DATA", "connector": "JsonRpcOdooConnector" if real else "MockOdooConnector",
        "real_odoo_configured": real, "ping": ping, "models": list(ALLOWED_MODELS), "page_size": get_settings().odoo_page_size,
        "staged": sync.staged_summary(db), "last_run": last,
        "pipeline": ["Odoo 18 (read-only)", "Extraction", "Validation", "Normalization", "ETL load", "PostgreSQL analytical DB", "Analytics engine + AI agent", "Dashboard"],
        "notes": ["Standard Odoo 18 model/field names are assumptions to confirm on the real instance.", "x_* models/fields are SIMULATED stand-ins for data without a standard Odoo model.",
                  "Read-only: no write method is callable; Odoo tables are never accessed directly.", "Deletions in Odoo are not propagated (documented limitation)."],
    }


def _run(db: Session, role: str, *, kind: str, inject_faults: bool, models: tuple[str, ...] | None) -> dict:
    try:
        connector = AuthenticationManager().connector(inject_faults=inject_faults)
        result = sync.SynchronizationManager(db, connector).run(kind=kind, models=models, triggered_by=role)
    except sync.SyncBusy as exc:
        raise HTTPException(409, str(exc)) from exc
    except (OdooError, FileNotFoundError) as exc:
        raise HTTPException(502, f"Connector unavailable: {str(exc)[:120]}") from exc
    audit(db, role, "odoo_sync", {"run_id": result["run_id"], "kind": kind, "status": result["status"], "stored": result["summary"].get("stored"), "rejected": result["summary"].get("rejected")})
    return result


@router.post("/sources/sync")
def sync_everything(kind: Annotated[str, Query(pattern="^(incremental|full)$")] = "incremental", inject_faults: bool = False,
                    role: str = Depends(require_role("manager")), db: Session = Depends(get_db)) -> dict:
    return _run(db, role, kind=kind, inject_faults=inject_faults, models=None)


@router.post("/sources/sync/{model}")
def sync_one(model: str, kind: Annotated[str, Query(pattern="^(incremental|full)$")] = "incremental", inject_faults: bool = False,
             role: str = Depends(require_role("manager")), db: Session = Depends(get_db)) -> dict:
    if model not in ALLOWED_MODELS:
        raise HTTPException(422, "Model is not allowlisted")
    return _run(db, role, kind=kind, inject_faults=inject_faults, models=(model,))


@router.get("/sync/history")
def sync_history(limit: Annotated[int, Query(ge=1, le=100)] = 20, db: Session = Depends(get_db)) -> dict:
    return sync.history(db, limit)


@router.get("/sync/runs/{run_id}")
def sync_run(run_id: int, db: Session = Depends(get_db)) -> dict:
    out = sync.run_detail(db, run_id)
    if out is None:
        raise HTTPException(404, "Run not found")
    return out


class AskRequest(BaseModel):
    question: str = Field(min_length=2, max_length=500)
    lang: str | None = Field(default=None, pattern="^(fr|en)$")
    use_llm: bool = False
    company_id: int | None = Field(default=None, ge=1)


@router.get("/copilot/status")
def copilot_status() -> dict:
    return {"ollama": llm.status(), "tools": [{"name": t.name, "description": t.description, "read_only": True} for t in TOOLS.values()],
            "fallback": "deterministic", "guarantees": ["Numbers come from backend tools", "Only allowlisted read-only tools", "No SQL from user text", "LLM commentary dropped if it contains unverified figures"]}


@router.post("/copilot/commentary")
def copilot_commentary(body: AskRequest, role: str = Depends(current_role), db: Session = Depends(get_db)) -> dict:
    """Optional LLM commentary, fetched after /copilot/ask has already returned the deterministic answer."""
    if not llm.status()["available"]:
        return {"commentary": None, "llm_status": f"unavailable:{llm.status()['reason']}"}
    out = graph.commentary_for(body.question, lang=body.lang, company_id=body.company_id)
    audit(db, role, "copilot_commentary", {"question": body.question[:300], "llm_status": out["llm_status"]})
    return out


@router.post("/copilot/ask")
def copilot_ask(body: AskRequest, role: str = Depends(current_role), db: Session = Depends(get_db)) -> dict:
    out = graph.ask(body.question, lang=body.lang, use_llm=body.use_llm, company_id=body.company_id)
    audit(db, role, "copilot_question", {"question": body.question[:300], "intent": out["intent"], "tool": out["tool"], "mode": out["mode"], "llm_status": out["llm_status"]})
    return out
