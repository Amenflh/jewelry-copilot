"""In-memory analytical snapshot of one company (or all). The demo volume is small; loading once
avoids N+1 queries and keeps every analytic function a pure computation over the same facts."""
from collections import defaultdict
from dataclasses import dataclass
from datetime import date
from functools import cached_property

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from ..core.config import get_settings
from ..models import (
    BillOfMaterials, Certificate, Customer, FinishedProduct, ManufacturingOrder, Material, MaterialLot,
    MaterialMovement, Product, ProductSerialNumber, PurchaseOrder, PurchaseReceipt, QualityCheck, Shipment, Supplier, WeightMeasurement,
    WorkCenter, WorkOrder,
)
from . import reconciliation as rec


@dataclass
class Filters:
    company_id: int | None = None
    date_from: date | None = None
    date_to: date | None = None
    material: str | None = None      # material code, e.g. AU18
    category: str | None = None      # gold | silver
    karat: int | None = None
    product: str | None = None       # product code
    supplier: str | None = None      # supplier code
    order: str | None = None         # MO reference


def activity_date(mo: ManufacturingOrder) -> date:
    return mo.actual_end or mo.actual_start or mo.planned_start


def open_delay_days(mo: ManufacturingOrder, as_of: date, grace: int) -> int:
    """Days late for an order that is not finished (0 when on time or within grace).
    in_progress: measured against planned_end. planned: measured against planned_start (late start)."""
    if mo.status == "done":
        return 0
    ref = mo.planned_end if mo.status == "in_progress" else mo.planned_start
    days = (as_of - ref).days
    return days if days > grace else 0


class Dataset:
    def __init__(self, db: Session, company_id: int | None = None):
        self.db = db
        self.company_id = company_id
        self.as_of = get_settings().as_of_date

        def load(model, *, company=True):
            stmt = select(model)
            if company and company_id is not None and hasattr(model, "company_id"):
                stmt = stmt.where(model.company_id == company_id)
            return list(db.scalars(stmt))

        self.lots = load(MaterialLot)
        self.lot_by_id = {l.id: l for l in self.lots}
        self.lot_by_ref = {l.reference: l for l in self.lots}
        self.orders = sorted(load(ManufacturingOrder), key=lambda o: o.reference)
        self.order_by_ref = {o.reference: o for o in self.orders}
        self.order_by_id = {o.id: o for o in self.orders}
        mo_ids = set(self.order_by_id)
        self.movements = [m for m in load(MaterialMovement)]
        self.measurements = [m for m in load(WeightMeasurement)]
        self.quality = load(QualityCheck)
        self.work_orders = [w for w in db.scalars(select(WorkOrder)) if w.mo_id in mo_ids]
        self.work_centers = {w.id: w for w in db.scalars(select(WorkCenter))}
        self.suppliers = {s.id: s for s in load(Supplier)}
        self.customers = {c.id: c for c in load(Customer)}
        self.products = {p.id: p for p in load(Product)}
        self.purchase_orders = {p.id: p for p in load(PurchaseOrder)}
        self.receipts = load(PurchaseReceipt)
        self.shipments = {s.id: s for s in load(Shipment)}
        self.finished = [f for f in db.scalars(select(FinishedProduct)) if f.mo_id in mo_ids]
        lot_ids = set(self.lot_by_id)
        self.certificates = [c for c in db.scalars(select(Certificate)) if c.lot_id in lot_ids]

        self.mv_by_mo = defaultdict(list)
        self.mv_by_lot = defaultdict(list)
        for m in self.movements:
            self.mv_by_lot[m.lot_id].append(m)
            if m.mo_id:
                self.mv_by_mo[m.mo_id].append(m)
        self.ms_by_mo = defaultdict(list)
        self.ms_by_lot = defaultdict(list)
        for m in self.measurements:
            self.ms_by_lot[m.lot_id].append(m)
            if m.mo_id:
                self.ms_by_mo[m.mo_id].append(m)
        self.qc_by_mo = defaultdict(list)
        for c in self.quality:
            self.qc_by_mo[c.mo_id].append(c)
        self.wo_by_mo = defaultdict(list)
        for w in self.work_orders:
            self.wo_by_mo[w.mo_id].append(w)
        self._rec: dict[int, dict] = {}
        self.fp_by_mo = {f.mo_id: f for f in self.finished}
        self.serial_counts: dict[int, dict[int | None, int]] = defaultdict(dict)
        for fp_id, ship_id, n in db.execute(select(ProductSerialNumber.finished_product_id, ProductSerialNumber.shipment_id, func.count())
                                            .group_by(ProductSerialNumber.finished_product_id, ProductSerialNumber.shipment_id)):
            self.serial_counts[fp_id][ship_id] = n

    _cache: dict = {}
    generation: int = 0  # bumped on every invalidation so derived caches (e.g. copilot answers) can expire with the data

    @classmethod
    def invalidate(cls) -> None:
        """Drop cached snapshots (called after every synchronization)."""
        cls._cache.clear()
        cls.generation += 1

    @classmethod
    def cached(cls, db: Session, company_id: int | None = None, ttl: float = 60.0) -> "Dataset":
        """Short-lived snapshot cache (domain tables are read-only for the API; sync only writes staging tables)."""
        import time
        key = (str(db.get_bind().url), company_id)
        hit = cls._cache.get(key)
        if hit and time.monotonic() - hit[0] < ttl:
            return hit[1]
        ds = cls(db, company_id)
        cls._cache[key] = (time.monotonic(), ds)
        return ds

    # --- filters -------------------------------------------------------------------------
    def lots_of_order(self, mo: ManufacturingOrder) -> set[int]:
        return {m.lot_id for m in self.mv_by_mo[mo.id]}

    def filter_orders(self, f: Filters | None) -> list[ManufacturingOrder]:
        if f is None:
            return list(self.orders)
        out = []
        for o in self.orders:
            d = activity_date(o)
            if f.company_id and o.company_id != f.company_id:
                continue
            if f.date_from and d < f.date_from:
                continue
            if f.date_to and d > f.date_to:
                continue
            if f.order and o.reference != f.order:
                continue
            if f.product and o.product.code != f.product:
                continue
            mat = self.material_of_order(o)
            if f.material and mat.code != f.material:
                continue
            if f.category and mat.category != f.category:
                continue
            if f.karat and mat.karat != f.karat:
                continue
            if f.supplier and not any(self.lot_by_id[l].supplier.code == f.supplier for l in self.lots_of_order(o)):
                continue
            out.append(o)
        return out

    def material_of_order(self, mo: ManufacturingOrder) -> Material:
        return self.material_by_id[mo.bom.material_id]

    @cached_property
    def material_by_id(self) -> dict[int, Material]:
        return {m.id: m for m in self.db.scalars(select(Material))}

    # --- reconciliation ------------------------------------------------------------------
    def facts(self, mo: ManufacturingOrder) -> rec.OrderFacts:
        b: BillOfMaterials = mo.bom
        return rec.OrderFacts(mo.reference, mo.status, mo.qty_planned, b.net_weight_g, b.normal_loss_pct,
                              b.scrap_pct, self.material_of_order(mo).fineness)

    def reconcile(self, mo: ManufacturingOrder) -> dict:
        if mo.id not in self._rec:
            self._rec[mo.id] = rec.reconcile_order(self.facts(mo), self.mv_by_mo[mo.id], self.ms_by_mo[mo.id], self.lot_by_id)
        return self._rec[mo.id]
