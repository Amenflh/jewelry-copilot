"""Lot-to-shipment traceability and order details. Read-only; every figure is computed from stored records."""
from decimal import Decimal

from ..core.config import get_settings
from ..core.i18n import CLASSIFICATIONS, norm_lang
from ..core.units import convert, q
from . import reconciliation as rec
from .anomalies import list_anomalies
from .dataset import Dataset, Filters, activity_date

EVENT_LABELS = {
    "purchase_order": {"fr": "Commande d'achat", "en": "Purchase order"},
    "certificate": {"fr": "Certificat émis", "en": "Certificate issued"},
    "reception": {"fr": "Réception du lot", "en": "Lot received"},
    "issue": {"fr": "Sortie vers production", "en": "Issue to production"},
    "return": {"fr": "Retour de matière", "en": "Material returned"},
    "recovery": {"fr": "Matière récupérée", "en": "Material recovered"},
    "scrap": {"fr": "Chutes réutilisables", "en": "Reusable scrap"},
    "quality": {"fr": "Contrôle qualité", "en": "Quality check"},
    "mo_start": {"fr": "Début de fabrication", "en": "Manufacturing started"},
    "mo_end": {"fr": "Fin de fabrication", "en": "Manufacturing completed"},
    "finished_product": {"fr": "Produit fini", "en": "Finished product"},
    "shipment": {"fr": "Expédition", "en": "Shipment"},
    "stock_count": {"fr": "Inventaire du lot", "en": "Lot stock count"},
}
GAP_TEXT = {
    "no_certificate": {"fr": "Aucun certificat rattaché à ce lot.", "en": "No certificate attached to this lot."},
    "not_shipped": {"fr": "Ordre terminé {ref} sans expédition enregistrée.", "en": "Completed order {ref} has no recorded shipment."},
    "incomplete": {"fr": "Ordre {ref} : poids de produit fini ou sortie manquant.", "en": "Order {ref}: finished weight or issue missing."},
    "no_count": {"fr": "Aucun inventaire physique enregistré pour ce lot.", "en": "No physical stock count recorded for this lot."},
    "unused": {"fr": "Lot jamais utilisé en production.", "en": "Lot never used in production."},
    "receipt_variance": {"fr": "Écart entre poids déclaré et mesuré à la réception.", "en": "Declared vs measured weight differs at reception."},
}


def _d(x) -> str:
    return str(q(x))


def trace_material_lot(ds: Dataset, reference: str, lang: str = "fr") -> dict | None:
    lang = norm_lang(lang)
    lot = ds.lot_by_ref.get(reference.strip().upper()) or ds.lot_by_ref.get(reference.strip())
    if lot is None:
        return None
    movements = sorted(ds.mv_by_lot[lot.id], key=lambda m: (m.moved_on, m.reference))
    receipt = next((r for r in ds.receipts if r.lot_id == lot.id), None)
    po = ds.purchase_orders.get(receipt.purchase_order_id) if receipt else None
    certs = [c for c in ds.certificates if c.lot_id == lot.id]
    mo_ids = sorted({m.mo_id for m in movements if m.mo_id}, key=lambda i: ds.order_by_id[i].reference)
    orders = [ds.order_by_id[i] for i in mo_ids]
    lot_rec = rec.reconcile_lot(lot, movements, ds.ms_by_lot[lot.id])
    mat = lot.material
    fine = (convert(lot.initial_qty, lot.unit, "g") * Decimal(mat.fineness) / 1000) if (mat.fineness and lot.unit == "g") else None
    gaps, events, order_items, quality_items, finished_items, shipment_items = [], [], [], [], [], {}

    def ev(kind, on, ref, detail=""):
        events.append({"date": on.isoformat(), "type": kind, "ref": ref, "title": EVENT_LABELS[kind][lang], "detail": detail})

    if po:
        ev("purchase_order", po.ordered_on, po.reference, f"{_d(po.ordered_qty)} {po.unit} · {_d(po.amount)} {po.currency}")
    for c in certs:
        ev("certificate", c.issued_on, c.reference, f"{c.kind} · {c.issuer} · {c.document_ref}")
    if not certs:
        gaps.append({"code": "no_certificate", "text": GAP_TEXT["no_certificate"][lang]})
    for m in movements:
        mo = ds.order_by_id.get(m.mo_id) if m.mo_id else None
        ev("reception" if m.kind == "reception" else m.kind, m.moved_on, m.reference, f"{_d(m.qty)} {m.unit}" + (f" · {mo.reference}" if mo else ""))
    for mo in orders:
        r = ds.reconcile(mo)
        from_lot = sum((convert(m.qty, m.unit, lot.unit) for m in movements if m.mo_id == mo.id and m.kind == "issue"), Decimal(0))
        order_items.append({"reference": mo.reference, "product": mo.product.name_fr if lang == "fr" else mo.product.name_en, "status": mo.status,
                            "issued_from_lot": _d(from_lot), "unit": lot.unit, "classification": r["classification"],
                            "classification_label": CLASSIFICATIONS[r["classification"]][lang], "unexplained_g": r["metal"]["unexplained_g"],
                            "planned_end": mo.planned_end.isoformat()})
        if mo.actual_start:
            ev("mo_start", mo.actual_start, mo.reference, mo.product.name_fr if lang == "fr" else mo.product.name_en)
        if mo.actual_end:
            ev("mo_end", mo.actual_end, mo.reference, f"{mo.qty_produced}/{mo.qty_planned}")
        for c in ds.qc_by_mo[mo.id]:
            wc = ds.work_centers[c.work_center_id]
            quality_items.append({"reference": c.reference, "order": mo.reference, "work_center": wc.code, "result": c.result, "defect": c.defect,
                                  "rejected": c.rejected_qty, "inspected": c.inspected_qty, "date": c.checked_on.isoformat()})
            ev("quality", c.checked_on, c.reference, f"{wc.code} · {c.result.upper()}" + (f" · {c.defect}" if c.defect else ""))
        fp = ds.fp_by_mo.get(mo.id)
        if fp:
            finished_items.append({"order": mo.reference, "product": mo.product.code, "quantity": fp.quantity, "net_metal_g": _d(fp.net_metal_g), "produced_on": fp.produced_on.isoformat()})
            ev("finished_product", fp.produced_on, mo.reference, f"{fp.quantity} × {mo.product.code}")
            shipped = False
            for ship_id, n in ds.serial_counts[fp.id].items():
                if ship_id:
                    sh = ds.shipments[ship_id]
                    shipped = True
                    item = shipment_items.setdefault(sh.reference, {"reference": sh.reference, "customer": ds.customers[sh.customer_id].name, "carrier": sh.carrier,
                                                                    "shipped_on": sh.shipped_on.isoformat(), "serials": 0, "orders": []})
                    item["serials"] += n
                    item["orders"].append(mo.reference)
                    ev("shipment", sh.shipped_on, sh.reference, f"{n} · {ds.customers[sh.customer_id].name} · {sh.carrier}")
            if not shipped:
                gaps.append({"code": "not_shipped", "text": GAP_TEXT["not_shipped"][lang].format(ref=mo.reference)})
        elif r["classification"] == "incomplete":
            gaps.append({"code": "incomplete", "text": GAP_TEXT["incomplete"][lang].format(ref=mo.reference)})
    count = next((m for m in sorted(ds.ms_by_lot[lot.id], key=lambda x: x.measured_on) if m.stage == "stock_count"), None)
    for m in ds.ms_by_lot[lot.id]:
        if m.stage == "stock_count":
            ev("stock_count", m.measured_on, m.reference, f"{_d(m.value)} {m.unit}")
    if lot_rec["status"] == "no_count":
        gaps.append({"code": "no_count", "text": GAP_TEXT["no_count"][lang]})
    if not orders:
        gaps.append({"code": "unused", "text": GAP_TEXT["unused"][lang]})
    if receipt and abs((receipt.measured_qty - receipt.declared_qty) / receipt.declared_qty * 100) > get_settings().supplier_weight_variance_pct:
        gaps.append({"code": "receipt_variance", "text": GAP_TEXT["receipt_variance"][lang]})
    events.sort(key=lambda e: (e["date"], list(EVENT_LABELS).index(e["type"])))
    anomalies = [a.to_dict(lang) for a in list_anomalies(ds) if a.entity_ref == lot.reference or a.entity_ref in {o.reference for o in orders}
                 or (a.rule == "SUPPLIER_WEIGHT_VARIANCE" and receipt and a.entity_ref == receipt.reference)]
    return {
        "reference": lot.reference, "company_id": lot.company_id,
        "material": {"code": mat.code, "name": mat.name_fr if lang == "fr" else mat.name_en, "category": mat.category, "karat": mat.karat, "fineness": mat.fineness},
        "supplier": {"code": lot.supplier.code, "name": lot.supplier.name, "country": lot.supplier.country},
        "received_on": lot.received_on.isoformat(), "initial_qty": _d(lot.initial_qty), "unit": lot.unit,
        "fine_metal_initial_g": _d(fine) if fine is not None else None, "unit_cost": str(lot.unit_cost), "currency": lot.currency,
        "purchase_order": {"reference": po.reference, "ordered_on": po.ordered_on.isoformat(), "ordered_qty": _d(po.ordered_qty), "amount": _d(po.amount), "currency": po.currency} if po else None,
        "receipt": {"reference": receipt.reference, "declared_qty": _d(receipt.declared_qty), "measured_qty": _d(receipt.measured_qty), "unit": receipt.unit,
                    "variance_pct": _d((receipt.measured_qty - receipt.declared_qty) / receipt.declared_qty * 100)} if receipt else None,
        "certificates": [{"reference": c.reference, "kind": c.kind, "issuer": c.issuer, "issued_on": c.issued_on.isoformat(), "document_ref": c.document_ref} for c in certs],
        "manufacturing_orders": order_items, "movements": [{"reference": m.reference, "kind": m.kind, "qty": _d(m.qty), "unit": m.unit, "date": m.moved_on.isoformat(),
                                                           "order": ds.order_by_id[m.mo_id].reference if m.mo_id in ds.order_by_id else None} for m in movements],
        "quality_checks": quality_items, "finished_products": finished_items, "shipments": list(shipment_items.values()),
        "lot_reconciliation": lot_rec, "timeline": events, "gaps": gaps, "anomalies": anomalies,
        "source": {"model": lot.source_model, "id": lot.source_id},
        "evidence": sorted({lot.reference, *(m.reference for m in movements), *(o.reference for o in orders), *(c["reference"] for c in quality_items)}),
    }


def get_order_details(ds: Dataset, reference: str, lang: str = "fr") -> dict | None:
    lang = norm_lang(lang)
    mo = ds.order_by_ref.get(reference.strip().upper())
    if mo is None:
        return None
    r = ds.reconcile(mo)
    anomalies = [a.to_dict(lang) for a in list_anomalies(ds) if a.entity_ref == mo.reference or a.entity_ref.startswith(mo.reference + "/")]
    fp = ds.fp_by_mo.get(mo.id)
    shipments = [ds.shipments[s].reference for s in (ds.serial_counts[fp.id] if fp else {}) if s]
    return {
        "reference": mo.reference, "company_id": mo.company_id, "status": mo.status,
        "product": {"code": mo.product.code, "name": mo.product.name_fr if lang == "fr" else mo.product.name_en},
        "customer": ds.customers[mo.customer_id].name if mo.customer_id else None,
        "bom": {"reference": mo.bom.reference, "net_weight_g": _d(mo.bom.net_weight_g), "normal_loss_pct": str(mo.bom.normal_loss_pct), "scrap_pct": str(mo.bom.scrap_pct),
                "material": ds.material_of_order(mo).code},
        "quantities": {"planned": mo.qty_planned, "produced": mo.qty_produced, "rejected": mo.qty_rejected, "reworked": mo.qty_reworked},
        "dates": {"planned_start": mo.planned_start.isoformat(), "planned_end": mo.planned_end.isoformat(),
                  "actual_start": mo.actual_start.isoformat() if mo.actual_start else None, "actual_end": mo.actual_end.isoformat() if mo.actual_end else None},
        "work_orders": [{"sequence": w.sequence, "work_center": ds.work_centers[w.work_center_id].code,
                         "name": ds.work_centers[w.work_center_id].name_fr if lang == "fr" else ds.work_centers[w.work_center_id].name_en,
                         "status": w.status, "planned_minutes": w.planned_minutes, "actual_minutes": w.actual_minutes}
                        for w in sorted(ds.wo_by_mo[mo.id], key=lambda w: w.sequence)],
        "movements": [{"reference": m.reference, "kind": m.kind, "qty": _d(m.qty), "unit": m.unit, "lot": ds.lot_by_id[m.lot_id].reference, "date": m.moved_on.isoformat()} for m in ds.mv_by_mo[mo.id]],
        "measurements": [{"reference": m.reference, "stage": m.stage, "value": _d(m.value), "unit": m.unit, "scale": m.scale_code, "date": m.measured_on.isoformat()} for m in ds.ms_by_mo[mo.id]],
        "quality_checks": [{"reference": c.reference, "work_center": ds.work_centers[c.work_center_id].code, "result": c.result, "defect": c.defect,
                            "rejected": c.rejected_qty, "inspected": c.inspected_qty, "date": c.checked_on.isoformat()} for c in ds.qc_by_mo[mo.id]],
        "reconciliation": {**r, "classification_label": CLASSIFICATIONS[r["classification"]][lang]},
        "finished_product": {"quantity": fp.quantity, "net_metal_g": _d(fp.net_metal_g)} if fp else None, "shipments": shipments,
        "anomalies": anomalies, "source": {"model": mo.source_model, "id": mo.source_id},
        "evidence": sorted({mo.reference, *r["evidence"], *(c.reference for c in ds.qc_by_mo[mo.id])}),
    }


def analyze_weight_variance(ds: Dataset, f: Filters | None = None, *, limit: int = 10, lang: str = "fr") -> dict:
    """Ranks reconciled orders by unexplained weight, plus the aggregate yield for the filter."""
    lang = norm_lang(lang)
    rows = []
    committed = incorporated = unexplained = Decimal(0)
    for mo in ds.filter_orders(f):
        r = ds.reconcile(mo)
        m = r["metal"]
        if r["classification"] in ("not_evaluated", "incomplete"):
            continue
        committed += Decimal(m["committed_g"]); incorporated += Decimal(m["incorporated_g"]); unexplained += Decimal(m["unexplained_g"] or 0)
        rows.append({"order": mo.reference, "date": activity_date(mo).isoformat(), "material": ds.material_of_order(mo).code, "classification": r["classification"],
                     "classification_label": CLASSIFICATIONS[r["classification"]][lang], "issued_g": m["issued_g"], "gap_g": m["gap_g"],
                     "normal_loss_explained_g": m["normal_loss_explained_g"], "unexplained_g": m["unexplained_g"], "unexplained_pct": m["unexplained_pct"],
                     "yield_pct": m["yield_pct"], "evidence": r["evidence"]})
    rows.sort(key=lambda x: (Decimal(x["unexplained_g"] or 0), Decimal(x["gap_g"])), reverse=True)
    n_unexplained = sum(1 for x in rows if x["classification"] == "unexplained_discrepancy")
    return {
        "orders_evaluated": len(rows), "orders_with_unexplained": n_unexplained,
        "total_unexplained_g": _d(unexplained),
        "aggregate_yield_pct": _d(incorporated / committed * 100) if committed else None,
        "aggregate": {"committed_g": _d(committed), "incorporated_g": _d(incorporated)},
        "formula": "yield = sum(incorporated) / sum(committed) x 100 ; unexplained = gap - normal loss allowance - scale tolerance",
        "items": rows[:limit], "evidence": [x["order"] for x in rows[:limit]],
    }
