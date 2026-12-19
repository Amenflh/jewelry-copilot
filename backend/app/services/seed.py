"""Deterministic FICTIONAL dataset (seed 18122026). Nothing here is SOFABI or Odoo customer data.

Every generated record is internally consistent (ledger quantities, scale readings, certificates, purchase
orders, finished products, shipments). Controlled anomalies are planted in the SCENARIOS table so that the
demo story is reproducible; all other orders follow nominal behaviour with small random noise."""
import random
from datetime import date, timedelta
from decimal import ROUND_HALF_UP, Decimal

from sqlalchemy import select
from sqlalchemy.orm import Session

from ..core.config import get_settings
from ..core.db import Base, engine
from ..models import (
    BillOfMaterials, Certificate, Company, Customer, FinishedProduct, Gemstone, ManufacturingOrder, Material,
    MaterialLot, MaterialMovement, Product, ProductSerialNumber, PurchaseOrder, PurchaseReceipt, QualityCheck,
    Shipment, Supplier, WeightMeasurement, WorkCenter, WorkOrder,
)

SEED = 18122026
Z = Decimal("0")


def D(x, places: int = 2) -> Decimal:
    return Decimal(str(x)).quantize(Decimal(1).scaleb(-places), rounding=ROUND_HALF_UP)


MATERIALS = [  # code, fr, en, category, karat, fineness, unit, price per unit (EUR, fictional)
    ("AU24", "Or fin 24 carats", "24K fine gold", "gold", 24, 999, "g", "97.50"),
    ("AU22", "Or jaune 22 carats", "22K yellow gold", "gold", 22, 916, "g", "90.10"),
    ("AU18", "Or jaune 18 carats", "18K yellow gold", "gold", 18, 750, "g", "74.80"),
    ("AU14", "Or jaune 14 carats", "14K yellow gold", "gold", 14, 585, "g", "58.40"),
    ("AG925", "Argent 925", "Sterling silver 925", "silver", None, 925, "g", "0.95"),
    ("DIA", "Diamant", "Diamond", "gemstone", None, None, "ct", "450.00"),
    ("SAP", "Saphir", "Sapphire", "gemstone", None, None, "ct", "120.00"),
    ("RUB", "Rubis", "Ruby", "gemstone", None, None, "ct", "140.00"),
]
PRODUCTS = [  # code, fr, en, category, material, net g/piece, stone, ct/piece, loss %, scrap %, min/piece for casting
    ("JWL-01", "Bague Éclat", "Brilliance ring", "ring", "AU18", "4.80", "DIA", "0.25", "1.2", "6.0"),
    ("JWL-02", "Pendentif Halo", "Halo pendant", "pendant", "AU18", "3.60", "DIA", "0.40", "1.2", "6.0"),
    ("JWL-03", "Alliance Lumière", "Light wedding band", "ring", "AU18", "5.20", None, None, "1.0", "5.0"),
    ("JWL-04", "Boucles Aurore", "Aurora earrings", "earrings", "AU14", "3.10", "SAP", "0.30", "1.2", "6.0"),
    ("JWL-05", "Bracelet Sillage", "Trail bracelet", "bracelet", "AU14", "11.50", None, None, "1.3", "5.5"),
    ("JWL-06", "Chevalière Atlas", "Atlas signet ring", "ring", "AU14", "9.40", None, None, "1.2", "6.0"),
    ("JWL-07", "Collier Perle d'Argent", "Silver strand necklace", "necklace", "AG925", "14.00", None, None, "1.5", "5.0"),
    ("JWL-08", "Bague Brume", "Mist ring", "ring", "AG925", "6.50", "RUB", "0.50", "1.4", "5.0"),
    ("JWL-09", "Médaille Fortune", "Fortune medal", "medal", "AU24", "8.00", None, None, "0.8", "4.0"),
    ("JWL-10", "Jonc Soleil", "Sun bangle", "bangle", "AU22", "18.00", None, None, "1.0", "5.0"),
]
CENTERS = [("WC-01", "Fonderie", "Casting", 25), ("WC-02", "Montage", "Assembly", 20), ("WC-03", "Sertissage", "Stone setting", 30),
           ("WC-04", "Polissage", "Polishing", 15), ("WC-05", "Contrôle final", "Final inspection", 6)]
SUPPLIER_NAMES = ["Aurum Atlas", "Orfèvre Nord", "Métaux Précieux Sud", "Cap Or", "Argentis", "Raffinerie Médina", "Lingots Levant",
                  "Fonderie Horizon", "Gemmes d'Orient", "Pierres Lumière", "Diamantaire Delta", "Saphir & Cie",
                  "Aurum Lyon", "Gemmes Rhône", "Argent Rhône"]

# index -> controlled scenario. Everything not listed behaves nominally.
SCENARIOS: dict[int, dict] = {
    7: dict(product=9, status="done", end_off=3, qty=18, extra_loss="4.60", lot="AU24-0318", ship=False),   # critical unexplained gold loss
    12: dict(product=9, status="done", end_off=40, qty=12, lot="AU24-0318"),
    19: dict(product=9, status="done", end_off=28, qty=20, lot="AU24-0318"),
    26: dict(product=9, status="in_progress", start_off=5, qty=15, lot="AU24-0318"),
    33: dict(product=9, status="done", end_off=17, qty=10, lot="AU24-0318"),
    23: dict(product=1, status="done", end_off=9, qty=16, extra_loss="1.05"),                                  # medium unexplained
    31: dict(product=3, status="done", end_off=12, qty=22, extra_loss="1.70"),                                 # high unexplained
    14: dict(product=4, status="done", end_off=22, qty=20, dev=0.16, porosity=True),                           # abnormal consumption
    41: dict(product=5, status="done", end_off=6, qty=10, no_finished=True),                                   # incomplete records
    45: dict(product=7, status="done", end_off=11, qty=9, over_output="1.20"),                                 # data inconsistency
    9: dict(product=2, status="in_progress", start_off=14, qty=14, delayed=3),                                 # delayed
    17: dict(product=6, status="in_progress", start_off=21, qty=12, delayed=6),
    28: dict(product=8, status="in_progress", start_off=30, qty=15, delayed=12),
    36: dict(product=1, status="done", end_off=8, qty=15, late=6),                                             # completed late
    38: dict(product=1, status="done", end_off=15, qty=18, overrun=True, porosity=True),                       # work order overrun
    21: dict(product=1, status="done", end_off=20, qty=14, stone_loss="0.15"),                                 # missing stones
    25: dict(product=2, status="done", end_off=18, qty=12, setting_fail=True),                                 # repeated setting failures
    29: dict(product=1, status="done", end_off=12, qty=15, setting_fail=True),
    34: dict(product=4, status="done", end_off=5, qty=16, setting_fail=True),
}
SHORT_SUPPLIER = "SUP-007"          # systematic ~0.9% shortfall on receipts
STOCK_GAP_LOT_INDEX = 3             # one AU18 lot with a missing-grams stock count


def seed_demo(db: Session, *, reset: bool = False) -> dict[str, int]:
    if reset:
        Base.metadata.drop_all(engine)
        Base.metadata.create_all(engine)
    if db.scalar(select(Company.id).limit(1)):
        return {"already_seeded": 1}

    rng = random.Random(SEED)
    as_of = get_settings().as_of_date
    c1 = Company(name="Atelier Démonstration Carthage (fictif)", country="TN")
    c2 = Company(name="Atelier Démonstration Lyon (fictif)", country="FR")
    db.add_all([c1, c2])
    materials = {m[0]: Material(code=m[0], name_fr=m[1], name_en=m[2], category=m[3], karat=m[4], fineness=m[5], unit=m[6]) for m in MATERIALS}
    price = {m[0]: Decimal(m[7]) for m in MATERIALS}
    centers = {c[0]: WorkCenter(code=c[0], name_fr=c[1], name_en=c[2]) for c in CENTERS}
    db.add_all(list(materials.values()) + list(centers.values()))
    db.flush()

    # --- partners ------------------------------------------------------------------------------
    suppliers = []
    for i, name in enumerate(SUPPLIER_NAMES, 1):
        comp = c1 if i <= 12 else c2
        suppliers.append(Supplier(company_id=comp.id, code=f"SUP-{i:03}", name=f"{name} (fictif)", country=("TN", "FR", "IT", "CH")[i % 4],
                                  source_model="res.partner", source_id=1000 + i))
    customers = [Customer(company_id=(c1 if i <= 7 else c2).id, code=f"CUS-{i:03}", name=f"Maison Cliente Démo {i:02} (fictif)", country=("FR", "AE", "SA", "DE")[i % 4],
                          source_model="res.partner", source_id=2000 + i) for i in range(1, 10)]
    db.add_all(suppliers + customers)

    # --- products & BOMs (per company) ------------------------------------------------------------
    products: dict[tuple[int, str], Product] = {}
    boms: dict[tuple[int, str], BillOfMaterials] = {}
    pid = 3000
    for comp in (c1, c2):
        for p in PRODUCTS:
            pid += 1
            suffix = "" if comp is c1 else "-LY"
            products[(comp.id, p[0])] = Product(company_id=comp.id, code=p[0] + suffix, name_fr=p[1], name_en=p[2], category=p[3],
                                                source_model="product.product", source_id=pid)
    db.add_all(products.values())
    db.flush()
    for (cid, code), prod in products.items():
        p = next(x for x in PRODUCTS if x[0] == code)
        boms[(cid, code)] = BillOfMaterials(
            reference=f"BOM-{prod.code}", product_id=prod.id, material_id=materials[p[4]].id, net_weight_g=Decimal(p[5]),
            stone_material_id=materials[p[6]].id if p[6] else None, stone_carats=Decimal(p[7]) if p[7] else None,
            normal_loss_pct=Decimal(p[8]), scrap_pct=Decimal(p[9]))
    db.add_all(boms.values())

    # --- lots, purchase orders, receipts, certificates, gemstones ------------------------------------
    lot_plan: list[tuple[Company, str, str | None, int]] = []   # company, material, fixed ref, supplier index
    for mat, n in (("AU18", 8), ("AU14", 6), ("AG925", 4), ("AU22", 2), ("AU24", 2), ("DIA", 3), ("SAP", 2), ("RUB", 1)):
        for k in range(n):
            ref = "AU24-0318" if (mat == "AU24" and k == 0) else None
            lot_plan.append((c1, mat, ref, k))
    for mat in materials:
        lot_plan.append((c2, mat, None, 0))
    lots: list[MaterialLot] = []
    pos: list[PurchaseOrder] = []
    receipts: list[PurchaseReceipt] = []
    used_refs: set[str] = set()
    metal_i = stone_i = 0
    sizes = {"AU18": (1500, 2400), "AU14": (1300, 2100), "AG925": (3000, 5000), "AU22": (1200, 1800), "AU24": (900, 1300),
             "DIA": (60, 110), "SAP": (70, 100), "RUB": (35, 55)}
    pending = []
    for idx, (comp, mat, fixed, k) in enumerate(lot_plan, 1):
        m = materials[mat]
        if m.category == "gemstone":
            sup = suppliers[(7 + stone_i % 5) if comp is c1 else (12 + stone_i % 3)]
            stone_i += 1
        else:
            sup = suppliers[(metal_i % 7) if comp is c1 else (12 + metal_i % 3)]
            metal_i += 1
        while True:
            seq = rng.randint(100, 999)
            ref = fixed or (f"{mat}-{seq:04}" if m.category != "gemstone" else f"STN-{mat}-{seq:03}")
            if ref not in used_refs:
                used_refs.add(ref)
                break
        declared = D(rng.uniform(*sizes[mat]) if m.category != "gemstone" else rng.uniform(*sizes[mat]), 2)
        if sup.code == SHORT_SUPPLIER:
            var = Decimal("-0.0092") + D(rng.uniform(-0.0004, 0.0004), 4)
        else:
            var = D(rng.uniform(-0.0018, 0.0018), 4)
        measured = (declared * (1 + var)).quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)
        recent = (idx % 7 == 0) and mat not in ("AU24",)
        received = as_of - timedelta(days=rng.randint(14, 40) if recent else rng.randint(95, 150))
        unit_cost = price[mat] * D(rng.uniform(0.985, 1.015), 4)
        po = PurchaseOrder(company_id=comp.id, reference=f"PO-{received.year}-{idx:04}", supplier_id=sup.id,
                           ordered_on=received - timedelta(days=rng.randint(6, 20)), ordered_qty=declared, unit=m.unit,
                           amount=(declared * unit_cost).quantize(Decimal("0.01")), currency="EUR", source_model="purchase.order", source_id=8000 + idx)
        lot = MaterialLot(company_id=comp.id, reference=ref, material_id=m.id, supplier_id=sup.id, received_on=received, initial_qty=measured,
                          unit=m.unit, unit_cost=unit_cost.quantize(Decimal("0.0001")), currency="EUR", source_model="stock.lot", source_id=4000 + idx)
        pos.append(po)
        lots.append(lot)
        pending.append((po, lot, declared, measured, received, sup, m, idx))
    db.add_all(pos + lots)
    db.flush()
    cert_skip = next(l for l in lots if l.material.code == "AG925")  # one lot deliberately lacks a certificate (traceability gap)
    for po, lot, declared, measured, received, sup, m, idx in pending:
        receipts.append(PurchaseReceipt(company_id=lot.company_id, reference=f"REC-{received.year}-{idx:04}", purchase_order_id=po.id, lot_id=lot.id,
                                        received_on=received, declared_qty=declared, measured_qty=measured, unit=m.unit,
                                        source_model="stock.picking", source_id=9000 + idx))
        if lot is not cert_skip:
            kind, issuer = ("Gemmological report", "Institut Gemmologique Démo (fictif)") if m.category == "gemstone" else ("Assay certificate", "Laboratoire d'Essai Démo (fictif)")
            db.add(Certificate(reference=f"CERT-{lot.reference}", lot_id=lot.id, kind=kind, issuer=issuer,
                               issued_on=received - timedelta(days=rng.randint(1, 4)), document_ref=f"DOC-DEMO-{idx:04}.pdf"))
        if lot.reference == "AU24-0318":
            db.add(Certificate(reference="CERT-AU24-0318-COC", lot_id=lot.id, kind="Chain-of-custody statement", issuer="Raffinerie Démo (fictif)",
                               issued_on=received - timedelta(days=5), document_ref="DOC-DEMO-COC-0318.pdf"))
        if m.category == "gemstone":
            db.add(Gemstone(lot_id=lot.id, stone_type=m.name_en, shape=rng.choice(["round", "princess", "oval"]),
                            stone_count=int(measured / Decimal("0.3")), total_carats=measured))
    db.add_all(receipts)
    wid = [0]
    mid = [0]

    def ms(company_id, lot, mo, stage, value, unit, on, scale=None):
        wid[0] += 1
        db.add(WeightMeasurement(reference=f"WGT-{wid[0]:04}", company_id=company_id, lot_id=lot.id, mo_id=mo.id if mo else None, stage=stage,
                                 value=value, unit=unit, scale_code=scale or f"SCL-{wid[0] % 3 + 1}", measured_on=on))

    def mv(company_id, lot, mo, kind, qty, unit, on):
        mid[0] += 1
        db.add(MaterialMovement(company_id=company_id, reference=f"MOV-{mid[0]:04}", lot_id=lot.id, mo_id=mo.id if mo else None, kind=kind, qty=qty,
                                unit=unit, moved_on=on, source_model="stock.move", source_id=6000 + mid[0]))

    for po, lot, declared, measured, received, sup, m, idx in pending:
        mv(lot.company_id, lot, None, "reception", measured, m.unit, received)
        ms(lot.company_id, lot, None, "reception", measured + (Z if idx % 2 else Decimal("0.01")), m.unit, received, "SCL-REC")
    db.flush()

    # --- manufacturing orders ---------------------------------------------------------------------
    by_company_lots = {}
    for lot in lots:
        by_company_lots.setdefault((lot.company_id, lot.material.code), []).append(lot)
    remaining = {l.id: l.initial_qty for l in lots}
    lot_by_ref = {l.reference: l for l in lots}
    cust_by_company = {c1.id: customers[:7], c2.id: customers[7:]}
    n_orders = 62
    mo_rows = []
    qc_n = [0]
    ship_n = [0]
    products_nominal = [1, 2, 3, 4, 5, 6, 7, 8, 10, 3, 5, 1, 6, 7]

    def pick_status(i: int) -> str:
        r = rng.random()
        return "done" if r < 0.62 else ("in_progress" if r < 0.86 else "planned")

    for i in range(1, n_orders + 1):
        sc = SCENARIOS.get(i, {})
        comp = c2 if (i % 5 == 0 and i not in SCENARIOS) else c1
        pnum = sc.get("product") or rng.choice(products_nominal)
        pcode = PRODUCTS[pnum - 1][0]
        prod, bom = products[(comp.id, pcode)], boms[(comp.id, pcode)]
        mat = next(m for m in materials.values() if m.id == bom.material_id)
        status = sc.get("status") or pick_status(i)
        qty = sc.get("qty") or rng.randint(6, 28)
        # dates
        if status == "done":
            end_off = sc.get("end_off") or rng.randint(1, 75)
            a_end = as_of - timedelta(days=end_off)
            a_start = a_end - timedelta(days=rng.randint(3, 8))
            p_end = (a_end - timedelta(days=sc["late"]) if sc.get("late") else a_end - timedelta(days=rng.randint(1, 4)) if rng.random() < 0.12 else a_end + timedelta(days=rng.randint(0, 2)))
            p_start = min(a_start - timedelta(days=rng.randint(0, 1)), p_end - timedelta(days=1))   # a deadline never precedes its start
        elif status == "in_progress":
            a_start = as_of - timedelta(days=sc.get("start_off") or rng.randint(1, 9))
            a_end = None
            p_start = a_start
            p_end = as_of - timedelta(days=sc["delayed"]) if sc.get("delayed") else as_of + timedelta(days=rng.randint(2, 8))
        else:
            a_start = a_end = None
            p_start = as_of + timedelta(days=rng.randint(1, 18))
            p_end = p_start + timedelta(days=rng.randint(5, 10))
        cust = cust_by_company[comp.id][i % len(cust_by_company[comp.id])]
        mo = ManufacturingOrder(company_id=comp.id, reference=f"MO-{as_of.year}-{i:04}", product_id=prod.id, bom_id=bom.id, customer_id=cust.id,
                                qty_planned=qty, status=status, planned_start=p_start, planned_end=p_end, actual_start=a_start, actual_end=a_end,
                                source_model="mrp.production", source_id=5000 + i)
        db.add(mo)
        db.flush()
        mo_rows.append((i, mo, sc, comp, bom, mat, prod, cust))

        # work orders
        seq = [c for c in CENTERS if c[0] != "WC-03" or bom.stone_material_id]
        done_upto = len(seq) if status == "done" else (rng.randint(1, 3) if status == "in_progress" else 0)
        for n, c in enumerate(seq, 1):
            planned_min = int(c[3] * qty)
            if n <= done_upto:
                factor = Decimal("2.1") if (sc.get("overrun") and c[0] == "WC-01") else D(rng.uniform(0.9, 1.16), 3)
                db.add(WorkOrder(mo_id=mo.id, work_center_id=centers[c[0]].id, sequence=n, status="done", planned_minutes=planned_min,
                                 actual_minutes=int(planned_min * factor)))
            else:
                state = "in_progress" if (n == done_upto + 1 and status == "in_progress") else "planned"
                db.add(WorkOrder(mo_id=mo.id, work_center_id=centers[c[0]].id, sequence=n, status=state, planned_minutes=planned_min, actual_minutes=None))
        if status == "planned":
            continue

        # material issue (ledger + scale)
        e_req = qty * bom.net_weight_g * (1 + (bom.normal_loss_pct + bom.scrap_pct) / 100)
        dev = D(sc["dev"] if "dev" in sc else max(-0.03, min(0.03, rng.gauss(0, 0.012))), 4)
        issued = (e_req * (1 + dev)).quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)
        if "lot" in sc:
            lot = lot_by_ref[sc["lot"]]
        else:
            eligible = [l for l in by_company_lots.get((comp.id, mat.code), []) if l.received_on < a_start and remaining[l.id] > issued]
            lot = rng.choice(eligible)
        remaining[lot.id] -= issued
        issue_day = a_start + timedelta(days=1)
        mv(comp.id, lot, mo, "issue", issued, "g", issue_day)
        ms(comp.id, lot, mo, "issue", issued + D(rng.uniform(-0.01, 0.01)), "g", issue_day)
        # stones
        stone_lot = None
        if bom.stone_material_id:
            smat = next(m for m in materials.values() if m.id == bom.stone_material_id)
            stone_candidates = by_company_lots.get((comp.id, smat.code), [])
            stone_lot = rng.choice([l for l in stone_candidates if l.received_on < a_start] or stone_candidates)
            set_ct = (bom.stone_carats * qty).quantize(Decimal("0.01"))
            spare = Decimal("0.10")
            mv(comp.id, stone_lot, mo, "issue", set_ct + spare, "ct", issue_day)
            remaining[stone_lot.id] -= set_ct + spare
        if status == "in_progress":
            continue

        # finished-state weights
        allow = issued * bom.normal_loss_pct / 100
        loss = (allow * D(rng.uniform(0.35, 1.0), 3)).quantize(Decimal("0.01"))
        if sc.get("extra_loss"):
            loss += Decimal(sc["extra_loss"])
        if sc.get("over_output"):
            loss = -Decimal(sc["over_output"])
        scrap = (issued * bom.scrap_pct / 100 * D(rng.uniform(0.92, 1.08), 3)).quantize(Decimal("0.01"))
        recov = (issued * Decimal("0.008") * D(rng.uniform(0.8, 1.2), 3)).quantize(Decimal("0.01"))
        ret = D(rng.uniform(0.5, 2.0)) if i % 7 == 0 else Z
        incorporated = issued - loss - scrap - recov - ret
        end = a_end
        if ret:
            mv(comp.id, lot, mo, "return", ret, "g", end)
            ms(comp.id, lot, mo, "return", ret + D(rng.uniform(-0.01, 0.01)), "g", end)
            remaining[lot.id] += ret
        mv(comp.id, lot, mo, "scrap", scrap, "g", end)
        ms(comp.id, lot, mo, "scrap", scrap + D(rng.uniform(-0.01, 0.01)), "g", end)
        mv(comp.id, lot, mo, "recovery", recov, "g", end)
        ms(comp.id, lot, mo, "recovery", recov + D(rng.uniform(-0.01, 0.01)), "g", end)
        if not sc.get("no_finished"):
            ms(comp.id, lot, mo, "finished_net", incorporated + D(rng.uniform(-0.008, 0.008), 3).quantize(Decimal("0.01")), "g", end)
        if stone_lot:
            loss_ct = Decimal(sc.get("stone_loss", "0"))
            ms(comp.id, stone_lot, mo, "stone_set", set_ct - loss_ct, "ct", end)
            mv(comp.id, stone_lot, mo, "return", spare, "ct", end)
            remaining[stone_lot.id] += spare

        # quality
        checks = [("WC-05", rng.choice(["size_error", "surface_scratch", "engraving_error", "finish_defect"]))]
        if sc.get("setting_fail"):
            checks.append(("WC-03", "stone_setting"))
        if sc.get("porosity"):
            checks.append(("WC-01", "porosity"))
        if rng.random() < 0.2 and not sc:
            checks.append((rng.choice(["WC-01", "WC-03", "WC-04"]) if bom.stone_material_id else rng.choice(["WC-01", "WC-04"]), None))
        rejected_total = 0
        for center, defect in checks:
            qc_n[0] += 1
            if center == "WC-05" and not sc.get("setting_fail") and rng.random() < 0.90:
                rej, defect = 0, None
            elif defect is None:
                rej = 0
            elif sc.get("setting_fail") or sc.get("porosity"):
                rej = 2 if center != "WC-05" else rng.choice([0, 1])
            else:
                rej = rng.choice([1, 1, 2])
            if rej == 0:
                defect = None
            rejected_total += rej
            fail_rate = Decimal(rej) / Decimal(qty) >= Decimal("0.05")
            db.add(QualityCheck(company_id=comp.id, reference=f"QC-{qc_n[0]:04}", mo_id=mo.id, work_center_id=centers[center].id,
                                checked_on=end - timedelta(days=0 if center == "WC-05" else 1), result="fail" if fail_rate else "pass",
                                defect=defect, inspected_qty=qty, rejected_qty=rej, source_model="quality.check", source_id=7000 + qc_n[0]))
        mo.qty_rejected = rejected_total
        mo.qty_produced = qty - rejected_total
        mo.qty_reworked = 1 if i % 9 == 0 else 0
        fp = FinishedProduct(mo_id=mo.id, product_id=prod.id, quantity=mo.qty_produced, net_metal_g=incorporated, produced_on=end)
        db.add(fp)
        db.flush()
        shipment = None
        if (as_of - end).days >= 4 and sc.get("ship", True) and rng.random() < 0.78:
            ship_n[0] += 1
            shipment = Shipment(company_id=comp.id, reference=f"SHP-{as_of.year}-{ship_n[0]:04}", customer_id=cust.id,
                                shipped_on=end + timedelta(days=rng.randint(1, 3)), carrier=rng.choice(["TransCarthage Express", "LuxeFret", "Aurora Logistics"]),
                                source_model="stock.picking", source_id=9500 + ship_n[0])
            db.add(shipment)
            db.flush()
        for k in range(1, mo.qty_produced + 1):
            db.add(ProductSerialNumber(serial=f"SN-{i:04}-{k:03}", finished_product_id=fp.id, shipment_id=shipment.id if shipment else None))
    db.flush()

    # --- stock counts ----------------------------------------------------------------------------
    count_day = as_of - timedelta(days=1)
    metal_lots = [l for l in lots if l.material.category != "gemstone"]
    for n, lot in enumerate(metal_lots):
        if n % 3 != 0 and n != STOCK_GAP_LOT_INDEX:
            continue
        theoretical = remaining[lot.id]
        diff = Decimal("-4.20") if n == STOCK_GAP_LOT_INDEX else D(rng.uniform(-0.08, 0.08))
        ms(lot.company_id, lot, None, "stock_count", theoretical + diff, "g", count_day, "SCL-INV")
    db.commit()

    return {
        "companies": 2, "suppliers": len(suppliers), "customers": len(customers), "material_lots": len(lots), "purchase_orders": len(pos),
        "manufacturing_orders": n_orders, "material_movements": mid[0], "weight_measurements": wid[0], "quality_checks": qc_n[0],
        "shipments": ship_n[0],
    }


def seed_database(*, reset: bool = False) -> dict[str, int]:
    from ..core.migrate import upgrade

    if reset:
        Base.metadata.drop_all(engine)
        with engine.begin() as conn:
            conn.exec_driver_sql("DROP TABLE IF EXISTS alembic_version")
    upgrade()
    with Session(engine) as db:
        return seed_demo(db)
