"""Relational model. Weights/amounts are Decimal with an explicit unit/currency.
`source_model` / `source_id` keep the reference to the originating ERP record."""
from datetime import date, datetime, timezone

from sqlalchemy import JSON, Date, DateTime, ForeignKey, Index, String, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column, relationship

from .core.db import Base, Dec


def utcnow() -> datetime:
    return datetime.now(timezone.utc).replace(tzinfo=None)


class Stamped:
    id: Mapped[int] = mapped_column(primary_key=True)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=utcnow)
    updated_at: Mapped[datetime] = mapped_column(DateTime, default=utcnow, onupdate=utcnow)


class SourceKeys:
    """Provenance: the operational (Odoo) identifier, kept apart from the internal analytical `id`."""
    source_model: Mapped[str | None] = mapped_column(String(64))
    source_id: Mapped[int | None] = mapped_column(index=True)
    source_write_date: Mapped[datetime | None] = mapped_column(DateTime)


class Sourced(SourceKeys, Stamped):
    company_id: Mapped[int] = mapped_column(ForeignKey("company.id"), index=True)


class Company(SourceKeys, Stamped, Base):
    __tablename__ = "company"
    name: Mapped[str] = mapped_column(String(120), unique=True)
    country: Mapped[str] = mapped_column(String(2))


class Supplier(Sourced, Base):
    __tablename__ = "supplier"
    code: Mapped[str] = mapped_column(String(20), unique=True)
    name: Mapped[str] = mapped_column(String(120))
    country: Mapped[str] = mapped_column(String(2))


class Customer(Sourced, Base):
    __tablename__ = "customer"
    code: Mapped[str] = mapped_column(String(20), unique=True)
    name: Mapped[str] = mapped_column(String(120))
    country: Mapped[str] = mapped_column(String(2))


class Material(SourceKeys, Stamped, Base):
    __tablename__ = "material"
    code: Mapped[str] = mapped_column(String(20), unique=True)
    name_fr: Mapped[str] = mapped_column(String(80))
    name_en: Mapped[str] = mapped_column(String(80))
    category: Mapped[str] = mapped_column(String(10))       # gold | silver | gemstone
    karat: Mapped[int | None]
    fineness: Mapped[int | None]                             # per mille
    unit: Mapped[str] = mapped_column(String(2))             # g | ct


class MaterialLot(Sourced, Base):
    __tablename__ = "material_lot"
    reference: Mapped[str] = mapped_column(String(30), unique=True)
    material_id: Mapped[int] = mapped_column(ForeignKey("material.id"), index=True)
    supplier_id: Mapped[int] = mapped_column(ForeignKey("supplier.id"), index=True)
    received_on: Mapped[date] = mapped_column(Date, index=True)
    initial_qty: Mapped[object] = mapped_column(Dec)
    unit: Mapped[str] = mapped_column(String(2))
    unit_cost: Mapped[object] = mapped_column(Dec)
    currency: Mapped[str] = mapped_column(String(3), default="EUR")
    material: Mapped[Material] = relationship(lazy="joined")
    supplier: Mapped[Supplier] = relationship(lazy="joined")


class Gemstone(SourceKeys, Stamped, Base):
    __tablename__ = "gemstone"
    lot_id: Mapped[int] = mapped_column(ForeignKey("material_lot.id"), index=True)
    stone_type: Mapped[str] = mapped_column(String(30))
    shape: Mapped[str] = mapped_column(String(20))
    stone_count: Mapped[int]
    total_carats: Mapped[object] = mapped_column(Dec)


class Certificate(SourceKeys, Stamped, Base):
    __tablename__ = "certificate"
    reference: Mapped[str] = mapped_column(String(40), unique=True)
    lot_id: Mapped[int] = mapped_column(ForeignKey("material_lot.id"), index=True)
    kind: Mapped[str] = mapped_column(String(40))
    issuer: Mapped[str] = mapped_column(String(80))
    issued_on: Mapped[date] = mapped_column(Date)
    document_ref: Mapped[str] = mapped_column(String(80))


class PurchaseOrder(Sourced, Base):
    __tablename__ = "purchase_order"
    reference: Mapped[str] = mapped_column(String(30), unique=True)
    supplier_id: Mapped[int] = mapped_column(ForeignKey("supplier.id"), index=True)
    ordered_on: Mapped[date] = mapped_column(Date)
    ordered_qty: Mapped[object] = mapped_column(Dec)
    unit: Mapped[str] = mapped_column(String(2))
    amount: Mapped[object] = mapped_column(Dec)
    currency: Mapped[str] = mapped_column(String(3), default="EUR")


class PurchaseReceipt(Sourced, Base):
    __tablename__ = "purchase_receipt"
    reference: Mapped[str] = mapped_column(String(30), unique=True)
    purchase_order_id: Mapped[int] = mapped_column(ForeignKey("purchase_order.id"), index=True)
    lot_id: Mapped[int] = mapped_column(ForeignKey("material_lot.id"), index=True)
    received_on: Mapped[date] = mapped_column(Date)
    declared_qty: Mapped[object] = mapped_column(Dec)       # supplier delivery note
    measured_qty: Mapped[object] = mapped_column(Dec)       # our scale
    unit: Mapped[str] = mapped_column(String(2))


class Product(Sourced, Base):
    __tablename__ = "product"
    code: Mapped[str] = mapped_column(String(20), unique=True)
    name_fr: Mapped[str] = mapped_column(String(80))
    name_en: Mapped[str] = mapped_column(String(80))
    category: Mapped[str] = mapped_column(String(20))


class BillOfMaterials(SourceKeys, Stamped, Base):
    __tablename__ = "bill_of_materials"
    reference: Mapped[str] = mapped_column(String(30), unique=True)
    product_id: Mapped[int] = mapped_column(ForeignKey("product.id"), index=True)
    material_id: Mapped[int] = mapped_column(ForeignKey("material.id"))
    net_weight_g: Mapped[object] = mapped_column(Dec)       # metal in one finished piece
    stone_material_id: Mapped[int | None] = mapped_column(ForeignKey("material.id"))
    stone_carats: Mapped[object | None] = mapped_column(Dec)
    normal_loss_pct: Mapped[object] = mapped_column(Dec)    # allowed process loss on consumed metal
    scrap_pct: Mapped[object] = mapped_column(Dec)          # expected sprue/scrap + recovery


class WorkCenter(SourceKeys, Stamped, Base):
    __tablename__ = "work_center"
    code: Mapped[str] = mapped_column(String(20), unique=True)
    name_fr: Mapped[str] = mapped_column(String(60))
    name_en: Mapped[str] = mapped_column(String(60))


class ManufacturingOrder(Sourced, Base):
    __tablename__ = "manufacturing_order"
    reference: Mapped[str] = mapped_column(String(30), unique=True)
    product_id: Mapped[int] = mapped_column(ForeignKey("product.id"), index=True)
    bom_id: Mapped[int] = mapped_column(ForeignKey("bill_of_materials.id"))
    customer_id: Mapped[int | None] = mapped_column(ForeignKey("customer.id"))
    qty_planned: Mapped[int]
    qty_produced: Mapped[int] = mapped_column(default=0)
    qty_rejected: Mapped[int] = mapped_column(default=0)
    qty_reworked: Mapped[int] = mapped_column(default=0)
    status: Mapped[str] = mapped_column(String(15), index=True)   # planned | in_progress | done
    planned_start: Mapped[date] = mapped_column(Date, index=True)
    planned_end: Mapped[date] = mapped_column(Date, index=True)
    actual_start: Mapped[date | None] = mapped_column(Date)
    actual_end: Mapped[date | None] = mapped_column(Date)
    product: Mapped[Product] = relationship(lazy="joined")
    bom: Mapped[BillOfMaterials] = relationship(lazy="joined")


class WorkOrder(SourceKeys, Stamped, Base):
    __tablename__ = "work_order"
    mo_id: Mapped[int] = mapped_column(ForeignKey("manufacturing_order.id"), index=True)
    work_center_id: Mapped[int] = mapped_column(ForeignKey("work_center.id"), index=True)
    sequence: Mapped[int]
    status: Mapped[str] = mapped_column(String(15))
    planned_minutes: Mapped[int]
    actual_minutes: Mapped[int | None]


class MaterialMovement(Sourced, Base):
    """kind: reception | issue | return | recovery | scrap"""
    __tablename__ = "material_movement"
    __table_args__ = (Index("ix_movement_lot_date", "lot_id", "moved_on"),)
    reference: Mapped[str] = mapped_column(String(30), unique=True)
    lot_id: Mapped[int] = mapped_column(ForeignKey("material_lot.id"))
    mo_id: Mapped[int | None] = mapped_column(ForeignKey("manufacturing_order.id"), index=True)
    kind: Mapped[str] = mapped_column(String(12))
    qty: Mapped[object] = mapped_column(Dec)
    unit: Mapped[str] = mapped_column(String(2))
    moved_on: Mapped[date] = mapped_column(Date)


class WeightMeasurement(SourceKeys, Stamped, Base):
    """stage: reception | issue | finished_net | wip_net | return | recovery | scrap"""
    __tablename__ = "weight_measurement"
    reference: Mapped[str] = mapped_column(String(30), unique=True)
    company_id: Mapped[int] = mapped_column(ForeignKey("company.id"), index=True)
    lot_id: Mapped[int] = mapped_column(ForeignKey("material_lot.id"), index=True)
    mo_id: Mapped[int | None] = mapped_column(ForeignKey("manufacturing_order.id"), index=True)
    stage: Mapped[str] = mapped_column(String(15))
    value: Mapped[object] = mapped_column(Dec)
    unit: Mapped[str] = mapped_column(String(2))
    scale_code: Mapped[str] = mapped_column(String(10))
    measured_on: Mapped[date] = mapped_column(Date)


class QualityCheck(Sourced, Base):
    __tablename__ = "quality_check"
    reference: Mapped[str] = mapped_column(String(30), unique=True)
    mo_id: Mapped[int] = mapped_column(ForeignKey("manufacturing_order.id"), index=True)
    work_center_id: Mapped[int] = mapped_column(ForeignKey("work_center.id"))
    checked_on: Mapped[date] = mapped_column(Date, index=True)
    result: Mapped[str] = mapped_column(String(6))           # pass | fail
    defect: Mapped[str | None] = mapped_column(String(30))   # porosity | stone_setting | ...
    inspected_qty: Mapped[int]
    rejected_qty: Mapped[int]


class FinishedProduct(SourceKeys, Stamped, Base):
    __tablename__ = "finished_product"
    mo_id: Mapped[int] = mapped_column(ForeignKey("manufacturing_order.id"), unique=True)
    product_id: Mapped[int] = mapped_column(ForeignKey("product.id"))
    quantity: Mapped[int]
    net_metal_g: Mapped[object] = mapped_column(Dec)
    produced_on: Mapped[date] = mapped_column(Date)


class Shipment(Sourced, Base):
    __tablename__ = "shipment"
    reference: Mapped[str] = mapped_column(String(30), unique=True)
    customer_id: Mapped[int] = mapped_column(ForeignKey("customer.id"))
    shipped_on: Mapped[date] = mapped_column(Date)
    carrier: Mapped[str] = mapped_column(String(40))


class ProductSerialNumber(SourceKeys, Stamped, Base):
    __tablename__ = "product_serial_number"
    serial: Mapped[str] = mapped_column(String(30), unique=True)
    finished_product_id: Mapped[int] = mapped_column(ForeignKey("finished_product.id"), index=True)
    shipment_id: Mapped[int | None] = mapped_column(ForeignKey("shipment.id"), index=True)


class Anomaly(Stamped, Base):
    __tablename__ = "anomaly"
    __table_args__ = (UniqueConstraint("rule", "entity_type", "entity_ref"),)
    company_id: Mapped[int] = mapped_column(ForeignKey("company.id"), index=True)
    rule: Mapped[str] = mapped_column(String(30), index=True)
    severity: Mapped[str] = mapped_column(String(8), index=True)
    entity_type: Mapped[str] = mapped_column(String(20))
    entity_ref: Mapped[str] = mapped_column(String(40), index=True)
    measured: Mapped[object | None] = mapped_column(Dec)
    expected: Mapped[object | None] = mapped_column(Dec)
    unit: Mapped[str] = mapped_column(String(8))
    detected_on: Mapped[date] = mapped_column(Date)
    params: Mapped[dict] = mapped_column(JSON, default=dict)


class AuditLog(Base):
    __tablename__ = "audit_log"
    id: Mapped[int] = mapped_column(primary_key=True)
    at: Mapped[datetime] = mapped_column(DateTime, default=utcnow, index=True)
    role: Mapped[str] = mapped_column(String(12))
    action: Mapped[str] = mapped_column(String(40))
    detail: Mapped[dict] = mapped_column(JSON, default=dict)


class SyncRun(Base):
    """One execution of the integration pipeline (extract, validate, normalize, load, quality checks)."""
    __tablename__ = "sync_run"
    id: Mapped[int] = mapped_column(primary_key=True)
    started_at: Mapped[datetime] = mapped_column(DateTime, default=utcnow, index=True)
    finished_at: Mapped[datetime | None] = mapped_column(DateTime)
    mode: Mapped[str] = mapped_column(String(10))            # mock | jsonrpc
    kind: Mapped[str] = mapped_column(String(12))            # full | incremental
    status: Mapped[str] = mapped_column(String(8))           # ok | partial | error
    triggered_by: Mapped[str] = mapped_column(String(12), default="system")
    summary: Mapped[dict] = mapped_column(JSON, default=dict)
    quality: Mapped[dict] = mapped_column(JSON, default=dict)


class SyncState(Base):
    """Incremental-sync watermark per Odoo model (highest `write_date` successfully loaded)."""
    __tablename__ = "sync_state"
    model: Mapped[str] = mapped_column(String(64), primary_key=True)
    watermark: Mapped[str | None] = mapped_column(String(32))
    last_run_id: Mapped[int | None]
    updated_at: Mapped[datetime] = mapped_column(DateTime, default=utcnow, onupdate=utcnow)


class AnalyticalSnapshot(Base):
    """Historical KPI snapshot taken after each successful load (trend over synchronizations)."""
    __tablename__ = "analytical_snapshot"
    id: Mapped[int] = mapped_column(primary_key=True)
    taken_at: Mapped[datetime] = mapped_column(DateTime, default=utcnow, index=True)
    run_id: Mapped[int | None] = mapped_column(index=True)
    as_of: Mapped[date] = mapped_column(Date)
    kpis: Mapped[dict] = mapped_column(JSON, default=dict)
    counts: Mapped[dict] = mapped_column(JSON, default=dict)


class SyncLog(Base):
    __tablename__ = "sync_log"
    id: Mapped[int] = mapped_column(primary_key=True)
    run_id: Mapped[int | None] = mapped_column(index=True)
    at: Mapped[datetime] = mapped_column(DateTime, default=utcnow, index=True)
    mode: Mapped[str] = mapped_column(String(10))
    model: Mapped[str] = mapped_column(String(64))
    status: Mapped[str] = mapped_column(String(8))           # ok | partial | error
    fetched: Mapped[int] = mapped_column(default=0)
    stored: Mapped[int] = mapped_column(default=0)
    rejected: Mapped[int] = mapped_column(default=0)
    pages: Mapped[int] = mapped_column(default=0)
    unchanged: Mapped[int] = mapped_column(default=0)
    message: Mapped[str] = mapped_column(String(500), default="")


class SourceRecord(Base):
    """Staging copy of extracted ERP records (never written back to the ERP)."""
    __tablename__ = "source_record"
    __table_args__ = (UniqueConstraint("model", "source_id"),)
    id: Mapped[int] = mapped_column(primary_key=True)
    model: Mapped[str] = mapped_column(String(64), index=True)
    source_id: Mapped[int]
    payload: Mapped[dict] = mapped_column(JSON)
    checksum: Mapped[str] = mapped_column(String(64))
    synced_at: Mapped[datetime] = mapped_column(DateTime, default=utcnow)
