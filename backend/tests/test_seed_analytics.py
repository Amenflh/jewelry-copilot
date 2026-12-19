from decimal import Decimal as D

from sqlalchemy import func, select

from app.models import Certificate, ManufacturingOrder, MaterialLot, MaterialMovement, ProductSerialNumber, QualityCheck, Shipment, Supplier, WeightMeasurement
from app.services import kpis, quality, traceability
from app.services.anomalies import detect_all, list_anomalies
from app.services.dataset import Filters


def test_seed_meets_minimums(db):
    n = lambda m: db.scalar(select(func.count()).select_from(m))  # noqa: E731
    assert n(Supplier) >= 15 and n(MaterialLot) >= 30 and n(ManufacturingOrder) >= 50
    assert n(MaterialMovement) >= 100 and n(WeightMeasurement) >= 100 and n(QualityCheck) >= 30
    assert n(Certificate) > 20 and n(Shipment) > 10 and n(ProductSerialNumber) > 100


def test_featured_lot_and_order_exist(ds):
    assert "AU24-0318" in ds.lot_by_ref and "MO-2026-0007" in ds.order_by_ref


def test_all_weights_are_decimal(ds):
    assert all(isinstance(l.initial_qty, D) for l in ds.lots)
    assert all(isinstance(m.qty, D) for m in ds.movements)


def test_controlled_anomalies_detected_with_full_evidence(ds):
    found = {(a.rule, a.entity_ref): a for a in detect_all(ds)}
    assert found[("WEIGHT_UNEXPLAINED", "MO-2026-0007")].severity == "critical"
    assert ("WEIGHT_UNEXPLAINED", "MO-2026-0031") in found
    assert ("CONSUMPTION_DEVIATION", "MO-2026-0014") in found
    assert ("INCOMPLETE_RECORDS", "MO-2026-0041") in found
    assert ("DATA_INCONSISTENCY", "MO-2026-0045") in found
    assert ("STONE_LOSS", "MO-2026-0021") in found
    assert ("PRODUCTION_DELAY", "MO-2026-0028") in found
    assert ("WORKORDER_OVERRUN", "MO-2026-0038/WC-01") in found
    assert ("REPEATED_QUALITY_FAILURE", "WC-03/stone_setting") in found
    assert ("SUPPLIER_SYSTEMATIC_SHORTFALL", "SUP-007") in found
    assert any(a.rule == "LOT_STOCK_GAP" for a in found.values())


def test_every_anomaly_documents_itself(ds):
    for a in detect_all(ds):
        d = a.to_dict("en")
        for key in ("severity", "entity_ref", "measured", "unit", "detection_rule", "explanation", "investigation", "possible_causes", "evidence"):
            assert d[key] not in (None, "", []), (a.rule, key)
        assert "{" not in d["explanation"] and "{" not in d["detection_rule"], a.rule


def test_nominal_orders_are_not_flagged(ds):
    flagged = {a.entity_ref for a in detect_all(ds) if a.rule in ("WEIGHT_UNEXPLAINED", "DATA_INCONSISTENCY")}
    assert flagged == {"MO-2026-0007", "MO-2026-0023", "MO-2026-0031", "MO-2026-0045"}


def test_ml_signals_are_low_severity_and_not_duplicates(ds):
    items = detect_all(ds)
    ml = [a for a in items if a.rule == "ML_ISOLATION_FOREST"]
    assert all(a.severity == "low" for a in ml)
    ruled = {a.entity_ref for a in items if a.rule != "ML_ISOLATION_FOREST"}
    assert not ({a.entity_ref for a in ml} & ruled)


def test_kpi_consistency_and_formulas(ds):
    k = kpis.get_production_kpis(ds)
    o = k["orders"]
    assert o["total"] == o["in_progress"] + o["completed"] + o["planned"] == len(ds.orders)
    y = k["by_code"]["average_yield_pct"]
    expected = D(y["inputs"]["incorporated_g"]) / D(y["inputs"]["committed_g"]) * 100
    assert abs(D(y["value"]) - expected) < D("0.01")
    assert all(x["formula"] for x in k["kpis"])


def test_filters_scope_every_kpi(ds):
    k = kpis.get_production_kpis(ds, Filters(company_id=2))
    assert 0 < k["orders"]["total"] < len(ds.orders)
    g = kpis.get_production_kpis(ds, Filters(material="AU24"))
    assert g["orders"]["total"] >= 5
    assert kpis.get_production_kpis(ds, Filters(order="MO-2026-0007"))["orders"]["total"] == 1


def test_traceability_full_chain(ds):
    t = traceability.trace_material_lot(ds, "AU24-0318", "en")
    assert t["supplier"] and t["purchase_order"] and t["receipt"] and len(t["certificates"]) == 2
    assert [o["reference"] for o in t["manufacturing_orders"]][0] == "MO-2026-0007"
    assert t["finished_products"] and t["quality_checks"] and t["shipments"]
    types = [e["type"] for e in t["timeline"]]
    assert types[0] == "purchase_order" and "reception" in types and "shipment" in types
    assert [e["date"] for e in t["timeline"]] == sorted(e["date"] for e in t["timeline"])
    assert any(g["code"] == "not_shipped" for g in t["gaps"])
    assert traceability.trace_material_lot(ds, "NOPE-0001") is None


def test_quality_statistics(ds):
    q = quality.get_quality_statistics(ds, None, "en")
    assert q["inspected"] > q["rejected"] > 0 and q["repeated_failures"]


def test_weight_variance_ranking(ds):
    r = traceability.analyze_weight_variance(ds, Filters(category="gold"), limit=3)
    assert r["items"][0]["order"] == "MO-2026-0007"
    assert D(r["items"][0]["unexplained_g"]) >= D(r["items"][1]["unexplained_g"])


def test_material_and_supplier_analytics(ds):
    from app.services.materials import get_material_statistics, get_supplier_performance
    mats = get_material_statistics(ds)
    by = {i["material"]: i for i in mats["items"]}
    assert {"AU24", "AU18", "AG925"} <= set(by) and mats["gold_by_purity"][0]["karat"] == 24
    assert D(mats["totals"]["gold_committed_g"]) > 0 and by["AU24"]["utilization_pct"] is not None
    sup = get_supplier_performance(ds)
    assert sup["items"][0]["supplier"] == "SUP-007" and sup["items"][0]["systematic_shortfall"]


def test_avg_duration_kpi_and_new_endpoints(client):
    k = client.get("/api/v1/kpis").json()["by_code"]
    assert float(k["avg_production_days"]["value"]) > 0
    assert client.get("/api/v1/materials/statistics").json()["items"]
    assert client.get("/api/v1/suppliers/performance").json()["count"] > 0
    rep = client.get("/api/v1/reports/summary").json()
    assert rep["anomalies"] and rep["kpis"] and "not proof" in rep["disclaimer"]


def test_valuation_hidden_from_viewer(client, monkeypatch):
    from app.core import config
    monkeypatch.setenv("JIC_DEMO_ROLE", "viewer"); config.get_settings.cache_clear()
    lot = client.get("/api/v1/traceability/lots/AU24-0318").json()
    assert lot["unit_cost"] is None and lot["purchase_order"]["amount"] is None
    monkeypatch.setenv("JIC_DEMO_ROLE", "manager"); config.get_settings.cache_clear()
    assert client.get("/api/v1/traceability/lots/AU24-0318").json()["unit_cost"] is not None
    monkeypatch.undo(); config.get_settings.cache_clear()


def test_value_chain_endpoint_and_money_masking(client, monkeypatch):
    from app.core import config
    v = client.get("/api/v1/overview/value-chain").json()
    assert v["purchase"]["orders"] == 36 and v["mrp"]["orders"]["total"] == 62 and v["quality"]["checks"] == 51 and v["delivery"]["shipments"] == 32
    assert v["accounting"]["purchase_amount"] is not None and v["maintenance"]["centers"]
    monkeypatch.setenv("JIC_DEMO_ROLE", "viewer"); config.get_settings.cache_clear()
    assert client.get("/api/v1/overview/value-chain").json()["accounting"]["purchase_amount"] is None
    monkeypatch.undo(); config.get_settings.cache_clear()
