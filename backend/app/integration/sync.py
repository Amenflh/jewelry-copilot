"""SynchronizationManager (orchestration) and SyncLogger (history). One run = extract -> validate -> normalize -> load
-> data-quality checks -> analytical snapshot. The ERP is only ever read."""
import threading
import time
from datetime import datetime, timezone

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from .. import models as m
from ..connectors.odoo import ALLOWED_MODELS, OdooConnector, OdooError
from ..core.config import get_settings
from .etl import ETLProcessor, ModelResult
from .extraction import ExtractionService
from .quality import DataQualityChecker

_LOCK = threading.Lock()


class SyncBusy(RuntimeError):
    pass


def _now() -> datetime:
    return datetime.now(timezone.utc).replace(tzinfo=None)


class SyncLogger:
    def __init__(self, db: Session, run: m.SyncRun, mode: str):
        self.db, self.run, self.mode = db, run, mode

    def model(self, r: ModelResult, status: str, message: str) -> None:
        self.db.add(m.SyncLog(run_id=self.run.id, mode=self.mode, model=r.model, status=status, fetched=r.fetched, stored=r.stored, unchanged=r.unchanged,
                              rejected=r.rejected, pages=r.pages, message=message[:480]))
        self.db.commit()


def _message(r: ModelResult) -> str:
    return "; ".join(f"{n}x {reason}" for reason, n in sorted(r.reasons.items(), key=lambda kv: -kv[1])[:3])


class SynchronizationManager:
    def __init__(self, db: Session, connector: OdooConnector, *, page_size: int | None = None):
        self.db, self.connector = db, connector
        self.page_size = page_size or get_settings().odoo_page_size

    def run(self, *, kind: str = "incremental", models: tuple[str, ...] | None = None, triggered_by: str = "system", snapshot: bool = True) -> dict:
        if not _LOCK.acquire(blocking=False):
            raise SyncBusy("A synchronization is already running")
        try:
            return self._run(kind, models or ALLOWED_MODELS, triggered_by, snapshot)
        finally:
            _LOCK.release()

    def _run(self, kind: str, models: tuple[str, ...], triggered_by: str, snapshot: bool) -> dict:
        db, t0 = self.db, time.monotonic()
        run = m.SyncRun(mode=self.connector.mode, kind=kind, status="ok", triggered_by=triggered_by)
        db.add(run)
        db.commit()
        log = SyncLogger(db, run, self.connector.mode)
        results: list[dict] = []
        try:
            self.connector.ping()
        except OdooError as exc:
            run.status, run.finished_at, run.summary = "error", _now(), {"error": str(exc)[:200], "models": []}
            db.commit()
            return self._out(run, results, time.monotonic() - t0)

        extractor, etl = ExtractionService(self.connector, self.page_size), ETLProcessor(db)
        states = {s.model: s for s in db.scalars(select(m.SyncState))}
        for model in models:
            res, status = ModelResult(model), "ok"
            state = states.get(model)
            watermark = state.watermark if (kind == "incremental" and state) else None
            existing: dict = {}
            staged = etl._staged(model)
            try:
                for page in extractor.pages(model, watermark):
                    res.pages += 1
                    etl.process_page(model, page, res, staged, existing)
                    db.commit()
                if res.rejected:
                    status = "partial"
            except (OdooError, ValueError) as exc:
                db.rollback()
                status = "error"
                res.reasons[f"extraction failed: {str(exc)[:80]}"] = 1
            if status != "error" and res.max_write_date:
                if state is None:
                    state = m.SyncState(model=model)
                    db.add(state)
                state.watermark, state.last_run_id = res.max_write_date, run.id
            log.model(res, status, _message(res))
            results.append({"model": model, "status": status, "fetched": res.fetched, "stored": res.stored, "unchanged": res.unchanged, "rejected": res.rejected,
                            "pages": res.pages, "message": _message(res), "watermark": res.max_write_date or (state.watermark if state else None)})

        quality = DataQualityChecker().run(db)
        statuses = {r["status"] for r in results}
        run.status = "error" if statuses == {"error"} else "partial" if statuses & {"partial", "error"} else "ok"
        run.finished_at = _now()
        run.quality = quality
        run.summary = {"models": results, "fetched": sum(r["fetched"] for r in results), "stored": sum(r["stored"] for r in results),
                       "unchanged": sum(r["unchanged"] for r in results), "rejected": sum(r["rejected"] for r in results), "duration_s": round(time.monotonic() - t0, 2)}
        db.commit()
        from ..services.dataset import Dataset
        Dataset.invalidate()
        if snapshot and run.status != "error" and run.summary["stored"]:
            take_snapshot(db, run.id)
        return self._out(run, results, time.monotonic() - t0)

    @staticmethod
    def _out(run: m.SyncRun, results: list[dict], elapsed: float) -> dict:
        return {"run_id": run.id, "status": run.status, "kind": run.kind, "mode": run.mode, "results": results, "summary": run.summary, "quality": run.quality, "duration_s": round(elapsed, 2)}


def take_snapshot(db: Session, run_id: int | None) -> m.AnalyticalSnapshot:
    from ..services.anomalies import detect_all
    from ..services.dataset import Dataset
    from ..services.kpis import get_production_kpis

    ds = Dataset(db)
    k = get_production_kpis(ds)
    by = {x["code"]: x["value"] for x in k["kpis"]}
    counts = {t.__tablename__: db.scalar(select(func.count()).select_from(t)) for t in (m.ManufacturingOrder, m.MaterialLot, m.MaterialMovement, m.WeightMeasurement, m.QualityCheck, m.Shipment)}
    snap = m.AnalyticalSnapshot(run_id=run_id, as_of=get_settings().as_of_date, kpis={**{c: by.get(c) for c in ("orders_total", "orders_completed", "orders_in_progress", "orders_delayed", "average_yield_pct",
                                "unexplained_g", "quality_rejection_rate_pct", "production_efficiency_pct")}, "anomalies": len(detect_all(ds))}, counts=counts)
    db.add(snap)
    db.commit()
    return snap


def history(db: Session, limit: int = 20) -> dict:
    runs = db.scalars(select(m.SyncRun).order_by(m.SyncRun.id.desc()).limit(limit))
    snaps = db.scalars(select(m.AnalyticalSnapshot).order_by(m.AnalyticalSnapshot.id.desc()).limit(limit))
    return {"runs": [{"id": r.id, "started_at": r.started_at.isoformat(), "finished_at": r.finished_at.isoformat() if r.finished_at else None, "mode": r.mode, "kind": r.kind,
                      "status": r.status, "triggered_by": r.triggered_by, "fetched": r.summary.get("fetched"), "stored": r.summary.get("stored"), "unchanged": r.summary.get("unchanged"),
                      "rejected": r.summary.get("rejected"), "duration_s": r.summary.get("duration_s"), "quality_failed": r.quality.get("failed") if r.quality else None} for r in runs],
            "snapshots": [{"id": s.id, "taken_at": s.taken_at.isoformat(), "run_id": s.run_id, "as_of": s.as_of.isoformat(), "kpis": s.kpis, "counts": s.counts} for s in snaps]}


def run_detail(db: Session, run_id: int) -> dict | None:
    r = db.get(m.SyncRun, run_id)
    if r is None:
        return None
    logs = db.scalars(select(m.SyncLog).where(m.SyncLog.run_id == run_id).order_by(m.SyncLog.id))
    return {"id": r.id, "status": r.status, "kind": r.kind, "mode": r.mode, "started_at": r.started_at.isoformat(), "summary": r.summary, "quality": r.quality,
            "logs": [{"model": x.model, "status": x.status, "fetched": x.fetched, "stored": x.stored, "unchanged": x.unchanged, "rejected": x.rejected, "pages": x.pages, "message": x.message} for x in logs]}


def staged_summary(db: Session) -> dict:
    rows = db.execute(select(m.SourceRecord.model, func.count(), func.max(m.SourceRecord.synced_at)).group_by(m.SourceRecord.model)).all()
    marks = {s.model: s.watermark for s in db.scalars(select(m.SyncState))}
    return {mo: {"records": n, "last_synced": t.isoformat() if t else None, "watermark": marks.get(mo)} for mo, n, t in rows}
