"""Transparent anomaly detection. Deterministic rules first, optional Isolation Forest second.

Every anomaly carries: rule, severity, affected record, measured value, expected value, unit, parameters
(for the explanation), evidence references. Thresholds come from Settings and are documented in BUSINESS_KPIS.md."""
import statistics
from dataclasses import dataclass, field
from datetime import date, timedelta
from decimal import Decimal

from ..core.config import Settings, get_settings
from ..core.i18n import SEVERITIES, norm_lang, render_anomaly
from ..core.units import CARAT, GRAM, convert, q
from .dataset import Dataset, Filters, activity_date, open_delay_days
from . import reconciliation as rec

RANK = {"critical": 4, "high": 3, "medium": 2, "low": 1}
ZERO = Decimal("0")


@dataclass
class Detected:
    rule: str
    severity: str
    entity_type: str
    entity_ref: str
    company_id: int
    measured: Decimal | None
    expected: Decimal | None
    unit: str
    detected_on: date
    params: dict = field(default_factory=dict)
    evidence: list[str] = field(default_factory=list)

    def to_dict(self, lang: str = "fr") -> dict:
        lang = norm_lang(lang)
        text = render_anomaly(self.rule, lang, {"ref": self.entity_ref, "measured": _s(self.measured), "expected": _s(self.expected), "unit": self.unit, **self.params})
        return {
            "id": f"{self.rule}:{self.entity_ref}", "rule": self.rule, "severity": self.severity,
            "severity_label": SEVERITIES[self.severity][lang], "entity_type": self.entity_type, "entity_ref": self.entity_ref,
            "company_id": self.company_id, "measured": _s(self.measured), "expected": _s(self.expected), "unit": self.unit,
            "detected_on": self.detected_on.isoformat(), "evidence": self.evidence, **text,
        }


def _s(v):
    return None if v is None else str(q(v)) if isinstance(v, Decimal) else str(v)


def severity_by_pct(pct: Decimal, s: Settings) -> str:
    if pct >= s.critical_unexplained_pct:
        return "critical"
    if pct >= s.high_unexplained_pct:
        return "high"
    if pct >= s.medium_unexplained_pct:
        return "medium"
    return "low"


def detect_all(ds: Dataset, settings: Settings | None = None) -> list[Detected]:
    if settings is None and getattr(ds, "_anomalies", None) is not None:
        return list(ds._anomalies)
    s = settings or get_settings()
    out: list[Detected] = []
    out += _weight_rules(ds, s)
    out += _consumption(ds, s)
    out += _delays(ds, s)
    out += _workorders(ds, s)
    out += _quality(ds, s)
    out += _suppliers(ds, s)
    out += _lots(ds, s)
    if s.isolation_forest_enabled:
        out += _isolation_forest(ds, s, {(d.entity_ref) for d in out})
    out.sort(key=lambda d: (-RANK[d.severity], d.entity_ref, d.rule))
    if settings is None:
        ds._anomalies = out
    return list(out)


def list_anomalies(ds: Dataset, f: Filters | None = None, *, severity: str | None = None, rule: str | None = None,
                   settings: Settings | None = None) -> list[Detected]:
    items = detect_all(ds, settings)
    refs = {o.reference for o in ds.filter_orders(f)} if f and (f.material or f.product or f.supplier or f.order or f.karat) else None
    out = []
    for d in items:
        if f and f.company_id and d.company_id != f.company_id:
            continue
        if f and f.date_from and d.detected_on < f.date_from:
            continue
        if f and f.date_to and d.detected_on > f.date_to:
            continue
        if severity and d.severity != severity:
            continue
        if rule and d.rule != rule:
            continue
        if refs is not None and d.entity_type == "manufacturing_order" and d.entity_ref not in refs:
            continue
        out.append(d)
    return out


# ---------------------------------------------------------------------------------------------------
def _weight_rules(ds, s):
    out = []
    for mo in ds.orders:
        r = ds.reconcile(mo)
        cls, m = r["classification"], r["metal"]
        day = activity_date(mo)
        if cls == "unexplained_discrepancy":
            gap, allow, tol = Decimal(m["gap_g"]), Decimal(m["normal_loss_allowance_g"]), Decimal(m["tolerance_g"])
            pct = Decimal(m["unexplained_pct"])
            out.append(Detected("WEIGHT_UNEXPLAINED", severity_by_pct(pct, s), "manufacturing_order", mo.reference, mo.company_id, gap, allow + tol, "g", day,
                                {"pct": _s(pct), "unexplained": m["unexplained_g"], "issued": m["issued_g"]}, r["evidence"]))
        elif cls == "data_inconsistency":
            gap, tol = Decimal(m["gap_g"]), Decimal(m["tolerance_g"])
            out.append(Detected("DATA_INCONSISTENCY", "high" if abs(gap) >= Decimal(m["issued_g"]) * Decimal("0.01") else "medium", "manufacturing_order",
                                mo.reference, mo.company_id, abs(gap), tol, "g", day, {}, r["evidence"]))
        elif cls == "incomplete":
            out.append(Detected("INCOMPLETE_RECORDS", "medium", "manufacturing_order", mo.reference, mo.company_id, Decimal(len(r["missing"])), ZERO, "records", day,
                                {"missing": ", ".join(r["missing"])}, r["evidence"] or [mo.reference]))
        for st in r["stones"]:
            if st["status"] == "missing":
                ct = Decimal(st["unaccounted_ct"])
                sev = "high" if ct >= Decimal("0.10") else "medium"
                out.append(Detected("STONE_LOSS", sev, "manufacturing_order", mo.reference, mo.company_id, ct, ZERO, "ct", day,
                                    {"threshold": str(s.stone_tolerance_ct), "grams": st["unaccounted_g_equiv"], "lot": st["lot"]}, st["evidence"]))
    return out


def _consumption(ds, s):
    out = []
    for mo in ds.orders:
        r = ds.reconcile(mo)
        issued = r["metal"]["issued_g"]
        if mo.status == "planned" or Decimal(issued) == 0:
            continue
        expected = Decimal(r["metal"]["bom_requirement_g"])
        dev = (Decimal(issued) - expected) / expected * 100
        a = abs(dev)
        if a >= s.consumption_deviation_medium_pct:
            sev = "high" if a >= s.consumption_deviation_high_pct else "medium"
            out.append(Detected("CONSUMPTION_DEVIATION", sev, "manufacturing_order", mo.reference, mo.company_id, Decimal(issued), expected, "g",
                                activity_date(mo), {"pct": _s(dev)}, r["evidence"]))
    return out


def _delays(ds, s):
    out = []
    for mo in ds.orders:
        if mo.status == "done":
            days = (mo.actual_end - mo.planned_end).days
            if days < s.delay_medium_days:
                continue
            ref_date, when = mo.planned_end, mo.actual_end
        else:
            days = open_delay_days(mo, ds.as_of, s.delay_grace_days)
            if not days:
                continue
            ref_date, when = (mo.planned_end if mo.status == "in_progress" else mo.planned_start), ds.as_of
        sev = ("critical" if days >= s.delay_critical_days else "high" if days >= s.delay_high_days else
               "medium" if days >= s.delay_medium_days else "low")
        out.append(Detected("PRODUCTION_DELAY", sev, "manufacturing_order", mo.reference, mo.company_id, Decimal(days), Decimal(s.delay_grace_days), "days",
                            when, {"planned_end": ref_date.isoformat(), "grace": s.delay_grace_days, "medium": s.delay_medium_days}, [mo.reference]))
    return out


def _workorders(ds, s):
    out = []
    for w in ds.work_orders:
        if w.status == "done" and w.actual_minutes and w.planned_minutes:
            ratio = Decimal(w.actual_minutes) / Decimal(w.planned_minutes)
            if ratio >= s.work_order_overrun_ratio:
                mo = ds.order_by_id[w.mo_id]
                wc = ds.work_centers[w.work_center_id]
                out.append(Detected("WORKORDER_OVERRUN", "high" if ratio >= 2 else "medium", "work_order", f"{mo.reference}/{wc.code}", mo.company_id,
                                    Decimal(w.actual_minutes), Decimal(w.planned_minutes), "min", activity_date(mo), {"ratio": str(s.work_order_overrun_ratio)},
                                    [mo.reference, wc.code]))
    return out


def _quality(ds, s):
    groups: dict[tuple[int, str, int], list] = {}
    for c in ds.quality:
        if c.result == "fail" and c.defect:
            mo = ds.order_by_id.get(c.mo_id)
            if mo:
                groups.setdefault((c.work_center_id, c.defect, mo.company_id), []).append(c)
    out = []
    window = timedelta(days=s.quality_repeat_window_days)
    for (wc_id, defect, company), checks in groups.items():
        checks.sort(key=lambda c: c.checked_on)
        best: list = []
        for i, c in enumerate(checks):
            cluster = [x for x in checks[i:] if x.checked_on - c.checked_on <= window]
            if len(cluster) > len(best):
                best = cluster
        if len(best) >= s.quality_repeat_count:
            n = len(best)
            sev = "critical" if n >= 5 else "high" if n >= 3 else "medium"
            wc = ds.work_centers[wc_id]
            out.append(Detected("REPEATED_QUALITY_FAILURE", sev, "work_center", f"{wc.code}/{defect}", company, Decimal(n), Decimal(s.quality_repeat_count), "checks",
                                best[-1].checked_on, {"count": s.quality_repeat_count, "window": s.quality_repeat_window_days}, [c.reference for c in best]))
    return out


def _suppliers(ds, s):
    out, per_supplier = [], {}
    for r in ds.receipts:
        if r.declared_qty == 0:
            continue
        declared, measured = r.declared_qty, r.measured_qty
        var = (measured - declared) / declared * 100
        per_supplier.setdefault(ds.lot_by_id[r.lot_id].supplier_id, []).append(var)
        if abs(var) > s.supplier_weight_variance_pct:
            sev = "critical" if abs(var) >= s.supplier_variance_critical_pct else "high" if abs(var) >= s.supplier_variance_high_pct else "medium"
            out.append(Detected("SUPPLIER_WEIGHT_VARIANCE", sev, "purchase_receipt", r.reference, r.company_id, measured, declared, r.unit, r.received_on,
                                {"pct": _s(var), "threshold": str(s.supplier_weight_variance_pct)}, [r.reference, ds.lot_by_id[r.lot_id].reference]))
    means = {sid: statistics.fmean(float(v) for v in vals) for sid, vals in per_supplier.items() if len(vals) >= 2}
    if len(means) >= 4:
        med = statistics.median(means.values())
        mad = statistics.median(abs(v - med) for v in means.values())
        scale = max(1.4826 * mad, 0.05)
        for sid, mean in means.items():
            n = len(per_supplier[sid])
            z = (mean - med) / scale
            if n >= s.supplier_shortfall_min_receipts and mean <= -float(s.supplier_shortfall_mean_pct) and z <= -3.5:
                sup = ds.suppliers[sid]
                refs = [r.reference for r in ds.receipts if ds.lot_by_id[r.lot_id].supplier_id == sid]
                out.append(Detected("SUPPLIER_SYSTEMATIC_SHORTFALL", "high", "supplier", sup.code, sup.company_id, Decimal(str(round(mean, 4))),
                                    Decimal(str(round(med, 4))), "%", ds.as_of, {"min": s.supplier_shortfall_min_receipts, "threshold": str(s.supplier_shortfall_mean_pct)}, refs))
    return out


def _lots(ds, s):
    out = []
    for lot in ds.lots:
        r = rec.reconcile_lot(lot, ds.mv_by_lot[lot.id], ds.ms_by_lot[lot.id], s)
        if r["status"] == "gap":
            gap_pct = abs(Decimal(r["gap_pct"]))
            out.append(Detected("LOT_STOCK_GAP", "high" if gap_pct >= s.stock_gap_high_pct else "medium", "material_lot", lot.reference, lot.company_id,
                                Decimal(r["physical_stock"]), Decimal(r["theoretical_stock"]), lot.unit, ds.as_of - timedelta(days=1),
                                {"pct": r["gap_pct"], "threshold": str(s.lot_count_tolerance_pct)}, r["evidence"][-3:]))
    return out


def _isolation_forest(ds, s, already_flagged: set[str]):
    """Unsupervised, informative only: flags orders not already caught by a rule."""
    import numpy as np
    from sklearn.ensemble import IsolationForest

    rows, mos = [], []
    for mo in ds.orders:
        r = ds.reconcile(mo)
        m = r["metal"]
        if mo.status != "done" or r["classification"] in ("incomplete", "not_evaluated") or not m["yield_pct"]:
            continue
        issued = Decimal(m["issued_g"])
        expected = Decimal(m["bom_requirement_g"])
        planned_days = max((mo.planned_end - mo.planned_start).days, 1)
        actual_days = max((mo.actual_end - mo.actual_start).days, 1)
        rows.append([float(Decimal(m["gap_g"]) / issued * 100), float((issued - expected) / expected * 100), actual_days / planned_days,
                     100 * mo.qty_rejected / mo.qty_planned, float(m["yield_pct"])])
        mos.append(mo)
    if len(rows) < 20:
        return []
    X = np.array(rows)
    model = IsolationForest(n_estimators=100, contamination=s.isolation_forest_contamination, random_state=42).fit(X)
    flags, scores = model.predict(X), model.score_samples(X)
    med = np.median(X, axis=0)
    mad = np.median(np.abs(X - med), axis=0) * 1.4826
    mad[mad < 1e-6] = 1.0
    names = ["loss %", "consumption dev. %", "duration ratio", "reject %", "yield %"]
    out = []
    for i, mo in enumerate(mos):
        if flags[i] == -1 and mo.reference not in already_flagged:
            z = (X[i] - med) / mad
            top = sorted(range(5), key=lambda k: -abs(z[k]))[:2]
            drivers = ", ".join(f"{names[k]} = {X[i][k]:.2f} (median {med[k]:.2f})" for k in top)
            out.append(Detected("ML_ISOLATION_FOREST", "low", "manufacturing_order", mo.reference, mo.company_id, Decimal(str(round(float(-scores[i]), 3))), None,
                                "score", activity_date(mo), {"drivers": drivers}, [mo.reference]))
    return out
