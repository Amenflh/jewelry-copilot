"""Production KPIs. Every KPI returns its value, unit, formula, inputs and evidence references."""
from collections import defaultdict
from datetime import date, timedelta
from decimal import Decimal

from ..core.config import get_settings
from ..core.i18n import norm_lang
from ..core.units import q
from .anomalies import list_anomalies
from .dataset import Dataset, Filters, activity_date, open_delay_days

ZERO = Decimal("0")


def _pct(num: Decimal, den: Decimal) -> Decimal | None:
    return q(num / den * 100, Decimal("0.01")) if den else None


def _k(code, value, unit, formula, inputs=None, evidence=None):
    return {"code": code, "value": None if value is None else str(value), "unit": unit, "formula": formula, "inputs": inputs or {}, "evidence": (evidence or [])[:25]}


def get_production_kpis(ds: Dataset, f: Filters | None = None, lang: str = "fr") -> dict:
    s = get_settings()
    orders = ds.filter_orders(f)
    ids = {o.id for o in orders}
    done = [o for o in orders if o.status == "done"]
    in_prog = [o for o in orders if o.status == "in_progress"]
    planned = [o for o in orders if o.status == "planned"]
    delayed = [(o, open_delay_days(o, ds.as_of, s.delay_grace_days)) for o in orders]
    delayed = sorted([(o, d) for o, d in delayed if d], key=lambda x: -x[1])

    recs = [(o, ds.reconcile(o)) for o in orders]
    committed = sum((Decimal(r["metal"]["committed_g"]) for o, r in recs if Decimal(r["metal"]["issued_g"]) > 0), ZERO)
    fine = sum((Decimal(r["metal"]["fine_metal_committed_g"]) for o, r in recs if r["metal"]["fine_metal_committed_g"]), ZERO)
    evaluated = [(o, r) for o, r in recs if r["classification"] not in ("not_evaluated", "incomplete")]
    inc = sum((Decimal(r["metal"]["incorporated_g"]) for o, r in evaluated), ZERO)
    com_e = sum((Decimal(r["metal"]["committed_g"]) for o, r in evaluated), ZERO)
    rcv = sum((Decimal(r["metal"]["recovered_g"]) + Decimal(r["metal"]["reusable_scrap_g"]) for o, r in evaluated), ZERO)
    unexpl = [(o, r) for o, r in evaluated if r["classification"] == "unexplained_discrepancy"]
    unexpl_g = sum((Decimal(r["metal"]["unexplained_g"]) for o, r in unexpl), ZERO)
    issued_e = sum((Decimal(r["metal"]["issued_g"]) for o, r in evaluated), ZERO)

    qcs = [c for c in ds.quality if c.mo_id in ids]
    insp, rej = sum(c.inspected_qty for c in qcs), sum(c.rejected_qty for c in qcs)
    wos = [w for w in ds.work_orders if w.mo_id in ids and w.status == "done" and w.actual_minutes]
    pl_min, ac_min = sum(w.planned_minutes for w in wos), sum(w.actual_minutes for w in wos)
    on_time = [o for o in done if o.actual_end <= o.planned_end + timedelta(days=s.delay_grace_days)]

    durations = [(o.actual_end - o.actual_start).days for o in done if o.actual_start and o.actual_end]
    avg_dur = q(Decimal(sum(durations)) / len(durations), Decimal("0.1")) if durations else None

    kpis = [
        _k("orders_total", len(orders), "orders", "count(manufacturing orders in scope)", evidence=[o.reference for o in orders]),
        _k("orders_in_progress", len(in_prog), "orders", "count(status = in_progress)", evidence=[o.reference for o in in_prog]),
        _k("orders_completed", len(done), "orders", "count(status = done)", evidence=[o.reference for o in done]),
        _k("orders_delayed", len(delayed), "orders", f"count(open orders past planned date by more than {s.delay_grace_days} day(s))",
           {"as_of": ds.as_of.isoformat()}, [o.reference for o, d in delayed]),
        _k("material_consumption_g", q(committed), "g", "sum(issued - returned) over orders in scope, metals only, in grams",
           {"orders_with_issue": sum(1 for o, r in recs if Decimal(r["metal"]["issued_g"]) > 0)}),
        _k("fine_metal_committed_g", q(fine), "g", "sum(committed x fineness / 1000) for gold and silver orders"),
        _k("average_yield_pct", _pct(inc, com_e), "%", "sum(incorporated) / sum(committed) x 100, over reconciled completed orders",
           {"incorporated_g": str(q(inc)), "committed_g": str(q(com_e)), "orders": len(evaluated)}, [o.reference for o, r in evaluated]),
        _k("recovery_rate_pct", _pct(rcv, com_e), "%", "sum(recovered + reusable scrap) / sum(committed) x 100",
           {"recovered_and_scrap_g": str(q(rcv)), "committed_g": str(q(com_e))}),
        _k("discrepancy_orders", len(unexpl), "orders", "count(classification = unexplained_discrepancy)", evidence=[o.reference for o, r in unexpl]),
        _k("unexplained_g", q(unexpl_g), "g", "sum(unexplained) over reconciled orders",
           {"unexplained_pct_of_issued": str(_pct(unexpl_g, issued_e))}, [o.reference for o, r in unexpl]),
        _k("quality_rejection_rate_pct", _pct(Decimal(rej), Decimal(insp)), "%", "sum(rejected quantity) / sum(inspected quantity) x 100",
           {"rejected": rej, "inspected": insp}, [c.reference for c in qcs if c.rejected_qty]),
        _k("production_efficiency_pct", _pct(Decimal(pl_min), Decimal(ac_min)), "%", "sum(planned minutes) / sum(actual minutes) of completed work orders x 100",
           {"planned_min": pl_min, "actual_min": ac_min, "work_orders": len(wos)}),
        _k("avg_production_days", avg_dur, "days", "mean(actual end - actual start) in days over completed orders", {"orders": len(durations)}, [o.reference for o in done][:25]),
        _k("on_time_rate_pct", _pct(Decimal(len(on_time)), Decimal(len(done))), "%", f"completed orders finished within planned end + {s.delay_grace_days} day(s) / completed orders x 100",
           {"on_time": len(on_time), "completed": len(done)}),
    ]
    anomalies = list_anomalies(ds, f)
    return {
        "as_of": ds.as_of.isoformat(), "kpis": kpis, "by_code": {k["code"]: k for k in kpis},
        "orders": {"total": len(orders), "in_progress": len(in_prog), "completed": len(done), "planned": len(planned), "delayed": len(delayed)},
        "delayed_orders": [{"reference": o.reference, "days_late": d, "status": o.status, "planned_end": o.planned_end.isoformat()} for o, d in delayed],
        "trends": weekly_trends(ds, orders, recs),
        "alerts": [a.to_dict(lang) for a in anomalies[:6]],
        "anomaly_counts": {sev: sum(1 for a in anomalies if a.severity == sev) for sev in ("critical", "high", "medium", "low")},
        "evidence": [o.reference for o in orders][:50],
    }


def weekly_trends(ds: Dataset, orders, recs, weeks: int = 12) -> list[dict]:
    end_week = ds.as_of - timedelta(days=ds.as_of.weekday())
    starts = [end_week - timedelta(weeks=w) for w in range(weeks - 1, -1, -1)]
    buckets = {d: {"week_start": d.isoformat(), "completed": 0, "committed_g": ZERO, "unexplained_g": ZERO, "rejected": 0, "inspected": 0, "started": 0} for d in starts}
    ids = {o.id: o for o in orders}
    rec_by = {o.id: r for o, r in recs}

    def bucket(d: date):
        w = d - timedelta(days=d.weekday())
        return buckets.get(w)

    for o in orders:
        if o.actual_start and (b := bucket(o.actual_start)):
            b["started"] += 1
        if o.status == "done" and (b := bucket(o.actual_end)):
            b["completed"] += 1
            r = rec_by[o.id]
            b["committed_g"] += Decimal(r["metal"]["committed_g"])
            if r["metal"]["unexplained_g"]:
                b["unexplained_g"] += Decimal(r["metal"]["unexplained_g"])
    for c in ds.quality:
        if c.mo_id in ids and (b := bucket(c.checked_on)):
            b["rejected"] += c.rejected_qty
            b["inspected"] += c.inspected_qty
    out = []
    for b in buckets.values():
        b["committed_g"], b["unexplained_g"] = str(q(b["committed_g"])), str(q(b["unexplained_g"]))
        b["rejection_rate_pct"] = str(_pct(Decimal(b["rejected"]), Decimal(b["inspected"]))) if b["inspected"] else None
        out.append(b)
    return out
