"""Bilingual (FR/EN) text catalogue for anomaly explanations and labels.
Numbers are never written here: templates are filled by backend-computed values."""
from typing import Any

LANGS = ("fr", "en")


def norm_lang(lang: str | None) -> str:
    return "en" if (lang or "fr").lower().startswith("en") else "fr"


CLASSIFICATIONS = {
    "not_evaluated": {"fr": "Non évalué (ordre non terminé)", "en": "Not evaluated (order not finished)"},
    "incomplete": {"fr": "Enregistrements incomplets", "en": "Incomplete records"},
    "data_inconsistency": {"fr": "Incohérence de données", "en": "Data inconsistency"},
    "measurement_difference": {"fr": "Écart de mesure (balance)", "en": "Measurement difference (scale)"},
    "normal_process_loss": {"fr": "Perte de process normale", "en": "Normal process loss"},
    "unexplained_discrepancy": {"fr": "Écart inexpliqué", "en": "Unexplained discrepancy"},
}

SEVERITIES = {
    "critical": {"fr": "Critique", "en": "Critical"},
    "high": {"fr": "Élevée", "en": "High"},
    "medium": {"fr": "Moyenne", "en": "Medium"},
    "low": {"fr": "Faible", "en": "Low"},
}

# rule -> lang -> title / explanation (str.format with params) / investigation (steps) / causes (hypotheses)
RULES: dict[str, dict[str, dict[str, Any]]] = {
    "WEIGHT_UNEXPLAINED": {
        "fr": {
            "title": "Écart de poids inexpliqué",
            "rule": "Écart = engagé − incorporé − récupéré − chutes réutilisables. Inexpliqué si écart > perte normale (BOM) + tolérance balances.",
            "explanation": "L'ordre {ref} présente un écart de {measured} g alors que la perte normale admissible plus la tolérance de pesée est de {expected} g ({pct} % du métal sorti).",
            "investigation": ["Revérifier les pesées de sortie, de produit fini, de récupération et de chutes.", "Contrôler les retours de métal non enregistrés et le poussier/limaille non pesé.", "Comparer avec les autres ordres du même lot et du même atelier."],
            "causes": ["Pesée ou saisie erronée (balance, unité).", "Limaille ou poussier non récupéré/non enregistré.", "Mouvement de retour ou de chute non saisi.", "Perte réelle de matière à investiguer (à ne pas présumer)."],
        },
        "en": {
            "title": "Unexplained weight discrepancy",
            "rule": "Gap = committed − incorporated − recovered − reusable scrap. Unexplained when gap > normal loss (BOM) + scale tolerance.",
            "explanation": "Order {ref} shows a gap of {measured} g while the allowed normal loss plus weighing tolerance is {expected} g ({pct} % of metal issued).",
            "investigation": ["Re-check issue, finished-product, recovery and scrap weighings.", "Check unrecorded metal returns and unweighed dust/filings.", "Compare with other orders from the same lot and workshop."],
            "causes": ["Weighing or data-entry error (scale, unit).", "Filings or dust not recovered / not recorded.", "Return or scrap movement not entered.", "Genuine material loss to investigate (do not presume)."],
        },
    },
    "DATA_INCONSISTENCY": {
        "fr": {
            "title": "Incohérence : plus de matière en sortie qu'en entrée",
            "rule": "Écart < −tolérance : le métal retrouvé dépasse le métal engagé.",
            "explanation": "L'ordre {ref} comptabilise {measured} g de plus en sortie qu'en entrée (tolérance ±{expected} g).",
            "investigation": ["Vérifier les doublons de pesée.", "Vérifier que toutes les sorties de lot sont saisies.", "Contrôler les unités (g/ct)."],
            "causes": ["Pesée dupliquée.", "Sortie de matière non enregistrée.", "Erreur d'unité."],
        },
        "en": {
            "title": "Inconsistency: more material out than in",
            "rule": "Gap < −tolerance: recovered metal exceeds committed metal.",
            "explanation": "Order {ref} accounts for {measured} g more output than input (tolerance ±{expected} g).",
            "investigation": ["Check duplicated weighings.", "Check every lot issue is recorded.", "Check units (g/ct)."],
            "causes": ["Duplicated weighing.", "Unrecorded material issue.", "Unit error."],
        },
    },
    "INCOMPLETE_RECORDS": {
        "fr": {
            "title": "Enregistrements manquants sur ordre terminé",
            "rule": "Un ordre terminé doit avoir au moins une sortie de matière et un poids net de produit fini.",
            "explanation": "L'ordre terminé {ref} n'a pas pu être rapproché : {missing}.",
            "investigation": ["Compléter la pesée ou le mouvement manquant dans l'ERP.", "Relancer la synchronisation."],
            "causes": ["Pesée finale non saisie.", "Mouvement non validé dans l'ERP."],
        },
        "en": {
            "title": "Missing records on a completed order",
            "rule": "A completed order must have at least one material issue and a finished net weight.",
            "explanation": "Completed order {ref} could not be reconciled: {missing}.",
            "investigation": ["Enter the missing weighing or movement in the ERP.", "Re-run the synchronisation."],
            "causes": ["Final weighing not entered.", "Movement not validated in the ERP."],
        },
    },
    "CONSUMPTION_DEVIATION": {
        "fr": {
            "title": "Consommation de matière anormale",
            "rule": "Écart entre métal sorti et besoin théorique BOM = quantité × poids net × (1 + perte + chutes).",
            "explanation": "L'ordre {ref} a consommé {measured} g contre {expected} g attendus ({pct} % d'écart).",
            "investigation": ["Vérifier la quantité planifiée et la BOM.", "Chercher des refontes ou reprises non planifiées.", "Vérifier la sortie de lot."],
            "causes": ["Reprises ou refontes.", "BOM obsolète.", "Sortie de matière en excès non retournée."],
        },
        "en": {
            "title": "Abnormal material consumption",
            "rule": "Deviation between metal issued and BOM requirement = quantity × net weight × (1 + loss + scrap).",
            "explanation": "Order {ref} consumed {measured} g versus {expected} g expected ({pct} % deviation).",
            "investigation": ["Check planned quantity and BOM.", "Look for unplanned rework or remelts.", "Check the lot issue."],
            "causes": ["Rework or remelts.", "Outdated BOM.", "Excess issue not returned."],
        },
    },
    "PRODUCTION_DELAY": {
        "fr": {
            "title": "Retard de production",
            "rule": "Ordre non terminé dont la date prévue est dépassée de plus de {grace} jour(s), ou ordre terminé avec plus de {medium} jours de retard.",
            "explanation": "L'ordre {ref} accuse {measured} jour(s) de retard (prévu : {planned_end}).",
            "investigation": ["Examiner les ordres de travail restants et leur centre.", "Vérifier la disponibilité matière et les contrôles qualité en attente."],
            "causes": ["Goulot sur un poste de travail.", "Attente matière ou pierres.", "Reprise qualité."],
        },
        "en": {
            "title": "Production delay",
            "rule": "Open order past its planned end by more than {grace} day(s), or completed order more than {medium} days late.",
            "explanation": "Order {ref} is {measured} day(s) late (planned: {planned_end}).",
            "investigation": ["Review remaining work orders and their work centre.", "Check material availability and pending quality checks."],
            "causes": ["Bottleneck at a work centre.", "Waiting for material or stones.", "Quality rework."],
        },
    },
    "WORKORDER_OVERRUN": {
        "fr": {
            "title": "Dépassement de durée d'ordre de travail",
            "rule": "Durée réelle ≥ {ratio} × durée prévue.",
            "explanation": "L'ordre de travail {ref} a duré {measured} min contre {expected} min prévues.",
            "investigation": ["Identifier la cause de l'arrêt ou de la reprise.", "Réviser le temps standard du centre."],
            "causes": ["Panne ou attente d'outillage.", "Reprise.", "Temps standard sous-estimé."],
        },
        "en": {
            "title": "Work order duration overrun",
            "rule": "Actual duration ≥ {ratio} × planned duration.",
            "explanation": "Work order {ref} took {measured} min versus {expected} min planned.",
            "investigation": ["Identify the cause of the stop or rework.", "Review the work centre standard time."],
            "causes": ["Equipment breakdown or tooling wait.", "Rework.", "Standard time underestimated."],
        },
    },
    "REPEATED_QUALITY_FAILURE": {
        "fr": {
            "title": "Défaut qualité répété",
            "rule": "≥ {count} contrôles échoués pour le même centre et le même défaut sur {window} jours.",
            "explanation": "{ref} : {measured} contrôles échoués sur {window} jours (seuil : {expected}).",
            "investigation": ["Inspecter l'outillage et le procédé du centre.", "Analyser les lots de matière et les opérateurs concernés."],
            "causes": ["Outillage usé ou mal réglé.", "Procédé non maîtrisé.", "Matière ou pierres hors spécification."],
        },
        "en": {
            "title": "Repeated quality failure",
            "rule": "≥ {count} failed checks for the same work centre and defect within {window} days.",
            "explanation": "{ref}: {measured} failed checks within {window} days (threshold: {expected}).",
            "investigation": ["Inspect the work centre tooling and process.", "Analyse the material lots and operators involved."],
            "causes": ["Worn or misadjusted tooling.", "Process out of control.", "Material or stones out of specification."],
        },
    },
    "SUPPLIER_WEIGHT_VARIANCE": {
        "fr": {
            "title": "Écart de poids à la réception fournisseur",
            "rule": "|poids mesuré − poids déclaré| / déclaré > {threshold} %.",
            "explanation": "Réception {ref} : {measured} {unit} mesurés contre {expected} {unit} déclarés ({pct} %).",
            "investigation": ["Recompter avec une seconde balance.", "Contester la livraison auprès du fournisseur si confirmé."],
            "causes": ["Balance fournisseur non étalonnée.", "Humidité/emballage.", "Livraison réellement incomplète."],
        },
        "en": {
            "title": "Supplier receipt weight variance",
            "rule": "|measured weight − declared weight| / declared > {threshold} %.",
            "explanation": "Receipt {ref}: {measured} {unit} measured versus {expected} {unit} declared ({pct} %).",
            "investigation": ["Re-weigh on a second scale.", "Dispute the delivery with the supplier if confirmed."],
            "causes": ["Supplier scale not calibrated.", "Moisture/packaging.", "Genuinely short delivery."],
        },
    },
    "SUPPLIER_SYSTEMATIC_SHORTFALL": {
        "fr": {
            "title": "Sous-livraison systématique d'un fournisseur",
            "rule": "≥ {min} réceptions, écart moyen ≤ −{threshold} % et z-score robuste ≥ 3,5 par rapport aux autres fournisseurs.",
            "explanation": "Le fournisseur {ref} livre en moyenne {measured} % d'écart (médiane des pairs : {expected} %).",
            "investigation": ["Auditer le procédé de pesée du fournisseur.", "Renégocier ou ajouter un contrôle à réception."],
            "causes": ["Biais de balance chez le fournisseur.", "Pratique commerciale à vérifier."],
        },
        "en": {
            "title": "Systematic supplier shortfall",
            "rule": "≥ {min} receipts, mean variance ≤ −{threshold} % and robust z-score ≥ 3.5 versus peer suppliers.",
            "explanation": "Supplier {ref} averages a {measured} % variance (peer median: {expected} %).",
            "investigation": ["Audit the supplier weighing process.", "Renegotiate or add a receiving inspection."],
            "causes": ["Scale bias at the supplier.", "Commercial practice to verify."],
        },
    },
    "STONE_LOSS": {
        "fr": {
            "title": "Écart de pierres (carats)",
            "rule": "Pierres sorties − serties − retournées > {threshold} ct. Conversion : 1 ct = 0,2 g.",
            "explanation": "L'ordre {ref} : {measured} ct de pierres non justifiées (≈ {grams} g).",
            "investigation": ["Recompter les pierres restantes à l'établi.", "Vérifier les pierres cassées ou rebutées."],
            "causes": ["Pierre cassée non déclarée.", "Retour de pierre non saisi.", "Perte à investiguer."],
        },
        "en": {
            "title": "Gemstone discrepancy (carats)",
            "rule": "Stones issued − set − returned > {threshold} ct. Conversion: 1 ct = 0.2 g.",
            "explanation": "Order {ref}: {measured} ct of stones unaccounted for (≈ {grams} g).",
            "investigation": ["Recount stones remaining at the bench.", "Check broken or rejected stones."],
            "causes": ["Broken stone not declared.", "Stone return not recorded.", "Loss to investigate."],
        },
    },
    "LOT_STOCK_GAP": {
        "fr": {
            "title": "Écart d'inventaire de lot",
            "rule": "|stock physique − stock théorique| > {threshold} % du stock théorique (+ une pesée).",
            "explanation": "Lot {ref} : {measured} g comptés contre {expected} g théoriques ({pct} %).",
            "investigation": ["Recompter le lot.", "Vérifier les sorties non rattachées à un ordre."],
            "causes": ["Sortie non enregistrée.", "Erreur de comptage.", "Écart de balance."],
        },
        "en": {
            "title": "Lot stock count gap",
            "rule": "|physical stock − theoretical stock| > {threshold} % of theoretical stock (+ one weighing).",
            "explanation": "Lot {ref}: {measured} g counted versus {expected} g theoretical ({pct} %).",
            "investigation": ["Recount the lot.", "Check issues not linked to an order."],
            "causes": ["Unrecorded issue.", "Counting error.", "Scale drift."],
        },
    },
    "ML_ISOLATION_FOREST": {
        "fr": {
            "title": "Profil atypique (apprentissage non supervisé)",
            "rule": "Isolation Forest sur perte %, écart de consommation %, ratio de durée, rejets %, rendement % (signal informatif, non déterministe).",
            "explanation": "L'ordre {ref} a un profil statistiquement atypique (score {measured}) : {drivers}.",
            "investigation": ["Examiner les indicateurs écartés de la médiane.", "Confirmer ou écarter manuellement."],
            "causes": ["Combinaison inhabituelle de plusieurs écarts modestes."],
        },
        "en": {
            "title": "Atypical profile (unsupervised learning)",
            "rule": "Isolation Forest on loss %, consumption deviation %, duration ratio, reject %, yield % (informative, non-deterministic signal).",
            "explanation": "Order {ref} has a statistically atypical profile (score {measured}): {drivers}.",
            "investigation": ["Review indicators far from the median.", "Confirm or dismiss manually."],
            "causes": ["Unusual combination of several modest deviations."],
        },
    },
}


def render_anomaly(rule: str, lang: str, params: dict) -> dict:
    lang = norm_lang(lang)
    block = RULES[rule][lang]
    safe = _SafeDict(params)
    return {
        "title": block["title"],
        "detection_rule": block["rule"].format_map(safe),
        "explanation": block["explanation"].format_map(safe),
        "investigation": block["investigation"],
        "possible_causes": block["causes"],
    }


class _SafeDict(dict):
    def __missing__(self, key):  # keep a visible marker rather than crash
        return "{" + key + "}"
