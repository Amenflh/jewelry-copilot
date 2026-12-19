"""Integration layer: extraction, validation, normalization, ETL, incremental sync, data quality, snapshots."""
import copy
from decimal import Decimal

import pytest
from sqlalchemy import func, select

from app import models as m
from app.connectors.odoo import ALLOWED_MODELS, MockOdooConnector
from app.connectors.odoo_mock import faulty, load_source, mock_connector
from app.integration import sync
from app.integration.extraction import ExtractionService
from app.integration.normalization import dec
from app.integration.quality import DataQualityChecker
from app.integration.validation import DataValidator, RecordRejected


def _count(db, cls):
    return db.scalar(select(func.count()).select_from(cls))


def test_initial_load_matches_source_counts(db):
    src = load_source()
    assert _count(db, m.ManufacturingOrder) == len(src["mrp.production"]) == 62
    assert _count(db, m.MaterialLot) == len(src["stock.lot"])
    assert _count(db, m.MaterialMovement) == len(src["stock.move"])
    assert _count(db, m.WeightMeasurement) == len(src["x_weight.measurement"])
    assert _count(db, m.ProductSerialNumber) == len(src["x_product.serial"])
    assert _count(db, m.Supplier) == 15 and _count(db, m.Customer) == 9


def test_provenance_keeps_source_identifiers_apart_from_internal_ids(db):
    mo = db.scalar(select(m.ManufacturingOrder).where(m.ManufacturingOrder.reference == "MO-2026-0007"))
    assert mo.source_model == "mrp.production" and mo.source_id == 7 and mo.source_write_date is not None
    cust = db.scalar(select(m.Customer))
    assert cust.source_model == "res.partner" and cust.source_id > 10_000      # customer ids are offset in the Odoo source
    for cls in (m.Material, m.WorkCenter, m.BillOfMaterials, m.WorkOrder, m.WeightMeasurement, m.Certificate):
        assert db.scalar(select(func.count()).select_from(cls).where(cls.source_id.is_(None))) == 0


def test_business_numbers_survive_the_pipeline(ds):
    from app.services.kpis import get_production_kpis
    k = {x["code"]: x["value"] for x in get_production_kpis(ds)["kpis"]}
    assert k["orders_total"] == "62" and k["average_yield_pct"] == "92.89" and k["unexplained_g"] == "6.0035"


def test_weights_are_exact_decimals_not_floats(db):
    mv = db.scalar(select(m.MaterialMovement).where(m.MaterialMovement.reference == "MOV-0055"))
    assert isinstance(mv.qty, Decimal) and mv.qty == Decimal("151.1700")
    assert dec(151.17) == Decimal("151.1700") and dec(0.1 + 0.2) == Decimal("0.3000") and dec("12.5") == Decimal("12.5000")


def test_validator_rejects_bad_records():
    v = DataValidator()
    ok = {"id": 1, "name": "M", "state": "done", "x_kind": "issue", "quantity": 5.0, "product_uom": [1, "g"], "x_lot_id": [1, "L"], "date": "2026-12-01", "company_id": [1, "C"]}
    assert v.validate("stock.move", ok)["id"] == 1
    for bad, why in [({**ok, "id": -3}, "greater"), ({**ok, "quantity": -1.0}, "negative"), ({**ok, "product_uom": [1, "lb"]}, "unit"), ({**ok, "x_lot_id": "L"}, "many2one"),
                     ({**ok, "x_kind": "gift"}, "kind"), ({k: x for k, x in ok.items() if k != "date"}, "missing")]:
        with pytest.raises(RecordRejected, match="(?i)" + why):
            v.validate("stock.move", bad)


def test_extraction_paginates_and_filters_incrementally():
    c = mock_connector()
    ex = ExtractionService(c, page_size=50)
    pages = list(ex.pages("stock.move"))
    assert len(pages) == 5 and sum(len(p) for p in pages) == 217
    later = ex.count("stock.move", "2026-12-10 12:00:00")
    assert 0 < later < 217


def test_reload_is_idempotent_and_incremental_fetches_little(db):
    again = sync.SynchronizationManager(db, mock_connector()).run(kind="full", snapshot=False)
    assert again["summary"]["stored"] == 0 and again["summary"]["unchanged"] == again["summary"]["fetched"] and again["status"] == "ok"
    inc = sync.SynchronizationManager(db, mock_connector()).run(kind="incremental", snapshot=False)
    assert inc["summary"]["fetched"] < again["summary"]["fetched"] and inc["summary"]["stored"] == 0


def test_changed_source_record_is_updated_not_duplicated(db):
    recs = copy.deepcopy(load_source())
    mv = next(r for r in recs["stock.move"] if r["name"] == "MOV-0055")
    mv["quantity"] = 150.0
    before = _count(db, m.MaterialMovement)
    r = sync.SynchronizationManager(db, MockOdooConnector(recs)).run(kind="full", models=("stock.move",), snapshot=False)
    assert r["summary"]["stored"] == 1 and _count(db, m.MaterialMovement) == before
    assert db.scalar(select(m.MaterialMovement.qty).where(m.MaterialMovement.reference == "MOV-0055")) == Decimal("150.0000")
    sync.SynchronizationManager(db, mock_connector()).run(kind="full", models=("stock.move",), snapshot=False)   # restore
    assert db.scalar(select(m.MaterialMovement.qty).where(m.MaterialMovement.reference == "MOV-0055")) == Decimal("151.1700")


def test_faulty_records_are_rejected_logged_and_never_stored(db):
    run = sync.SynchronizationManager(db, MockOdooConnector(faulty(load_source()))).run(kind="full", models=("stock.move", "stock.lot"), snapshot=False)
    assert run["status"] == "partial" and run["summary"]["rejected"] >= 5
    assert db.scalar(select(func.count()).select_from(m.MaterialMovement).where(m.MaterialMovement.reference.like("FAULT%"))) == 0
    detail = sync.run_detail(db, run["run_id"])
    assert any(l["rejected"] and l["message"] for l in detail["logs"])


def test_unresolved_reference_is_rejected_not_orphaned(db):
    recs = copy.deepcopy(load_source())
    recs["stock.move"].append({"id": 880001, "name": "MOV-ORPHAN", "state": "done", "x_kind": "issue", "quantity": 1.0, "product_uom": [1, "g"], "x_lot_id": [999999, "ghost"],
                               "date": "2026-12-01", "write_date": "2026-12-01 12:00:00", "company_id": [1, "c"]})
    run = sync.SynchronizationManager(db, MockOdooConnector(recs)).run(kind="full", models=("stock.move",), snapshot=False)
    assert run["summary"]["rejected"] == 1 and "unresolved reference" in run["results"][0]["message"]


def test_data_quality_checker_finds_planted_gap(db):
    rep = DataQualityChecker().run(db)
    found = {c["check"]: c for c in rep["checks"]}
    assert found["precious_lot_without_certificate"]["count"] == 1
    assert found["completed_order_without_issue"]["count"] == 0 and found["movement_unit_differs_from_lot_unit"]["count"] == 0


def test_snapshot_and_history_recorded(db):
    h = sync.history(db)
    assert h["runs"][-1]["kind"] == "full" and h["snapshots"][-1]["kpis"]["orders_total"] == "62"
    assert set(ALLOWED_MODELS) >= {"mrp.production", "stock.move"}


def test_sync_api_roles_and_history(client):
    r = client.post("/api/v1/sources/sync?kind=incremental")
    assert r.status_code == 200 and r.json()["status"] in ("ok", "partial")
    hist = client.get("/api/v1/sync/history").json()
    assert hist["runs"] and client.get(f"/api/v1/sync/runs/{hist['runs'][0]['id']}").json()["logs"]
    assert client.get("/api/v1/sync/runs/999999").status_code == 404
    assert client.post("/api/v1/sources/sync/res.users").status_code == 422
