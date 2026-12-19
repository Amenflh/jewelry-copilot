"""Controlled agent: classify -> select tool -> run tool -> validate evidence -> generate answer (LangGraph).

Guarantees: only allowlisted read-only tools; figures come from tool results; optional LLM text is a
qualitative commentary that is dropped unless it contains no figure/reference absent from the evidence."""
import threading
import time
from collections import OrderedDict
from typing import Any, TypedDict

from langgraph.graph import END, StateGraph

from ..core.config import get_settings
from ..core.db import readonly_session
from ..services.dataset import Dataset
from . import answers, intents, llm
from .tools import TOOLS, run_tool


class State(TypedDict, total=False):
    question: str
    lang: str
    use_llm: bool
    company_id: int | None
    intent: str
    params: dict[str, Any]
    tool: str | None
    result: dict
    evidence_ok: bool
    answer: str
    commentary: str | None
    llm_status: str
    steps: list[dict]


def _step(state: State, name: str, detail: str) -> list[dict]:
    return [*state.get("steps", []), {"node": name, "detail": detail}]


def n_classify(state: State) -> State:
    as_of = get_settings().as_of_date
    lang = intents.detect_lang(state["question"], state.get("lang"))
    intent, flags = intents.classify(state["question"])
    how = "rules"
    if intent == "unknown" and state.get("use_llm"):
        guess = llm.classify_intent(state["question"], intents.INTENTS)
        if guess:
            intent, how = guess, "llm"
    params = intents.extract_params(state["question"], as_of)
    if state.get("company_id"):
        params["company_id"] = state["company_id"]
    if flags.get("needs_reference") and "reference" not in params:
        intent = "unknown"
    return {"lang": lang, "intent": intent, "params": params, "steps": _step(state, "classify_intent", f"{intent} ({how})")}


def n_select(state: State) -> State:
    tool = intents.INTENT_TOOL.get(state["intent"])
    if tool not in TOOLS:
        return {"tool": None, "steps": _step(state, "select_tool", "none")}
    p = dict(state["params"], lang=state["lang"])
    if state["intent"] in ("order_details", "explain_order"):
        p["reference"] = p.get("order_reference", "")
    if state["intent"] == "delayed":
        for k in ("date_from", "date_to"):
            p.pop(k, None)
    return {"tool": tool, "params": p, "steps": _step(state, "select_tool", tool)}


_DS_LOCK = threading.Lock()


def _ro_dataset(company_id: int | None, ttl: float = 60.0) -> Dataset:
    """Analytical snapshot built through the READ-ONLY session, cached like the API's own snapshot. The old code
    reloaded the whole database on every question; now only the first question after a sync/60 s pays that cost."""
    key = ("ai-readonly", company_id)
    with _DS_LOCK:
        hit = Dataset._cache.get(key)
        if hit and time.monotonic() - hit[0] < ttl:
            return hit[1]
        db = readonly_session()
        try:
            ds = Dataset(db, company_id)
            _ = ds.material_by_id  # warm the lazy lookup while the session is open
        finally:
            db.close()
        Dataset._cache[key] = (time.monotonic(), ds)
        return ds


def n_run(state: State) -> State:
    result = run_tool(state["tool"], _ro_dataset(state["params"].get("company_id")), state["params"])
    return {"result": result, "steps": _step(state, "run_tool", f"{state['tool']} -> {len(str(result))} chars")}


def n_validate(state: State) -> State:
    r = state["result"]
    ok = bool(r.get("error")) or bool(r.get("evidence")) or r.get("count", 1) == 0 or "kpis" in r
    return {"evidence_ok": ok, "steps": _step(state, "validate_evidence", "ok" if ok else "no evidence")}


def n_generate(state: State) -> State:
    lang = state["lang"]
    if state["intent"] == "out_of_scope":
        return {"answer": answers.t("out_of_scope", lang), "commentary": None, "llm_status": "skipped", "result": {"evidence": []},
                "steps": _step(state, "generate_answer", "out of scope: not loaded")}
    if state["intent"] == "unknown" or not state.get("tool"):
        return {"answer": answers.t("unknown", lang), "commentary": None, "llm_status": "skipped", "result": {"evidence": []},
                "steps": _step(state, "generate_answer", "clarification")}
    if not state.get("evidence_ok"):
        return {"answer": answers.t("none_found", lang), "commentary": None, "llm_status": "skipped", "steps": _step(state, "generate_answer", "no evidence")}
    text = answers.compose(state["intent"], state["result"], lang, state["params"])
    comment, st = (None, "not_requested")
    if state.get("use_llm") and not state["result"].get("error"):
        comment, st = llm.commentary(_slim(state["result"]), lang)
    return {"answer": text, "commentary": comment, "llm_status": st, "steps": _step(state, "generate_answer", f"deterministic + llm:{st}")}


def _slim(result: dict) -> dict:
    """Facts handed to the LLM: bounded size, no raw dumps."""
    keep = {k: v for k, v in result.items() if k in ("orders", "anomaly_counts", "items", "alerts", "delayed_orders", "rejection_rate_pct", "by_defect",
                                                    "repeated_failures", "aggregate_yield_pct", "total_unexplained_g", "reconciliation", "anomalies", "gaps",
                                                    "lot_reconciliation", "reference", "status", "by_code")}
    return keep


def _after_classify(state: State) -> str:
    return "generate" if state["intent"] in ("unknown", "out_of_scope") else "select"


def _after_select(state: State) -> str:
    return "run" if state.get("tool") else "generate"


def build_graph():
    g = StateGraph(State)
    g.add_node("classify", n_classify)
    g.add_node("select", n_select)
    g.add_node("run", n_run)
    g.add_node("validate", n_validate)
    g.add_node("generate", n_generate)
    g.set_entry_point("classify")
    g.add_conditional_edges("classify", _after_classify, {"generate": "generate", "select": "select"})
    g.add_conditional_edges("select", _after_select, {"run": "run", "generate": "generate"})
    g.add_edge("run", "validate")
    g.add_edge("validate", "generate")
    g.add_edge("generate", END)
    return g.compile()


_GRAPH = None


_ANSWERS: "OrderedDict[tuple, tuple[float, dict]]" = OrderedDict()
_ANSWER_TTL_S, _ANSWER_MAX = 120.0, 256
_ANS_LOCK = threading.Lock()


def _run(question: str, lang: str | None, use_llm: bool, company_id: int | None) -> dict:
    """Run the graph. Deterministic runs (no LLM) are memoised per question until the data changes: repeated or
    suggested questions answer instantly, and the commentary call can reuse the evidence without recomputing."""
    global _GRAPH
    if _GRAPH is None:
        _GRAPH = build_graph()
    key = (" ".join(question.lower().split())[:500], lang, company_id, Dataset.generation)
    if not use_llm:
        with _ANS_LOCK:
            hit = _ANSWERS.get(key)
            if hit and time.monotonic() - hit[0] < _ANSWER_TTL_S:
                _ANSWERS.move_to_end(key)
                return hit[1]
    out = _GRAPH.invoke({"question": question[:500], "lang": lang, "use_llm": use_llm, "company_id": company_id, "steps": []})
    if not use_llm:
        with _ANS_LOCK:
            _ANSWERS[key] = (time.monotonic(), out)
            while len(_ANSWERS) > _ANSWER_MAX:
                _ANSWERS.popitem(last=False)
    return out


def commentary_for(question: str, *, lang: str | None = None, company_id: int | None = None) -> dict:
    """Second phase of a question: the optional LLM commentary, requested after the deterministic answer is already
    on screen. Same guard as before: unverified figures or references drop the text."""
    out = _run(question, lang, False, company_id)
    if out.get("intent") == "unknown" or not out.get("tool") or not out.get("evidence_ok") or out["result"].get("error"):
        return {"commentary": None, "llm_status": "skipped"}
    text, st = llm.commentary(_slim(out["result"]), out["lang"])
    return {"commentary": text, "llm_status": st}


def ask(question: str, *, lang: str | None = None, use_llm: bool = False, company_id: int | None = None) -> dict:
    out = _run(question, lang, use_llm, company_id)
    ev = out.get("result", {}).get("evidence", []) or []
    return {"answer": out["answer"], "commentary": out.get("commentary"), "llm_status": out.get("llm_status", "not_requested"), "language": out["lang"],
            "intent": out["intent"], "tool": out.get("tool"), "evidence": sorted(set(map(str, ev)))[:60], "steps": out["steps"],
            "mode": "llm_commentary" if out.get("commentary") else "deterministic"}
