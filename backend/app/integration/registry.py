"""Declarative mapping Odoo record -> analytical table. One `Handler` per target table, in load (dependency) order.

`build(rec)` returns (attributes, references). A reference is (handler_key, odoo_id, required): the ETL resolves it to
the internal analytical id through the provenance columns (source_model, source_id). The mapping of non-standard
(`x_*`) fields is a SIMULATION that must be confirmed against the real SOFABI Odoo configuration."""
from dataclasses import dataclass
from typing import Any, Callable

from .. import models as m
from .normalization import DataNormalizer as N, dec, ref_id

Refs = dict[str, tuple[str, int | None, bool]]


@dataclass(frozen=True)
class Handler:
    key: str
    model: str
    cls: type
    accepts: Callable[[dict], bool]
    build: Callable[[dict[str, Any]], tuple[dict[str, Any], Refs]]


def _co(r):
    return ("company", ref_id(r.get("company_id")), True)


H: list[Handler] = [
    Handler("company", "res.company", m.Company, lambda r: True,
            lambda r: ({"name": r["name"], "country": r.get("country_code") or "XX"}, {})),
    Handler("supplier", "res.partner", m.Supplier, lambda r: (r.get("supplier_rank") or 0) > 0,
            lambda r: ({"code": r["ref"], "name": r["name"], "country": r.get("country_code") or "XX"}, {"company_id": _co(r)})),
    Handler("customer", "res.partner", m.Customer, lambda r: (r.get("customer_rank") or 0) > 0,
            lambda r: ({"code": r["ref"], "name": r["name"], "country": r.get("country_code") or "XX"}, {"company_id": _co(r)})),
    Handler("material", "product.product", m.Material, lambda r: r["x_kind"] == "material",
            lambda r: ({"code": r["default_code"], "name_en": r["name"], "name_fr": r.get("x_name_fr") or r["name"], "category": r["x_category"], "karat": r.get("x_karat") or None,
                        "fineness": r.get("x_fineness") or None, "unit": r["x_unit"]}, {})),
    Handler("product", "product.product", m.Product, lambda r: r["x_kind"] == "product",
            lambda r: ({"code": r["default_code"], "name_en": r["name"], "name_fr": r.get("x_name_fr") or r["name"], "category": r.get("x_category") or "jewelry"}, {"company_id": _co(r)})),
    Handler("work_center", "mrp.workcenter", m.WorkCenter, lambda r: True,
            lambda r: ({"code": r["code"], "name_en": r["name"], "name_fr": r.get("x_name_fr") or r["name"]}, {})),
    Handler("lot", "stock.lot", m.MaterialLot, lambda r: r.get("x_kind", "lot") == "lot",
            lambda r: ({"reference": r["name"], "received_on": N.to_date(r["x_received_on"]), "initial_qty": dec(r["x_initial_qty"]), "unit": r["x_unit"],
                        "unit_cost": dec(r.get("x_unit_cost") or 0), "currency": r.get("x_currency") or "EUR"},
                       {"company_id": _co(r), "material_id": ("material", ref_id(r["product_id"]), True), "supplier_id": ("supplier", ref_id(r["x_supplier_id"]), True)})),
    Handler("gemstone", "x_gemstone", m.Gemstone, lambda r: True,
            lambda r: ({"stone_type": r.get("x_stone_type") or "unknown", "shape": r.get("x_shape") or "unknown", "stone_count": int(r.get("x_count") or 0), "total_carats": dec(r["x_carats"])},
                       {"lot_id": ("lot", ref_id(r["x_lot_id"]), True)})),
    Handler("certificate", "x_certificate", m.Certificate, lambda r: True,
            lambda r: ({"reference": r["name"], "kind": r.get("x_kind") or "certificate", "issuer": r.get("x_issuer") or "unknown", "issued_on": N.to_date(r["x_issued_on"]), "document_ref": r.get("x_document_ref") or ""},
                       {"lot_id": ("lot", ref_id(r["x_lot_id"]), True)})),
    Handler("purchase_order", "purchase.order", m.PurchaseOrder, lambda r: True,
            lambda r: ({"reference": r["name"], "ordered_on": N.to_date(r["date_order"]), "ordered_qty": dec(r.get("x_ordered_qty") or 0), "unit": r.get("x_unit") or "g",
                        "amount": dec(r["amount_total"], "0.01"), "currency": (r.get("currency_id") or [0, "EUR"])[1]},
                       {"company_id": _co(r), "supplier_id": ("supplier", ref_id(r["partner_id"]), True)})),
    Handler("receipt", "stock.picking", m.PurchaseReceipt, lambda r: r["picking_type_code"] == "incoming",
            lambda r: ({"reference": r["name"], "received_on": N.to_date(r["scheduled_date"]), "declared_qty": dec(r.get("x_declared_qty") or 0), "measured_qty": dec(r.get("x_measured_qty") or 0),
                        "unit": r.get("x_unit") or "g"},
                       {"company_id": _co(r), "purchase_order_id": ("purchase_order", ref_id(r.get("x_purchase_id")), True), "lot_id": ("lot", ref_id(r.get("x_lot_id")), True)})),
    Handler("shipment", "stock.picking", m.Shipment, lambda r: r["picking_type_code"] == "outgoing",
            lambda r: ({"reference": r["name"], "shipped_on": N.to_date(r["scheduled_date"]), "carrier": r.get("x_carrier") or "unknown"},
                       {"company_id": _co(r), "customer_id": ("customer", ref_id(r.get("partner_id")), True)})),
    Handler("bom", "mrp.bom", m.BillOfMaterials, lambda r: True,
            lambda r: ({"reference": r["code"], "net_weight_g": dec(r["x_net_weight_g"]), "stone_carats": N.dec_opt(r.get("x_stone_carats")), "normal_loss_pct": dec(r.get("x_normal_loss_pct") or 0),
                        "scrap_pct": dec(r.get("x_scrap_pct") or 0)},
                       {"product_id": ("product", ref_id(r["product_id"]), True), "material_id": ("material", ref_id(r["x_material_id"]), True),
                        "stone_material_id": ("material", ref_id(r.get("x_stone_material_id")), False)})),
    Handler("mo", "mrp.production", m.ManufacturingOrder, lambda r: True,
            lambda r: ({"reference": r["name"], "qty_planned": int(r["product_qty"]), "qty_produced": int(r.get("qty_produced") or 0), "qty_rejected": int(r.get("x_qty_rejected") or 0),
                        "qty_reworked": int(r.get("x_qty_reworked") or 0), "status": N.mo_state(r["state"]), "planned_start": N.to_date(r["date_start"]), "planned_end": N.to_date(r["date_deadline"]),
                        "actual_start": N.date_opt(r.get("x_date_start_actual")), "actual_end": N.date_opt(r.get("date_finished"))},
                       {"company_id": _co(r), "product_id": ("product", ref_id(r["product_id"]), True), "bom_id": ("bom", ref_id(r["bom_id"]), True),
                        "customer_id": ("customer", ref_id(r.get("partner_id")), False)})),
    Handler("work_order", "mrp.workorder", m.WorkOrder, lambda r: True,
            lambda r: ({"sequence": int(r.get("x_sequence") or 0), "status": N.wo_state(r["state"]), "planned_minutes": int(r.get("duration_expected") or 0),
                        "actual_minutes": None if r.get("duration") in (None, False) else int(r["duration"])},
                       {"mo_id": ("mo", ref_id(r["production_id"]), True), "work_center_id": ("work_center", ref_id(r["workcenter_id"]), True)})),
    Handler("movement", "stock.move", m.MaterialMovement, lambda r: True,
            lambda r: ({"reference": r["name"], "kind": r["x_kind"], "qty": dec(r["quantity"]), "unit": r["product_uom"][1], "moved_on": N.to_date(r["date"])},
                       {"company_id": _co(r), "lot_id": ("lot", ref_id(r["x_lot_id"]), True), "mo_id": ("mo", ref_id(r.get("raw_material_production_id")), False)})),
    Handler("measurement", "x_weight.measurement", m.WeightMeasurement, lambda r: True,
            lambda r: ({"reference": r["name"], "stage": r["x_stage"], "value": dec(r["x_value"]), "unit": r["x_unit"], "scale_code": r.get("x_scale") or "N/A", "measured_on": N.to_date(r["x_date"])},
                       {"company_id": _co(r), "lot_id": ("lot", ref_id(r["x_lot_id"]), True), "mo_id": ("mo", ref_id(r.get("x_production_id")), False)})),
    Handler("quality", "quality.check", m.QualityCheck, lambda r: True,
            lambda r: ({"reference": r["name"], "checked_on": N.to_date(r["control_date"]), "result": r["quality_state"], "defect": r.get("x_defect") or None,
                        "inspected_qty": int(r.get("x_inspected") or 0), "rejected_qty": int(r.get("x_rejected") or 0)},
                       {"company_id": _co(r), "mo_id": ("mo", ref_id(r["production_id"]), True), "work_center_id": ("work_center", ref_id(r.get("x_workcenter_id")), True)})),
    Handler("finished", "x_finished.product", m.FinishedProduct, lambda r: True,
            lambda r: ({"quantity": int(r["x_quantity"]), "net_metal_g": dec(r["x_net_metal_g"]), "produced_on": N.to_date(r["x_produced_on"])},
                       {"mo_id": ("mo", ref_id(r["x_production_id"]), True), "product_id": ("product", ref_id(r["product_id"]), True)})),
    Handler("serial", "x_product.serial", m.ProductSerialNumber, lambda r: True,
            lambda r: ({"serial": r["name"]}, {"finished_product_id": ("finished", ref_id(r["x_finished_id"]), True), "shipment_id": ("shipment", ref_id(r.get("x_shipment_id")), False)})),
]
BY_MODEL: dict[str, list[Handler]] = {}
for _h in H:
    BY_MODEL.setdefault(_h.model, []).append(_h)
BY_KEY = {h.key: h for h in H}

# Odoo ids of products and customers are offset in the export so that res.partner / product.product ids never collide
# with another handler of the same model; the offset is part of the *source* identifier and is preserved as-is.
