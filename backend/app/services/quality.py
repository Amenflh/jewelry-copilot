"""Quality statistics derived from quality checks (read-only)."""
from collections import defaultdict
from decimal import Decimal

from ..core.units import q
from .anomalies import list_anomalies
from .dataset import Dataset, Filters


def _rate(rej: int, insp: int):
    return str(q(Decimal(rej) / Decimal(insp) * 100, Decimal("0.01"))) if insp else None


def get_quality_statistics(ds: Dataset, f: Filters | None = None, lang: str = "fr") -> dict:
    lang = "en" if (lang or "fr").startswith("en") else "fr"
    ids = {o.id for o in ds.filter_orders(f)}
    checks = [c for c in ds.quality if c.mo_id in ids and (not f or ((not f.date_from or c.checked_on >= f.date_from) and (not f.date_to or c.checked_on <= f.date_to)))]
    insp, rej = sum(c.inspected_qty for c in checks), sum(c.rejected_qty for c in checks)
    by_wc, by_defect, by_product = defaultdict(lambda: [0, 0, 0]), defaultdict(lambda: [0, 0]), defaultdict(lambda: [0, 0])
    for c in checks:
        wc = ds.work_centers[c.work_center_id]
        row = by_wc[(wc.code, wc.name_fr if lang == "fr" else wc.name_en)]
        row[0] += c.inspected_qty; row[1] += c.rejected_qty; row[2] += 1 if c.result == "fail" else 0
        if c.defect:
            by_defect[c.defect][0] += c.rejected_qty; by_defect[c.defect][1] += 1
        p = ds.order_by_id[c.mo_id].product
        by_product[p.code][0] += c.inspected_qty; by_product[p.code][1] += c.rejected_qty
    failed = [c for c in checks if c.result == "fail"]
    repeated = [a.to_dict(lang) for a in list_anomalies(ds, f, rule="REPEATED_QUALITY_FAILURE")]
    return {
        "checks": len(checks), "inspected": insp, "rejected": rej, "rejection_rate_pct": _rate(rej, insp),
        "failed_checks": len(failed),
        "formula": "rejection rate = sum(rejected) / sum(inspected) x 100",
        "by_work_center": [{"code": k[0], "name": k[1], "inspected": v[0], "rejected": v[1], "failed_checks": v[2], "rejection_rate_pct": _rate(v[1], v[0])}
                           for k, v in sorted(by_wc.items())],
        "by_defect": [{"defect": k, "rejected": v[0], "checks": v[1]} for k, v in sorted(by_defect.items(), key=lambda kv: -kv[1][0])],
        "by_product": [{"product": k, "inspected": v[0], "rejected": v[1], "rejection_rate_pct": _rate(v[1], v[0])} for k, v in sorted(by_product.items())],
        "failed": [{"reference": c.reference, "order": ds.order_by_id[c.mo_id].reference, "work_center": ds.work_centers[c.work_center_id].code,
                    "defect": c.defect, "rejected": c.rejected_qty, "inspected": c.inspected_qty, "date": c.checked_on.isoformat()}
                   for c in sorted(failed, key=lambda c: c.checked_on, reverse=True)],
        "repeated_failures": repeated,
        "evidence": [c.reference for c in failed][:40],
    }
