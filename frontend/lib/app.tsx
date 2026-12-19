"use client";
import { createContext, ReactNode, useContext, useEffect, useMemo, useState } from "react";
import { call } from "./api";

export type Lang = "fr" | "en";
export type Meta = {
  data_mode: string; role: string; as_of: string; auth_mode: string; version: string;
  companies: { id: number; name: string; country: string }[];
  materials: { code: string; name_fr: string; name_en: string; category: string; karat: number | null }[];
  products: { code: string; name_fr: string; name_en: string; company_id: number }[];
  suppliers: { code: string; name: string; company_id: number }[];
  work_centers: { code: string; name_fr: string; name_en: string }[];
};
export type Filters = { date_from: string; date_to: string; material: string; product: string; supplier: string; order: string };
const EMPTY: Filters = { date_from: "", date_to: "", material: "", product: "", supplier: "", order: "" };

type Ctx = {
  lang: Lang; setLang: (l: Lang) => void; t: (k: string, vars?: Record<string, string | number>) => string;
  meta: Meta | null; metaError: string | null; companyId: number | null; setCompanyId: (id: number | null) => void;
  filters: Filters; setFilters: (f: Filters) => void; scope: Record<string, string | number | undefined>; reloadMeta: () => void;
};
const C = createContext<Ctx>(null as unknown as Ctx);
export const useApp = () => useContext(C);

export function AppProvider({ children }: { children: ReactNode }) {
  const [lang, setLangState] = useState<Lang>("fr");
  const [meta, setMeta] = useState<Meta | null>(null);
  const [metaError, setMetaError] = useState<string | null>(null);
  const [companyId, setCompanyIdState] = useState<number | null>(null);
  const [filters, setFilters] = useState<Filters>(EMPTY);
  const [tick, setTick] = useState(0);

  useEffect(() => {
    const l = window.localStorage.getItem("jic_lang");
    if (l === "fr" || l === "en") setLangState(l);
    const c = window.localStorage.getItem("jic_company");
    if (c) setCompanyIdState(Number(c));
  }, []);
  useEffect(() => { document.documentElement.lang = lang; }, [lang]);
  useEffect(() => {
    call<Meta>("/meta").then((m) => { setMeta(m); setMetaError(null); }).catch((e) => setMetaError(e.status === 401 ? "auth" : e.status === 0 ? "network" : "error"));
  }, [tick]);

  const setLang = (l: Lang) => { setLangState(l); window.localStorage.setItem("jic_lang", l); };
  const setCompanyId = (id: number | null) => { setCompanyIdState(id); if (id) window.localStorage.setItem("jic_company", String(id)); else window.localStorage.removeItem("jic_company"); };

  const value = useMemo<Ctx>(() => ({
    lang, setLang, meta, metaError, companyId, setCompanyId, filters, setFilters, reloadMeta: () => setTick((x) => x + 1),
    t: (k, vars) => {
      const entry = DICT[k];
      let s = entry ? entry[lang === "fr" ? 0 : 1] : k;
      if (vars) for (const [a, b] of Object.entries(vars)) s = s.replace(`{${a}}`, String(b));
      return s;
    },
    scope: { company_id: companyId ?? undefined, date_from: filters.date_from || undefined, date_to: filters.date_to || undefined, material: filters.material || undefined,
             product: filters.product || undefined, supplier: filters.supplier || undefined, order: filters.order || undefined, lang },
  }), [lang, meta, metaError, companyId, filters]);
  return <C.Provider value={value}>{children}</C.Provider>;
}

// [French, English]
const DICT: Record<string, [string, string]> = {
  "app.name": ["SOFABI Jawelry", "SOFABI Jawelry"],
  "nav.overview": ["Vue d'ensemble", "Overview"], "nav.traceability": ["Traçabilité matière", "Material traceability"], "nav.production": ["Production", "Production"],
  "nav.reconciliation": ["Rapprochement de poids", "Weight reconciliation"], "nav.anomalies": ["Centre d'anomalies", "Anomaly center"], "nav.copilot": ["Copilote IA", "AI Copilot"],
   "nav.settings": ["Paramètres", "Settings"],
  "nav.group.analyse": ["Analyse", "Analysis"], "nav.group.platform": ["Plateforme", "Platform"],
  "mode.demo": ["DONNÉES DE DÉMONSTRATION", "DEMO DATA"], "mode.live": ["ODOO CONNECTÉ (lecture seule)", "ODOO CONNECTED (read-only)"],
  "mode.demo.long": ["Jeu de données fictif. Connecteur Odoo simulé, aucune donnée SOFABI.", "Fictional dataset. Simulated Odoo connector, no SOFABI data."],
  "mode.live.long": ["Intégration autorisée en lecture seule.", "Authorized read-only integration."],
  "top.search": ["Rechercher un lot ou un ordre", "Search a lot or an order"], "top.company": ["Société", "Company"], "top.allCompanies": ["Toutes les sociétés", "All companies"],
  "top.asOf": ["Date de référence", "Reference date"], "role": ["Rôle", "Role"],
  "state.loading": ["Chargement…", "Loading…"], "state.empty": ["Aucun résultat pour ces filtres.", "No result for these filters."],
  "state.error.network": ["API injoignable. Démarrez le backend (uvicorn, port 8000) puis rechargez.", "API unreachable. Start the backend (uvicorn, port 8000) and reload."],
  "state.error.auth": ["Clé API requise ou invalide. Saisissez-la dans Paramètres.", "API key required or invalid. Enter it in Settings."],
  "state.error.generic": ["La requête a échoué : {msg}", "The request failed: {msg}"], "retry": ["Réessayer", "Retry"],
  "filters": ["Filtres", "Filters"], "filters.from": ["Du", "From"], "filters.to": ["Au", "To"], "filters.material": ["Matière", "Material"], "filters.product": ["Produit", "Product"],
  "filters.supplier": ["Fournisseur", "Supplier"], "filters.order": ["Ordre de fabrication", "Manufacturing order"], "filters.all": ["Tous", "All"], "filters.reset": ["Réinitialiser", "Reset"],
  "ov.title": ["Vue d'ensemble de la production", "Production overview"],
  "ov.subtitle": ["Indicateurs calculés par le backend à partir des ordres, mouvements, pesées et contrôles.", "Indicators computed by the backend from orders, movements, weighings and checks."],
  "kpi.orders_total": ["Ordres de fabrication", "Manufacturing orders"], "kpi.orders_in_progress": ["En cours", "In progress"], "kpi.orders_completed": ["Terminés", "Completed"],
  "kpi.orders_delayed": ["En retard", "Delayed"], "kpi.material_consumption_g": ["Matière engagée", "Material committed"], "kpi.fine_metal_committed_g": ["Métal fin engagé", "Fine metal committed"],
  "kpi.average_yield_pct": ["Rendement moyen", "Average yield"], "kpi.recovery_rate_pct": ["Taux de récupération", "Recovery rate"], "kpi.discrepancy_orders": ["Ordres avec écart inexpliqué", "Orders with unexplained gap"],
  "kpi.unexplained_g": ["Écart inexpliqué cumulé", "Cumulative unexplained gap"], "kpi.quality_rejection_rate_pct": ["Rejet qualité", "Quality rejection"],
  "kpi.production_efficiency_pct": ["Efficacité de production", "Production efficiency"], "kpi.on_time_rate_pct": ["Livraisons à l'heure", "On-time completion"],
  "kpi.show": ["Voir le calcul", "Show calculation"], "kpi.formula": ["Formule", "Formula"], "kpi.inputs": ["Entrées", "Inputs"], "kpi.evidence": ["Références", "Evidence"],
  "ov.trend": ["Activité hebdomadaire", "Weekly activity"], "ov.trend.sub": ["Ordres lancés et terminés par semaine", "Orders started and completed per week"],
  "ov.material": ["Matière et écarts", "Material and gaps"], "ov.material.sub": ["Métal engagé et écart inexpliqué par semaine (g)", "Metal committed and unexplained gap per week (g)"],
  "ov.quality": ["Rejet qualité par semaine", "Weekly quality rejection"], "ov.started": ["Lancés", "Started"], "ov.completed": ["Terminés", "Completed"],
  "ov.committed": ["Engagé (g)", "Committed (g)"], "ov.unexplained": ["Inexpliqué (g)", "Unexplained (g)"],
  "ov.delayed": ["Ordres en retard", "Delayed orders"], "ov.alerts": ["Alertes récentes", "Recent alerts"], "ov.allAlerts": ["Ouvrir le centre d'anomalies", "Open anomaly center"],
  "ov.noDelay": ["Aucun ordre en retard.", "No delayed order."], "ov.daysLate": ["{n} j de retard", "{n} d late"],
  "sev.critical": ["Critique", "Critical"], "sev.high": ["Élevée", "High"], "sev.medium": ["Moyenne", "Medium"], "sev.low": ["Faible", "Low"],
  "status.planned": ["Planifié", "Planned"], "status.in_progress": ["En cours", "In progress"], "status.done": ["Terminé", "Done"],
  "cls.not_evaluated": ["Non évalué", "Not evaluated"], "cls.incomplete": ["Incomplet", "Incomplete"], "cls.data_inconsistency": ["Incohérence de données", "Data inconsistency"],
  "cls.measurement_difference": ["Écart de mesure", "Measurement difference"], "cls.normal_process_loss": ["Perte normale", "Normal process loss"], "cls.unexplained_discrepancy": ["Écart inexpliqué", "Unexplained discrepancy"],
  "tr.title": ["Traçabilité d'un lot matière", "Material lot traceability"], "tr.subtitle": ["De la réception fournisseur à l'expédition du bijou fini.", "From supplier reception to finished jewelry shipment."],
  "tr.search": ["Référence du lot, ex. AU24-0318", "Lot reference, e.g. AU24-0318"], "tr.go": ["Tracer", "Trace"], "tr.notFound": ["Lot introuvable. Vérifiez la référence.", "Lot not found. Check the reference."],
  "tr.suggestions": ["Lots récents", "Recent lots"], "tr.supplier": ["Fournisseur", "Supplier"], "tr.received": ["Réception", "Received"], "tr.initial": ["Poids initial", "Initial weight"],
  "tr.fine": ["Métal fin", "Fine metal"], "tr.po": ["Commande d'achat", "Purchase order"], "tr.receipt": ["Réception", "Receipt"], "tr.declared": ["Déclaré", "Declared"], "tr.measured": ["Mesuré", "Measured"],
  "tr.certs": ["Certificats et documents", "Certificates and documents"], "tr.timeline": ["Chronologie", "Timeline"], "tr.orders": ["Ordres de fabrication utilisant ce lot", "Manufacturing orders using this lot"],
  "tr.movements": ["Mouvements de matière", "Material movements"], "tr.quality": ["Inspections qualité", "Quality inspections"], "tr.finished": ["Produits finis", "Finished products"],
  "tr.shipments": ["Expéditions", "Shipments"], "tr.gaps": ["Éléments manquants dans la chaîne", "Missing elements in the chain"], "tr.nogaps": ["Chaîne complète pour ce lot.", "Complete chain for this lot."],
  "tr.stock": ["Stock du lot", "Lot stock"], "tr.anoms": ["Anomalies liées", "Related anomalies"], "tr.allTypes": ["Tous les événements", "All events"],
  "pr.title": ["Analyse de production", "Production analytics"], "pr.subtitle": ["Ordres, ordres de travail, centres de charge, qualité et retards.", "Orders, work orders, work centers, quality and delays."],
  "pr.orders": ["Ordres de fabrication", "Manufacturing orders"], "pr.wc": ["Efficacité par centre de travail", "Work-center efficiency"], "pr.wc.sub": ["Minutes prévues / minutes réelles", "Planned minutes / actual minutes"],
  "pr.quality": ["Qualité par centre", "Quality by work center"], "pr.defects": ["Défauts", "Defects"], "pr.status": ["Statut", "Status"], "pr.allStatus": ["Tous les statuts", "All statuses"],
  "col.order": ["Ordre", "Order"], "col.product": ["Produit", "Product"], "col.material": ["Matière", "Material"], "col.status": ["Statut", "Status"], "col.qty": ["Qté produite / prévue", "Qty produced / planned"],
  "col.end": ["Fin prévue", "Planned end"], "col.late": ["Retard", "Delay"], "col.issued": ["Sorti (g)", "Issued (g)"], "col.unexplained": ["Inexpliqué (g)", "Unexplained (g)"],
  "col.yield": ["Rendement", "Yield"], "col.result": ["Rapprochement", "Reconciliation"], "col.date": ["Date", "Date"], "col.ref": ["Référence", "Reference"], "col.kind": ["Type", "Type"],
  "col.qtyval": ["Quantité", "Quantity"], "col.lot": ["Lot", "Lot"], "col.wc": ["Centre", "Work center"], "col.defect": ["Défaut", "Defect"], "col.rejected": ["Rejetées", "Rejected"],
  "col.inspected": ["Inspectées", "Inspected"], "col.rate": ["Taux de rejet", "Rejection rate"], "col.planned": ["Prévu (min)", "Planned (min)"], "col.actual": ["Réel (min)", "Actual (min)"],
  "col.efficiency": ["Efficacité", "Efficiency"], "col.customer": ["Client", "Customer"], "col.carrier": ["Transporteur", "Carrier"], "col.serials": ["N° de série", "Serials"],
  "col.supplier": ["Fournisseur", "Supplier"], "col.model": ["Modèle Odoo", "Odoo model"], "col.staged": ["Enregistrements", "Records"], "col.last": ["Dernière synchro", "Last sync"],
  "col.fetched": ["Lus", "Fetched"], "col.stored": ["Stockés", "Stored"], "col.rejectedn": ["Rejetés", "Rejected"], "col.pages": ["Pages", "Pages"], "col.message": ["Message", "Message"],
  "od.title": ["Détail de l'ordre", "Order detail"], "od.close": ["Fermer", "Close"], "od.bom": ["Nomenclature", "Bill of materials"], "od.wo": ["Ordres de travail", "Work orders"],
  "od.meas": ["Pesées", "Weighings"], "od.open": ["Ouvrir le rapprochement", "Open reconciliation"], "od.dates": ["Dates", "Dates"], "od.planned": ["Prévu", "Planned"], "od.actual": ["Réel", "Actual"],
  "rc.title": ["Rapprochement de poids", "Weight reconciliation"], "rc.subtitle": ["Calcul déterministe, unités explicites (1 ct = 0,2 g), formule visible pour chaque valeur.", "Deterministic calculation, explicit units (1 ct = 0.2 g), formula shown for every value."],
  "rc.orders": ["Ordres rapprochés", "Reconciled orders"], "rc.balance": ["Bilan matière en grammes", "Material balance in grams"], "rc.committed": ["Engagé", "Committed"],
  "rc.incorporated": ["Incorporé", "Incorporated"], "rc.recovered": ["Récupéré", "Recovered"], "rc.scrap": ["Chutes réutilisables", "Reusable scrap"], "rc.normal": ["Perte normale", "Normal loss"],
  "rc.measure": ["Écart de mesure", "Measurement difference"], "rc.unexpl": ["Inexpliqué", "Unexplained"], "rc.gap": ["Écart brut", "Raw gap"], "rc.allowance": ["Perte normale admissible", "Normal-loss allowance"],
  "rc.tolerance": ["Tolérance balances", "Scale tolerance"], "rc.issued": ["Sorti", "Issued"], "rc.returned": ["Retourné", "Returned"], "rc.yield": ["Rendement", "Yield"],
  "rc.calc": ["Calculs détaillés", "Detailed calculations"], "rc.cross": ["Contrôles registre contre balance", "Ledger vs scale cross-checks"], "rc.ledger": ["Registre", "Ledger"],
  "rc.scale": ["Balance", "Scale"], "rc.delta": ["Différence", "Difference"], "rc.stones": ["Pierres (carats)", "Gemstones (carats)"], "rc.stoneIssued": ["Sorties", "Issued"],
  "rc.stoneSet": ["Serties", "Set"], "rc.stoneRet": ["Retournées", "Returned"], "rc.stoneMiss": ["Non justifiées", "Unaccounted"], "rc.missing": ["Enregistrements manquants", "Missing records"],
  "rc.evidence": ["Références justificatives", "Evidence references"], "rc.agg": ["Rendement agrégé", "Aggregate yield"], "rc.totalUnexpl": ["Inexpliqué total", "Total unexplained"],
  "rc.note": ["Un écart n'est pas une preuve de perte ou de fraude : il oriente d'abord vers la vérification des pesées et des saisies.", "A gap is not proof of loss or fraud: it first points to checking weighings and records."],
  "rc.lot": ["Stock par lot", "Lot stock"], "rc.lotSub": ["Théorique = initial − sorties + retours, comparé au dernier inventaire", "Theoretical = initial − issues + returns, compared with the latest count"],
  "rc.theoretical": ["Théorique", "Theoretical"], "rc.physical": ["Compté", "Counted"], "rc.noCount": ["Pas d'inventaire", "No count"], "rc.openOrder": ["Voir l'ordre", "View order"], "rc.sel": ["Choisir un ordre", "Choose an order"],
  "an.title": ["Centre d'anomalies", "Anomaly center"], "an.subtitle": ["Règles documentées, valeur mesurée contre valeur attendue, pistes d'investigation.", "Documented rules, measured versus expected value, investigation steps."],
  "an.rule": ["Règle de détection", "Detection rule"], "an.measured": ["Mesuré", "Measured"], "an.expected": ["Attendu", "Expected"], "an.explain": ["Explication", "Explanation"],
  "an.invest": ["Pistes d'investigation", "Investigation steps"], "an.causes": ["Causes possibles (hypothèses)", "Possible causes (hypotheses)"], "an.evidence": ["Références", "Evidence"],
  "an.thresholds": ["Seuils appliqués", "Applied thresholds"], "an.refresh": ["Enregistrer un instantané", "Save a snapshot"], "an.refreshed": ["Instantané enregistré : {n} anomalies.", "Snapshot saved: {n} anomalies."],
  "an.allSev": ["Toutes les sévérités", "All severities"], "an.allRules": ["Toutes les règles", "All rules"], "an.count": ["{n} anomalies", "{n} anomalies"], "an.ml": ["Signal statistique non supervisé, à confirmer manuellement.", "Unsupervised statistical signal, to confirm manually."],
  "cp.title": ["Copilote IA", "AI Copilot"], "cp.subtitle": ["Posez une question en langage naturel. Chaque chiffre vient d'un outil d'analyse en lecture seule.", "Ask in natural language. Every figure comes from a read-only analytical tool."],
  "cp.placeholder": ["Posez votre question…", "Ask your question…"], "cp.send": ["Envoyer", "Send"], "cp.llm": ["Ajouter un commentaire du modèle local", "Add local model commentary"],
  "cp.llm.on": ["Ollama disponible ({model})", "Ollama available ({model})"], "cp.llm.off": ["Ollama indisponible : réponses déterministes", "Ollama unavailable: deterministic answers"],
  "cp.thinking": ["Analyse en cours…", "Analyzing…"], "cp.trace": ["Étapes de l'agent", "Agent steps"], "cp.evidence": ["Références citées", "Cited references"], "cp.tools": ["Outils autorisés (lecture seule)", "Allowed tools (read-only)"],
  "cp.commentary": ["Commentaire du modèle (vérifié : aucun chiffre hors preuves)", "Model commentary (verified: no figure outside the evidence)"], "cp.guard": ["Le modèle ne produit aucun chiffre", "The model never produces figures"],
  "cp.mode.deterministic": ["Réponse déterministe", "Deterministic answer"], "cp.mode.llm": ["Réponse déterministe + commentaire", "Deterministic answer + commentary"], "cp.try": ["Questions à essayer", "Questions to try"],
  "cp.empty": ["Aucune question pour l'instant. Choisissez une suggestion ou écrivez la vôtre.", "No question yet. Pick a suggestion or write your own."],
  "ds.title": ["Sources de données et intégration Odoo", "Data sources and Odoo integration"], "ds.subtitle": ["Extraction en lecture seule, paginée et validée, journalisée.", "Read-only, paginated, validated and logged extraction."],
  "ds.connector": ["Connecteur", "Connector"], "ds.status": ["État", "Status"], "ds.models": ["Modèles Odoo autorisés", "Allowed Odoo models"], "ds.sync": ["Synchroniser", "Synchronize"],
  "ds.syncAll": ["Synchroniser tous les modèles", "Synchronize all models"], "ds.faults": ["Injecter des enregistrements invalides (démo de validation)", "Inject invalid records (validation demo)"],
  "ds.logs": ["Journal de synchronisation", "Synchronization log"], "ds.notes": ["Hypothèses à confirmer", "Assumptions to confirm"], "ds.readonly": ["Lecture seule : aucune méthode d'écriture n'est appelable, aucun accès direct aux tables Odoo.", "Read-only: no write method is callable, no direct access to Odoo tables."],
  "ds.needManager": ["La synchronisation demande le rôle manager.", "Synchronization requires the manager role."], "ds.done": ["Synchronisation {model} : {status}", "Sync {model}: {status}"],
  "ds.mock": ["Données simulées au format Odoo (modèles standards)", "Simulated Odoo-shaped data (standard models)"], "ds.pingOk": ["Connexion vérifiée", "Connection verified"],
  "st.title": ["Paramètres", "Settings"], "st.subtitle": ["Langue, accès, règles métier appliquées et contrôles de sécurité.", "Language, access, applied business rules and security controls."],
  "st.language": ["Langue de l'interface", "Interface language"], "st.key": ["Clé API", "API key"], "st.keyHelp": ["Stockée uniquement dans ce navigateur. Laissez vide en mode démo ouvert.", "Stored in this browser only. Leave empty in open demo mode."],
  "st.save": ["Enregistrer", "Save"], "st.saved": ["Clé enregistrée.", "Key saved."], "st.access": ["Accès", "Access"], "st.authMode": ["Mode d'authentification", "Authentication mode"],
  "st.open": ["Démo ouverte (aucune clé configurée)", "Open demo (no key configured)"], "st.apikey": ["Clés API par rôle", "API keys per role"], "st.rules": ["Règles métier et seuils", "Business rules and thresholds"],
  "st.security": ["Contrôles de sécurité", "Security controls"], "st.cors": ["Origines CORS autorisées", "Allowed CORS origins"], "st.ollama": ["Modèle local", "Local model"],
  "st.audit": ["Journal d'audit", "Audit log"], "st.auditNeed": ["Réservé au rôle admin.", "Admin role only."], "st.when": ["Quand", "When"], "st.action": ["Action", "Action"],

  "nav.presentation": ["Présentation", "Presentation"], "top.sidebar": ["Ouvrir / fermer le menu", "Open / close the menu"],
  "ft.tagline": ["Intelligence industrielle pour la joaillerie : traçabilité matière, rapprochement des poids et copilote IA, au-dessus d'Odoo 18.", "Industrial intelligence for jewelry: material traceability, weight reconciliation and an AI copilot on top of Odoo 18."],
  "ft.demo": ["Démonstration · données fictives", "Demonstration · fictional data"], "ft.navigation": ["Navigation", "Navigation"], "ft.project": ["Projet", "Project"],
  "ft.scope": ["Complète l'écosystème SOFABI / BBI sans le remplacer. Odoo n'est jamais modifié : lecture seule.", "Complements the SOFABI / BBI ecosystem without replacing it. Odoo is never modified: read-only."],
  "ft.rights": ["Prototype de démonstration", "Demonstration prototype"], "ft.fiction": ["Aucune donnée réelle SOFABI, BBI ou Odoo", "No real SOFABI, BBI or Odoo data"], "ft.fr_en": ["Bilingue FR / EN", "Bilingual FR / EN"],
  "top.theme": ["Thème clair / sombre", "Light / dark theme"], "sync.pulse": ["synchronisé · run", "synced · run"], "sync.pulse.tip": ["Dernière synchronisation Odoo → base analytique", "Last Odoo → analytical DB synchronization"],
  "cp.voice": ["Dicter la question", "Dictate the question"],
  "ov.ask": ["Posez une question à vos données…", "Ask your data a question…"], "ov.ask.go": ["Demander", "Ask"], "ov.ask.hint": ["ou appuyez sur Ctrl K pour tout chercher", "or press Ctrl K to search everything"],
  "ov.chain": ["De l'achat à l'expédition", "From purchase to shipment"], "ov.chain.sub": ["Les cinq phases de la production joaillière, chacune reliée à son module Odoo et à un chiffre en direct.", "The five phases of jewelry production, each tied to its Odoo module and a live figure."],
  "ov.ai": ["Intelligence artificielle", "Artificial intelligence"], "ov.ai.sub": ["Agents IA · ML · Computer Vision · Reporting intelligent", "AI agents · ML · Computer Vision · Smart reporting"],
  "ov.odoo": ["La valeur d'Odoo, décuplée", "Odoo's value, amplified"], "ov.odoo.sub": ["Odoo enregistre. SOFABI Jawelry rapproche, explique et prévient — sans jamais écrire dans Odoo.", "Odoo records. SOFABI Jawelry reconciles, explains and warns — without ever writing to Odoo."],
  "ov.pulse": ["Pouls de la production", "Production pulse"],
  "nav.intelligence": ["Intelligence artificielle", "Artificial intelligence"], "nav.vision": ["Vision par ordinateur", "Computer vision"], "nav.forecast": ["Prévisions", "Forecasts"],
  "hero.cta": ["Voir la présentation", "View the presentation"], "hero.c1": ["Matière", "Material"], "hero.c2": ["Fabrication", "Manufacturing"], "hero.c3": ["Stock et contrôle", "Stock and control"],
  "hero.tag": ["Du lingot à la pièce finie, chaque gramme est tracé.", "From ingot to finished piece, every gram is traced."],
  "hero.lead": ["Rapprochement des poids, anomalies expliquées et copilote IA — calculés par le backend, avec preuves.", "Weight reconciliation, explained anomalies and an AI copilot — computed by the backend, with evidence."],
  "hero.scroll": ["Faire défiler", "Scroll"], "hero.flow": ["Odoo → intégration → base analytique → analyses → IA", "Odoo → integration → analytical DB → analytics → AI"],
  "nav.history": ["Historique de synchro", "Sync history"], "nav.reports": ["Rapports", "Reports"], "nav.sources": ["Intégration Odoo", "Data integration"],
  "kpi.avg_production_days": ["Durée moyenne de production", "Average production duration"],
  "ov.stock": ["Matières : stock disponible et utilisation", "Materials: available stock and utilization"], "ov.stock.sub": ["Stock théorique = initial − sorties + retours, sans valorisation", "Theoretical stock = initial − issues + returns, no valuation"],
  "mat.material": ["Matière", "Material"], "mat.committed": ["Engagé (g)", "Committed (g)"], "mat.util": ["Utilisation", "Utilization"], "mat.stock": ["Stock disponible", "Available stock"], "mat.recovered": ["Récupéré (g)", "Recovered (g)"],
  "ds.pipeline": ["Chaîne de traitement", "Processing chain"], "ds.runInc": ["Synchronisation incrémentale", "Incremental sync"], "ds.runFull": ["Resynchronisation complète", "Full resync"],
  "ds.lastRun": ["Dernière exécution", "Last run"], "ds.quality": ["Contrôles de qualité des données", "Data quality checks"], "ds.qualityOk": ["Aucun problème détecté", "No issue found"],
  "ds.watermark": ["Filigrane incrémental", "Incremental watermark"], "ds.busy": ["Une synchronisation est déjà en cours.", "A synchronization is already running."], "ds.unchanged": ["Inchangés", "Unchanged"],
  "ds.simulated": ["Les modèles x_* sont des substituts simulés : le mapping réel reste à confirmer.", "x_* models are simulated stand-ins: the real mapping remains to be confirmed."],
  "sh.title": ["Historique des synchronisations", "Synchronization history"], "sh.subtitle": ["Chaque exécution du pipeline, ses rejets, ses contrôles qualité et l'instantané analytique associé.", "Every pipeline run, its rejections, quality checks and the analytical snapshot taken after it."],
  "sh.runs": ["Exécutions", "Runs"], "sh.trend": ["Instantanés analytiques", "Analytical snapshots"], "sh.trend.sub": ["Indicateurs après chaque chargement", "Indicators after each load"],
  "sh.kind": ["Type", "Kind"], "sh.by": ["Déclenchée par", "Triggered by"], "sh.duration": ["Durée (s)", "Duration (s)"], "sh.quality": ["Contrôles en échec", "Failed checks"], "sh.detail": ["Détail de l'exécution", "Run detail"],
  "sh.orders": ["Ordres", "Orders"], "sh.anoms": ["Anomalies", "Anomalies"], "sh.yield": ["Rendement %", "Yield %"],
  "rp.title": ["Rapport de direction", "Management report"], "rp.subtitle": ["Synthèse assemblée par le backend : indicateurs, rapprochement, matières, fournisseurs et anomalies, avec références.", "Backend-assembled summary: indicators, reconciliation, materials, suppliers and anomalies, with references."],
  "rp.print": ["Imprimer ou enregistrer en PDF", "Print or save as PDF"], "rp.csv": ["Exporter les anomalies (CSV)", "Export anomalies (CSV)"], "rp.kpis": ["Indicateurs clés", "Key indicators"],
  "rp.recon": ["Écarts de poids les plus élevés", "Highest weight gaps"], "rp.suppliers": ["Performance des fournisseurs", "Supplier performance"], "rp.generated": ["Établi pour le", "Prepared for"],
  "sup.supplier": ["Fournisseur", "Supplier"], "sup.receipts": ["Réceptions", "Receipts"], "sup.mean": ["Écart moyen %", "Mean variance %"], "sup.worst": ["Pire écart %", "Worst variance %"], "sup.over": ["Au-dessus du seuil", "Above threshold"], "sup.flag": ["Sous-livraison systématique", "Systematic shortfall"],
  "common.unit.days": ["jours", "days"],
  "login.title": ["Connexion", "Sign in"], "login.subtitle": ["Accédez à la plateforme avec votre clé d'accès. Votre rôle (lecteur, responsable ou administrateur) en découle.", "Access the platform with your access key. Your role (viewer, manager or admin) follows from it."],
  "login.submit": ["Se connecter", "Sign in"], "login.invalid": ["Clé invalide. Vérifiez-la puis réessayez.", "Invalid key. Check it and try again."],
  "login.help": ["La clé est conservée uniquement dans ce navigateur. Demandez-la à un administrateur.", "The key is kept in this browser only. Ask an administrator for it."],
  "login.demo": ["Aucune clé n'est configurée : la plateforme tourne en mode démonstration ouvert.", "No key is configured: the platform runs in open demo mode."],
  "login.enterDemo": ["Entrer dans la démonstration", "Enter the demo"], "login.logout": ["Se déconnecter", "Sign out"],
};
