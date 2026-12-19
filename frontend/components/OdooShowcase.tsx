"use client";
import Link from "next/link";
import { useState } from "react";
import { Area, AreaChart, Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { ArrowUpRight, BadgeCheck, Boxes, Bot, Brain, Calculator, Eye, Factory, FileBarChart, Package, ScanSearch, ShoppingCart, Truck, Wrench } from "lucide-react";
import { AX, C, ChartTip, GRID } from "./charts";
import { Reveal, WhenVisible, useInView } from "./motion";
import { BarList, Donut, Gauge } from "./viz";
import { useApi } from "@/lib/api";
import { useApp } from "@/lib/app";
import { num } from "@/lib/format";

export type VC = {
  money_visible: boolean;
  purchase: { orders: number; receipts: number; suppliers: number; mean_variance_pct: string | null; over_threshold: number; shortfall_suppliers: number; per_month: { month: string; orders: number }[] };
  mrp: { orders: { total: number; in_progress: number; completed: number; planned: number; delayed: number }; avg_production_days: number | null; efficiency_pct: number | null; on_time_pct: number | null; yield_pct: number | null; weekly: { week: string; started: number; completed: number }[] };
  inventory: { lots: number; items: { material: string; available: string; unit: string; availability_pct: string | null; utilization_pct: string | null }[] };
  quality: { checks: number; failed: number; rejection_pct: number | null; by_defect: { defect: string; rejected: number }[]; by_work_center: { code: string; name: string; rejection_rate_pct: string | null }[] };
  maintenance: { centers: { code: string; name: string; planned_min: number; actual_min: number; overrun_pct: number | null }[]; overrun_min: number; note: string };
  accounting: { purchase_amount: number | null; currency: string };
  delivery: { shipments: number; customers: number; serials: number };
  anomalies: { total: number; by_severity: Record<string, number> };
};
export const useValueChain = (scope: Record<string, string | number | undefined>) => useApi<VC>("/overview/value-chain", scope);
const n = (v: string | number | null | undefined) => (v === null || v === undefined ? null : Number(v));

type Mod = { key: string; icon: typeof Factory; name: string; models: string[]; adds: [string, string][]; link: string };
const MODS = (fr: boolean): Mod[] => [
  { key: "mrp", icon: Factory, name: "Manufacturing (MRP)", models: ["mrp.production", "mrp.workorder", "mrp.bom", "mrp.workcenter"], link: "/production",
    adds: fr ? [["Bilan de poids par ordre", "chaque gramme émis, incorporé, récupéré"], ["Retards détectés", "ordres en retard avec jours de dépassement"], ["Rendement réel vs BOM", "perte normale vs écart à investiguer"]] : [["Weight balance per order", "every gram issued, incorporated, recovered"], ["Delays detected", "late orders with days overdue"], ["Actual yield vs BOM", "normal loss vs gap to investigate"]] },
  { key: "inventory", icon: Boxes, name: "Inventory", models: ["stock.lot", "stock.move", "stock.picking"], link: "/traceability",
    adds: fr ? [["Traçabilité lot → expédition", "frise complète, avec l'écart de réception"], ["Stock disponible par titrage", "24K, 22K, 18K, 14K, argent 925"], ["Utilisation et chutes réutilisables", "ce qui revient au stock"]] : [["Lot → shipment traceability", "full timeline with receipt variance"], ["Available stock by purity", "24K, 22K, 18K, 14K, silver 925"], ["Utilization and reusable scrap", "what returns to stock"]] },
  { key: "purchase", icon: ShoppingCart, name: "Purchase", models: ["purchase.order", "stock.picking (receipts)", "res.partner"], link: "/reports",
    adds: fr ? [["Performance fournisseurs", "écart déclaré vs pesé à la réception"], ["Sous-livraison systématique", "repérée automatiquement"], ["Lots sans certificat", "contrôle documentaire"]] : [["Supplier performance", "declared vs weighed at receipt"], ["Systematic shortfall", "detected automatically"], ["Lots without certificate", "document control"]] },
  { key: "quality", icon: BadgeCheck, name: "Quality", models: ["quality.check"], link: "/production",
    adds: fr ? [["Rejet par défaut et par poste", "porosité, sertissage, finition…"], ["Échecs répétés", "règle d'anomalie dédiée"], ["Lien qualité ↔ poids", "un rejet est relié à son ordre et à ses lots"]] : [["Rejection by defect and station", "porosity, setting, finishing…"], ["Repeated failures", "dedicated anomaly rule"], ["Quality ↔ weight link", "a reject is tied to its order and lots"]] },
  { key: "maintenance", icon: Wrench, name: "Maintenance", models: ["mrp.workcenter", "maintenance.request (à brancher)"], link: "/production",
    adds: fr ? [["Dépassements de temps par poste", "signal précoce d'usure ou de dérive"], ["Charge des postes", "planifié vs réel"], ["Prêt pour la prédiction", "alimente Darwin plus tard"]] : [["Time overruns per station", "early signal of wear or drift"], ["Station load", "planned vs actual"], ["Ready for prediction", "will feed Darwin later"]] },
  { key: "accounting", icon: Calculator, name: "Accounting", models: ["account.move", "purchase.order (montants)"], link: "/settings",
    adds: fr ? [["Valeur d'achat de la matière", "réservée aux rôles manager et admin"], ["Valorisation protégée", "masquée au lecteur, jamais dans l'IA"], ["Rapprochement physique ↔ comptable", "prochaine étape avec les écritures réelles"]] : [["Material purchase value", "manager and admin roles only"], ["Protected valuation", "hidden from viewers, never in the AI"], ["Physical ↔ accounting reconciliation", "next step with real journal entries"]] },
];

function Live({ k, vc, lang }: { k: string; vc: VC; lang: "fr" | "en" }) {
  const fr = lang === "fr";
  if (k === "mrp") return (
    <div><div className="grid grid-cols-3 gap-2"><Gauge value={vc.mrp.efficiency_pct} label={fr ? "Efficacité" : "Efficiency"} format={(x) => `${num(x, lang, 0)} %`} size={104} /><Gauge value={vc.mrp.on_time_pct} label={fr ? "À l'heure" : "On time"} format={(x) => `${num(x, lang, 0)} %`} size={104} color="rgb(var(--ok))" /><Gauge value={vc.mrp.yield_pct} label={fr ? "Rendement" : "Yield"} format={(x) => `${num(x, lang, 1)} %`} size={104} color="#6aa7dc" /></div>
      <WhenVisible minH={120}><div className="mt-3 h-28"><ResponsiveContainer><AreaChart data={vc.mrp.weekly} margin={{ left: -26, right: 4, top: 4 }}><CartesianGrid {...GRID} /><XAxis dataKey="week" hide /><YAxis {...AX} allowDecimals={false} /><Tooltip content={<ChartTip />} /><Area dataKey="completed" name={fr ? "Terminés" : "Completed"} stroke={C.gold} fill={C.gold} fillOpacity={0.18} strokeWidth={2} /><Area dataKey="started" name={fr ? "Lancés" : "Started"} stroke="#6aa7dc" fill="#6aa7dc" fillOpacity={0.1} strokeWidth={1.5} /></AreaChart></ResponsiveContainer></div></WhenVisible></div>);
  if (k === "inventory") return <BarList items={vc.inventory.items.filter((i) => i.unit === "g").map((i) => ({ label: i.material, value: Number(i.availability_pct ?? 0), hint: `${num(i.available, lang, 0)} g` }))} fmt={(x) => `${num(x, lang, 0)} %`} />;
  if (k === "purchase") return <WhenVisible minH={170}><div className="h-44"><ResponsiveContainer><BarChart data={vc.purchase.per_month} margin={{ left: -22, right: 4, top: 8 }}><CartesianGrid {...GRID} /><XAxis dataKey="month" {...AX} /><YAxis {...AX} allowDecimals={false} /><Tooltip content={<ChartTip />} cursor={{ fill: "rgba(128,128,128,.10)" }} /><Bar dataKey="orders" name={fr ? "Commandes" : "Orders"} fill={C.gold} radius={[4, 4, 0, 0]} /></BarChart></ResponsiveContainer></div></WhenVisible>;
  if (k === "quality") return <Donut size={128} items={vc.quality.by_defect.slice(0, 5).map((d, i) => ({ label: d.defect.replaceAll("_", " "), value: d.rejected, color: ["#e8604f", "#e39446", "#c9a24b", "#6aa7dc", "#4fb88a"][i] }))} center={<span className="display text-[22px] text-paper">{vc.quality.rejection_pct === null ? "—" : `${num(vc.quality.rejection_pct, lang, 1)}%`}</span>} />;
  if (k === "maintenance") return <BarList color="#6aa7dc" items={vc.maintenance.centers.map((c) => ({ label: c.name, value: c.overrun_pct ?? 0 }))} fmt={(x) => `${x > 0 ? "+" : ""}${num(x, lang, 1)} %`} />;
  return (
    <div className="space-y-3"><p className="display text-[40px] leading-none text-gold-bright">{vc.accounting.purchase_amount === null ? "••••••" : `${num(vc.accounting.purchase_amount, lang, 0)} €`}</p>
      <p className="text-[12.5px] text-paper-mute">{vc.accounting.purchase_amount === null ? (fr ? "Valorisation masquée pour le rôle lecteur." : "Valuation hidden for the viewer role.") : (fr ? "Valeur cumulée des commandes d'achat (fictive)." : "Cumulative purchase order value (fictional).")}</p></div>);
}

/** Interactive "what Odoo records / what we add" explorer. */
export function OdooValue() {
  const { lang, scope } = useApp();
  const fr = lang === "fr";
  const { data: vc } = useValueChain(scope);
  const mods = MODS(fr);
  const [i, setI] = useState(0);
  const m = mods[i];
  return (
    <div className="grid gap-5 lg:grid-cols-[270px_minmax(0,1fr)]">
      <Reveal variant="left"><div className="panel p-2" role="tablist" aria-label="Odoo modules">
        {mods.map((x, k) => (
          <button key={x.key} role="tab" aria-selected={k === i} onClick={() => setI(k)} className={`group relative flex w-full items-center gap-3 rounded-md px-3 py-3 text-left transition-colors ${k === i ? "bg-gold-wash text-gold-bright" : "text-paper-dim hover:bg-ink-3"}`}>
            <span className={`grid h-9 w-9 place-items-center rounded-lg border transition-colors ${k === i ? "border-gold bg-gold/15" : "border-line"}`}><x.icon className="h-[18px] w-[18px]" aria-hidden /></span>
            <span className="text-[14px] font-medium">{x.name}</span>
            {k === i && <span className="absolute inset-y-2 right-0 w-0.5 rounded bg-gold" />}
          </button>))}
      </div></Reveal>
      <Reveal variant="right"><div key={m.key} className="panel animate-rise p-6">
        <div className="flex flex-wrap items-center justify-between gap-3"><div className="flex items-center gap-3"><span className="grid h-12 w-12 place-items-center rounded-xl border border-gold bg-gold/15 text-gold"><m.icon className="h-6 w-6" aria-hidden /></span><div><h3 className="display text-[26px] leading-none">{m.name}</h3><p className="mt-1 text-[12.5px] text-paper-mute">{fr ? "Module Odoo 18 → couche d'intelligence" : "Odoo 18 module → intelligence layer"}</p></div></div>
          <Link href={m.link} className="inline-flex items-center gap-1 text-[13px] text-gold hover:text-gold-bright">{fr ? "Ouvrir l'analyse" : "Open the analysis"}<ArrowUpRight className="h-4 w-4" aria-hidden /></Link></div>
        <div className="mt-6 grid gap-8 2xl:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)]">
          <div>
            <p className="text-[12px] font-semibold uppercase tracking-[.2em] text-paper-mute">{fr ? "Dans Odoo (lecture seule)" : "In Odoo (read-only)"}</p>
            <div className="mt-2 flex flex-wrap gap-1.5">{m.models.map((x) => <code key={x} className="rounded border border-line bg-ink px-2 py-0.5 text-[12px] text-paper-dim">{x}</code>)}</div>
            <p className="mt-6 text-[12px] font-semibold uppercase tracking-[.2em] text-gold">{fr ? "Ce que SOFABI Jawelry ajoute" : "What SOFABI Jawelry adds"}</p>
            <ul className="mt-2 space-y-3">{m.adds.map(([a, b], k) => <li key={a} className="pop flex gap-3" style={{ animationDelay: `${k * 90}ms` }}><span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-gold" /><p className="text-[14px]"><b>{a}</b> <span className="text-paper-dim">— {b}</span></p></li>)}</ul>
            {m.key === "maintenance" && vc && <p className="mt-4 text-[12px] text-paper-mute">{vc.maintenance.note}</p>}
          </div>
          <div className="rounded-lg border border-line-soft bg-ink/40 p-4"><p className="mb-3 text-[12px] font-semibold uppercase tracking-[.2em] text-paper-mute">{fr ? "Indicateur en direct" : "Live indicator"}</p>{vc ? <Live k={m.key} vc={vc} lang={lang} /> : <div className="h-40 animate-pulse rounded bg-ink-3" />}</div>
        </div>
      </div></Reveal>
    </div>
  );
}

/** Five-phase value chain, alternating left/right on scroll, each with its Odoo module and a live figure. */
export function ValueChain() {
  const { lang, scope } = useApp();
  const fr = lang === "fr";
  const { data: vc } = useValueChain(scope);
  const [ref, seen] = useInView<HTMLOListElement>("0px 0px -20% 0px");
  const L = (a: string, b: string) => (fr ? a : b);
  const phases = [
    { icon: Package, title: L("1. Approvisionnement", "1. Sourcing"), text: L("Achat de métaux précieux, pierres et composants auprès de fournisseurs, avec contrôle du poids reçu.", "Purchase of precious metals, stones and components, with weight control on receipt."), mod: "Purchase", metric: vc ? `${vc.purchase.orders} ${L("commandes", "orders")} · ${vc.purchase.over_threshold} ${L("écarts > seuil", "gaps over threshold")}` : "…", href: "/reports" },
    { icon: Factory, title: L("2. Fabrication", "2. Manufacturing"), text: L("Transformation des matières premières en bijoux : fonte, façonnage, sertissage et finition, ordre par ordre.", "Turning raw materials into jewelry: casting, shaping, setting and finishing, order by order."), mod: "Manufacturing (MRP)", metric: vc ? `${vc.mrp.orders.in_progress} ${L("en cours", "in progress")} · ${vc.mrp.orders.delayed} ${L("en retard", "late")}` : "…", href: "/production" },
    { icon: ScanSearch, title: L("3. Contrôle qualité", "3. Quality control"), text: L("Vérification des pièces, détection des défauts, rejets reliés à leur ordre et à leurs lots.", "Checking pieces, detecting defects, rejects tied to their order and lots."), mod: "Quality", metric: vc ? `${vc.quality.checks} ${L("contrôles", "checks")} · ${vc.quality.rejection_pct === null ? "—" : num(vc.quality.rejection_pct, lang, 1)} % ${L("rejet", "rejected")}` : "…", href: "/production" },
    { icon: Boxes, title: L("4. Stock et traçabilité", "4. Stock and traceability"), text: L("Suivi des matières, des lots et des chutes réutilisables, du fournisseur à la pièce finie.", "Tracking materials, lots and reusable scrap, from supplier to finished piece."), mod: "Inventory", metric: vc ? `${vc.inventory.lots} ${L("lots suivis", "tracked lots")}` : "…", href: "/traceability" },
    { icon: Truck, title: L("5. Distribution et export", "5. Distribution and export"), text: L("Commandes clients, expéditions et numéros de série livrés, avec la chaîne complète en preuve.", "Customer orders, shipments and delivered serial numbers, with the full chain as evidence."), mod: "Sales · Inventory", metric: vc ? `${vc.delivery.shipments} ${L("expéditions", "shipments")} · ${vc.delivery.serials} ${L("séries", "serials")}` : "…", href: "/traceability" },
  ];
  return (
    <ol ref={ref} className="relative space-y-5">
      <span aria-hidden className="absolute bottom-6 left-[34px] top-6 hidden w-px bg-line md:block"><span className="block w-px bg-gradient-to-b from-gold to-gold-deep" style={{ height: seen ? "100%" : 0, transition: "height 2.4s cubic-bezier(.2,.7,.2,1)" }} /></span>
      {phases.map((p, k) => (
        <Reveal key={p.title} as="li" variant={k % 2 ? "right" : "left"} delay={k * 60}>
          <Link href={p.href} className="panel group flex items-center gap-5 p-4 transition-colors hover:border-gold-deep">
            <span className="relative grid h-[68px] w-[68px] shrink-0 place-items-center overflow-hidden rounded-2xl border border-gold-deep bg-gradient-to-br from-gold/25 to-transparent text-gold" style={{ animation: `floaty ${4 + k * 0.4}s ease-in-out infinite` }}>
              <p.icon className="h-7 w-7" aria-hidden />
            </span>
            <span className="min-w-0 flex-1"><span className="flex flex-wrap items-center gap-2"><b className="text-[18px]">{p.title}</b><span className="rounded border border-gold-deep px-1.5 py-0.5 text-[11px] text-gold">Odoo · {p.mod}</span></span>
              <span className="mt-1 block text-[14px] text-paper-dim">{p.text}</span></span>
            <span className="hidden shrink-0 text-right md:block"><span className="num block text-[13px] font-semibold text-gold-bright">{p.metric}</span><span className="mt-1 inline-flex items-center gap-1 text-[12px] text-paper-mute transition-colors group-hover:text-gold">{fr ? "Analyser" : "Analyze"}<ArrowUpRight className="h-3.5 w-3.5" aria-hidden /></span></span>
          </Link>
        </Reveal>))}
    </ol>
  );
}

/** Artificial-intelligence band: Agents · ML · Computer Vision · Smart reporting, with honest status. */
export function AiBand() {
  const { lang } = useApp();
  const fr = lang === "fr";
  const cards = [
    { icon: Bot, t: fr ? "Agents IA" : "AI agents", d: fr ? "Un copilote LangGraph choisit parmi 8 outils en lecture seule et cite ses preuves." : "A LangGraph copilot picks among 8 read-only tools and cites its evidence.", s: fr ? "Actif" : "Live", ok: true, href: "/copilot" },
    { icon: Brain, t: "Machine Learning", d: fr ? "Isolation Forest repère les ordres atypiques, à côté de 12 règles métier lisibles." : "Isolation Forest flags atypical orders, next to 12 readable business rules.", s: fr ? "Actif" : "Live", ok: true, href: "/anomalies" },
    { icon: Eye, t: "Computer Vision", d: fr ? "Inspection de surface sur photo (rayures, piqûres, taches), proposée comme contrôle quality.check." : "Surface inspection from a photo (scratches, pits, stains), proposed as a quality.check. Serial reading: to come.", s: fr ? "Actif" : "Live", ok: true, href: "/vision" },
    { icon: FileBarChart, t: fr ? "Reporting intelligent" : "Smart reporting", d: fr ? "Rapport de direction assemblé par le backend, exportable en CSV et en PDF." : "Management report assembled by the backend, exportable as CSV and PDF.", s: fr ? "Actif" : "Live", ok: true, href: "/reports" },
  ];
  return (
    <div className="grid gap-5 sm:grid-cols-2 xl:grid-cols-4">
      {cards.map((c) => (
        <Reveal key={c.t} variant="zoom"><Link href={c.href} className="panel group block h-full p-5 transition-colors hover:border-gold">
          <div className="flex items-center justify-between"><span className="grid h-11 w-11 place-items-center rounded-xl border border-gold-deep bg-gold/10 text-gold transition-transform duration-500 group-hover:rotate-[8deg] group-hover:scale-110"><c.icon className="h-5 w-5" aria-hidden /></span>
            <span className={`rounded-full border px-2 py-0.5 text-[11px] font-semibold ${c.ok ? "border-ok/50 text-ok" : "border-sev-high/60 text-sev-high"}`}>{c.s}</span></div>
          <h3 className="mt-4 text-[17px] font-semibold">{c.t}</h3><p className="mt-1.5 text-[13.5px] text-paper-dim">{c.d}</p>
        </Link></Reveal>))}
    </div>
  );
}
