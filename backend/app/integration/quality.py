"""DataQualityChecker: post-load consistency checks on the analytical database. Findings are reported, never auto-fixed."""
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from .. import models as m


def _one(name: str, severity: str, ids: list[str], description: str) -> dict:
    return {"check": name, "severity": severity, "count": len(ids), "examples": ids[:5], "description": description}


class DataQualityChecker:
    def run(self, db: Session) -> dict:
        checks: list[dict] = []
        lots = {l.id: l for l in db.scalars(select(m.MaterialLot))}

        done_mo = list(db.scalars(select(m.ManufacturingOrder).where(m.ManufacturingOrder.status == "done")))
        with_fp = set(db.scalars(select(m.FinishedProduct.mo_id)))
        checks.append(_one("completed_order_without_finished_product", "medium", [o.reference for o in done_mo if o.id not in with_fp], "Completed orders with no finished-goods record"))

        issue_mo = set(db.scalars(select(m.MaterialMovement.mo_id).where(m.MaterialMovement.kind == "issue")))
        checks.append(_one("completed_order_without_issue", "high", [o.reference for o in done_mo if o.id not in issue_mo], "Completed orders with no material issue movement"))

        received = set(db.scalars(select(m.PurchaseReceipt.lot_id)))
        checks.append(_one("lot_without_receipt", "medium", [l.reference for l in lots.values() if l.id not in received], "Material lots with no purchase receipt"))

        certified = set(db.scalars(select(m.Certificate.lot_id)))
        checks.append(_one("precious_lot_without_certificate", "low", [l.reference for l in lots.values() if l.material.category in ("gold", "silver") and l.id not in certified],
                           "Precious-metal lots with no certificate"))

        bad_unit = [mv.reference for mv in db.scalars(select(m.MaterialMovement)) if mv.unit != lots[mv.lot_id].unit]
        checks.append(_one("movement_unit_differs_from_lot_unit", "high", bad_unit, "Movements recorded in a different unit than their lot"))

        bad_w = [w.reference for w in db.scalars(select(m.WeightMeasurement)) if w.unit != lots[w.lot_id].unit]
        checks.append(_one("weighing_unit_differs_from_lot_unit", "high", bad_w, "Weighings recorded in a different unit than their lot"))

        neg = [mv.reference for mv in db.scalars(select(m.MaterialMovement).where(m.MaterialMovement.qty <= 0))]
        checks.append(_one("non_positive_movement_quantity", "high", neg, "Movements with a zero or negative quantity"))

        recv_gap = [r.reference for r in db.scalars(select(m.PurchaseReceipt)) if r.measured_qty != lots[r.lot_id].initial_qty]
        checks.append(_one("receipt_weight_differs_from_lot_initial", "medium", recv_gap, "Measured receipt weight differs from the lot initial quantity"))

        shipped_fp = set(db.scalars(select(m.ProductSerialNumber.finished_product_id).where(m.ProductSerialNumber.shipment_id.is_not(None))))
        no_serial = [s.reference for s in db.scalars(select(m.Shipment)) if not db.scalar(select(func.count()).select_from(m.ProductSerialNumber).where(m.ProductSerialNumber.shipment_id == s.id))]
        checks.append(_one("shipment_without_serial_numbers", "medium", no_serial, "Shipments that contain no serialized product"))

        missing_src = sum(db.scalar(select(func.count()).select_from(c).where(c.source_id.is_(None))) or 0 for c in (m.ManufacturingOrder, m.MaterialLot, m.MaterialMovement))
        checks.append(_one("rows_without_source_identifier", "high", ["source_id"] * missing_src, "Analytical rows that lost their ERP identifier"))

        failed = [c for c in checks if c["count"]]
        return {"checks": checks, "failed": len(failed), "passed": len(checks) - len(failed), "total_issues": sum(c["count"] for c in checks)}
