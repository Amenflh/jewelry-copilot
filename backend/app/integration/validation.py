"""DataValidator: structural and business validation of raw Odoo records before anything touches the analytical DB."""
from typing import Any

from pydantic import BaseModel, ConfigDict, Field, ValidationError, model_validator

UNITS = {"g", "ct"}
STATES = {"mrp.production": {"confirmed", "progress", "done"}, "mrp.workorder": {"pending", "progress", "done"},
          "quality.check": {"pass", "fail"}}
MOVE_KINDS = {"reception", "issue", "return", "recovery", "scrap"}
STAGES = {"reception", "issue", "finished_net", "wip_net", "return", "recovery", "scrap", "stone_set", "stock_count"}

REQUIRED = {
    "res.company": ("name",), "res.partner": ("name", "ref"), "product.product": ("name", "default_code", "x_kind"), "mrp.workcenter": ("name", "code"),
    "stock.lot": ("name", "product_id", "x_supplier_id", "x_initial_qty", "x_unit", "x_received_on", "company_id"), "x_gemstone": ("x_lot_id", "x_carats"),
    "x_certificate": ("name", "x_lot_id"), "purchase.order": ("name", "partner_id", "date_order", "amount_total", "company_id"),
    "stock.picking": ("name", "picking_type_code", "scheduled_date", "company_id"), "mrp.bom": ("code", "product_id", "x_material_id", "x_net_weight_g"),
    "mrp.production": ("name", "state", "product_id", "bom_id", "product_qty", "date_start", "date_deadline", "company_id"),
    "mrp.workorder": ("name", "production_id", "workcenter_id", "state"), "stock.move": ("name", "state", "x_kind", "quantity", "product_uom", "x_lot_id", "date", "company_id"),
    "x_weight.measurement": ("name", "x_lot_id", "x_stage", "x_value", "x_unit", "x_date", "company_id"), "quality.check": ("name", "production_id", "quality_state", "control_date"),
    "x_finished.product": ("x_production_id", "product_id", "x_quantity", "x_net_metal_g"), "x_product.serial": ("name", "x_finished_id"),
}


class RecordRejected(ValueError):
    """Raised with a short, log-safe reason (never the record content)."""


class OdooRecord(BaseModel):
    """Standard shape: positive integer id; every `*_id` many2one is [id, name] or False."""
    model_config = ConfigDict(extra="allow")
    id: int = Field(gt=0)

    @model_validator(mode="after")
    def check_shapes(self):
        for key, value in (self.model_extra or {}).items():
            if key.endswith("_id") and value is not False and value is not None:
                if not (isinstance(value, (list, tuple)) and len(value) == 2 and isinstance(value[0], int) and isinstance(value[1], str)):
                    raise ValueError(f"{key}: many2one must be [id, name] or False")
        return self


def _num(row: dict, key: str) -> float | None:
    v = row.get(key)
    if v is None or v is False:
        return None
    if isinstance(v, bool) or not isinstance(v, (int, float)):
        raise RecordRejected(f"{key}: not numeric")
    return float(v)


class DataValidator:
    def validate(self, model: str, row: dict[str, Any]) -> dict[str, Any]:
        try:
            rec = OdooRecord.model_validate(row).model_dump()
        except ValidationError as exc:
            raise RecordRejected(str(exc.errors()[0]["msg"])[:100]) from exc
        except ValueError as exc:
            raise RecordRejected(str(exc)[:100]) from exc
        missing = [f for f in REQUIRED.get(model, ()) if rec.get(f) in (None, False, "")]
        if missing:
            raise RecordRejected("missing required field(s): " + ", ".join(missing))
        self._business_rules(model, rec)
        return rec

    def _business_rules(self, model: str, rec: dict) -> None:
        if model in STATES and rec.get("state", rec.get("quality_state")) not in STATES[model]:
            raise RecordRejected("unknown state")
        for key in ("quantity", "x_initial_qty", "x_value", "x_carats", "x_declared_qty", "x_measured_qty", "x_ordered_qty", "x_net_weight_g", "x_net_metal_g", "amount_total"):
            n = _num(rec, key)
            if n is not None and n < 0:
                raise RecordRejected(f"{key}: negative value")
        if model == "stock.move":
            if rec["product_uom"][1] not in UNITS:
                raise RecordRejected(f"unsupported unit: {rec['product_uom'][1]}")
            if rec["x_kind"] not in MOVE_KINDS:
                raise RecordRejected("unknown movement kind")
        if model == "x_weight.measurement":
            if rec["x_unit"] not in UNITS:
                raise RecordRejected(f"unsupported unit: {rec['x_unit']}")
            if rec["x_stage"] not in STAGES:
                raise RecordRejected("unknown weighing stage")
        if model in ("stock.lot", "stock.picking", "purchase.order") and rec.get("x_unit") not in (None, False) and rec["x_unit"] not in UNITS:
            raise RecordRejected(f"unsupported unit: {rec['x_unit']}")
        if model == "mrp.production" and rec["date_deadline"] < rec["date_start"]:
            raise RecordRejected("deadline before start")
        if model == "stock.picking" and rec["picking_type_code"] not in ("incoming", "outgoing"):
            raise RecordRejected("unknown picking type")
