"""Optional local LLM (Ollama). The LLM never produces figures: it can only add qualitative commentary, and the
commentary is discarded unless every number and every record reference in it exists in the tool evidence."""
import json
import re
from decimal import Decimal, InvalidOperation

import time

import httpx

from ..core.config import get_settings

NUM_RE = re.compile(r"\d+(?:[.,]\d+)?")
REF_RE = re.compile(r"\b(?:MO-\d{4}-\d{4}|QC-\d{4}|MOV-\d{4}|WGT-\d{4}|REC-\d{4}-\d{4}|PO-\d{4}-\d{4}|SHP-\d{4}-\d{4}|SUP-\d{3}|WC-\d{2}|(?:AU\d{2}|AG925)-\d{4}|STN-[A-Z]{3}-\d{3})\b", re.I)


_STATUS: tuple[float, dict] | None = None
_STATUS_TTL_S = 15.0
_CLIENT: httpx.Client | None = None


def _client() -> httpx.Client:
    """One pooled client: reuses the TCP connection to Ollama instead of reconnecting on every call."""
    global _CLIENT
    if _CLIENT is None:
        _CLIENT = httpx.Client(timeout=get_settings().ollama_timeout_s)
    return _CLIENT


def status(*, fresh: bool = False) -> dict:
    """Ollama availability, cached for a few seconds: the probe used to cost up to 1.5 s on every question."""
    global _STATUS
    cfg = get_settings()
    if not cfg.ollama_enabled:
        return {"available": False, "reason": "disabled", "model": cfg.ollama_model}
    if not fresh and _STATUS and time.monotonic() - _STATUS[0] < _STATUS_TTL_S:
        return _STATUS[1]
    try:
        r = _client().get(f"{cfg.ollama_base_url}/api/tags", timeout=1.5)
        models = [m["name"] for m in r.json().get("models", [])]
        ok = cfg.ollama_model in models or f"{cfg.ollama_model}:latest" in models
        out = {"available": ok, "reason": None if ok else "model_not_pulled", "model": cfg.ollama_model, "models": models}
    except Exception:  # noqa: BLE001 - any failure means fallback
        out = {"available": False, "reason": "unreachable", "model": cfg.ollama_model}
    _STATUS = (time.monotonic(), out)
    return out


def _chat(system: str, user: str, *, max_tokens: int = 180) -> str | None:
    cfg = get_settings()
    try:
        r = _client().post(f"{cfg.ollama_base_url}/api/chat", timeout=cfg.ollama_timeout_s, json={
            "model": cfg.ollama_model, "stream": False, "keep_alive": "30m", "options": {"temperature": 0, "num_predict": max_tokens, "num_ctx": 4096},
            "messages": [{"role": "system", "content": system}, {"role": "user", "content": user}]})
        r.raise_for_status()
        return r.json()["message"]["content"].strip()
    except Exception:  # noqa: BLE001
        return None


def classify_intent(question: str, intents: list[str]) -> str | None:
    out = _chat("Classify the user's manufacturing question. Reply with exactly one word from: " + ", ".join(intents) + ", unknown.", question, max_tokens=8)
    if not out:
        return None
    word = re.sub(r"[^a-z_]", "", out.lower())
    return word if word in intents else None


def _norm(n: str) -> Decimal | None:
    try:
        return Decimal(n.replace(",", ".")).normalize()
    except InvalidOperation:
        return None


def numbers_in(text: str) -> set[Decimal]:
    return {v for v in (_norm(m) for m in NUM_RE.findall(text)) if v is not None}


def evidence_numbers(obj) -> set[Decimal]:
    return numbers_in(json.dumps(obj, default=str, ensure_ascii=False))


def evidence_refs(obj) -> set[str]:
    return {m.upper() for m in REF_RE.findall(json.dumps(obj, default=str, ensure_ascii=False))}


def guard(text: str, evidence) -> bool:
    """True only if every number and every record reference in `text` appears in the evidence."""
    return numbers_in(text) <= evidence_numbers(evidence) and {m.upper() for m in REF_RE.findall(text)} <= evidence_refs(evidence)


def commentary(facts: dict, lang: str) -> tuple[str | None, str]:
    """Returns (text or None, status) where status explains why the text was dropped."""
    st = status()
    if not st["available"]:
        return None, f"unavailable:{st['reason']}"
    language = "French" if lang == "fr" else "English"
    system = (f"You are a cautious manufacturing analyst for a jewelry workshop. Write at most 3 short sentences in {language} "
              "with qualitative commentary and sensible next checks, using only the JSON facts. Never write any digit or number. "
              "Never write record identifiers. Do not accuse anyone of fraud; differences may be measurement or recording issues.")
    text = _chat(system, json.dumps(facts, default=str, ensure_ascii=False)[:6000])
    if not text:
        return None, "empty_or_timeout"
    if not guard(text, facts):
        return None, "rejected_unverified_figures"
    return _complete_sentences(text), "ok"


def _complete_sentences(text: str) -> str:
    """The token cap can cut the last sentence mid-word: keep only whole sentences."""
    if text.rstrip()[-1:] in ".!?":
        return text.strip()
    cut = max(text.rfind(c) for c in ".!?")
    return text[: cut + 1].strip() if cut > 40 else text.strip()
