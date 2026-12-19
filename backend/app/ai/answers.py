"""Deterministic answer composition. EVERY figure comes from the tool result; nothing is computed or invented here."""
from ..core.i18n import RULES

T = {
    "no_ref": {"fr": "Je n'ai pas trouvé de référence valide dans votre question. Exemple : « Trace le lot AU24-0318 ».",
               "en": "I could not find a valid reference in your question. Example: \"Trace lot AU24-0318\"."},
    "not_found": {"fr": "Aucun enregistrement trouvé pour {ref} dans les données disponibles.", "en": "No record found for {ref} in the available data."},
    "unknown": {"fr": "Je peux répondre sur : statut de production, ordres en retard, écarts de poids, rendement, qualité, anomalies, détail d'un ordre (MO-2026-0007) et traçabilité d'un lot (AU24-0318). Reformulez votre question.",
                "en": "I can answer on: production status, delayed orders, weight discrepancies, yield, quality, anomalies, an order's detail (MO-2026-0007) and lot traceability (AU24-0318). Please rephrase."},
    "out_of_scope": {"fr": "Cette plateforme suit la production et les matières premières (ordres de fabrication, lots, poids, qualité). Le stock de pièces finies par boutique et les ventes relèvent des modules Ventes et Stock d'Odoo, qui ne sont pas chargés ici. Je peux en revanche donner le stock de matières (or, argent, pierres), les ordres en cours ou la traçabilité d'un lot.",
                     "en": "This platform tracks production and raw materials (manufacturing orders, lots, weights, quality). Finished-goods stock per shop and sales belong to Odoo's Sales and Inventory modules, which are not loaded here. I can however give raw-material stock (gold, silver, stones), orders in progress or a lot's traceability."},
    "none_found": {"fr": "Aucun résultat pour ce périmètre.", "en": "No result for this scope."},
}


def t(key: str, lang: str, **kw) -> str:
    return T[key][lang].format(**kw)


def _line(*parts) -> str:
    return " ".join(str(p) for p in parts if p not in (None, ""))


def compose(intent: str, r: dict, lang: str, params: dict) -> str:
    fr = lang == "fr"
    if r.get("error") in ("invalid_lot_reference", "invalid_order_reference"):
        return t("no_ref", lang)
    if r.get("error"):
        return t("not_found", lang, ref=r.get("reference", ""))
    fn = {"status": _status, "delayed": _delayed, "weight_variance": _variance, "yield": _yield, "quality": _quality, "anomalies": _anomalies,
          "explain_order": _explain, "order_details": _order, "trace_lot": _trace, "materials": _materials, "suppliers": _suppliers}[intent]
    return fn(r, fr, params)


def _kv(r, code):
    return r["by_code"][code]["value"]


def _status(r, fr, p):
    o = r["orders"]
    c = r["anomaly_counts"]
    head = (f"**Situation de production au {r['as_of']}**" if fr else f"**Production status as of {r['as_of']}**")
    rows = [
        (f"- Ordres : {o['total']} au total, {o['in_progress']} en cours, {o['completed']} terminés, {o['planned']} planifiés, {o['delayed']} en retard." if fr else
         f"- Orders: {o['total']} total, {o['in_progress']} in progress, {o['completed']} completed, {o['planned']} planned, {o['delayed']} delayed."),
        (f"- Rendement matière moyen : {_kv(r,'average_yield_pct')} % ; écart inexpliqué cumulé : {_kv(r,'unexplained_g')} g sur {_kv(r,'discrepancy_orders')} ordre(s)." if fr else
         f"- Average material yield: {_kv(r,'average_yield_pct')} %; cumulative unexplained gap: {_kv(r,'unexplained_g')} g across {_kv(r,'discrepancy_orders')} order(s)."),
        (f"- Taux de rejet qualité : {_kv(r,'quality_rejection_rate_pct')} %." if fr else f"- Quality rejection rate: {_kv(r,'quality_rejection_rate_pct')} %."),
        (f"- Anomalies : {c['critical']} critique(s), {c['high']} élevée(s), {c['medium']} moyenne(s), {c['low']} faible(s)." if fr else
         f"- Anomalies: {c['critical']} critical, {c['high']} high, {c['medium']} medium, {c['low']} low."),
    ]
    if r["alerts"]:
        a = r["alerts"][0]
        rows.append((f"- Priorité : {a['title']} — {a['entity_ref']} ({a['severity_label']})." if fr else f"- Top priority: {a['title']} — {a['entity_ref']} ({a['severity_label']})."))
    return "\n".join([head, *rows])


def _delayed(r, fr, p):
    items = r["delayed_orders"]
    if not items:
        return t("none_found", "fr" if fr else "en")
    head = f"**{len(items)} ordre(s) en retard**" if fr else f"**{len(items)} delayed order(s)**"
    rows = [(f"- {x['reference']} : {x['days_late']} jour(s) de retard (prévu {x['planned_end']}, statut {x['status']})" if fr else
             f"- {x['reference']}: {x['days_late']} day(s) late (planned {x['planned_end']}, status {x['status']})") for x in items]
    return "\n".join([head, *rows])


def _scope(p, fr):
    labels = {"week": ("cette semaine", "this week"), "month": ("ce mois", "this month"), "today": ("aujourd'hui", "today"), "30d": ("30 derniers jours", "last 30 days")}
    bits = []
    if p.get("period"):
        bits.append(labels[p["period"]][0 if fr else 1])
    if p.get("karat"):
        bits.append(f"{p['karat']}K")
    elif p.get("category"):
        bits.append({"gold": "or" if fr else "gold", "silver": "argent" if fr else "silver"}[p["category"]])
    return f" ({', '.join(bits)})" if bits else ""


def _variance(r, fr, p):
    items = [x for x in r["items"] if x["classification"] == "unexplained_discrepancy" or Decimal0(x["unexplained_g"]) > 0]
    scope = _scope(p, fr)
    if not items:
        return (f"Aucun écart inexpliqué{scope} : {r['orders_evaluated']} ordre(s) rapproché(s), tous dans la perte normale ou la tolérance de pesée." if fr else
                f"No unexplained discrepancy{scope}: {r['orders_evaluated']} order(s) reconciled, all within normal loss or weighing tolerance.")
    head = (f"**Écarts inexpliqués{scope}** — {r['orders_with_unexplained']} ordre(s) sur {r['orders_evaluated']} rapprochés, total {r['total_unexplained_g']} g." if fr else
            f"**Unexplained discrepancies{scope}** — {r['orders_with_unexplained']} of {r['orders_evaluated']} reconciled order(s), total {r['total_unexplained_g']} g.")
    rows = [(f"- {x['order']} : {x['unexplained_g']} g inexpliqués ({x['unexplained_pct']} % du métal sorti ; écart brut {x['gap_g']} g, dont {x['normal_loss_explained_g']} g de perte normale) — {x['classification_label']}" if fr else
             f"- {x['order']}: {x['unexplained_g']} g unexplained ({x['unexplained_pct']} % of metal issued; raw gap {x['gap_g']} g, of which {x['normal_loss_explained_g']} g normal loss) — {x['classification_label']}") for x in items]
    foot = ("Formule : écart = engagé − incorporé − récupéré − chutes ; inexpliqué = écart − perte normale BOM − tolérance balance. Un écart n'est pas une fraude : il faut d'abord vérifier les pesées et saisies." if fr else
            "Formula: gap = committed − incorporated − recovered − scrap; unexplained = gap − BOM normal loss − scale tolerance. A gap is not fraud: check weighings and records first.")
    return "\n".join([head, *rows, foot, _causes("WEIGHT_UNEXPLAINED", fr)])


def Decimal0(v):
    from decimal import Decimal
    return Decimal(v or "0")


def _causes(rule, fr):
    b = RULES[rule]["fr" if fr else "en"]
    lab = "Causes possibles (hypothèses à vérifier)" if fr else "Possible causes (hypotheses to verify)"
    return f"{lab} : " + " ; ".join(b["causes"])


def _yield(r, fr, p):
    scope = _scope(p, fr)
    if r["aggregate_yield_pct"] is None:
        return t("none_found", "fr" if fr else "en")
    return (f"**Rendement moyen{scope} : {r['aggregate_yield_pct']} %** — calculé sur {r['orders_evaluated']} ordre(s) : incorporé {r['aggregate']['incorporated_g']} g / engagé {r['aggregate']['committed_g']} g.\n"
            "Formule : rendement = Σ incorporé / Σ engagé × 100." if fr else
            f"**Average yield{scope}: {r['aggregate_yield_pct']} %** — over {r['orders_evaluated']} order(s): incorporated {r['aggregate']['incorporated_g']} g / committed {r['aggregate']['committed_g']} g.\n"
            "Formula: yield = Σ incorporated / Σ committed × 100.")


def _quality(r, fr, p):
    scope = _scope(p, fr)
    head = (f"**Qualité{scope}** — {r['rejected']} pièce(s) rejetée(s) sur {r['inspected']} inspectées ({r['rejection_rate_pct']} %), {r['failed_checks']} contrôle(s) échoué(s)." if fr else
            f"**Quality{scope}** — {r['rejected']} rejected piece(s) out of {r['inspected']} inspected ({r['rejection_rate_pct']} %), {r['failed_checks']} failed check(s).")
    rows = [(f"- Défaut {d['defect']} : {d['rejected']} pièce(s) rejetée(s) sur {d['checks']} contrôle(s)" if fr else f"- Defect {d['defect']}: {d['rejected']} rejected piece(s) across {d['checks']} check(s)") for d in r["by_defect"][:4]]
    rows += [f"- {a['entity_ref']} : {a['explanation']}" for a in r["repeated_failures"][:3]]
    return "\n".join([head, *rows]) + ("\n" + _causes("REPEATED_QUALITY_FAILURE", fr) if r["repeated_failures"] else "")


def _anomalies(r, fr, p):
    if not r["items"]:
        return t("none_found", "fr" if fr else "en")
    head = f"**{r['count']} anomalie(s)** (les plus sévères d'abord)" if fr else f"**{r['count']} anomaly(ies)** (most severe first)"
    rows = [f"- [{a['severity_label']}] {a['title']} — {a['entity_ref']} : {a['explanation']}" for a in r["items"]]
    return "\n".join([head, *rows])


def _order(r, fr, p):
    q, d, rc = r["quantities"], r["dates"], r["reconciliation"]
    m = rc["metal"]
    lines = [(f"**{r['reference']}** — {r['product']['name']} ({r['product']['code']}), statut {r['status']}, client {r['customer']}." if fr else
              f"**{r['reference']}** — {r['product']['name']} ({r['product']['code']}), status {r['status']}, customer {r['customer']}."),
             (f"- Quantités : {q['planned']} prévues, {q['produced']} produites, {q['rejected']} rejetées, {q['reworked']} reprises." if fr else
              f"- Quantities: {q['planned']} planned, {q['produced']} produced, {q['rejected']} rejected, {q['reworked']} reworked."),
             (f"- Dates : prévu {d['planned_start']} → {d['planned_end']} ; réel {d['actual_start']} → {d['actual_end']}." if fr else
              f"- Dates: planned {d['planned_start']} → {d['planned_end']}; actual {d['actual_start']} → {d['actual_end']}.")]
    if m["gap_g"] is not None:
        lines.append((f"- Rapprochement ({rc['classification_label']}) : engagé {m['committed_g']} g, incorporé {m['incorporated_g']} g, récupéré {m['recovered_g']} g, chutes {m['reusable_scrap_g']} g, écart {m['gap_g']} g, inexpliqué {m['unexplained_g']} g, rendement {m['yield_pct']} %." if fr else
                      f"- Reconciliation ({rc['classification_label']}): committed {m['committed_g']} g, incorporated {m['incorporated_g']} g, recovered {m['recovered_g']} g, scrap {m['reusable_scrap_g']} g, gap {m['gap_g']} g, unexplained {m['unexplained_g']} g, yield {m['yield_pct']} %."))
    elif rc["missing"]:
        lines.append((f"- Rapprochement impossible : enregistrements manquants ({', '.join(rc['missing'])})." if fr else f"- Reconciliation not possible: missing records ({', '.join(rc['missing'])})."))
    for a in r["anomalies"]:
        lines.append(f"- [{a['severity_label']}] {a['title']} : {a['explanation']}")
    return "\n".join(lines)


def _explain(r, fr, p):
    base = _order(r, fr, p)
    if not r["anomalies"]:
        return base + ("\nAucune règle d'anomalie n'est déclenchée pour cet ordre." if fr else "\nNo anomaly rule is triggered for this order.")
    a = r["anomalies"][0]
    why = ("**Pourquoi signalé :** " if fr else "**Why flagged:** ") + a["detection_rule"]
    inv = ("**Pistes d'investigation :** " if fr else "**Investigation steps:** ") + " ; ".join(a["investigation"])
    cau = ("**Causes possibles (hypothèses) :** " if fr else "**Possible causes (hypotheses):** ") + " ; ".join(a["possible_causes"])
    return "\n".join([base, why, inv, cau])


def _trace(r, fr, p):
    mat, sup, lr = r["material"], r["supplier"], r["lot_reconciliation"]
    lines = [(f"**Lot {r['reference']}** — {mat['name']}, fournisseur {sup['name']}, reçu le {r['received_on']} : {r['initial_qty']} {r['unit']}." if fr else
              f"**Lot {r['reference']}** — {mat['name']}, supplier {sup['name']}, received {r['received_on']}: {r['initial_qty']} {r['unit']}.")]
    if r["purchase_order"]:
        lines.append((f"- Commande {r['purchase_order']['reference']} ; réception {r['receipt']['reference']} : déclaré {r['receipt']['declared_qty']} / mesuré {r['receipt']['measured_qty']} {r['receipt']['unit']} ({r['receipt']['variance_pct']} %)." if fr else
                      f"- Purchase order {r['purchase_order']['reference']}; receipt {r['receipt']['reference']}: declared {r['receipt']['declared_qty']} / measured {r['receipt']['measured_qty']} {r['receipt']['unit']} ({r['receipt']['variance_pct']} %)."))
    lines.append((f"- Certificats : {len(r['certificates'])} ; ordres de fabrication : {', '.join(o['reference'] for o in r['manufacturing_orders']) or 'aucun'} ; expéditions : {', '.join(s['reference'] for s in r['shipments']) or 'aucune'}." if fr else
                  f"- Certificates: {len(r['certificates'])}; manufacturing orders: {', '.join(o['reference'] for o in r['manufacturing_orders']) or 'none'}; shipments: {', '.join(s['reference'] for s in r['shipments']) or 'none'}."))
    lines.append((f"- Stock : initial {lr['initial']} − sorties {lr['issued']} + retours {lr['returned']} = théorique {lr['theoretical_stock']} {lr['unit']}" if fr else
                  f"- Stock: initial {lr['initial']} − issues {lr['issued']} + returns {lr['returned']} = theoretical {lr['theoretical_stock']} {lr['unit']}")
                 + ((f" ; compté {lr['physical_stock']} (écart {lr['gap']})." if fr else f"; counted {lr['physical_stock']} (gap {lr['gap']}).") if lr["physical_stock"] else "."))
    for o in r["manufacturing_orders"]:
        if o["classification"] == "unexplained_discrepancy":
            lines.append((f"- ⚠ {o['reference']} : {o['unexplained_g']} g inexpliqués." if fr else f"- ⚠ {o['reference']}: {o['unexplained_g']} g unexplained."))
    for g in r["gaps"]:
        lines.append(("- Manque : " if fr else "- Gap: ") + g["text"])
    return "\n".join(lines)


def _materials(r, fr, p):
    if not r["items"]:
        return t("none_found", "fr" if fr else "en")
    head = "**Matières : consommation, utilisation et stock disponible**" if fr else "**Materials: consumption, utilization and available stock**"
    rows = []
    for i in r["items"]:
        if i["category"] == "gemstone":
            rows.append((f"- {i['material']} ({i['name']}) : {i['lots']} lot(s), reçu {i['received']} ct, stock disponible {i['available_stock']} ct." if fr else
                         f"- {i['material']} ({i['name']}): {i['lots']} lot(s), received {i['received']} ct, available stock {i['available_stock']} ct."))
        else:
            rows.append((f"- {i['material']} ({i['name']}) : engagé {i['committed_g']} g, utilisation {i['utilization_pct']} %, récupéré {i['recovered_g']} g, chutes {i['reusable_scrap_g']} g, stock disponible {i['available_stock']} g." if fr else
                         f"- {i['material']} ({i['name']}): committed {i['committed_g']} g, utilization {i['utilization_pct']} %, recovered {i['recovered_g']} g, scrap {i['reusable_scrap_g']} g, available stock {i['available_stock']} g."))
    t_ = r["totals"]
    rows.append((f"- Total or : {t_['gold_committed_g']} g ; argent : {t_['silver_committed_g']} g." if fr else f"- Total gold: {t_['gold_committed_g']} g; silver: {t_['silver_committed_g']} g."))
    return "\n".join([head, *rows])


def _suppliers(r, fr, p):
    if not r["items"]:
        return t("none_found", "fr" if fr else "en")
    head = f"**Performance des fournisseurs ({r['count']})**" if fr else f"**Supplier performance ({r['count']})**"
    rows = []
    for i in r["items"][:6]:
        flag = (" — sous-livraison systématique" if fr else " — systematic shortfall") if i["systematic_shortfall"] else ""
        rows.append((f"- {i['supplier']} ({i['name']}) : {i['receipts']} réception(s), écart moyen {i['mean_variance_pct']} %, pire {i['worst_variance_pct']} %, {i['receipts_over_threshold']} au-dessus du seuil{flag}." if fr else
                     f"- {i['supplier']} ({i['name']}): {i['receipts']} receipt(s), mean variance {i['mean_variance_pct']} %, worst {i['worst_variance_pct']} %, {i['receipts_over_threshold']} above threshold{flag}."))
    return "\n".join([head, *rows])
