"""Deterministic (rule-based) intent classification and parameter extraction, FR + EN.
The LLM may only break a tie for an unknown intent; it never supplies parameters."""
import re
import unicodedata
from datetime import date, timedelta

LOT_RE = re.compile(r"\b((?:AU\d{2}|AG925))[-\s]?(\d{3,4})\b", re.I)
STONE_LOT_RE = re.compile(r"\b(STN-[A-Z]{3}-\d{3})\b", re.I)
MO_RE = re.compile(r"\bMO[-\s]?(\d{4})[-\s]?(\d{1,4})\b", re.I)
KARAT_RE = re.compile(r"\b(24|22|18|14)\s*(?:k\b|kt\b|carats?\b|karats?\b)", re.I)

INTENTS = ["status", "weight_variance", "yield", "delayed", "quality", "anomalies", "explain_order", "order_details", "trace_lot", "materials", "suppliers"]
INTENT_TOOL = {
    "status": "get_production_kpis", "delayed": "get_production_kpis", "weight_variance": "analyze_weight_variance", "yield": "analyze_weight_variance",
    "quality": "get_quality_statistics", "anomalies": "list_production_anomalies", "explain_order": "get_order_details",
    "order_details": "get_order_details", "trace_lot": "trace_material_lot", "materials": "get_material_statistics", "suppliers": "get_supplier_performance",
}


def _plain(text: str) -> str:
    return "".join(c for c in unicodedata.normalize("NFD", text.lower()) if unicodedata.category(c) != "Mn")


def detect_lang(question: str, hint: str | None = None) -> str:
    if hint in ("fr", "en"):
        return hint
    t = " " + _plain(question) + " "
    fr = sum(w in t for w in (" quel", " le ", " la ", " du ", " de ", " les ", " des ", " resume", " sont ", " signale", " moyen", " pourquoi", " est ", " ordre", " retard", " rendement", " tracer", " qualite", " cette ", " ce mois", " semaine", "ecart"))
    return "fr" if fr else "en"


def extract_params(question: str, as_of: date) -> dict:
    t = _plain(question)
    p: dict = {}
    if m := LOT_RE.search(question):
        p["reference"] = f"{m.group(1).upper()}-{m.group(2).zfill(4)}"
    elif m := STONE_LOT_RE.search(question):
        p["reference"] = m.group(1).upper()
    if m := MO_RE.search(question):
        p["order_reference"] = f"MO-{m.group(1)}-{m.group(2).zfill(4)}"
    if m := KARAT_RE.search(question):
        p["karat"] = int(m.group(1))
    elif re.search(r"\b(silver|argent)\b", t):
        p["category"] = "silver"
    elif re.search(r"\b(gold|or)\b", t) and re.search(r"\b(gold|or\b)", t):
        p["category"] = "gold"
    if re.search(r"this week|cette semaine", t):
        p["date_from"], p["date_to"], p["period"] = (as_of - timedelta(days=as_of.weekday())).isoformat(), as_of.isoformat(), "week"
    elif re.search(r"this month|ce mois", t):
        p["date_from"], p["date_to"], p["period"] = as_of.replace(day=1).isoformat(), as_of.isoformat(), "month"
    elif re.search(r"today|aujourd", t):
        p["date_from"] = p["date_to"] = as_of.isoformat()
        p["period"] = "today"
    elif re.search(r"(last|derniers?) (30|trente) (days|jours)", t):
        p["date_from"], p["date_to"], p["period"] = (as_of - timedelta(days=30)).isoformat(), as_of.isoformat(), "30d"
    if m := re.search(r"\btop\s*(\d{1,2})\b", t):
        p["limit"] = int(m.group(1))
    return p


def classify(question: str) -> tuple[str, dict]:
    """Returns (intent, flags). Intent 'unknown' means the caller may ask the LLM or request clarification."""
    t = _plain(question)
    has_lot = bool(LOT_RE.search(question) or STONE_LOT_RE.search(question))
    has_mo = bool(MO_RE.search(question))
    has = lambda *words: any(re.search(w, t) for w in words)  # noqa: E731
    if has_lot and not has_mo:
        return "trace_lot", {}
    if has_mo:
        if has(r"pourquoi", r"\bwhy\b", r"expliq", r"explain", r"flag", r"signal", r"anomal", r"ecart", r"discrep"):
            return "explain_order", {}
        return "order_details", {}
    if has(r"boutique", r"magasin", r"\bshops?\b", r"\bstores?\b", r"\bventes?\b", r"\bsales\b", r"chiffre d.affaires", r"\brevenue"):
        return "out_of_scope", {}
    if has(r"fournisseur", r"supplier", r"livraison", r"deliver"):
        return "suppliers", {}
    if has(r"trace", r"tracab"):
        return "trace_lot", {"needs_reference": True}
    if has(r"yield", r"rendement"):
        return "yield", {}
    if has(r"retard", r"delay", r"\blate\b", r"overdue"):
        return "delayed", {}
    if has(r"qualit", r"quality", r"rejet", r"reject", r"defaut", r"defect"):
        return "quality", {}
    if has(r"consommation", r"consumption", r"\bstock", r"rupture", r"shortage", r"manque", r"out of stock", r"running out", r"disponib", r"availab", r"utilisation", r"utilization", r"recupere", r"recovered", r"scrap", r"chute"):
        return "materials", {}
    if has(r"ecart", r"discrep", r"varian", r"perte", r"\bloss", r"inexpliq", r"unexplain", r"reconcil", r"rapproch", r"poids", r"weight"):
        return "weight_variance", {}
    if has(r"anomal", r"alert", r"signal"):
        return "anomalies", {}
    if has(r"statut", r"status", r"situation", r"production", r"kpi", r"indicateur", r"resume", r"summar", r"overview", r"attention", r"focus", r"concentrer"):
        return "status", {}
    return "unknown", {}
