"""Material KPIs (consumption by purity, availability, utilization, recovery) and supplier performance.
Deterministic, built on the same reconciliation results as the production KPIs. No monetary valuation is exposed here."""
from collections import defaultdict
from decimal import Decimal

from ..core.config import get_settings
from ..core.units import convert, q
from .anomalies import list_anomalies
from .dataset import Dataset, Filters
from .reconciliation import reconcile_lot

ZERO = Decimal("0")


def _pct(n: Decimal, d: Decimal):
    return str(q(n / d * 100, Decimal("0.01"))) if d else None


def get_material_statistics(ds: Dataset, f: Filters | None = None, lang: str = "fr") -> dict:
    orders = ds.filter_orders(f)
    per: dict[str, dict] = defaultdict(lambda: {"orders": 0, "committed": ZERO, "incorporated": ZERO, "recovered": ZERO, "scrap": ZERO, "fine": ZERO, "evidence": []})
    for o in orders:
        r = ds.reconcile(o)
        mat = ds.material_of_order(o)
        if Decimal(r["metal"]["issued_g"]) <= 0:
            continue
        p = per[mat.code]
        p["orders"] += 1
        p["committed"] += Decimal(r["metal"]["committed_g"])
        if r["metal"]["fine_metal_committed_g"]:
            p["fine"] += Decimal(r["metal"]["fine_metal_committed_g"])
        if r["classification"] not in ("not_evaluated", "incomplete"):
            p["incorporated"] += Decimal(r["metal"]["incorporated_g"])
            p["recovered"] += Decimal(r["metal"]["recovered_g"])
            p["scrap"] += Decimal(r["metal"]["reusable_scrap_g"])
        p["evidence"].append(o.reference)

    stock: dict[str, dict] = defaultdict(lambda: {"lots": 0, "initial": ZERO, "theoretical": ZERO, "unit": "g", "evidence": []})
    for lot in ds.lot_by_id.values():
        lr = reconcile_lot(lot, ds.mv_by_lot[lot.id], ds.ms_by_lot[lot.id])
        s = stock[lot.material.code]
        s["lots"] += 1
        s["unit"] = lot.unit
        s["initial"] += lot.initial_qty
        s["theoretical"] += Decimal(lr["theoretical_stock"])
        s["evidence"].append(lot.reference)

    items = []
    for code, mat in sorted({m.code: m for m in ds.material_by_id.values()}.items()):
        p, s = per.get(code), stock.get(code)
        if not p and not s:
            continue
        committed = p["committed"] if p else ZERO
        items.append({
            "material": code, "name": mat.name_fr if lang == "fr" else mat.name_en, "category": mat.category, "karat": mat.karat, "fineness": mat.fineness, "unit": mat.unit,
            "orders": p["orders"] if p else 0, "committed_g": str(q(committed)), "fine_metal_committed_g": str(q(p["fine"])) if p else "0.0000",
            "incorporated_g": str(q(p["incorporated"])) if p else "0.0000", "recovered_g": str(q(p["recovered"])) if p else "0.0000", "reusable_scrap_g": str(q(p["scrap"])) if p else "0.0000",
            "utilization_pct": _pct(p["incorporated"], committed) if p else None,
            "lots": s["lots"] if s else 0, "received": str(q(s["initial"])) if s else "0.0000", "available_stock": str(q(s["theoretical"])) if s else "0.0000",
            "availability_pct": _pct(s["theoretical"], s["initial"]) if s else None,
            "evidence": (p["evidence"][:10] if p else []) + (s["evidence"][:10] if s else []),
        })
    gold = [i for i in items if i["category"] == "gold"]
    silver = [i for i in items if i["category"] == "silver"]
    tot = lambda rows, k: str(q(sum((Decimal(r[k]) for r in rows), ZERO)))  # noqa: E731
    return {
        "items": items,
        "gold_by_purity": [{"karat": i["karat"], "fineness": i["fineness"], "committed_g": i["committed_g"], "fine_metal_committed_g": i["fine_metal_committed_g"]} for i in sorted(gold, key=lambda x: -(x["karat"] or 0))],
        "totals": {"gold_committed_g": tot(gold, "committed_g"), "silver_committed_g": tot(silver, "committed_g"), "recovered_g": tot(items, "recovered_g") if items else "0",
                   "reusable_scrap_g": tot([i for i in items if i["unit"] == "g"], "reusable_scrap_g")},
        "formula": "committed = issued - returned; utilization = incorporated / committed x 100; available stock = initial - issued + returned (lot unit, no valuation)",
        "evidence": [e for i in items for e in i["evidence"][:3]][:30],
    }


def get_supplier_performance(ds: Dataset, f: Filters | None = None, lang: str = "fr") -> dict:
    s = get_settings()
    anoms = [a for a in list_anomalies(ds, f) if a.rule.startswith("SUPPLIER_") or a.rule == "LOT_STOCK_GAP"]
    certified = {c.lot_id for c in ds.certificates}
    rows = []
    for sup in sorted(ds.suppliers.values(), key=lambda x: x.code):
        if f and f.supplier and sup.code != f.supplier:
            continue
        lots = [l for l in ds.lot_by_id.values() if l.supplier_id == sup.id]
        recs = [r for r in ds.receipts if r.lot_id in {l.id for l in lots}]
        if not lots:
            continue
        var = [(r.measured_qty - r.declared_qty) / r.declared_qty * 100 for r in recs if r.declared_qty]
        mean = sum(var, ZERO) / len(var) if var else None
        flagged = [a for a in anoms if a.entity_ref in {sup.code} | {r.reference for r in recs}]
        rows.append({
            "supplier": sup.code, "name": sup.name, "country": sup.country, "lots": len(lots), "receipts": len(recs),
            "mean_variance_pct": str(q(mean, Decimal("0.01"))) if mean is not None else None, "worst_variance_pct": str(q(min(var), Decimal("0.01"))) if var else None,
            "receipts_over_threshold": sum(1 for v in var if abs(v) > Decimal(str(s.supplier_weight_variance_pct))),
            "systematic_shortfall": bool(mean is not None and mean < -Decimal(str(s.supplier_shortfall_mean_pct)) and len(var) >= s.supplier_shortfall_min_receipts),
            "lots_without_certificate": sum(1 for l in lots if l.material.category in ("gold", "silver") and l.id not in certified),
            "anomalies": len(flagged), "evidence": [sup.code] + [r.reference for r in recs][:8],
        })
    rows.sort(key=lambda r: (not r["systematic_shortfall"], -r["receipts_over_threshold"], r["supplier"]))
    return {"count": len(rows), "items": rows, "threshold_pct": str(s.supplier_weight_variance_pct),
            "formula": "variance = (measured - declared) / declared x 100 per receipt; systematic shortfall = mean below -threshold over >= min receipts",
            "evidence": [r["supplier"] for r in rows[:10]]}
