"use client";
import Link from "next/link";
import { CSSProperties, ReactNode, useCallback, useEffect, useRef, useState } from "react";
import { ArrowRight, Bot, Boxes, BadgeCheck, Brain, Calculator, Camera, ChevronLeft, ChevronRight, Database, Eye, Factory, FileBarChart, FileSearch, GitMerge, Keyboard, Layers, LayoutDashboard, LineChart, Lock, Maximize2, Package, Pause, Play, Presentation, Scale, ScanSearch, ShoppingCart, SlidersHorizontal, Sun, Truck, Wrench, ShieldAlert, Sparkles, Target, X } from "lucide-react";
import { Logo } from "@/components/Logo";
import { CountUp } from "@/components/motion";
import { useApi } from "@/lib/api";
import { useApp } from "@/lib/app";
import { int, num } from "@/lib/format";
import { KpiResp } from "@/lib/types";

type L = { fr: string; en: string };
const tx = (l: L, lang: "fr" | "en") => l[lang];

/* ---------- background shapes that glide between slides (the "morph" of the reference decks) ---------- */
const SHAPES = [
  { kind: "ring", size: 46, border: 2 }, { kind: "disc", size: 30, border: 0 }, { kind: "bar", size: 70, border: 0 }, { kind: "ring", size: 18, border: 1.5 }, { kind: "ring", size: 26, border: 1 },
] as const;
function pose(i: number, k: number) {
  const r = (n: number) => Math.sin((i + 1) * (k + 2.3) * n);
  return { x: 50 + r(1.9) * 55, y: 50 + r(2.7) * 48, rot: r(3.1) * 160, s: 0.8 + Math.abs(r(1.3)) * 0.9 };
}
function Backdrop({ index }: { index: number }) {
  return (
    <div className="absolute inset-0 overflow-hidden bg-[#070b14]" aria-hidden>
      <div className="absolute inset-0" style={{ background: "radial-gradient(60% 70% at 78% 20%, rgba(201,162,75,.16), transparent 70%), radial-gradient(50% 60% at 10% 90%, rgba(40,70,130,.35), transparent 70%)" }} />
      {SHAPES.map((sh, k) => {
        const p = pose(index, k);
        const st: CSSProperties = { left: `${p.x}%`, top: `${p.y}%`, width: `${sh.size}cqw`, height: sh.kind === "bar" ? "5cqw" : `${sh.size}cqw`, transform: `translate(-50%,-50%) rotate(${p.rot}deg) scale(${p.s})`, transition: "all 1.4s cubic-bezier(.2,.7,.2,1)" };
        const cls = sh.kind === "disc" ? "rounded-full bg-gradient-to-br from-gold/25 to-transparent blur-[2px]" : sh.kind === "ring" ? "rounded-full border-gold/30" : sh.kind === "bar" ? "bg-gradient-to-r from-transparent via-gold/20 to-transparent" : "border-paper/10";
        return <div key={k} className={`absolute ${cls}`} style={{ ...st, borderWidth: sh.border }} />;
      })}
      <div className="absolute inset-0 opacity-[.07]" style={{ backgroundImage: "linear-gradient(rgba(255,255,255,.6) 1px, transparent 1px), linear-gradient(90deg, rgba(255,255,255,.6) 1px, transparent 1px)", backgroundSize: "4cqw 4cqw" }} />
    </div>
  );
}

/* ---------- slide building blocks (sizes in cqw so the stage scales like a real deck) ---------- */
const d = (n: number) => ({ animationDelay: `${n}ms` }) as CSSProperties;
function Title({ kicker, children }: { kicker: string; children: ReactNode }) {
  return (<div><p className="pop font-semibold uppercase text-gold" style={{ fontSize: "1.21cqw", letterSpacing: ".34em" }}>{kicker}</p>
    <h2 className="pop mt-[1.2cqw] font-extrabold uppercase leading-[1.02] text-paper" style={{ fontSize: "4.6cqw", ...d(80) }}>{children}</h2></div>);
}
const Gold = ({ children }: { children: ReactNode }) => <span className="text-gold-bright">{children}</span>;
function Card({ icon: Icon, title, text, i }: { icon: typeof Scale; title: string; text: string; i: number }) {
  return (
    <div className="pop border border-line/80 bg-ink-2/70 backdrop-blur-sm" style={{ padding: "1.8cqw", ...d(250 + i * 130) }}>
      <Icon className="text-gold" style={{ width: "2.6cqw", height: "2.6cqw" }} aria-hidden />
      <h3 className="mt-[1.1cqw] font-bold text-paper" style={{ fontSize: "1.78cqw" }}>{title}</h3>
      <p className="mt-[.5cqw] text-paper-dim" style={{ fontSize: "1.32cqw", lineHeight: 1.5 }}>{text}</p>
    </div>
  );
}

type Ctx = { lang: "fr" | "en"; kpis: KpiResp | null };
type Slide = { id: string; render: (c: Ctx) => ReactNode };

const S: Slide[] = [
  { id: "cover", render: ({ lang }) => (
    <div className="flex h-full flex-col justify-center" style={{ padding: "0 7cqw" }}>
      <div className="pop flex items-center gap-[1.2cqw]"><Logo size={64} /><span className="leading-none"><span className="block font-extrabold uppercase" style={{ fontSize: "2.4cqw", letterSpacing: ".2em" }}>SOFABI</span><span className="block uppercase text-gold" style={{ fontSize: "1.26cqw", letterSpacing: ".5em", marginTop: ".4cqw" }}>Jawelry</span></span></div>
      <h1 className="pop mt-[3cqw] max-w-[62cqw] font-extrabold uppercase leading-[.98]" style={{ fontSize: "6.6cqw", ...d(120) }}>{lang === "fr" ? <>Chaque gramme <Gold>tracé</Gold>, chaque écart <Gold>expliqué</Gold></> : <>Every gram <Gold>traced</Gold>, every gap <Gold>explained</Gold></>}</h1>
    </div>) },
  { id: "context", render: ({ lang }) => {
    const fr = lang === "fr";
    const sats = [["Aristote", fr ? "pilotage des opérations" : "operations management", -90], ["Ptolémée", fr ? "BI et reporting" : "BI & reporting", 30], ["Darwin", fr ? "analyse prédictive" : "predictive analytics", 150]] as const;
    return (
      <div className="grid h-full grid-cols-[1fr_40cqw] items-center" style={{ padding: "0 7cqw", gap: "3cqw" }}>
        <div style={{ display: "grid", gap: "2.4cqw" }}>
          <Title kicker={fr ? "Contexte" : "Context"}>{fr ? <>Un écosystème <Gold>déjà riche</Gold></> : <>An ecosystem <Gold>already rich</Gold></>}</Title>
          <p className="pop max-w-[34cqw] text-paper-dim" style={{ fontSize: "1.67cqw", lineHeight: 1.55, ...d(300) }}>{fr ? "Odoo 18 enregistre l'activité. Aristote la pilote, Ptolémée la restitue, Darwin la prédit." : "Odoo 18 records the activity. Aristote steers it, Ptolémée reports it, Darwin predicts it."}</p>
          <p className="pop max-w-[34cqw] text-paper-dim" style={{ fontSize: "1.67cqw", lineHeight: 1.55, ...d(500) }}>{fr ? <>Notre rôle : <Gold>compléter</Gold> cet écosystème, jamais le remplacer.</> : <>Our role: <Gold>complement</Gold> this ecosystem, never replace it.</>}</p>
        </div>
        <div className="pop relative" style={{ width: "38cqw", height: "38cqw", ...d(200) }}>
          <svg viewBox="0 0 200 200" className="absolute inset-0 h-full w-full" aria-hidden>
            <circle cx="100" cy="100" r="95" fill="none" stroke="#e6c776" strokeOpacity=".55" strokeWidth="1.2" strokeDasharray="3 6" style={{ animation: "flow 3s linear infinite" }} />
            <circle cx="100" cy="100" r="68" fill="none" stroke="#c9a24b" strokeOpacity=".3" strokeWidth="1" />
          </svg>
          <div className="absolute left-1/2 top-1/2 grid -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full bg-gradient-to-br from-gold-bright to-gold text-ink" style={{ width: "10cqw", height: "10cqw", boxShadow: "0 0 4cqw rgba(201,162,75,.35)" }}><span className="text-center font-extrabold leading-tight" style={{ fontSize: "1.95cqw" }}>Odoo<br />18</span></div>
          {sats.map(([n, t, a], i) => { const r = (a * Math.PI) / 180; return (
            <div key={n} className="pop absolute flex flex-col items-center text-center" style={{ left: `${50 + Math.cos(r) * 34}%`, top: `${50 + Math.sin(r) * 34}%`, transform: "translate(-50%,-50%)", ...d(600 + i * 200) }}>
              <span className="grid place-items-center rounded-full border border-gold bg-ink" style={{ width: "6cqw", height: "6cqw" }}>{(() => { const Ic = [LayoutDashboard, FileBarChart, Sparkles][i]; return <Ic className="text-gold" style={{ width: "2.6cqw", height: "2.6cqw" }} aria-hidden />; })()}</span>
              <p className="mt-[.5cqw] font-bold" style={{ fontSize: "1.55cqw" }}>{n}</p><p className="text-paper-dim" style={{ fontSize: "1.09cqw", maxWidth: "11cqw" }}>{t}</p>
            </div>); })}
          <p className="pop absolute inset-x-0 -bottom-[1.4cqw] text-center uppercase text-gold" style={{ fontSize: "1.03cqw", letterSpacing: ".3em", ...d(1300) }}>{fr ? "Notre couche vient autour" : "Our layer wraps around"}</p>
        </div>
      </div>); } },
  { id: "problem", render: ({ lang }) => {
    const fr = lang === "fr";
    const rows = [[Scale, fr ? "Écarts de poids sans explication" : "Unexplained weight gaps", fr ? "Poids sorti, incorporé, récupéré : personne ne rapproche tout, ordre par ordre." : "Weight issued, incorporated, recovered: nobody reconciles it order by order."], [GitMerge, fr ? "Traçabilité éclatée" : "Fragmented traceability", fr ? "Du lot fournisseur à l'expédition, la chaîne est dispersée entre plusieurs écrans." : "From supplier lot to shipment, the chain is scattered across screens."], [ShieldAlert, fr ? "Anomalies découvertes trop tard" : "Anomalies found too late", fr ? "Une sous-livraison ou un retard se voit en fin de mois, pas au moment où il survient." : "A short delivery or a delay shows at month-end, not when it happens."], [FileSearch, fr ? "Des chiffres sans preuve" : "Numbers without evidence", fr ? "Un indicateur sans formule ni source n'est pas défendable lors d'un audit." : "An indicator without formula or source can't be defended in an audit."]] as const;
    return (
      <div className="flex h-full flex-col justify-center" style={{ padding: "0 7cqw", gap: "3.2cqw" }}>
        <Title kicker={fr ? "Problématique" : "Problem"}>{fr ? <>L'or est précieux, <Gold>les écarts aussi</Gold></> : <>Gold is precious, <Gold>so are the gaps</Gold></>}</Title>
        <div className="grid grid-cols-2" style={{ columnGap: "5cqw", rowGap: "2.6cqw" }}>
          {rows.map(([Icon, t, x], i) => (
            <div key={t} className="pop flex border-t border-gold/40" style={{ gap: "1.6cqw", paddingTop: "1.4cqw", ...d(250 + i * 140) }}>
              <span className="display text-gold/60" style={{ fontSize: "4.6cqw", lineHeight: .85 }}>{String(i + 1).padStart(2, "0")}</span>
              <div><h3 className="flex items-center gap-[.6cqw] font-bold text-paper" style={{ fontSize: "1.78cqw" }}><Icon className="text-gold" style={{ width: "1.6cqw", height: "1.6cqw" }} aria-hidden />{t}</h3><p className="mt-[.5cqw] text-paper-dim" style={{ fontSize: "1.32cqw", lineHeight: 1.5 }}>{x}</p></div>
            </div>))}
        </div>
      </div>); } },
  { id: "solution", render: ({ lang }) => {
    const nodes = [["Odoo 18", lang === "fr" ? "source" : "source", Database], [lang === "fr" ? "Intégration" : "Integration", lang === "fr" ? "extraction, contrôle, normalisation" : "extract, validate, normalize", GitMerge], [lang === "fr" ? "Base analytique" : "Analytical DB", "PostgreSQL", Layers], [lang === "fr" ? "Analyse + IA" : "Analytics + AI", lang === "fr" ? "KPI, anomalies, assistant" : "KPIs, anomalies, assistant", Bot], [lang === "fr" ? "Tableau de bord" : "Dashboard", lang === "fr" ? "preuves à l'écran" : "evidence on screen", LayoutDashboard]] as const;
    return (
      <div className="flex h-full flex-col justify-center" style={{ padding: "0 5cqw", gap: "4cqw" }}>
        <div style={{ padding: "0 2cqw" }}><Title kicker={lang === "fr" ? "Solution proposée" : "Proposed solution"}>{lang === "fr" ? <>Un seul sens, <Gold>aucune couche sautée</Gold></> : <>One direction, <Gold>no layer skipped</Gold></>}</Title></div>
        <div className="relative grid grid-cols-5" style={{ gap: "1.2cqw" }}>
          <div className="absolute left-[8%] right-[8%] top-[2.1cqw] h-px bg-gradient-to-r from-gold/0 via-gold to-gold/0" aria-hidden />
          {nodes.map(([t1, t2, Icon], i) => (
            <div key={t1} className="pop relative flex flex-col items-center text-center" style={d(300 + i * 180)}>
              <span className="grid place-items-center rounded-full border border-gold bg-ink" style={{ width: "4.2cqw", height: "4.2cqw" }}><Icon className="text-gold" style={{ width: "2cqw", height: "2cqw" }} aria-hidden /></span>
              <p className="mt-[1.2cqw] font-bold" style={{ fontSize: "1.67cqw" }}>{t1}</p><p className="mt-[.3cqw] text-paper-dim" style={{ fontSize: "1.21cqw" }}>{t2}</p>
            </div>))}
        </div>
      </div>); } },
  { id: "chain", render: ({ lang }) => {
    const fr = lang === "fr"; const ph = [[Package, fr ? "Approvisionnement" : "Sourcing", "Purchase"], [Factory, fr ? "Fabrication" : "Manufacturing", "MRP"], [ScanSearch, fr ? "Contrôle qualité" : "Quality control", "Quality"], [Boxes, fr ? "Stock et traçabilité" : "Stock & traceability", "Inventory"], [Truck, fr ? "Distribution et export" : "Distribution & export", "Sales"]] as const;
    return (
      <div className="flex h-full flex-col justify-center" style={{ padding: "0 7cqw", gap: "3.4cqw" }}>
        <Title kicker={fr ? "Chaîne de valeur" : "Value chain"}>{fr ? <>De l'achat à <Gold>l'expédition</Gold></> : <>From purchase to <Gold>shipment</Gold></>}</Title>
        <div className="relative grid grid-cols-5" style={{ gap: "1.4cqw" }}>
          <svg className="absolute left-[10%] top-[3.2cqw] w-[80%] overflow-visible" height="4" aria-hidden><line x1="0" y1="2" x2="100%" y2="2" stroke="#e6c776" strokeWidth="1.4" strokeDasharray="4 6" style={{ animation: "flow 2.4s linear infinite" }} /></svg>
          {ph.map(([Icon, a, b], i) => (<div key={a} className="pop flex flex-col items-center text-center" style={d(250 + i * 160)}><span className="relative grid place-items-center rounded-full bg-ink ring-1 ring-gold" style={{ width: "6.4cqw", height: "6.4cqw" }}><Icon className="text-gold" style={{ width: "2.6cqw", height: "2.6cqw" }} aria-hidden /><span className="num absolute -right-[.3cqw] -top-[.3cqw] grid place-items-center rounded-full bg-gold font-bold text-ink" style={{ width: "2cqw", height: "2cqw", fontSize: "1.21cqw" }}>{i + 1}</span></span><p className="mt-[1.2cqw] font-bold" style={{ fontSize: "1.61cqw" }}>{a}</p><p className="mt-[.4cqw] text-gold" style={{ fontSize: "1.09cqw", letterSpacing: ".12em" }}>ODOO · {b.toUpperCase()}</p></div>))}
        </div>
        <p className="pop text-paper-dim" style={{ fontSize: "1.49cqw", ...d(1200) }}>{fr ? "Chaque phase est reliée à son module Odoo et affiche un chiffre en direct dans la vue d'ensemble." : "Each phase is tied to its Odoo module and shows a live figure on the overview."}</p>
      </div>); } },
  { id: "objectives", render: ({ lang }) => (
    <div className="grid h-full grid-cols-[1fr_32cqw] items-center" style={{ padding: "0 7cqw", gap: "4cqw" }}>
      <div style={{ display: "grid", gap: "2.4cqw" }}>
        <Title kicker={lang === "fr" ? "Objectifs" : "Objectives"}>{lang === "fr" ? <>Ce que la plateforme <Gold>doit prouver</Gold></> : <>What the platform <Gold>must prove</Gold></>}</Title>
        {([[lang === "fr" ? "Tracer" : "Trace", lang === "fr" ? "du lot fournisseur à la pièce expédiée" : "from supplier lot to shipped piece"], [lang === "fr" ? "Rapprocher" : "Reconcile", lang === "fr" ? "les poids en g et en ct, sans tout appeler perte" : "weights in g and ct, without calling everything a loss"], [lang === "fr" ? "Détecter" : "Detect", lang === "fr" ? "des anomalies expliquées, avec un contrôle recommandé" : "explained anomalies with a recommended check"], [lang === "fr" ? "Répondre" : "Answer", lang === "fr" ? "en langage naturel" : "in natural language"]] as const).map(([a, b], i) => (
          <div key={a} className="pop flex items-baseline" style={{ gap: "1.4cqw", ...d(300 + i * 140) }}><ArrowRight className="text-gold" style={{ width: "1.6cqw", height: "1.6cqw", transform: "translateY(.2cqw)" }} aria-hidden /><p style={{ fontSize: "1.72cqw" }}><b className="text-paper">{a}</b> <span className="text-paper-dim">{b}</span></p></div>))}
      </div>
      <svg viewBox="0 0 200 200" className="pop w-full" aria-hidden style={d(200)}>
        {[90, 66, 42, 18].map((r, i) => <circle key={r} cx="100" cy="100" r={r} fill="none" stroke="#c9a24b" strokeOpacity={0.25 + i * 0.18} strokeWidth="1.4" style={{ transformOrigin: "100px 100px", animation: `pop .9s ${i * 120}ms both` }} />)}
        <circle cx="100" cy="100" r="7" fill="#e6c776" />
        <path d="M100 100 168 38" stroke="#e6c776" strokeWidth="2" strokeLinecap="round" style={{ strokeDasharray: 120, strokeDashoffset: 120, animation: "dash 1.2s .8s forwards" }} />
        <path d="m160 36 10 0-2 10" fill="none" stroke="#e6c776" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{ opacity: 0, animation: "pop .4s 1.8s forwards" }} />
      </svg>
    </div>) },
  { id: "modules", render: ({ lang }) => {
    const fr = lang === "fr";
    const items = [[Layers, fr ? "Traçabilité" : "Traceability", fr ? "Une frise du lot jusqu'à l'expédition, avec l'écart de réception." : "A timeline from lot to shipment, with the receipt variance."], [Scale, fr ? "Rapprochement" : "Reconciliation", fr ? "Bilan de poids par ordre, classé : normal, mesure, incohérence, inexpliqué." : "Weight balance per order, classified: normal, measurement, inconsistency, unexplained."], [ShieldAlert, "Anomalies", fr ? "Douze règles lisibles et un modèle statistique informatif." : "Twelve readable rules and an informative statistical model."], [Bot, fr ? "Copilote IA" : "AI copilot", fr ? "Il répond, cite ses preuves, et refuse d'inventer un chiffre." : "It answers, cites its evidence, and refuses to invent a number."], [LineChart, fr ? "Prévisions" : "Forecasts", fr ? "Revenus, ventes par collection et besoins en matières sur 12 mois." : "Revenue, sales per collection and material needs over 12 months."]] as const;
    return (
      <div className="flex h-full flex-col justify-center" style={{ padding: "0 7cqw", gap: "2.4cqw" }}>
        <Title kicker={fr ? "Ce que l'on voit" : "What you see"}>{fr ? <>Cinq vues, <Gold>un fil rouge</Gold></> : <>Five views, <Gold>one thread</Gold></>}</Title>
        <div className="relative" style={{ display: "grid", gap: "1.3cqw" }}>
          {items.map(([Icon, t, x], i) => (
            <div key={t} className="pop flex items-center" style={{ marginLeft: `${i * 6}cqw`, gap: "1.6cqw", ...d(250 + i * 140) }}>
              <span className="grid shrink-0 place-items-center rounded-full bg-gold/15 ring-1 ring-gold/60" style={{ width: "4.4cqw", height: "4.4cqw" }}><Icon className="text-gold" style={{ width: "2cqw", height: "2cqw" }} aria-hidden /></span>
              <p style={{ fontSize: "1.49cqw", lineHeight: 1.4 }}><b className="text-paper" style={{ fontSize: "1.78cqw" }}>{t}</b> <span className="text-paper-dim">— {x}</span></p>
            </div>))}
        </div>
      </div>); } },
  { id: "odoo", render: ({ lang }) => {
    const fr = lang === "fr";
    const m = [[Factory, "Manufacturing (MRP)", fr ? "bilan de poids, retards, rendement réel" : "weight balance, delays, actual yield"], [Boxes, "Inventory", fr ? "traçabilité lot → expédition, stock par titrage" : "lot → shipment traceability, stock by purity"], [ShoppingCart, "Purchase", fr ? "écart déclaré / pesé, sous-livraison" : "declared / weighed gap, shortfall"], [BadgeCheck, "Quality", fr ? "rejets par défaut, échecs répétés" : "rejects by defect, repeated failures"], [Wrench, "Maintenance", fr ? "dépassements de temps par poste" : "time overruns per station"], [Calculator, "Accounting", fr ? "valeur d'achat protégée par rôle" : "purchase value protected by role"]] as const;
    const Row = ({ it, side, i }: { it: (typeof m)[number]; side: "l" | "r"; i: number }) => {
      const [Icon, a, b] = it;
      const text = <div className={side === "l" ? "text-right" : "text-left"} style={{ flex: "0 1 22cqw" }}><p className="font-bold text-paper" style={{ fontSize: "1.67cqw" }}>{a}</p><p className="text-paper-dim" style={{ fontSize: "1.21cqw" }}>{b}</p></div>;
      const ic = <span className="grid shrink-0 place-items-center rounded-full bg-ink ring-1 ring-gold" style={{ width: "4cqw", height: "4cqw" }}><Icon className="text-gold" style={{ width: "1.9cqw", height: "1.9cqw" }} aria-hidden /></span>;
      const line = <span className="h-px flex-1 bg-gradient-to-r from-gold/70 to-gold/10" style={side === "l" ? undefined : { transform: "scaleX(-1)" }} aria-hidden />;
      return <div className="pop flex items-center" style={{ gap: "1.1cqw", ...d(350 + i * 130) }}>{side === "l" ? <>{text}{ic}{line}</> : <>{line}{ic}{text}</>}</div>;
    };
    return (
      <div className="flex h-full flex-col justify-center" style={{ padding: "0 6cqw", gap: "2.6cqw" }}>
        <div style={{ padding: "0 1cqw" }}><Title kicker="Odoo 18">{fr ? <>Odoo enregistre. Nous <Gold>expliquons</Gold></> : <>Odoo records. We <Gold>explain</Gold></>}</Title></div>
        <div className="grid items-center" style={{ gridTemplateColumns: "1fr 14cqw 1fr", rowGap: "2.2cqw" }}>
          <div style={{ display: "grid", gap: "2.2cqw" }}>{[0, 1, 2].map((i) => <Row key={i} it={m[i]} side="l" i={i} />)}</div>
          <div className="pop mx-auto grid place-items-center rounded-full bg-gradient-to-br from-gold-bright to-gold text-ink" style={{ width: "11cqw", height: "11cqw", boxShadow: "0 0 4cqw rgba(201,162,75,.3)", ...d(200) }}><span className="text-center font-extrabold leading-tight" style={{ fontSize: "1.84cqw" }}>Odoo 18<br /><span className="font-semibold" style={{ fontSize: "1.03cqw", letterSpacing: ".18em" }}>{fr ? "LECTURE SEULE" : "READ-ONLY"}</span></span></div>
          <div style={{ display: "grid", gap: "2.2cqw" }}>{[3, 4, 5].map((i) => <Row key={i} it={m[i]} side="r" i={i} />)}</div>
        </div>
        <p className="pop text-center text-paper-dim" style={{ fontSize: "1.44cqw", ...d(1200) }}>{fr ? <>Sans jamais écrire dans Odoo : <Gold>lecture seule</Gold>, base analytique séparée.</> : <>Without ever writing to Odoo: <Gold>read-only</Gold>, separate analytical database.</>}</p>
      </div>); } },
  { id: "ai4", render: ({ lang }) => {
    const fr = lang === "fr";
    const cols = [[Bot, fr ? "Agents IA" : "AI agents", fr ? "Copilote LangGraph, 8 outils, preuves citées." : "LangGraph copilot, 8 tools, evidence cited."], [Brain, fr ? "Apprentissage" : "Machine learning", fr ? "Isolation Forest et 12 règles lisibles pour repérer l'atypique." : "Isolation Forest and 12 readable rules to spot the atypical."], [LineChart, fr ? "Prévision" : "Forecasting", fr ? "Prévision à 12 mois : revenus, collections et besoins en matières." : "12-month forecast: revenue, collections and material needs."], [Eye, "Vision", fr ? "Inspection de surface sur photo, proposée comme quality.check. À calibrer." : "Surface inspection from a photo, proposed as quality.check. To calibrate."], [FileBarChart, "Reporting", fr ? "Rapport de direction, CSV et PDF." : "Management report, CSV and PDF."]] as const;
    return (
      <div className="flex h-full flex-col justify-center" style={{ padding: "0 7cqw", gap: "3.4cqw" }}>
        <Title kicker={fr ? "Intelligence artificielle" : "Artificial intelligence"}>{fr ? <>Cinq briques, <Gold>toutes actives</Gold></> : <>Five bricks, <Gold>all live</Gold></>}</Title>
        <div className="grid grid-cols-5">
          {cols.map(([Icon, t, x], i) => (
            <div key={t} className="pop border-l border-gold/30" style={{ padding: "0 1.4cqw", ...d(250 + i * 130) }}>
              <span className="relative inline-grid place-items-center rounded-full bg-gold/15 ring-1 ring-gold/60" style={{ width: "4.6cqw", height: "4.6cqw" }}><Icon className="text-gold" style={{ width: "2.2cqw", height: "2.2cqw" }} aria-hidden /><span className="absolute -right-[.1cqw] -top-[.1cqw] rounded-full bg-ok" style={{ width: ".9cqw", height: ".9cqw", animation: "floaty 2.4s ease-in-out infinite" }} /></span>
              <h3 className="mt-[1.2cqw] font-bold text-paper" style={{ fontSize: "1.67cqw" }}>{t}</h3>
              <p className="mt-[.5cqw] text-paper-dim" style={{ fontSize: "1.21cqw", lineHeight: 1.5 }}>{x}</p>
            </div>))}
        </div>
      </div>); } },
  { id: "numbers", render: ({ lang, kpis }) => {
    const fr = lang === "fr"; const k = kpis?.by_code;
    const v = (c: string) => (k && k[c] ? Number(k[c].value) : null);
    const anomalies = kpis ? Object.values(kpis.anomaly_counts).reduce((a, b) => a + b, 0) : null;
    const items: [string, ReactNode, string, string][] = [
      [fr ? "ordres de fabrication" : "manufacturing orders", <CountUp key="a" value={kpis ? kpis.orders.total : null} format={(n) => int(Math.round(n), lang)} />, "count(manufacturing_order)", "Odoo · mrp.production"],
      [fr ? "rendement moyen" : "average yield", <CountUp key="b" value={v("average_yield_pct")} format={(n) => `${num(n, lang, 1)} %`} />, "Σ incorporé / Σ engagé × 100", fr ? "Odoo · mouvements + pesées" : "Odoo · moves + weighings"],
      [fr ? "inexpliqué, en grammes" : "unexplained, in grams", <CountUp key="c" value={v("unexplained_g")} format={(n) => `${num(n, lang, 2)} g`} />, fr ? "engagé − incorporé − récupéré − rebut, hors perte normale" : "committed − incorporated − recovered − scrap, net of normal loss", fr ? "Moteur de rapprochement" : "Reconciliation engine"],
      [fr ? "rejet qualité" : "quality rejection", <CountUp key="d" value={v("quality_rejection_rate_pct")} format={(n) => `${num(n, lang, 1)} %`} />, "Σ rejeté / Σ inspecté × 100".replace("rejeté", fr ? "rejeté" : "rejected").replace("inspecté", fr ? "inspecté" : "inspected"), "Odoo · quality.check"],
      [fr ? "livrés à l'heure" : "on-time delivery", <CountUp key="e" value={v("on_time_rate_pct")} format={(n) => `${num(n, lang, 1)} %`} />, fr ? "ordres finis ≤ date prévue + 1 j / ordres finis" : "orders done ≤ planned end + 1 d / orders done", "Odoo · mrp.production"],
      [fr ? "anomalies détectées" : "anomalies detected", <CountUp key="f" value={anomalies} format={(n) => int(Math.round(n), lang)} />, fr ? "12 règles + Isolation Forest (informatif)" : "12 rules + Isolation Forest (informative)", fr ? "Table anomaly" : "anomaly table"],
    ];
    return (
      <div className="flex h-full flex-col justify-center" style={{ padding: "0 7cqw", gap: "3cqw" }}>
        <Title kicker={fr ? "En chiffres" : "In numbers"}>{fr ? <>Des chiffres <Gold>calculés, pas écrits</Gold></> : <>Figures <Gold>computed, not typed</Gold></>}</Title>
        <div className="grid grid-cols-3" style={{ gap: "2.6cqw 2.4cqw" }}>
          {items.map(([label, val, formula, src], i) => (
            <div key={i} className="pop border-l-2 border-gold" style={{ paddingLeft: "1.4cqw", ...d(250 + i * 120) }}>
              <p className="display font-medium text-gold-bright" style={{ fontSize: "4cqw", lineHeight: 1 }}>{val}</p>
              <p className="mt-[.6cqw] font-semibold text-paper" style={{ fontSize: "1.44cqw" }}>{label}</p>
              <p className="num mt-[.5cqw] text-paper-dim" style={{ fontSize: "1.09cqw", lineHeight: 1.4 }}>= {formula}</p>
              <p className="mt-[.2cqw] uppercase text-gold/80" style={{ fontSize: "0.92cqw", letterSpacing: ".16em" }}>{fr ? "Source" : "Source"} : {src}</p>
            </div>))}
        </div>
      </div>); } },
  { id: "security", render: ({ lang }) => {
    const fr = lang === "fr";
    const layers = [[fr ? "Accès par rôle" : "Role-based access", fr ? "Lecteur, responsable, administrateur. Coûts et montants masqués au lecteur." : "Viewer, manager, admin. Costs and amounts hidden from viewers.", Lock], [fr ? "Journal d'audit" : "Audit log", fr ? "Synchronisations, questions à l'IA, rapports, prévisions : tout est tracé." : "Syncs, AI questions, reports, forecasts: everything is logged.", FileSearch], [fr ? "Honnêteté sur les limites" : "Honest about limits", fr ? "Un écart n'est jamais une fraude : c'est un point à investiguer." : "A gap is never fraud: it is a point to investigate.", ShieldAlert]] as const;
    return (
      <div className="grid h-full grid-cols-[34cqw_1fr] items-center" style={{ padding: "0 7cqw", gap: "5cqw" }}>
        <svg viewBox="0 0 200 200" className="pop w-full" aria-hidden style={d(150)}>
          {[92, 70, 48, 26].map((r, i) => <circle key={r} cx="100" cy="100" r={r} fill={i === 3 ? "#e6c776" : "none"} fillOpacity=".9" stroke="#c9a24b" strokeOpacity={0.3 + i * 0.2} strokeWidth="1.6" style={{ transformOrigin: "100px 100px", animation: `pop .9s ${i * 140}ms both` }} />)}
          {[92, 70, 48, 26].map((r, i) => <text key={r} x="100" y={100 - r + (i === 3 ? 17 : 12)} textAnchor="middle" fontSize="9" fontWeight="700" fill={i === 3 ? "#070b14" : "#e6c776"}>{i + 1}</text>)}
        </svg>
        <div style={{ display: "grid", gap: "1.8cqw" }}>
          <Title kicker={fr ? "Confiance" : "Trust"}>{fr ? <>Protégé <Gold>dès la conception</Gold></> : <>Protected <Gold>by design</Gold></>}</Title>
          {layers.map(([t, x, Icon], i) => (
            <div key={t} className="pop flex items-start" style={{ gap: "1.3cqw", ...d(300 + i * 150) }}>
              <span className="num grid shrink-0 place-items-center rounded-full bg-gold font-bold text-ink" style={{ width: "2.6cqw", height: "2.6cqw", fontSize: "1.38cqw" }}>{i + 1}</span>
              <p style={{ fontSize: "1.44cqw", lineHeight: 1.45 }}><b className="inline-flex items-center gap-[.5cqw] text-paper"><Icon className="text-gold" style={{ width: "1.3cqw", height: "1.3cqw" }} aria-hidden />{t}</b> <span className="text-paper-dim">— {x}</span></p>
            </div>))}
        </div>
      </div>); } },
  { id: "next", render: ({ lang }) => {
    const fr = lang === "fr";
    const ideas = [
      [fr ? "Passeport numérique" : "Digital passport", fr ? "Un QR sur chaque bijou ouvre sa traçabilité : origine de l'or, certificats, qualité." : "A QR on each jewel opens its traceability: gold origin, certificates, quality.", fr ? "Prix premium, preuve d'origine" : "Premium price, proof of origin"],
      [fr ? "Couverture du cours de l'or" : "Gold-price hedging", fr ? "Croiser les besoins en métal avec le cours pour savoir quand acheter." : "Cross metal needs with the gold price to know when to buy.", fr ? "Marge protégée" : "Protected margin"],
      [fr ? "Jumeau numérique" : "Digital twin", fr ? "Simuler « et si on ajoutait un sertisseur ? » avant de décider." : "Simulate “what if we add a setter?” before deciding.", fr ? "Capacité sans risque" : "Capacity without risk"],
      [fr ? "Vision à la balance" : "Vision at the scale", fr ? "Photographier la pièce à la pesée : poids, défaut et numéro de série." : "Photograph the piece at weighing: weight, defect and serial number.", fr ? "Zéro saisie" : "Zero keying"],
      [fr ? "Or recyclé certifié" : "Certified recycled gold", fr ? "Prouver la part de métal récupéré par collection : un indicateur ESG." : "Prove the recovered-metal share per collection: an ESG indicator.", fr ? "Différenciation durable" : "Lasting differentiation"],
    ] as const;
    const pts = [[3, 30], [22, 23], [41, 16], [60, 9], [79, 2]];
    return (
      <div className="flex h-full flex-col justify-center" style={{ padding: "0 7cqw", gap: "2.2cqw" }}>
        <Title kicker={fr ? "Au-delà de la démo" : "Beyond the demo"}>{fr ? <>Cinq pistes à <Gold>fort potentiel</Gold></> : <>Five <Gold>high-potential</Gold> tracks</>}</Title>
        <div className="relative" style={{ height: "34cqw" }}>
          <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="absolute inset-0 h-full w-full" aria-hidden>
            <defs><linearGradient id="rise" x1="0" x2="1"><stop offset="0" stopColor="#c9a24b" stopOpacity=".15" /><stop offset="1" stopColor="#e6c776" /></linearGradient></defs>
            <path d={`M ${pts.map(([x, y]) => `${x + 1.5} ${y + 4}`).join(" L ")}`} fill="none" stroke="url(#rise)" strokeWidth=".7" strokeLinecap="round" vectorEffect="non-scaling-stroke" style={{ strokeDasharray: 3000, strokeDashoffset: 3000, animation: "dash 2.4s .3s forwards" }} />
          </svg>
          {ideas.map(([t, x, p], i) => (
            <div key={t} className="pop absolute" style={{ left: `${pts[i][0]}%`, top: `${pts[i][1]}%`, width: "15.2cqw", ...d(500 + i * 220) }}>
              <span className="num grid place-items-center rounded-full bg-gold font-bold text-ink" style={{ width: "3cqw", height: "3cqw", fontSize: "1.4cqw", marginBottom: ".6cqw" }}>{i + 1}</span>
              <h3 className="font-bold text-paper" style={{ fontSize: "1.7cqw", lineHeight: 1.2 }}>{t}</h3>
              <p className="mt-[.3cqw] text-paper-dim" style={{ fontSize: "1.35cqw", lineHeight: 1.4 }}>{x}</p>
              <p className="mt-[.4cqw] font-semibold text-gold-bright" style={{ fontSize: "1.3cqw", lineHeight: 1.3 }}>{p}</p>
            </div>))}
        </div>
      </div>); } },
  { id: "thanks", render: ({ lang }) => (
    <div className="flex h-full flex-col items-center justify-center text-center" style={{ padding: "0 7cqw" }}>
      <Logo size={72} />
      <h2 className="pop mt-[2.4cqw] font-extrabold uppercase" style={{ fontSize: "6cqw", lineHeight: 1 }}>{lang === "fr" ? <>Place à la <Gold>démo</Gold></> : <>Time for the <Gold>demo</Gold></>}</h2>
      <Link href="/" className="btn btn-gold pop mt-[3cqw]" style={{ fontSize: "1.49cqw", padding: ".9cqw 2.2cqw", ...d(300) }}>{lang === "fr" ? "Ouvrir le tableau de bord" : "Open the dashboard"}<ArrowRight style={{ width: "1.4cqw", height: "1.4cqw" }} aria-hidden /></Link>
    </div>) },
];

export default function PresentationPage() {
  const { lang, setLang } = useApp();
  const { data } = useApi<KpiResp>("/kpis");
  const [i, setI] = useState(0);
  const [auto, setAuto] = useState(false);
  const wrap = useRef<HTMLDivElement>(null);
  const go = useCallback((n: number) => setI((c) => Math.max(0, Math.min(S.length - 1, typeof n === "number" ? n : c))), []);
  const next = useCallback(() => setI((c) => Math.min(S.length - 1, c + 1)), []);
  const prev = useCallback(() => setI((c) => Math.max(0, c - 1)), []);
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if (["ArrowRight", "PageDown", " ", "Enter"].includes(e.key)) { if ((e.target as HTMLElement | null)?.closest?.("a,button")) return; e.preventDefault(); next(); }
      else if (["ArrowLeft", "PageUp", "Backspace"].includes(e.key)) { e.preventDefault(); prev(); }
      else if (e.key === "Home") go(0); else if (e.key === "End") go(S.length - 1);
      else if (e.key.toLowerCase() === "f") { if (document.fullscreenElement) void document.exitFullscreen(); else void wrap.current?.requestFullscreen?.(); }
      else if (e.key.toLowerCase() === "p") setAuto((a) => !a);
    };
    window.addEventListener("keydown", k); return () => window.removeEventListener("keydown", k);
  }, [next, prev, go]);
  useEffect(() => { if (!auto) return; const id = setInterval(() => setI((c) => (c >= S.length - 1 ? (setAuto(false), c) : c + 1)), 9000); return () => clearInterval(id); }, [auto]);
  const touch = useRef(0);
  const slide = S[i];
  return (
    <div ref={wrap} className="dark-zone fixed inset-0 grid place-items-center bg-black" onTouchStart={(e) => (touch.current = e.touches[0].clientX)} onTouchEnd={(e) => { const dx = e.changedTouches[0].clientX - touch.current; if (Math.abs(dx) > 50) (dx < 0 ? next : prev)(); }}>
      <div className="relative overflow-hidden text-paper" style={{ width: "min(100vw, 177.78vh)", height: "min(56.25vw, 100vh)", containerType: "size" }}>
        <Backdrop index={i} />
        <div key={slide.id} className="absolute inset-0" role="group" aria-roledescription="slide" aria-label={`${i + 1} / ${S.length}`}>{slide.render({ lang, kpis: data })}</div>
        <button aria-label="Previous" onClick={prev} className="absolute inset-y-0 left-0 w-[12%] cursor-w-resize opacity-0" tabIndex={-1} />
        <button aria-label="Next" onClick={next} className="absolute inset-y-0 right-0 w-[12%] cursor-e-resize opacity-0" tabIndex={-1} />
        {/* chrome */}
        <div data-chrome className="absolute inset-x-0 top-0 flex items-center justify-between" style={{ padding: "1.6cqw 2.4cqw" }}>
          <Link href="/" className="flex items-center gap-2 text-paper-dim hover:text-gold-bright" style={{ fontSize: "1.15cqw" }}><X style={{ width: "1.3cqw", height: "1.3cqw" }} aria-hidden />{lang === "fr" ? "Quitter" : "Exit"}</Link>
          <div className="flex items-center" style={{ gap: ".8cqw" }}>
            <button onClick={() => setAuto((a) => !a)} className="grid place-items-center rounded-full border border-line/80 bg-ink/60 text-paper-dim hover:text-gold-bright" style={{ width: "2.4cqw", height: "2.4cqw" }} aria-label={auto ? "Pause" : "Play"} title="P">{auto ? <Pause style={{ width: "1.1cqw", height: "1.1cqw" }} /> : <Play style={{ width: "1.1cqw", height: "1.1cqw" }} />}</button>
            <button onClick={() => (document.fullscreenElement ? void document.exitFullscreen() : void wrap.current?.requestFullscreen?.())} className="grid place-items-center rounded-full border border-line/80 bg-ink/60 text-paper-dim hover:text-gold-bright" style={{ width: "2.4cqw", height: "2.4cqw" }} aria-label="Fullscreen" title="F"><Maximize2 style={{ width: "1.1cqw", height: "1.1cqw" }} /></button>
            <div className="flex overflow-hidden rounded border border-line/80 font-semibold" style={{ fontSize: "1.09cqw" }} role="group" aria-label="Language">
              {(["fr", "en"] as const).map((l) => <button key={l} onClick={() => setLang(l)} aria-pressed={lang === l} className={lang === l ? "bg-gold text-ink" : "bg-ink/60 text-paper-dim"} style={{ padding: ".4cqw .9cqw" }}>{l.toUpperCase()}</button>)}
            </div>
          </div>
        </div>
        <div data-chrome className="absolute inset-x-0 bottom-0 flex items-center justify-between" style={{ padding: "1.4cqw 2.4cqw" }}>
          <div className="flex items-center" style={{ gap: ".6cqw" }} role="tablist" aria-label="Slides">
            {S.map((s, n) => <button key={s.id} role="tab" aria-selected={n === i} aria-label={`${n + 1}`} onClick={() => go(n)} className="rounded-full transition-all duration-500" style={{ height: ".5cqw", width: n === i ? "2.6cqw" : ".5cqw", background: n === i ? "#e6c776" : "#3a4a68" }} />)}
          </div>
          <div className="flex items-center text-paper-mute" style={{ gap: "1cqw", fontSize: "1.15cqw" }}>
            <span className="num">{String(i + 1).padStart(2, "0")} / {String(S.length).padStart(2, "0")}</span>
            <button onClick={prev} disabled={i === 0} aria-label="Previous slide" className="grid place-items-center rounded-full border border-line/80 bg-ink/60 hover:text-gold-bright disabled:opacity-30" style={{ width: "2.4cqw", height: "2.4cqw" }}><ChevronLeft style={{ width: "1.3cqw", height: "1.3cqw" }} /></button>
            <button onClick={next} disabled={i === S.length - 1} aria-label="Next slide" className="grid place-items-center rounded-full border border-line/80 bg-ink/60 hover:text-gold-bright disabled:opacity-30" style={{ width: "2.4cqw", height: "2.4cqw" }}><ChevronRight style={{ width: "1.3cqw", height: "1.3cqw" }} /></button>
          </div>
        </div>
        <div className="absolute inset-x-0 bottom-0 h-[3px] bg-line/40"><div className="h-full bg-gold transition-[width] duration-700" style={{ width: `${((i + 1) / S.length) * 100}%` }} /></div>
      </div>
    </div>
  );
}
