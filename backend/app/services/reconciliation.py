"""Deterministic weight reconciliation. Pure functions over movement/measurement objects.

Metal balance (grams, every quantity converted explicitly):
    committed   = issued - returned
    gap         = committed - incorporated - recovered - reusable_scrap
    explained   = normal_loss (min(gap, allowance)) + measurement difference (min(rest, tolerance))
    unexplained = gap - explained        (only when gap > 0)
Negative gap beyond tolerance is a data inconsistency, never a "gain".
"""
from dataclasses import dataclass
from decimal import Decimal

from ..core.config import Settings, get_settings
from ..core.units import CARAT, GRAM, convert, q

ZERO = Decimal("0")
HUNDRED = Decimal("100")


def _fmt(d: Decimal | None) -> str | None:
    return None if d is None else str(q(d))


@dataclass
class OrderFacts:
    """What the reconciliation needs to know about an order (decoupled from the ORM)."""
    reference: str
    status: str
    qty_planned: int
    net_weight_g: Decimal
    normal_loss_pct: Decimal
    scrap_pct: Decimal
    fineness: int | None = None


def expected_requirement_g(f: OrderFacts) -> Decimal:
    """BOM requirement: qty x net weight x (1 + normal loss% + scrap%)."""
    return f.qty_planned * f.net_weight_g * (1 + (f.normal_loss_pct + f.scrap_pct) / HUNDRED)


def reconcile_order(facts: OrderFacts, movements, measurements, lots: dict, settings: Settings | None = None) -> dict:
    """`movements`: objects with lot_id, kind, qty, unit, reference.
    `measurements`: objects with lot_id, stage, value, unit, reference.
    `lots`: lot_id -> object with .reference, .material (.category, .code)."""
    s = settings or get_settings()
    metal_mv = [m for m in movements if lots[m.lot_id].material.category != "gemstone"]
    metal_ms = [m for m in measurements if lots[m.lot_id].material.category != "gemstone"]
    stone_mv = [m for m in movements if lots[m.lot_id].material.category == "gemstone"]
    stone_ms = [m for m in measurements if lots[m.lot_id].material.category == "gemstone"]

    def mv(kind):  # ledger quantities, converted to grams
        return sum((convert(m.qty, m.unit, GRAM) for m in metal_mv if m.kind == kind), ZERO)

    def ms(stage):  # scale readings, converted to grams
        return sum((convert(m.value, m.unit, GRAM) for m in metal_ms if m.stage == stage), ZERO)

    has_issue = any(m.kind == "issue" for m in metal_mv)
    has_finished = any(m.stage == "finished_net" for m in metal_ms)
    issued, returned = mv("issue"), mv("return")
    recovered, scrap = mv("recovery"), mv("scrap")
    incorporated = ms("finished_net")
    committed = issued - returned
    allowance = issued * facts.normal_loss_pct / HUNDRED
    tolerance = s.scale_tolerance_g * max(len(metal_ms), 1)
    evidence = sorted({m.reference for m in metal_mv + metal_ms + stone_mv + stone_ms})

    missing: list[str] = []
    if facts.status == "done":
        if not has_issue:
            missing.append("material_issue")
        if not has_finished:
            missing.append("finished_net_weight")

    # Ledger vs scale cross-checks (measurement differences, reported - never silently merged)
    cross = []
    for kind, stage in (("issue", "issue"), ("return", "return"), ("recovery", "recovery"), ("scrap", "scrap")):
        scale_vals = [m for m in metal_ms if m.stage == stage]
        if scale_vals and any(m.kind == kind for m in metal_mv):
            led, sc = mv(kind), ms(stage)
            cross.append({"stage": kind, "ledger_g": _fmt(led), "scale_g": _fmt(sc), "delta_g": _fmt(led - sc),
                          "within_tolerance": abs(led - sc) <= s.scale_tolerance_g * len(scale_vals)})

    stones = _reconcile_stones(stone_mv, stone_ms, lots, s) if facts.status == "done" else []

    if facts.status != "done":
        classification = "not_evaluated"
    elif missing:
        classification = "incomplete"
    else:
        classification = None  # decided below

    gap = committed - incorporated - recovered - scrap
    normal_explained = measurement_diff = unexplained = ZERO
    if classification is None:
        if gap < -tolerance:
            classification = "data_inconsistency"
        elif gap <= tolerance:
            classification, measurement_diff = "measurement_difference", gap
        else:
            normal_explained = min(gap, allowance)
            rest = gap - normal_explained
            measurement_diff = min(max(rest, ZERO), tolerance)
            unexplained = rest - measurement_diff
            classification = "unexplained_discrepancy" if unexplained > ZERO else "normal_process_loss"

    evaluated = classification not in ("not_evaluated", "incomplete")
    yield_pct = (incorporated / committed * HUNDRED) if (evaluated and committed > ZERO) else None
    unexplained_pct = (unexplained / issued * HUNDRED) if (evaluated and issued > ZERO) else None
    fine_factor = Decimal(facts.fineness) / Decimal(1000) if facts.fineness else None

    values = (f"gap = ({q(issued)} - {q(returned)}) - {q(incorporated)} - {q(recovered)} - {q(scrap)} = {q(gap)} g"
              if evaluated or issued else "gap = n/a")
    return {
        "order": facts.reference,
        "status": facts.status,
        "classification": classification,
        "unit": GRAM,
        "metal": {
            "issued_g": _fmt(issued), "returned_g": _fmt(returned), "committed_g": _fmt(committed),
            "incorporated_g": _fmt(incorporated) if has_finished else None,
            "recovered_g": _fmt(recovered), "reusable_scrap_g": _fmt(scrap),
            "gap_g": _fmt(gap) if evaluated else None,
            "normal_loss_allowance_g": _fmt(allowance), "tolerance_g": _fmt(tolerance),
            "normal_loss_explained_g": _fmt(normal_explained) if evaluated else None,
            "measurement_difference_g": _fmt(measurement_diff) if evaluated else None,
            "unexplained_g": _fmt(unexplained) if evaluated else None,
            "unexplained_pct": _fmt(unexplained_pct) if unexplained_pct is not None else None,
            "yield_pct": _fmt(yield_pct) if yield_pct is not None else None,
            "bom_requirement_g": _fmt(expected_requirement_g(facts)),
            "fine_metal_committed_g": _fmt(committed * fine_factor) if fine_factor else None,
        },
        "stones": stones,
        "cross_checks": cross,
        "missing": missing,
        "formulas": [
            {"name": "committed", "expression": "issued - returned", "values": f"{q(issued)} - {q(returned)} = {q(committed)} g"},
            {"name": "gap", "expression": "committed - incorporated - recovered - reusable_scrap", "values": values},
            {"name": "normal_loss_allowance", "expression": "issued x BOM normal loss %", "values": f"{q(issued)} x {facts.normal_loss_pct} % = {q(allowance)} g"},
            {"name": "tolerance", "expression": "scale tolerance x number of metal weighings", "values": f"{s.scale_tolerance_g} g x {max(len(metal_ms), 1)} = {q(tolerance)} g"},
            {"name": "unexplained", "expression": "gap - min(gap, allowance) - min(rest, tolerance)", "values": f"{q(unexplained)} g"},
            {"name": "yield", "expression": "incorporated / committed x 100", "values": (f"{q(yield_pct)} %" if yield_pct is not None else "n/a")},
        ],
        "evidence": evidence,
    }


def _reconcile_stones(stone_mv, stone_ms, lots: dict, s: Settings) -> list[dict]:
    out = []
    for lot_id in sorted({m.lot_id for m in stone_mv + stone_ms}):
        def ct(items, attr, kind=None, stage=None):
            return sum((convert(getattr(x, attr), x.unit, CARAT) for x in items
                        if x.lot_id == lot_id and (kind is None or getattr(x, "kind", None) == kind)
                        and (stage is None or getattr(x, "stage", None) == stage)), ZERO)
        issued = ct(stone_mv, "qty", kind="issue")
        returned = ct(stone_mv, "qty", kind="return")
        set_ct = ct(stone_ms, "value", stage="stone_set")
        missing = issued - returned - set_ct
        status = "ok" if abs(missing) <= s.stone_tolerance_ct else ("missing" if missing > 0 else "inconsistent")
        out.append({"lot": lots[lot_id].reference, "material": lots[lot_id].material.code,
                    "issued_ct": _fmt(issued), "returned_ct": _fmt(returned), "set_ct": _fmt(set_ct),
                    "unaccounted_ct": _fmt(missing), "unaccounted_g_equiv": _fmt(convert(missing, CARAT, GRAM)),
                    "tolerance_ct": str(s.stone_tolerance_ct), "status": status,
                    "evidence": sorted(x.reference for x in stone_mv + stone_ms if x.lot_id == lot_id)})
    return out


def reconcile_lot(lot, movements, measurements, settings: Settings | None = None) -> dict:
    """Stock-level reconciliation of one lot in its own unit: initial - issued + returned vs. last physical count."""
    s = settings or get_settings()
    unit = lot.unit

    def tot(kind):
        return sum((convert(m.qty, m.unit, unit) for m in movements if m.kind == kind), ZERO)

    issued, returned = tot("issue"), tot("return")
    theoretical = lot.initial_qty - issued + returned
    counts = sorted((m for m in measurements if m.stage == "stock_count"), key=lambda m: m.measured_on)
    physical = gap = pct = None
    status = "no_count"
    evidence = [m.reference for m in movements]
    if counts:
        last = counts[-1]
        physical = convert(last.value, last.unit, unit)
        gap = physical - theoretical
        tol = abs(theoretical) * s.lot_count_tolerance_pct / HUNDRED + (s.scale_tolerance_g if unit == GRAM else s.stone_tolerance_ct)
        pct = gap / theoretical * HUNDRED if theoretical else ZERO
        status = "ok" if abs(gap) <= tol else "gap"
        evidence.append(last.reference)
    else:
        tol = None
    return {
        "lot": lot.reference, "unit": unit,
        "initial": _fmt(lot.initial_qty), "issued": _fmt(issued), "returned": _fmt(returned),
        "theoretical_stock": _fmt(theoretical),
        "physical_stock": _fmt(physical) if physical is not None else None,
        "gap": _fmt(gap) if gap is not None else None,
        "gap_pct": _fmt(pct) if pct is not None else None,
        "tolerance": _fmt(tol) if tol is not None else None,
        "status": status,
        "formula": "theoretical = initial - issued + returned ; gap = physical count - theoretical",
        "evidence": evidence,
    }
