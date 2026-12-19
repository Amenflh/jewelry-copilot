"""Demand, revenue and raw-material forecasting.

Method (documented in the UI model card):
  * One pooled gradient-boosting model forecasts any monthly series on a scale-free basis: every row is
    ``log(y[t+h] / L)`` where ``L`` is the mean of the last 12 months, explained by the last 12 months relative to L,
    the same month one and two years earlier, the 24-month trend, the horizon h and the calendar month.
  * Trained ONLY on a REAL public dataset (US Census Bureau, jewelry-store retail sales, FRED series MRTSSM44831USN,
    1992-2021, public domain); the demo company's series are never seen in training (zero-shot test).
  * Honest evaluation: a hold-out model never sees the evaluated months (FRED 2015-2019; company last 12 months, unseen by every model);
    it is compared with two seasonal baselines. Prediction intervals are empirical quantiles of the hold-out errors.
  * The company history is fictional demo data (no sales table exists in the simulated Odoo source); the forecasts of
    raw-material needs and stock cover are derived from it with the real bills of materials and current stock.
Nothing here writes to Odoo or to any domain table."""
from __future__ import annotations

import csv
import io
import math
import threading
from dataclasses import dataclass
from datetime import date
from decimal import Decimal
from functools import lru_cache
from pathlib import Path

import numpy as np
from sklearn.ensemble import HistGradientBoostingRegressor
from sklearn.linear_model import RidgeCV
from sklearn.pipeline import make_pipeline
from sklearn.preprocessing import StandardScaler

from ..core.config import BACKEND_DIR
from ..models import BillOfMaterials, MaterialLot
from .dataset import Dataset
from .materials import get_material_statistics

H = 12                       # forecast horizon (months)
FRED_FILE = BACKEND_DIR / "data" / "fred_jewelry_retail_sales.csv"
FRED_ID = "MRTSSM44831USN"
MARKUP = 2.2                 # selling price = (metal + stone cost) x MARKUP, fictional demo assumption
SAFETY = 1.10                # stock safety factor on forecast needs
MAX_CSV_BYTES = 256_000


class ForecastError(ValueError):
    def __init__(self, code: str):
        super().__init__(code)
        self.code = code


# ---------------------------------------------------------------------------------------------- data
def _month_index(d: date) -> int:
    return d.year * 12 + d.month - 1


def _month_label(i: int) -> str:
    return f"{i // 12:04d}-{i % 12 + 1:02d}"


@lru_cache(maxsize=1)
def fred_series() -> tuple[int, np.ndarray]:
    """Real monthly jewelry-store sales (millions USD, not seasonally adjusted). Returns (first month index, values)."""
    rows = [(r[0], r[1]) for r in csv.reader(FRED_FILE.read_text(encoding="utf-8").splitlines()[1:]) if len(r) == 2 and r[1] not in ("", ".")]
    first = _month_index(date.fromisoformat(rows[0][0]))
    vals = np.full(_month_index(date.fromisoformat(rows[-1][0])) - first + 1, np.nan)
    for d, v in rows:
        vals[_month_index(date.fromisoformat(d)) - first] = float(v)
    if np.isnan(vals).any():
        raise ForecastError("dataset_gap")
    return first, vals


# fictional collections: base units / month, yearly trend, relative seasonal profile (Jan..Dec)
COLLECTIONS: dict[str, tuple[float, float, list[float]]] = {
    "ring": (120, 0.07, [.80, 1.10, .85, .90, 1.00, 1.20, 1.25, 1.20, 1.10, .95, 1.00, 1.55]),
    "pendant": (55, 0.09, [.75, 1.35, .85, .85, 1.30, .90, .80, .80, .90, .95, 1.10, 1.80]),
    "earrings": (50, 0.06, [.80, 1.10, .90, .90, 1.15, .90, .85, .85, .95, 1.00, 1.20, 1.60]),
    "bracelet": (35, 0.05, [.80, .90, .90, 1.00, 1.05, 1.20, 1.30, 1.25, 1.00, .90, 1.00, 1.50]),
    "necklace": (30, 0.08, [.75, 1.30, .85, .85, 1.00, .90, .85, .85, .90, 1.00, 1.15, 1.80]),
    "bangle": (20, 0.04, [.80, .85, .90, .95, 1.00, 1.30, 1.55, 1.50, 1.00, .85, .90, 1.30]),
    "medal": (25, 0.02, [.90, .90, 1.00, 1.10, 1.25, 1.30, 1.05, .90, .95, 1.00, 1.05, 1.35]),
}
HIST_START = _month_index(date(2021, 1, 1))


def history_end(as_of: date) -> int:
    """Last COMPLETE month before the reference date."""
    return _month_index(as_of) - 1


def company_units(as_of: date) -> dict[str, np.ndarray]:
    """Fictional monthly units sold per collection, deterministic. Seasonality is hand-defined per collection and is NOT derived
    from the public dataset, so the hold-out comparison is not circular."""
    n = history_end(as_of) - HIST_START + 1
    out = {}
    for k, (cat, (base, trend, prof)) in enumerate(COLLECTIONS.items()):
        rng = np.random.default_rng(1000 + k)
        p = np.array(prof) / np.mean(prof)
        noise = np.zeros(n)
        for t in range(n):
            noise[t] = 0.35 * (noise[t - 1] if t else 0) + rng.normal(0, 0.075)
        m = np.array([(HIST_START + t) % 12 for t in range(n)])
        out[cat] = np.round(base * (1 + trend) ** (np.arange(n) / 12) * p[m] * np.exp(noise)).clip(1)
    return out


# ---------------------------------------------------------------------------------------------- model
def _level(y: np.ndarray, o: int) -> float:
    return float(np.mean(y[o - 11:o + 1]))


def _lg(x: float, floor: float) -> float:
    return math.log(max(x, floor))


def _ratios(y: np.ndarray, o: int, h: int) -> list[float]:
    """Seasonal ratios of the target month in up to 3 previous years, each relative to the trailing-12-month level at the same offset."""
    out = []
    for k in (1, 2, 3):
        t = o + h - 12 * k
        end = o - 12 * (k - 1)
        if t < 0 or end < 11:
            break
        Lk = float(np.mean(y[end - 11:end + 1]))
        if Lk > 0:
            out.append(float(y[t]) / Lk)
    return out


def _rows(y: np.ndarray, first: int, o: int, hs: range = range(1, H + 1)):
    """Feature rows for origin index o. The anchor is `current level x mean seasonal ratio of the last 3 years` (classical seasonal index);
    the target is the log correction to that anchor, so the model only learns trend and mean reversion."""
    L = _level(y, o)
    if L <= 0 or o < 23:
        return None
    fl = 0.02 * L
    rel = [y[o - k] / L for k in range(12)]
    yoy = [_lg(y[o], fl) - _lg(y[o - 12], fl),
           _lg(y[o - 2:o + 1].sum(), fl) - _lg(y[o - 14:o - 11].sum(), fl),
           _lg(y[o - 5:o + 1].sum(), fl) - _lg(y[o - 17:o - 11].sum(), fl),
           _lg(y[o - 11:o + 1].sum(), fl) - _lg(y[o - 23:o - 11].sum(), fl)]
    X, base = [], []
    for h in hs:
        r = _ratios(y, o, h)
        r3 = (r + [r[-1]] * 3)[:3]
        m = (first + o + h) % 12
        X.append([*rel, *r3, float(np.std(r)) if len(r) > 1 else 0.0, *yoy, h, math.sin(2 * math.pi * m / 12), math.cos(2 * math.pi * m / 12)])
        base.append(max(L * float(np.mean(r)), fl))
    return np.array(base), np.array(X, dtype=float), L


def _target(y: np.ndarray, base: float, L: float, o: int, h: int) -> float:
    return math.log(max(y[o + h], 0.02 * L) / base)


def _train_rows(series: list[tuple[int, np.ndarray]], cutoffs: list[int | None]):
    X, T = [], []
    for (first, y), cut in zip(series, cutoffs):
        last_target = len(y) - 1 if cut is None else cut
        for o in range(23, len(y) - 1):
            hs = range(1, min(H, last_target - o) + 1)
            if len(hs) == 0:
                continue
            r = _rows(y, first, o, hs)
            if r is None:
                continue
            base, x, L = r
            X.append(x)
            T += [_target(y, base[i], L, o, h) for i, h in enumerate(hs)]
    return np.vstack(X), np.array(T)


class _Ensemble:
    """Average of a robust gradient-boosting model (absolute-error loss, insensitive to the 2008-09 outliers) and a ridge regression."""

    def __init__(self) -> None:
        self.parts = [HistGradientBoostingRegressor(loss="absolute_error", max_depth=3, learning_rate=0.05, max_iter=150, min_samples_leaf=30, random_state=7),
                      make_pipeline(StandardScaler(), RidgeCV(alphas=[1, 10, 100, 1000]))]

    def fit(self, X: np.ndarray, T: np.ndarray) -> "_Ensemble":
        for m in self.parts:
            m.fit(X, T)
        return self

    def predict(self, X: np.ndarray) -> np.ndarray:
        return np.mean([m.predict(X) for m in self.parts], axis=0)


def _fit(X: np.ndarray, T: np.ndarray) -> _Ensemble:
    return _Ensemble().fit(X, T)


def _predict(model, y: np.ndarray, first: int, o: int, hs=range(1, H + 1), w: float = 1.0) -> np.ndarray:
    """base (same month last year) x exp(w x learned correction). w < 1 shrinks the correction toward the seasonal-naive anchor."""
    r = _rows(y, first, o, hs)
    if r is None:
        raise ForecastError("series_level_zero")
    base, x, _ = r
    return base * np.exp(w * model.predict(x))


def _snaive(y: np.ndarray, o: int, h: int) -> float:
    return float(y[o + h - 12])


def _snaive_drift(y: np.ndarray, o: int, h: int) -> float:
    """Classical seasonal index: current level x mean seasonal ratio of the last 3 years (no learning)."""
    r = _ratios(y, o, h)
    return _level(y, o) * float(np.mean(r)) if r else float(y[o + h - 12])


def _score(actual: list[float], pred: list[float]) -> dict:
    a, p = np.array(actual), np.array(pred)
    return {"mape_pct": round(float(np.mean(np.abs(a - p) / a)) * 100, 2), "wape_pct": round(float(np.abs(a - p).sum() / a.sum()) * 100, 2),
            "bias_pct": round(float((p - a).sum() / a.sum()) * 100, 2)}


@dataclass
class Bundle:
    final: _Ensemble
    metrics: dict
    resid_q: dict[int, tuple[float, float]]    # horizon -> (q10, q90) of log(actual / predicted)
    trained_rows: int
    built_for: date
    shrink: float = 1.0                        # weight of the learned correction, chosen on a validation period


_LOCK = threading.Lock()
_BUNDLE: dict[date, Bundle] = {}


def _bundle(as_of: date) -> Bundle:
    with _LOCK:
        if as_of in _BUNDLE:
            return _BUNDLE[as_of]
        f_first, f_y = fred_series()
        comp = company_units(as_of)
        f_cut = _month_index(date(2015, 1, 1)) - f_first - 1               # last allowed target index for the hold-out model
        f_eval_end = _month_index(date(2019, 12, 1)) - f_first             # evaluate before the 2020 shock
        n_c = len(next(iter(comp.values())))
        c_cut = n_c - 1 - H                                                # company: last 12 months, never seen in training (zero-shot)

        # 1) validation (FRED 2006-2014, includes the 2008-09 crisis and the recovery): choose how much of the learned correction to trust
        v_cut = _month_index(date(2006, 1, 1)) - f_first - 1
        v_end = _month_index(date(2014, 12, 1)) - f_first
        vm = _fit(*_train_rows([(f_first, f_y)], [v_cut]))

        def val_err(w: float) -> float:
            errs = []
            for first, y, o_range, end in [(f_first, f_y, range(v_cut, v_end), v_end)]:
                for o in o_range:
                    hs = range(1, min(H, end - o) + 1)
                    if len(hs):
                        pm = _predict(vm, y, first, o, hs, w)
                        errs += [abs(y[o + h] - p) / y[o + h] for h, p in zip(hs, pm)]
            return float(np.mean(errs))
        shrink = min((0.0, 0.25, 0.5, 0.75, 1.0), key=val_err)

        # 2) hold-out model: blind to the evaluated months
        Xh, Th = _train_rows([(f_first, f_y)], [f_cut])
        hold = _fit(Xh, Th)
        res = {"fred": {"actual": [], "model": [], "snaive": [], "drift": [], "h": []}, "company": {"actual": [], "model": [], "snaive": [], "drift": [], "h": []}}
        log_err: dict[int, list[float]] = {h: [] for h in range(1, H + 1)}

        def evaluate(key: str, first: int, y: np.ndarray, origins: range, end: int):
            for o in origins:
                hs = range(1, min(H, end - o) + 1)
                if not len(hs):
                    continue
                pm = _predict(hold, y, first, o, hs, shrink)
                for h, p in zip(hs, pm):
                    a = float(y[o + h])
                    d = res[key]
                    d["actual"].append(a); d["model"].append(float(p)); d["snaive"].append(_snaive(y, o, h)); d["drift"].append(_snaive_drift(y, o, h)); d["h"].append(h)
                    log_err[h].append(math.log(max(a, 1e-9) / p))

        evaluate("fred", f_first, f_y, range(f_cut - 11 + 11, f_eval_end), f_eval_end)
        for y in comp.values():
            evaluate("company", HIST_START, y, range(c_cut, n_c - 1), n_c - 1)

        def table(d: dict) -> dict:
            hs = np.array(d["h"])
            by_h = []
            for lo, hi in ((1, 3), (4, 6), (7, 12)):
                msk = (hs >= lo) & (hs <= hi)
                by_h.append({"horizon": f"{lo}-{hi}", "mape_pct": round(float(np.mean(np.abs(np.array(d["actual"])[msk] - np.array(d["model"])[msk]) / np.array(d["actual"])[msk])) * 100, 2)})
            return {"n": len(d["actual"]), "model": _score(d["actual"], d["model"]), "seasonal_naive": _score(d["actual"], d["snaive"]),
                    "seasonal_index": _score(d["actual"], d["drift"]), "by_horizon": by_h}

        qs = {h: (float(np.quantile(e, .10)), float(np.quantile(e, .90))) for h, e in log_err.items()}
        # smooth the interval over neighbouring horizons so that it widens monotonically with h
        run = 0.0
        smooth: dict[int, tuple[float, float]] = {}
        for h in range(1, H + 1):
            lo = min(qs[h][0], -0.01); hi = max(qs[h][1], 0.01)
            smooth[h] = (min(lo, smooth[h - 1][0]) if h > 1 else lo, max(hi, smooth[h - 1][1]) if h > 1 else hi)
            run = max(run, hi)

        X, T = _train_rows([(f_first, f_y)], [None])
        final = _fit(X, T)
        metrics = {"fred": {**table(res["fred"]), "period": "2015-01 → 2019-12"}, "company": {**table(res["company"]), "period": f"{_month_label(HIST_START + c_cut + 1)} → {_month_label(HIST_START + n_c - 1)}"}}
        b = Bundle(final, metrics, smooth, len(T), as_of, shrink)
        _BUNDLE[as_of] = b
        return b


def warm(as_of: date) -> None:
    try:
        _bundle(as_of)
    except Exception:  # noqa: BLE001 - warming must never break startup
        pass


# ---------------------------------------------------------------------------------------------- forecasting a series
def forecast_series(b: Bundle, y: np.ndarray, first: int, hist_len: int = 36) -> dict:
    o = len(y) - 1
    if o < 23:
        raise ForecastError("too_short")
    point = _predict(b.final, y, first, o, w=b.shrink)
    lo = [float(p * math.exp(b.resid_q[h][0])) for h, p in zip(range(1, H + 1), point)]
    hi = [float(p * math.exp(b.resid_q[h][1])) for h, p in zip(range(1, H + 1), point)]
    start = max(0, len(y) - hist_len)
    return {"history": [{"month": _month_label(first + i), "value": round(float(y[i]), 2)} for i in range(start, len(y))],
            "forecast": [{"month": _month_label(first + o + h), "value": round(float(p), 2), "low": round(l, 2), "high": round(u, 2)} for h, p, l, u in zip(range(1, H + 1), point, lo, hi)],
            "next_12m": round(float(sum(point)), 2), "last_12m": round(float(y[-12:].sum()), 2),
            "growth_pct": round((float(sum(point)) / float(y[-12:].sum()) - 1) * 100, 1)}


# ---------------------------------------------------------------------------------------------- company-level aggregation
def _unit_economics(ds: Dataset) -> dict:
    """Per collection: average net grams per piece by metal, stone carats, loss factor, unit selling price. All from the BOM and lot costs."""
    cost: dict[int, list[float]] = {}
    for l in ds.lots:
        cost.setdefault(l.material_id, []).append(float(l.unit_cost))
    avg_cost = {m: sum(v) / len(v) for m, v in cost.items()}
    boms = {b.product_id: b for b in ds.db.query(BillOfMaterials).all()}
    cats: dict[str, dict] = {}
    for pid, p in ds.products.items():
        b = boms.get(pid)
        if not b:
            continue
        c = cats.setdefault(p.category, {"n": 0, "price": 0.0, "metal": {}, "stone": {}})
        metal = ds.material_by_id[b.material_id]
        stone = ds.material_by_id.get(b.stone_material_id) if b.stone_material_id else None
        g = float(b.net_weight_g)
        cons = g * (1 + float(b.normal_loss_pct) / 100)
        price = (g * avg_cost.get(b.material_id, 0) + (float(b.stone_carats or 0) * avg_cost.get(b.stone_material_id, 0) if stone else 0)) * MARKUP
        c["n"] += 1; c["price"] += price
        c["metal"][metal.code] = c["metal"].get(metal.code, 0) + cons
        if stone:
            c["stone"][stone.code] = c["stone"].get(stone.code, 0) + float(b.stone_carats or 0)
    for c in cats.values():
        n = c["n"]
        c["price"] /= n
        c["metal"] = {k: v / n for k, v in c["metal"].items()}
        c["stone"] = {k: v / n for k, v in c["stone"].items()}
    return cats


def overview(ds: Dataset, money_visible: bool, cover_months: int = 3, lang: str = "fr") -> dict:
    as_of = ds.as_of
    b = _bundle(as_of)
    comp = company_units(as_of)
    econ = _unit_economics(ds)
    cats = [c for c in comp if c in econ]
    names = {p.category: (p.name_fr if lang == "fr" else p.name_en) for p in ds.products.values()}
    n = len(next(iter(comp.values())))

    coll, tot_units = [], np.zeros(n)
    rev_hist = np.zeros(n)
    for c in cats:
        y = comp[c]; tot_units += y; rev_hist += y * econ[c]["price"]
        fc = forecast_series(b, y, HIST_START)
        item = {"collection": c, "units": fc, "unit_price": round(econ[c]["price"], 2) if money_visible else None}
        if money_visible:
            p = econ[c]["price"]
            item["revenue"] = {"next_12m": round(fc["next_12m"] * p), "last_12m": round(fc["last_12m"] * p), "growth_pct": fc["growth_pct"]}
        coll.append(item)
    units_total = forecast_series(b, tot_units, HIST_START)
    out: dict = {
        "as_of": as_of.isoformat(), "currency": "EUR", "money_visible": money_visible, "history_through": _month_label(HIST_START + n - 1),
        "units_total": units_total, "collections": sorted(coll, key=lambda x: -x["units"]["next_12m"]),
        "data_note": "Company history is fictional demo data; the model is trained on a real public dataset (see model card).",
    }
    out["peak"] = max(units_total["forecast"], key=lambda r: r["value"])["month"]
    if money_visible:
        out["revenue_total"] = forecast_series(b, rev_hist, HIST_START)

    # raw-material needs and stock cover
    stock = {i["material"]: i for i in get_material_statistics(ds, None, lang)["items"]}
    mats = ds.material_by_id.values()
    mat_name = {m.code: (m.name_fr if lang == "fr" else m.name_en) for m in mats}
    need: dict[str, np.ndarray] = {}
    need_hi: dict[str, np.ndarray] = {}
    unit: dict[str, str] = {m.code: m.unit for m in mats}
    for item in coll:
        c = item["collection"]
        pts = np.array([r["value"] for r in item["units"]["forecast"]]); his = np.array([r["high"] for r in item["units"]["forecast"]])
        for kind in ("metal", "stone"):
            for code, per in econ[c][kind].items():
                need[code] = need.get(code, np.zeros(H)) + pts * per
                need_hi[code] = need_hi.get(code, np.zeros(H)) + his * per
    months = [r["month"] for r in units_total["forecast"]]
    rows = []
    for code in sorted(need):
        s = stock.get(code)
        have = float(s["available_stock"]) if s else 0.0
        cum = np.cumsum(need[code])
        runout = next((i + 1 for i, v in enumerate(cum) if v > have), None)
        horizon = max(1, min(cover_months, H))
        required = float(need_hi[code][:horizon].sum()) * SAFETY
        rows.append({"material": code, "name": mat_name.get(code, code), "unit": unit.get(code, "g"), "stock_now": round(have, 2),
                     "need_monthly": [round(float(v), 2) for v in need[code]], "need_next_months": round(float(need[code][:horizon].sum()), 1),
                     "runout_in_months": runout, "suggested_purchase": round(max(0.0, required - have), 1), "status": "short" if runout is not None and runout <= horizon else ("watch" if runout is not None and runout <= 2 * horizon else "ok")})
    rows.sort(key=lambda r: (r["runout_in_months"] or 99, r["material"]))
    out["materials"] = {"months": months, "cover_months": cover_months, "items": rows, "safety_factor": SAFETY,
                        "formula": "need = forecast pieces x average net metal per piece x (1 + normal loss %) from the bills of materials; purchase = max(0, p90 need over the cover window x 1.10 - available stock)"}
    out["model"] = model_card(b)
    out["assumptions"] = {"markup": MARKUP, "price_basis": "average lot cost x markup (fictional)", "collection_names": {c: names.get(c, c) for c in cats}}
    return out


def model_card(b: Bundle | None = None, as_of: date | None = None) -> dict:
    b = b or _bundle(as_of or date(2026, 12, 18))
    f_first, f_y = fred_series()
    return {
        "algorithm": "Ensemble (robust gradient boosting + ridge) correcting a classical seasonal index, direct multi-horizon", "horizon_months": H, "training_rows": b.trained_rows,
        "dataset": {"name": "US Census Bureau — Retail sales: jewelry stores (NAICS 44831), not seasonally adjusted", "source": "FRED series " + FRED_ID, "licence": "Public domain (US government)",
                    "period": f"{_month_label(f_first)} → {_month_label(f_first + len(f_y) - 1)}", "points": int(len(f_y)), "unit": "millions USD", "file": "backend/data/fred_jewelry_retail_sales.csv"},
        "target": "log(y[t+h] / y[t+h-12]): correction of the same month one year earlier",
        "features": ["12 last months relative to the 12-month level", "same month 1 and 2 years earlier", "year-over-year growth over 1, 3, 6 and 12 months", "horizon h", "calendar month (sin/cos)"],
        "metrics": b.metrics,
        "shrinkage": b.shrink, "interval": "Empirical 10th-90th percentile of hold-out errors per horizon (80 % band)",
        "limits": ["Company history is fictional: its scores show the method transfers to unseen series, not how it will perform on your real sales.",
                   "No promotions, price changes, gold-price shocks or stock-outs are modelled: external drivers are not features.",
                   "The training series is US retail demand: replace the demo history with real Odoo sales to calibrate.",
                   "COVID-19 months (2020-2021) are in the final training data but excluded from the hold-out evaluation."],
    }


# ---------------------------------------------------------------------------------------------- user upload
def parse_csv(raw: bytes) -> tuple[int, np.ndarray]:
    """CSV with a header: `date,value` (YYYY-MM or YYYY-MM-DD). Contiguous months, at least 24, non-negative."""
    if not raw:
        raise ForecastError("empty_file")
    if len(raw) > MAX_CSV_BYTES:
        raise ForecastError("file_too_large")
    try:
        text = raw.decode("utf-8-sig")
    except UnicodeDecodeError as exc:
        raise ForecastError("bad_encoding") from exc
    sample = text[:2048]
    delim = ";" if sample.count(";") > sample.count(",") else ","
    rows = list(csv.reader(io.StringIO(text), delimiter=delim))
    if len(rows) < 2 or len(rows[0]) < 2:
        raise ForecastError("bad_format")
    data: dict[int, float] = {}
    for r in rows[1:]:
        if len(r) < 2 or not r[0].strip():
            continue
        try:
            d = r[0].strip()[:7]
            y, m = int(d[:4]), int(d[5:7])
            v = float(r[1].strip().replace(" ", "").replace(",", ".") if delim == ";" else r[1].strip())
        except (ValueError, IndexError) as exc:
            raise ForecastError("bad_row") from exc
        if not (1 <= m <= 12) or not math.isfinite(v) or v < 0:
            raise ForecastError("bad_row")
        data[y * 12 + m - 1] = v
    if len(data) < 24:
        raise ForecastError("too_short")
    lo, hi = min(data), max(data)
    if hi - lo + 1 != len(data):
        raise ForecastError("gap_in_months")
    if hi - lo > 600:
        raise ForecastError("too_long")
    return lo, np.array([data[i] for i in range(lo, hi + 1)])


def forecast_upload(raw: bytes, as_of: date) -> dict:
    first, y = parse_csv(raw)
    if float(np.mean(y[-12:])) <= 0:
        raise ForecastError("series_level_zero")
    fc = forecast_series(_bundle(as_of), y, first, hist_len=48)
    return {"series": fc, "points": int(len(y)), "from": _month_label(first), "to": _month_label(first + len(y) - 1)}
