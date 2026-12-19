"""GENERATOR SIDE of the synthetic Odoo source. Turns the scratch synthetic dataset into Odoo-shaped records.

This module is used only by `scripts/generate_odoo_source.py` to produce `data/odoo_demo_source.json`, the file the
`MockOdooConnector` serves. The analytical database is NEVER filled from here: it is filled by the integration
pipeline (extract, validate, normalize, load) reading that file through the connector interface.

Standard Odoo 18 model/field names are used where a standard equivalent exists. Data without a standard Odoo
equivalent (weight measurements, certificates, gemstone details, finished-goods weights) is exposed through clearly
labelled SIMULATED `x_` models and fields. A real SOFABI instance will differ: the mapping must be confirmed."""
from datetime import date

from sqlalchemy import select
from sqlalchemy.orm import Session

from .. import models as m
from ..core.config import get_settings

CUSTOMER_OFFSET = 10_000
SHIPMENT_OFFSET = 50_000
SERIAL_OFFSET = 100_000
PRODUCT_OFFSET = 1_000
MO_STATE = {"planned": "confirmed", "in_progress": "progress", "done": "done"}
WO_STATE = {"planned": "pending", "in_progress": "progress", "done": "done"}


def _wd(d: date | None, as_of: date) -> str:
    d = min(d or as_of, as_of)
    return f"{d.isoformat()} 12:00:00"


def _f(x) -> float | None:
    return None if x is None else float(x)


def export_records(db: Session) -> dict[str, list[dict]]:
    as_of = get_settings().as_of_date
    co = {c.id: c for c in db.scalars(select(m.Company))}
    c2o = lambda i: [i, co[i].name]  # noqa: E731
    out: dict[str, list[dict]] = {}

    out["res.company"] = [{"id": c.id, "name": c.name, "country_code": c.country, "write_date": _wd(None, as_of)} for c in co.values()]

    suppliers = list(db.scalars(select(m.Supplier)))
    customers = list(db.scalars(select(m.Customer)))
    sup_pid = {s.id: s.id for s in suppliers}
    cus_pid = {c.id: CUSTOMER_OFFSET + c.id for c in customers}
    out["res.partner"] = (
        [{"id": s.id, "name": s.name, "ref": s.code, "supplier_rank": 1, "customer_rank": 0, "country_code": s.country, "company_id": c2o(s.company_id), "write_date": _wd(None, as_of)} for s in suppliers]
        + [{"id": cus_pid[c.id], "name": c.name, "ref": c.code, "supplier_rank": 0, "customer_rank": 1, "country_code": c.country, "company_id": c2o(c.company_id), "write_date": _wd(None, as_of)} for c in customers])

    materials = list(db.scalars(select(m.Material)))
    products = list(db.scalars(select(m.Product)))
    out["product.product"] = (
        [{"id": x.id, "name": x.name_en, "x_name_fr": x.name_fr, "default_code": x.code, "x_kind": "material", "x_category": x.category, "x_karat": x.karat,
          "x_fineness": x.fineness, "x_unit": x.unit, "write_date": _wd(None, as_of)} for x in materials]
        + [{"id": PRODUCT_OFFSET + p.id, "name": p.name_en, "x_name_fr": p.name_fr, "default_code": p.code, "x_kind": "product", "x_category": p.category,
            "company_id": c2o(p.company_id), "write_date": _wd(None, as_of)} for p in products])
    mat_ref = lambda i: [i, next(x.name_en for x in materials if x.id == i)]  # noqa: E731
    prod_ref = lambda i: [PRODUCT_OFFSET + i, next(x.name_en for x in products if x.id == i)]  # noqa: E731

    out["mrp.workcenter"] = [{"id": w.id, "name": w.name_en, "x_name_fr": w.name_fr, "code": w.code, "write_date": _wd(None, as_of)} for w in db.scalars(select(m.WorkCenter))]

    lots = list(db.scalars(select(m.MaterialLot)))
    lot_ref = {l.id: [l.id, l.reference] for l in lots}
    out["stock.lot"] = [{"id": l.id, "name": l.reference, "x_kind": "lot", "product_id": mat_ref(l.material_id), "x_supplier_id": [sup_pid[l.supplier_id], l.supplier.name],
                         "x_initial_qty": _f(l.initial_qty), "x_unit": l.unit, "x_unit_cost": _f(l.unit_cost), "x_currency": l.currency, "x_received_on": l.received_on.isoformat(),
                         "company_id": c2o(l.company_id), "write_date": _wd(l.received_on, as_of)} for l in lots]
    out["x_gemstone"] = [{"id": g.id, "name": f"GEM-{g.id}", "x_lot_id": lot_ref[g.lot_id], "x_stone_type": g.stone_type, "x_shape": g.shape, "x_count": g.stone_count,
                          "x_carats": _f(g.total_carats), "write_date": _wd(None, as_of)} for g in db.scalars(select(m.Gemstone))]
    out["x_certificate"] = [{"id": c.id, "name": c.reference, "x_lot_id": lot_ref[c.lot_id], "x_kind": c.kind, "x_issuer": c.issuer, "x_issued_on": c.issued_on.isoformat(),
                             "x_document_ref": c.document_ref, "write_date": _wd(c.issued_on, as_of)} for c in db.scalars(select(m.Certificate))]

    pos = list(db.scalars(select(m.PurchaseOrder)))
    po_ref = {p.id: [p.id, p.reference] for p in pos}
    out["purchase.order"] = [{"id": p.id, "name": p.reference, "partner_id": [sup_pid[p.supplier_id], "supplier"], "date_order": p.ordered_on.isoformat(), "x_ordered_qty": _f(p.ordered_qty),
                              "x_unit": p.unit, "amount_total": _f(p.amount), "currency_id": [1, p.currency], "state": "purchase", "company_id": c2o(p.company_id),
                              "write_date": _wd(p.ordered_on, as_of)} for p in pos]

    receipts = list(db.scalars(select(m.PurchaseReceipt)))
    shipments = list(db.scalars(select(m.Shipment)))
    out["stock.picking"] = (
        [{"id": r.id, "name": r.reference, "picking_type_code": "incoming", "state": "done", "scheduled_date": r.received_on.isoformat(), "x_purchase_id": po_ref[r.purchase_order_id],
          "x_lot_id": lot_ref[r.lot_id], "x_declared_qty": _f(r.declared_qty), "x_measured_qty": _f(r.measured_qty), "x_unit": r.unit, "company_id": c2o(r.company_id),
          "write_date": _wd(r.received_on, as_of)} for r in receipts]
        + [{"id": SHIPMENT_OFFSET + s.id, "name": s.reference, "picking_type_code": "outgoing", "state": "done", "scheduled_date": s.shipped_on.isoformat(),
            "partner_id": [cus_pid[s.customer_id], "customer"], "x_carrier": s.carrier, "company_id": c2o(s.company_id), "write_date": _wd(s.shipped_on, as_of)} for s in shipments])

    boms = list(db.scalars(select(m.BillOfMaterials)))
    out["mrp.bom"] = [{"id": b.id, "code": b.reference, "product_id": prod_ref(b.product_id), "x_material_id": mat_ref(b.material_id), "x_net_weight_g": _f(b.net_weight_g),
                       "x_stone_material_id": mat_ref(b.stone_material_id) if b.stone_material_id else False, "x_stone_carats": _f(b.stone_carats),
                       "x_normal_loss_pct": _f(b.normal_loss_pct), "x_scrap_pct": _f(b.scrap_pct), "write_date": _wd(None, as_of)} for b in boms]

    mos = list(db.scalars(select(m.ManufacturingOrder)))
    mo_ref = {x.id: [x.id, x.reference] for x in mos}
    out["mrp.production"] = [{"id": x.id, "name": x.reference, "state": MO_STATE[x.status], "product_id": prod_ref(x.product_id), "bom_id": [x.bom_id, x.bom.reference],
                              "partner_id": [cus_pid[x.customer_id], "customer"] if x.customer_id else False, "product_qty": x.qty_planned, "qty_produced": x.qty_produced,
                              "x_qty_rejected": x.qty_rejected, "x_qty_reworked": x.qty_reworked, "date_start": x.planned_start.isoformat(), "date_deadline": x.planned_end.isoformat(),
                              "x_date_start_actual": x.actual_start.isoformat() if x.actual_start else False, "date_finished": x.actual_end.isoformat() if x.actual_end else False,
                              "company_id": c2o(x.company_id), "write_date": _wd(x.actual_end or x.actual_start or x.planned_start, as_of)} for x in mos]
    mo_date = {x.id: x.actual_end or x.actual_start or x.planned_start for x in mos}
    wcs = {w.id: w for w in db.scalars(select(m.WorkCenter))}
    out["mrp.workorder"] = [{"id": w.id, "name": f"{mo_ref[w.mo_id][1]}/{wcs[w.work_center_id].code}", "production_id": mo_ref[w.mo_id], "workcenter_id": [w.work_center_id, wcs[w.work_center_id].name_en],
                             "x_sequence": w.sequence, "state": WO_STATE[w.status], "duration_expected": w.planned_minutes, "duration": w.actual_minutes if w.actual_minutes is not None else False,
                             "write_date": _wd(mo_date[w.mo_id], as_of)} for w in db.scalars(select(m.WorkOrder))]

    out["stock.move"] = [{"id": v.id, "name": v.reference, "state": "done", "x_kind": v.kind, "quantity": _f(v.qty), "product_uom": [1, v.unit], "date": v.moved_on.isoformat(),
                          "x_lot_id": lot_ref[v.lot_id], "raw_material_production_id": mo_ref[v.mo_id] if v.mo_id else False, "company_id": c2o(v.company_id),
                          "write_date": _wd(v.moved_on, as_of)} for v in db.scalars(select(m.MaterialMovement))]
    out["x_weight.measurement"] = [{"id": w.id, "name": w.reference, "x_lot_id": lot_ref[w.lot_id], "x_production_id": mo_ref[w.mo_id] if w.mo_id else False, "x_stage": w.stage,
                                    "x_value": _f(w.value), "x_unit": w.unit, "x_scale": w.scale_code, "x_date": w.measured_on.isoformat(), "company_id": c2o(w.company_id),
                                    "write_date": _wd(w.measured_on, as_of)} for w in db.scalars(select(m.WeightMeasurement))]
    out["quality.check"] = [{"id": q.id, "name": q.reference, "production_id": mo_ref[q.mo_id], "x_workcenter_id": [q.work_center_id, wcs[q.work_center_id].name_en], "quality_state": q.result,
                             "control_date": q.checked_on.isoformat(), "x_defect": q.defect or False, "x_inspected": q.inspected_qty, "x_rejected": q.rejected_qty,
                             "company_id": c2o(q.company_id), "write_date": _wd(q.checked_on, as_of)} for q in db.scalars(select(m.QualityCheck))]
    fps = list(db.scalars(select(m.FinishedProduct)))
    fp_ref = {f.id: [f.id, f"FP-{f.id}"] for f in fps}
    out["x_finished.product"] = [{"id": f.id, "name": f"FP-{f.id}", "x_production_id": mo_ref[f.mo_id], "product_id": prod_ref(f.product_id), "x_quantity": f.quantity,
                                  "x_net_metal_g": _f(f.net_metal_g), "x_produced_on": f.produced_on.isoformat(), "write_date": _wd(f.produced_on, as_of)} for f in fps]
    prod_of_fp = {f.id: f.product_id for f in fps}
    out["x_product.serial"] = [{"id": s.id, "name": s.serial, "product_id": prod_ref(prod_of_fp[s.finished_product_id]), "x_finished_id": fp_ref[s.finished_product_id],
                                "x_shipment_id": [SHIPMENT_OFFSET + s.shipment_id, "shipment"] if s.shipment_id else False, "write_date": _wd(None, as_of)}
                               for s in db.scalars(select(m.ProductSerialNumber))]
    return out
