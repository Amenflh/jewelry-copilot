"""Read-only analytical API. All figures are produced by services/, never by the route layer."""
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Query, Request, Response
from sqlalchemy import delete, select
from sqlalchemy.orm import Session

from ..core.config import get_settings
from ..core.db import get_db
from ..core.i18n import CLASSIFICATIONS, norm_lang
from ..core.security import ROLE_RANK, audit, auth_mode, current_role, require_role
from ..models import Anomaly, AuditLog, Company, Material, Product, Supplier, WorkCenter
from ..integration import sync as sync_svc
from ..services import forecast as forecast_svc
from ..services import kpis as kpi_svc
from ..services import materials as material_svc
from ..services import quality as quality_svc
from ..services import reconciliation as rec
from ..services import traceability as trace_svc
from ..services import vision as vision_svc
from ..services.anomalies import detect_all, list_anomalies
from ..services.dataset import Dataset, Filters, activity_date, open_delay_days
from .deps import Lang, Ref, dataset, filters

VERSION = "0.2.0"
public = APIRouter()
router = APIRouter(dependencies=[Depends(current_role)])


def data_mode() -> str:
    return "DEMO DATA" if get_settings().odoo_mode != "jsonrpc" else "ODOO CONNECTED (read-only)"


@public.get("/health")
def health() -> dict:
    return {"status": "ok", "version": VERSION, "data_mode": data_mode(), "as_of": get_settings().as_of_date.isoformat(), "auth_mode": auth_mode()}


@router.get("/meta")
def meta(db: Session = Depends(get_db), role: str = Depends(current_role)) -> dict:
    return {
        "data_mode": data_mode(), "role": role, "as_of": get_settings().as_of_date.isoformat(), "auth_mode": auth_mode(), "version": VERSION,
        "companies": [{"id": c.id, "name": c.name, "country": c.country} for c in db.scalars(select(Company))],
        "materials": [{"code": m.code, "name_fr": m.name_fr, "name_en": m.name_en, "category": m.category, "karat": m.karat} for m in db.scalars(select(Material))],
        "products": [{"code": p.code, "name_fr": p.name_fr, "name_en": p.name_en, "company_id": p.company_id} for p in db.scalars(select(Product))],
        "suppliers": [{"code": s.code, "name": s.name, "company_id": s.company_id} for s in db.scalars(select(Supplier))],
        "work_centers": [{"code": w.code, "name_fr": w.name_fr, "name_en": w.name_en} for w in db.scalars(select(WorkCenter))],
        "classifications": CLASSIFICATIONS,
    }


@router.get("/kpis")
def kpis(lang: Lang = "fr", f: Filters = Depends(filters), ds: Dataset = Depends(dataset)) -> dict:
    return kpi_svc.get_production_kpis(ds, f, lang)


# --- production ---------------------------------------------------------------------------------------
@router.get("/production/orders")
def production_orders(status: Annotated[str | None, Query(pattern="^(planned|in_progress|done)$")] = None, limit: Annotated[int, Query(ge=1, le=200)] = 100,
                      offset: Annotated[int, Query(ge=0)] = 0, lang: Lang = "fr", f: Filters = Depends(filters), ds: Dataset = Depends(dataset)) -> dict:
    s = get_settings()
    orders = [o for o in ds.filter_orders(f) if not status or o.status == status]
    orders.sort(key=lambda o: (activity_date(o), o.reference), reverse=True)
    items = []
    for o in orders[offset:offset + limit]:
        r = ds.reconcile(o)
        items.append({
            "reference": o.reference, "product": o.product.name_fr if lang == "fr" else o.product.name_en, "product_code": o.product.code, "company_id": o.company_id,
            "material": ds.material_of_order(o).code, "status": o.status, "qty_planned": o.qty_planned, "qty_produced": o.qty_produced, "qty_rejected": o.qty_rejected,
            "planned_start": o.planned_start.isoformat(), "planned_end": o.planned_end.isoformat(), "actual_start": o.actual_start.isoformat() if o.actual_start else None,
            "actual_end": o.actual_end.isoformat() if o.actual_end else None, "days_late": open_delay_days(o, ds.as_of, s.delay_grace_days),
            "classification": r["classification"], "classification_label": CLASSIFICATIONS[r["classification"]][norm_lang(lang)],
            "issued_g": r["metal"]["issued_g"], "unexplained_g": r["metal"]["unexplained_g"], "yield_pct": r["metal"]["yield_pct"],
            "source": {"model": o.source_model, "id": o.source_id}})
    return {"total": len(orders), "count": len(items), "offset": offset, "items": items}


@router.get("/production/orders/{reference}")
def order_detail(reference: Ref, lang: Lang = "fr", ds: Dataset = Depends(dataset)) -> dict:
    out = trace_svc.get_order_details(ds, reference, lang)
    if out is None:
        raise HTTPException(404, "Manufacturing order not found")
    return out


@router.get("/production/work-centers")
def work_centers(lang: Lang = "fr", f: Filters = Depends(filters), ds: Dataset = Depends(dataset)) -> dict:
    ids = {o.id for o in ds.filter_orders(f)}
    rows: dict[int, dict] = {}
    for w in ds.work_orders:
        if w.mo_id not in ids:
            continue
        wc = ds.work_centers[w.work_center_id]
        r = rows.setdefault(wc.id, {"code": wc.code, "name": wc.name_fr if lang == "fr" else wc.name_en, "work_orders": 0, "completed": 0, "planned_min": 0, "actual_min": 0})
        r["work_orders"] += 1
        if w.status == "done" and w.actual_minutes:
            r["completed"] += 1; r["planned_min"] += w.planned_minutes; r["actual_min"] += w.actual_minutes
    for r in rows.values():
        r["efficiency_pct"] = str(round(r["planned_min"] / r["actual_min"] * 100, 2)) if r["actual_min"] else None
    return {"formula": "efficiency = sum(planned minutes) / sum(actual minutes) x 100 (completed work orders)", "items": sorted(rows.values(), key=lambda x: x["code"])}


# --- traceability --------------------------------------------------------------------------------------
@router.get("/traceability/lots")
def search_lots(q: Annotated[str | None, Query(max_length=40, pattern=r"^[A-Za-z0-9._ -]*$")] = None, limit: Annotated[int, Query(ge=1, le=100)] = 40,
                lang: Lang = "fr", ds: Dataset = Depends(dataset)) -> dict:
    needle = (q or "").strip().lower()
    lots = [l for l in ds.lots if not needle or needle in l.reference.lower() or needle in l.supplier.name.lower() or needle in l.material.code.lower()]
    lots.sort(key=lambda l: l.received_on, reverse=True)
    return {"total": len(lots), "items": [{"reference": l.reference, "material": l.material.code, "material_name": l.material.name_fr if lang == "fr" else l.material.name_en,
                                           "supplier": l.supplier.name, "received_on": l.received_on.isoformat(), "initial_qty": str(l.initial_qty), "unit": l.unit,
                                           "company_id": l.company_id} for l in lots[:limit]]}


@router.get("/traceability/lots/{reference}")
def trace_lot(reference: Ref, lang: Lang = "fr", ds: Dataset = Depends(dataset), role: str = Depends(current_role)) -> dict:
    out = trace_svc.trace_material_lot(ds, reference, lang)
    if out is None:
        raise HTTPException(404, "Lot not found")
    if ROLE_RANK[role] < ROLE_RANK["manager"]:        # material valuations are restricted to manager and above
        out["unit_cost"] = None
        if out.get("purchase_order"):
            out["purchase_order"]["amount"] = None
        for e in out["timeline"]:
            if e["type"] == "purchase_order":
                e["detail"] = e["detail"].split(" · ")[0]
    return out


# --- reconciliation ------------------------------------------------------------------------------------
@router.get("/reconciliation/summary")
def reconciliation_summary(limit: Annotated[int, Query(ge=1, le=100)] = 20, lang: Lang = "fr", f: Filters = Depends(filters), ds: Dataset = Depends(dataset)) -> dict:
    return trace_svc.analyze_weight_variance(ds, f, limit=limit, lang=lang)


@router.get("/reconciliation/orders/{reference}")
def reconcile_order(reference: Ref, lang: Lang = "fr", ds: Dataset = Depends(dataset)) -> dict:
    mo = ds.order_by_ref.get(reference.upper())
    if mo is None:
        raise HTTPException(404, "Manufacturing order not found")
    r = ds.reconcile(mo)
    return {**r, "classification_label": CLASSIFICATIONS[r["classification"]][norm_lang(lang)],
            "rules": {"scale_tolerance_g_per_weighing": str(get_settings().scale_tolerance_g), "bom_normal_loss_pct": str(mo.bom.normal_loss_pct), "unit_conversion": "1 ct = 0.2 g"}}


@router.get("/reconciliation/lots/{reference}")
def reconcile_lot(reference: Ref, ds: Dataset = Depends(dataset)) -> dict:
    lot = ds.lot_by_ref.get(reference.upper()) or ds.lot_by_ref.get(reference)
    if lot is None:
        raise HTTPException(404, "Lot not found")
    return rec.reconcile_lot(lot, ds.mv_by_lot[lot.id], ds.ms_by_lot[lot.id])


@router.get("/quality/statistics")
def quality(lang: Lang = "fr", f: Filters = Depends(filters), ds: Dataset = Depends(dataset)) -> dict:
    return quality_svc.get_quality_statistics(ds, f, lang)


@router.get("/materials/statistics")
def material_statistics(lang: Lang = "fr", f: Filters = Depends(filters), ds: Dataset = Depends(dataset)) -> dict:
    return material_svc.get_material_statistics(ds, f, lang)


@router.get("/suppliers/performance")
def supplier_performance(lang: Lang = "fr", f: Filters = Depends(filters), ds: Dataset = Depends(dataset)) -> dict:
    return material_svc.get_supplier_performance(ds, f, lang)


@router.get("/overview/value-chain")
def value_chain(lang: Lang = "fr", f: Filters = Depends(filters), ds: Dataset = Depends(dataset), role: str = Depends(current_role)) -> dict:
    """Per Odoo module (Purchase, MRP, Quality, Inventory, Maintenance, Accounting, Sales/Delivery): the figures our analytical layer adds.
    All values come from the analytical DB; monetary amounts are returned only to manager and above."""
    from collections import Counter
    from decimal import Decimal
    money_ok = ROLE_RANK[role] >= ROLE_RANK["manager"]
    k = kpi_svc.get_production_kpis(ds, f, lang)
    kc = {x["code"]: x for x in k["kpis"]}
    val = lambda c: (float(kc[c]["value"]) if c in kc and kc[c]["value"] is not None else None)  # noqa: E731
    mats = material_svc.get_material_statistics(ds, f, lang)
    sup = material_svc.get_supplier_performance(ds, f, lang)
    qual = quality_svc.get_quality_statistics(ds, f, lang)
    ids = {o.id for o in ds.filter_orders(f)}
    var = [(r.measured_qty - r.declared_qty) / r.declared_qty * 100 for r in ds.receipts if r.declared_qty]
    months = Counter(p.ordered_on.strftime("%Y-%m") for p in ds.purchase_orders.values())
    wcs: dict[int, list] = {}
    for w in ds.work_orders:
        if w.mo_id in ids and w.status == "done" and w.actual_minutes:
            r = wcs.setdefault(w.work_center_id, [0, 0, 0]); r[0] += w.planned_minutes; r[1] += w.actual_minutes; r[2] += 1
    centers = [{"code": ds.work_centers[i].code, "name": ds.work_centers[i].name_fr if lang == "fr" else ds.work_centers[i].name_en, "planned_min": v[0], "actual_min": v[1], "work_orders": v[2],
                "overrun_pct": round((v[1] - v[0]) / v[0] * 100, 1) if v[0] else None} for i, v in sorted(wcs.items())]
    shipped = [s for s in ds.shipments.values()]
    total_amount = sum((p.amount for p in ds.purchase_orders.values()), Decimal("0"))
    anoms = list_anomalies(ds, f)
    return {
        "as_of": ds.as_of.isoformat(), "money_visible": money_ok,
        "purchase": {"orders": len(ds.purchase_orders), "receipts": len(ds.receipts), "suppliers": len(ds.suppliers), "mean_variance_pct": round(sum(var) / len(var), 2) if var else None,
                     "over_threshold": sum(i["receipts_over_threshold"] for i in sup["items"]), "shortfall_suppliers": sum(1 for i in sup["items"] if i["systematic_shortfall"]),
                     "per_month": [{"month": m, "orders": n} for m, n in sorted(months.items())][-8:]},
        "mrp": {"orders": k["orders"], "avg_production_days": val("avg_production_days"), "efficiency_pct": val("production_efficiency_pct"), "on_time_pct": val("on_time_rate_pct"), "yield_pct": val("average_yield_pct"),
                "weekly": [{"week": w["week_start"], "started": w["started"], "completed": w["completed"]} for w in k["trends"]]},
        "inventory": {"lots": len(ds.lots), "items": [{"material": i["material"], "available": i["available_stock"], "unit": i["unit"], "availability_pct": i["availability_pct"], "utilization_pct": i["utilization_pct"]} for i in mats["items"]],
                      "recovered_g": mats["totals"].get("recovered_g"), "gold_by_purity": mats["gold_by_purity"]},
        "quality": {"checks": qual["checks"], "failed": qual["failed_checks"], "rejection_pct": float(qual["rejection_rate_pct"]) if qual["rejection_rate_pct"] is not None else None,
                    "by_defect": qual["by_defect"][:6], "by_work_center": qual["by_work_center"]},
        "maintenance": {"centers": centers, "overrun_min": sum(c["actual_min"] - c["planned_min"] for c in centers),
                        "note": "Derived from work-order time overruns. The Odoo Maintenance module is not part of the simulated source yet." if lang == "en" else "Dérivé des dépassements de temps des ordres de travail. Le module Maintenance d'Odoo n'est pas encore dans la source simulée."},
        "accounting": {"purchase_amount": float(total_amount) if money_ok else None, "currency": "EUR", "open_receipts_without_certificate": sum(1 for i in sup["items"] for _ in range(i.get("lots_without_certificate", 0)))},
        "delivery": {"shipments": len(shipped), "customers": len(ds.customers), "serials": sum(1 for _ in ds.db.scalars(select(__import__("app.models", fromlist=["ProductSerialNumber"]).ProductSerialNumber.id)))},
        "anomalies": {"total": len(anoms), "by_severity": dict(Counter(a.severity for a in anoms))},
    }


@router.get("/reports/summary")
def report_summary(lang: Lang = "fr", f: Filters = Depends(filters), ds: Dataset = Depends(dataset), db: Session = Depends(get_db), role: str = Depends(current_role)) -> dict:
    """One consolidated, evidence-backed management report assembled only from the deterministic services."""
    k = kpi_svc.get_production_kpis(ds, f, lang)
    anoms = list_anomalies(ds, f)
    audit(db, role, "report_generated", {"anomalies": len(anoms)})
    hist = sync_svc.history(db, 1)
    return {
        "generated_for": ds.as_of.isoformat(), "data_mode": data_mode(), "kpis": k["kpis"], "orders": k["orders"], "delayed_orders": k["delayed_orders"],
        "weight_reconciliation": trace_svc.analyze_weight_variance(ds, f, limit=10, lang=lang), "materials": material_svc.get_material_statistics(ds, f, lang),
        "suppliers": material_svc.get_supplier_performance(ds, f, lang), "quality": quality_svc.get_quality_statistics(ds, f, lang),
        "anomalies": [a.to_dict(lang) for a in anoms], "last_sync": hist["runs"][0] if hist["runs"] else None,
        "disclaimer": "Weight differences are classified for investigation; they are not proof of loss or fraud.",
    }


# --- anomalies -----------------------------------------------------------------------------------------
@router.get("/anomalies")
def anomalies(severity: Annotated[str | None, Query(pattern="^(critical|high|medium|low)$")] = None, rule: Annotated[str | None, Query(pattern="^[A-Z_]{3,40}$")] = None,
              lang: Lang = "fr", f: Filters = Depends(filters), ds: Dataset = Depends(dataset)) -> dict:
    items = list_anomalies(ds, f, severity=severity, rule=rule)
    s = get_settings()
    return {"count": len(items), "items": [a.to_dict(lang) for a in items],
            "by_severity": {k: sum(1 for a in items if a.severity == k) for k in ("critical", "high", "medium", "low")},
            "by_rule": {r: sum(1 for a in items if a.rule == r) for r in sorted({a.rule for a in items})},
            "thresholds": _thresholds(s)}


def _thresholds(s) -> dict:
    return {k: str(v) for k, v in {
        "scale_tolerance_g_per_weighing": s.scale_tolerance_g, "unexplained_pct_medium": s.medium_unexplained_pct, "unexplained_pct_high": s.high_unexplained_pct,
        "unexplained_pct_critical": s.critical_unexplained_pct, "consumption_deviation_pct_medium": s.consumption_deviation_medium_pct,
        "consumption_deviation_pct_high": s.consumption_deviation_high_pct, "delay_grace_days": s.delay_grace_days, "delay_days_medium": s.delay_medium_days,
        "delay_days_high": s.delay_high_days, "delay_days_critical": s.delay_critical_days, "workorder_overrun_ratio": s.work_order_overrun_ratio,
        "quality_repeat_count": s.quality_repeat_count, "quality_repeat_window_days": s.quality_repeat_window_days,
        "supplier_weight_variance_pct": s.supplier_weight_variance_pct, "supplier_shortfall_mean_pct": s.supplier_shortfall_mean_pct,
        "lot_count_tolerance_pct": s.lot_count_tolerance_pct, "stone_tolerance_ct": s.stone_tolerance_ct,
        "isolation_forest": f"enabled={s.isolation_forest_enabled}, contamination={s.isolation_forest_contamination}, random_state=42"}.items()}


@router.post("/anomalies/refresh")
def refresh_anomalies(role: str = Depends(require_role("manager")), db: Session = Depends(get_db)) -> dict:
    """Persist a snapshot of the current detection results (history/audit). Detection itself is always live."""
    ds = Dataset(db)
    items = detect_all(ds)
    db.execute(delete(Anomaly))
    for a in items:
        db.add(Anomaly(company_id=a.company_id, rule=a.rule, severity=a.severity, entity_type=a.entity_type, entity_ref=a.entity_ref, measured=a.measured,
                       expected=a.expected, unit=a.unit, detected_on=a.detected_on, params={k: str(v) for k, v in a.params.items()}))
    db.commit()
    audit(db, role, "anomalies_refresh", {"count": len(items)})
    return {"stored": len(items)}


# --- settings & audit ----------------------------------------------------------------------------------
@router.get("/settings")
def settings_view(role: str = Depends(current_role)) -> dict:
    s = get_settings()
    from ..ai import llm
    return {"role": role, "roles": list(ROLE_RANK), "auth_mode": auth_mode(), "data_mode": data_mode(), "as_of": s.as_of_date.isoformat(), "thresholds": _thresholds(s),
            "cors_origins": [o.strip() for o in s.cors_origins.split(",") if o.strip()], "ollama": {**llm.status(), "enabled": s.ollama_enabled},
            "odoo": {"mode": s.odoo_mode, "configured": bool(s.odoo_url and s.odoo_db), "page_size": s.odoo_page_size},
            "security": ["Environment-based configuration", "Read-only AI tools (DB-level read-only session)", "No arbitrary SQL", "API key roles", "Audit log", "Restricted CORS"]}


@router.get("/audit")
def audit_log(limit: Annotated[int, Query(ge=1, le=200)] = 50, role: str = Depends(require_role("admin")), db: Session = Depends(get_db)) -> dict:
    rows = db.scalars(select(AuditLog).order_by(AuditLog.id.desc()).limit(limit))
    return {"items": [{"id": r.id, "at": r.at.isoformat(), "role": r.role, "action": r.action, "detail": r.detail} for r in rows]}


# --- computer vision (surface inspection of one photo) ----------------------------------------------------
_VISION_ERRORS = {"empty_image": 400, "image_too_large": 413, "unsupported_format": 415, "unreadable_image": 422, "image_too_small": 422, "no_piece_detected": 422, "unknown_sample": 404}


@router.get("/vision/status")
def vision_status() -> dict:
    return {"available": True, "method": "classical_image_analysis", "trained_model": False, "serial_ocr": False, "samples": list(vision_svc.SAMPLES),
            "max_bytes": vision_svc.MAX_BYTES, "formats": ["PNG", "JPEG", "WEBP"],
            "limits": ["Classical image analysis, not a trained neural network", "Validated on synthetic samples only: calibrate on real workshop photos",
                       "Plain background and even light expected", "Proposal only: nothing is written to Odoo quality.check"]}


@router.get("/vision/samples/{name}")
def vision_sample(name: str) -> Response:
    try:
        return Response(vision_svc.sample_png(name), media_type="image/png", headers={"Cache-Control": "public, max-age=3600"})
    except vision_svc.VisionError as exc:
        raise HTTPException(_VISION_ERRORS.get(exc.code, 422), exc.code) from exc


@router.post("/vision/inspect")
async def vision_inspect(request: Request, order: Annotated[str | None, Query(pattern=r"^MO-\d{4}-\d{4}$")] = None, sample: Annotated[str | None, Query(pattern="^[a-z]{3,12}$")] = None,
                         role: str = Depends(current_role), db: Session = Depends(get_db)) -> dict:
    """Body = raw image bytes (PNG/JPEG/WEBP), or `?sample=` to analyse a built-in synthetic sample. Read-only: the quality.check result is a proposal."""
    import asyncio
    raw = vision_svc.sample_png(sample) if sample else await request.body()
    try:
        out = await asyncio.to_thread(vision_svc.analyze, raw)
    except vision_svc.VisionError as exc:
        raise HTTPException(_VISION_ERRORS.get(exc.code, 422), exc.code) from exc
    verdict = out["verdict"]
    ctx = None
    if order:
        ds = Dataset.cached(db, None)
        mo = ds.order_by_ref.get(order)
        if mo:
            checks = ds.qc_by_mo.get(mo.id, [])
            ctx = {"reference": mo.reference, "product": mo.product.code, "recorded_checks": len(checks), "recorded_failed_checks": sum(c.result == "fail" for c in checks)}
    out["quality_check_proposal"] = {"model": "quality.check", "result": {"pass": "pass", "review": "to_review", "reject": "fail"}[verdict],
                                     "defect": (max(out["by_kind"], key=out["by_kind"].get) if out["defect_count"] else None), "written": False,
                                     "note": "Proposal only. The integration layer would write it; this AI endpoint never does."}
    out["order_context"] = ctx
    audit(db, role, "vision_inspection", {"verdict": verdict, "defects": out["defect_count"], "area_pct": out["defect_area_pct"], "order": order, "sample": sample, "bytes": len(raw)})
    return out


# ---------------------------------------------------------------------------------------------- forecasting
_FORECAST_ERRORS = {"empty_file": 400, "file_too_large": 413, "bad_encoding": 415, "bad_format": 422, "bad_row": 422, "too_short": 422, "gap_in_months": 422, "too_long": 422, "series_level_zero": 422, "dataset_gap": 500}


@router.get("/forecast/overview")
async def forecast_overview(cover_months: Annotated[int, Query(ge=1, le=6)] = 3, lang: Lang = "fr", f: Filters = Depends(filters), ds: Dataset = Depends(dataset), role: str = Depends(current_role)) -> dict:
    """Twelve-month forecast of units and revenue per collection, raw-material needs and stock cover. Revenue is returned to manager and above only."""
    import asyncio
    return await asyncio.to_thread(forecast_svc.overview, ds, ROLE_RANK[role] >= ROLE_RANK["manager"], cover_months, lang)


@router.post("/forecast/upload")
async def forecast_upload(request: Request, role: str = Depends(current_role), db: Session = Depends(get_db)) -> dict:
    """Body = CSV (`date,value`, monthly, >= 24 months). Forecast only: nothing is stored."""
    import asyncio
    raw = await request.body()
    try:
        out = await asyncio.to_thread(forecast_svc.forecast_upload, raw, get_settings().as_of_date)
    except forecast_svc.ForecastError as exc:
        raise HTTPException(_FORECAST_ERRORS.get(exc.code, 422), exc.code) from exc
    audit(db, role, "forecast_upload", {"points": out["points"], "from": out["from"], "to": out["to"], "bytes": len(raw)})
    return out
