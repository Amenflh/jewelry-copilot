"""The ONLY capabilities the AI copilot has: eight read-only analytical tools over backend calculations.
No SQL is ever built from user text; arguments are validated and typed before use."""
import re
from dataclasses import dataclass
from datetime import date
from typing import Any, Callable

from ..services import kpis as kpi_svc
from ..services import materials as material_svc
from ..services import quality as quality_svc
from ..services import traceability as trace_svc
from ..services.anomalies import list_anomalies
from ..services.dataset import Dataset, Filters

LOT_RE = re.compile(r"^(?:AU\d{2}|AG925)-\d{4}$|^STN-[A-Z]{3}-\d{3}$")
MO_RE = re.compile(r"^MO-\d{4}-\d{4}$")
SEVERITIES = {"critical", "high", "medium", "low"}
CATEGORIES = {"gold", "silver"}


def _filters(p: dict) -> Filters:
    def d(key):
        v = p.get(key)
        return date.fromisoformat(v) if isinstance(v, str) else v
    cat = p.get("category")
    karat = p.get("karat")
    return Filters(company_id=p.get("company_id"), date_from=d("date_from"), date_to=d("date_to"), material=p.get("material"),
                   category=cat if cat in CATEGORIES else None, karat=int(karat) if karat else None, product=p.get("product"),
                   supplier=p.get("supplier"), order=p.get("order"))


def get_production_kpis(ds: Dataset, p: dict) -> dict:
    return kpi_svc.get_production_kpis(ds, _filters(p), p.get("lang", "fr"))


def trace_material_lot(ds: Dataset, p: dict) -> dict:
    ref = str(p.get("reference", "")).strip().upper()
    if not LOT_RE.match(ref):
        return {"error": "invalid_lot_reference", "evidence": []}
    out = trace_svc.trace_material_lot(ds, ref, p.get("lang", "fr"))
    return out or {"error": "lot_not_found", "reference": ref, "evidence": []}


def analyze_weight_variance(ds: Dataset, p: dict) -> dict:
    return trace_svc.analyze_weight_variance(ds, _filters(p), limit=max(1, min(int(p.get("limit", 5)), 20)), lang=p.get("lang", "fr"))


def list_production_anomalies(ds: Dataset, p: dict) -> dict:
    sev = p.get("severity") if p.get("severity") in SEVERITIES else None
    items = list_anomalies(ds, _filters(p), severity=sev, rule=p.get("rule"))
    lim = max(1, min(int(p.get("limit", 8)), 30))
    return {"count": len(items), "items": [a.to_dict(p.get("lang", "fr")) for a in items[:lim]], "evidence": [a.entity_ref for a in items[:lim]]}


def get_order_details(ds: Dataset, p: dict) -> dict:
    ref = str(p.get("reference", "")).strip().upper()
    if not MO_RE.match(ref):
        return {"error": "invalid_order_reference", "evidence": []}
    out = trace_svc.get_order_details(ds, ref, p.get("lang", "fr"))
    return out or {"error": "order_not_found", "reference": ref, "evidence": []}


def get_quality_statistics(ds: Dataset, p: dict) -> dict:
    return quality_svc.get_quality_statistics(ds, _filters(p), p.get("lang", "fr"))


def get_material_statistics(ds: Dataset, p: dict) -> dict:
    return material_svc.get_material_statistics(ds, _filters(p), p.get("lang", "fr"))


def get_supplier_performance(ds: Dataset, p: dict) -> dict:
    return material_svc.get_supplier_performance(ds, _filters(p), p.get("lang", "fr"))


@dataclass(frozen=True)
class Tool:
    name: str
    fn: Callable[[Dataset, dict], dict]
    description: str


TOOLS: dict[str, Tool] = {t.name: t for t in (
    Tool("get_production_kpis", get_production_kpis, "Production KPIs, order counts, delayed orders"),
    Tool("trace_material_lot", trace_material_lot, "Full lot-to-shipment traceability"),
    Tool("analyze_weight_variance", analyze_weight_variance, "Weight reconciliation ranking and aggregate yield"),
    Tool("list_production_anomalies", list_production_anomalies, "Rule-based anomalies with evidence"),
    Tool("get_order_details", get_order_details, "Manufacturing order details, reconciliation and anomalies"),
    Tool("get_quality_statistics", get_quality_statistics, "Quality rejection statistics and repeated failures"),
    Tool("get_material_statistics", get_material_statistics, "Consumption by purity, availability, utilization, recovery"),
    Tool("get_supplier_performance", get_supplier_performance, "Receipt weight variance, shortfalls, certificates per supplier"),
)}


def run_tool(name: str, ds: Dataset, params: dict[str, Any]) -> dict:
    if name not in TOOLS:
        raise PermissionError(f"Tool not allowed: {name}")
    return TOOLS[name].fn(ds, params)
