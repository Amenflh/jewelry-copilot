from decimal import Decimal as D
from types import SimpleNamespace as NS

import pytest

from app.core.config import Settings
from app.core.units import UnitError, Weight, convert, total_grams
from app.services import reconciliation as rec

S = Settings(scale_tolerance_g=D("0.02"))


def test_carat_conversion_is_explicit():
    assert convert(D("1"), "ct", "g") == D("0.2")
    assert convert(D("5"), "g", "ct") == D("25")
    assert total_grams([(D("10"), "g"), (D("5"), "ct")]) == D("11")


def test_units_never_mix_implicitly():
    with pytest.raises(UnitError):
        Weight(D("1"), "g") + Weight(D("1"), "ct")
    with pytest.raises(UnitError):
        convert(D("1"), "oz", "g")
    with pytest.raises(TypeError):
        convert(1.5, "g", "ct")


LOTS = {1: NS(reference="AU18-0001", material=NS(category="gold", code="AU18")), 2: NS(reference="STN-DIA-001", material=NS(category="gemstone", code="DIA"))}


def mv(kind, qty, unit="g", lot=1, ref=None):
    return NS(lot_id=lot, kind=kind, qty=D(qty), unit=unit, reference=ref or f"MOV-{kind}-{qty}")


def ms(stage, value, unit="g", lot=1):
    return NS(lot_id=lot, stage=stage, value=D(value), unit=unit, reference=f"WGT-{stage}-{value}")


def facts(status="done"):
    return rec.OrderFacts("MO-T", status, 10, D("5"), D("1.0"), D("5.0"), 750)


def run(movements, measurements, status="done"):
    return rec.reconcile_order(facts(status), movements, measurements, LOTS, S)


def test_normal_process_loss():
    r = run([mv("issue", "100"), mv("scrap", "5"), mv("recovery", "1")], [ms("finished_net", "93.5")])
    assert r["classification"] == "normal_process_loss"
    assert r["metal"]["gap_g"] == "0.5000" and r["metal"]["unexplained_g"] == "0.0000"
    assert r["metal"]["normal_loss_explained_g"] == "0.5000"


def test_measurement_difference_within_tolerance():
    r = run([mv("issue", "100"), mv("scrap", "5"), mv("recovery", "1")], [ms("finished_net", "93.99")])
    assert r["classification"] == "measurement_difference"


def test_unexplained_discrepancy_math():
    r = run([mv("issue", "100"), mv("scrap", "5"), mv("recovery", "1")], [ms("finished_net", "90"), ms("issue", "100")])
    m = r["metal"]
    # gap 4 = 1.0 allowance + 0.04 tolerance (2 weighings) + 2.96 unexplained
    assert m["gap_g"] == "4.0000" and m["normal_loss_explained_g"] == "1.0000"
    assert m["measurement_difference_g"] == "0.0400" and m["unexplained_g"] == "2.9600"
    assert r["classification"] == "unexplained_discrepancy" and m["unexplained_pct"] == "2.9600"


def test_extra_output_is_inconsistency_not_gain():
    r = run([mv("issue", "100")], [ms("finished_net", "101.5")])
    assert r["classification"] == "data_inconsistency"
    assert r["metal"]["unexplained_g"] == "0.0000"


def test_missing_records_are_incomplete_not_zero_loss():
    r = run([mv("issue", "100")], [])
    assert r["classification"] == "incomplete" and "finished_net_weight" in r["missing"]
    assert r["metal"]["unexplained_g"] is None


def test_open_orders_not_evaluated():
    r = run([mv("issue", "100")], [], status="in_progress")
    assert r["classification"] == "not_evaluated" and r["metal"]["gap_g"] is None


def test_returns_reduce_committed_metal():
    r = run([mv("issue", "100"), mv("return", "10"), mv("scrap", "4"), mv("recovery", "1")], [ms("finished_net", "84.5")])
    assert r["metal"]["committed_g"] == "90.0000" and r["metal"]["gap_g"] == "0.5000"


def test_carat_movement_is_converted_for_metal_not_mixed_with_stones():
    r = run([mv("issue", "100"), mv("issue", "2", unit="ct", lot=2), mv("return", "0.5", unit="ct", lot=2), mv("scrap", "5"), mv("recovery", "1")],
            [ms("finished_net", "93.5"), ms("stone_set", "1.5", unit="ct", lot=2)])
    assert r["metal"]["issued_g"] == "100.0000"
    st = r["stones"][0]
    assert st["unaccounted_ct"] == "0.0000" and st["status"] == "ok"


def test_missing_stones_converted_to_grams():
    r = run([mv("issue", "100"), mv("issue", "2", unit="ct", lot=2), mv("scrap", "5"), mv("recovery", "1")],
            [ms("finished_net", "93.5"), ms("stone_set", "1.85", unit="ct", lot=2)])
    st = r["stones"][0]
    assert st["unaccounted_ct"] == "0.1500" and st["unaccounted_g_equiv"] == "0.0300" and st["status"] == "missing"


def test_lot_reconciliation_and_count_gap():
    lot = NS(reference="AU18-0001", initial_qty=D("1000"), unit="g")
    mvs = [mv("issue", "100"), mv("return", "5")]
    ok = rec.reconcile_lot(lot, mvs, [NS(stage="stock_count", value=D("905.1"), unit="g", measured_on=1, reference="W1")], S)
    assert ok["theoretical_stock"] == "905.0000" and ok["status"] == "ok"
    bad = rec.reconcile_lot(lot, mvs, [NS(stage="stock_count", value=D("900"), unit="g", measured_on=1, reference="W1")], S)
    assert bad["status"] == "gap" and bad["gap"] == "-5.0000"
    assert rec.reconcile_lot(lot, mvs, [], S)["status"] == "no_count"
