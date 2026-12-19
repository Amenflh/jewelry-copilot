"use client";
import Link from "next/link";
import { useMemo, useState } from "react";
import { ArrowRight, Bot, Brain, Camera, Eye, FileBarChart, FileText, ScanLine, Sparkles, Wrench } from "lucide-react";
import { AiBand } from "@/components/OdooShowcase";
import { Statement } from "@/components/Statement";
import { Panel, PageHead } from "@/components/ui";
import { CountUp, Reveal } from "@/components/motion";
import { Gauge } from "@/components/viz";
import { useApi } from "@/lib/api";
import { useApp } from "@/lib/app";
import { num } from "@/lib/format";

type Status = { ollama: { available: boolean; model: string }; tools: { name: string; description: string }[] };
type Rec = { items: { order: string; material: string; gap_g: string; normal_loss_explained_g: string; unexplained_g: string | null; classification: string }[] };
type Rep = { kpis: { code: string; value: string | null }[]; anomalies: unknown[]; weight_reconciliation: { aggregate_yield_pct: string | null } };

export default function Intelligence() {
  const { lang, scope } = useApp();
  const fr = lang === "fr";
  const L = (a: string, b: string) => (fr ? a : b);
  const { data: st } = useApi<Status>("/copilot/status");
  const { data: rec } = useApi<Rec>("/reconciliation/summary", scope);
  const { data: rep } = useApi<Rep>("/reports/summary", scope);
  const [tol, setTol] = useState(0.5);       // grams of unexplained gap tolerated
  const [allow, setAllow] = useState(1);     // multiplier on the BOM's normal-loss allowance
  const sim = useMemo(() => {
    const rows = (rec?.items ?? []).map((i) => ({ order: i.order, material: i.material, over: Number(i.gap_g) - Number(i.normal_loss_explained_g) * allow }));
    return { flagged: rows.filter((r) => r.over > tol).sort((a, b) => b.over - a.over), total: rows.length };
  }, [rec, tol, allow]);
  const k = (c: string) => { const v = rep?.kpis.find((x) => x.code === c)?.value; return v == null ? null : Number(v); };
  const steps = ["classify", "select", "run", "validate", "generate"];
  return (
    <>
      <PageHead title={L("Intelligence artificielle", "Artificial intelligence")} subtitle={L("Agents IA · ML · Computer Vision · Reporting intelligent — ce qui tourne aujourd'hui.", "AI agents · ML · Computer Vision · Smart reporting — what runs today.")} />
      <AiBand />

      <Statement eyebrow={L("Agents IA", "AI agents")} sub={L("Le modèle ne calcule rien : il choisit un outil, le backend calcule, la réponse cite ses preuves.", "The model computes nothing: it picks a tool, the backend computes, the answer cites its evidence.")}>{L("Un agent qui montre son travail", "An agent that shows its work")}</Statement>
      <div className="grid gap-5 xl:grid-cols-[1fr_1.2fr]">
        <Panel title={L("Parcours d'une question", "Journey of a question")} variant="left">
          <ol className="flex flex-wrap items-center gap-y-3">{steps.map((s, i) => <li key={s} className="flex items-center"><span className="rounded-lg border border-gold-deep bg-gold-wash px-3 py-2 text-[13px] font-medium text-gold-bright">{s}</span>{i < steps.length - 1 && <svg width="34" height="10" aria-hidden><line x1="0" y1="5" x2="34" y2="5" stroke="rgb(var(--gold))" strokeWidth="2" strokeDasharray="5 5" style={{ animation: "flow 1s linear infinite" }} /></svg>}</li>)}</ol>
          <p className="mt-5 text-[13.5px] text-paper-dim">{L("Sans modèle local, une réponse déterministe prend le relais. Avec Ollama, un commentaire qualitatif est ajouté puis refusé s'il contient un chiffre absent des preuves.", "Without a local model a deterministic answer takes over. With Ollama a qualitative comment is added, then rejected if it contains a figure missing from the evidence.")}</p>
          <p className="mt-3 text-[13px]"><span className={`mr-2 inline-block h-2 w-2 rounded-full ${st?.ollama.available ? "bg-ok" : "bg-sev-high"}`} />{st?.ollama.available ? `Ollama · ${st.ollama.model}` : L("Ollama non détecté — mode déterministe", "Ollama not detected — deterministic mode")}</p>
          <Link href="/copilot" className="btn btn-gold mt-5"><Bot className="h-4 w-4" aria-hidden />{L("Ouvrir le copilote", "Open the copilot")}<ArrowRight className="h-4 w-4" aria-hidden /></Link>
        </Panel>
        <Panel title={`${st?.tools.length ?? 8} ${L("outils en lecture seule", "read-only tools")}`} variant="right">
          <div className="grid gap-2 sm:grid-cols-2">{(st?.tools ?? []).map((tl, i) => <div key={tl.name} className="pop rounded-lg border border-line-soft bg-ink/40 px-3 py-2" style={{ animationDelay: `${i * 60}ms` }}><code className="text-[12.5px] text-gold-bright">{tl.name}</code><p className="mt-0.5 line-clamp-2 text-[12px] text-paper-mute">{tl.description}</p></div>)}</div>
        </Panel>
      </div>

      <Statement align="right" eyebrow="Machine Learning" sub={L("Un modèle statistique et douze règles lisibles : le ML propose, la règle explique. Essayez de durcir ou d'assouplir les seuils.", "A statistical model and twelve readable rules: ML proposes, rules explain. Try tightening or loosening the thresholds.")}>{L("Et si on changeait les seuils ?", "What if we changed the thresholds?")}</Statement>
      <div className="grid gap-5 xl:grid-cols-[1fr_1fr]">
        <Panel title={L("Simulateur de seuils (aucune donnée modifiée)", "Threshold simulator (no data modified)")} variant="left">
          <label className="block text-[13px] text-paper-dim">{L("Tolérance d'écart inexpliqué", "Unexplained-gap tolerance")}: <b className="num text-paper">{num(tol, lang, 2)} g</b>
            <input type="range" min={0} max={3} step={0.05} value={tol} onChange={(e) => setTol(Number(e.target.value))} className="mt-2 w-full accent-[rgb(var(--gold))]" /></label>
          <label className="mt-5 block text-[13px] text-paper-dim">{L("Perte normale admise (× la nomenclature)", "Allowed normal loss (× BOM)")}: <b className="num text-paper">× {num(allow, lang, 2)}</b>
            <input type="range" min={0.5} max={2} step={0.05} value={allow} onChange={(e) => setAllow(Number(e.target.value))} className="mt-2 w-full accent-[rgb(var(--gold))]" /></label>
          <div className="mt-6 flex items-center gap-6"><Gauge value={sim.total ? (sim.flagged.length / sim.total) * 100 : 0} label={L("ordres signalés", "orders flagged")} format={(x) => `${num(x, lang, 0)} %`} size={118} color="#e39446" />
            <p className="text-[14px] text-paper-dim"><b className="display text-[34px] text-gold-bright"><CountUp value={sim.flagged.length} format={(x) => String(Math.round(x))} /></b> / {sim.total}<br />{L("ordres dépasseraient ces seuils.", "orders would exceed these thresholds.")}</p></div>
        </Panel>
        <Panel title={L("Ordres qui sortiraient du lot", "Orders that would stand out")} variant="right" pad={false}>
          <ul className="max-h-[300px] divide-y divide-line-soft overflow-y-auto">{sim.flagged.length === 0 ? <li className="p-4 text-[13px] text-paper-mute">{L("Aucun ordre ne dépasse ces seuils.", "No order exceeds these thresholds.")}</li> : sim.flagged.map((r) => <li key={r.order} className="flex items-center justify-between px-4 py-2.5 text-[13px]"><Link href={`/production?order=${r.order}`} className="num text-gold hover:text-gold-bright">{r.order}</Link><span className="text-paper-mute">{r.material}</span><b className="num text-sev-high">+{num(r.over, lang, 2)} g</b></li>)}</ul>
        </Panel>
      </div>

      <Statement eyebrow="Computer Vision" sub={L("Actif — inspection de surface par analyse d'image classique, proposée comme contrôle qualité. Essayez-la sur un échantillon ou votre photo.", "Live — surface inspection by classical image analysis, proposed as a quality check. Try it on a sample or your own photo.")}><span id="vision">{L("Voir ce que la balance ne dit pas", "See what the scale can't say")}</span></Statement>
      <Panel variant="zoom">
        <div className="grid items-center gap-6 md:grid-cols-4">
          {[[Camera, L("Photo de la pièce", "Piece photo"), L("au poste de contrôle", "at the control station")], [ScanLine, L("Analyse d'image", "Image analysis"), L("rayures, piqûres, taches", "scratches, pits, stains")], [Wrench, "quality.check", L("écrit par l'intégration, jamais par l'IA", "written by the integration, never by the AI")], [Eye, L("Analyse existante", "Existing analysis"), L("lien rejet ↔ poids ↔ lot", "reject ↔ weight ↔ lot link")]].map(([Icon, a, b], i) => { const I = Icon as typeof Camera; return (
            <div key={String(a)} className="relative text-center"><span className="mx-auto grid h-14 w-14 place-items-center rounded-2xl border border-gold-deep bg-gold-wash text-gold" style={{ animation: `floaty ${3.5 + i * 0.5}s ease-in-out infinite` }}><I className="h-6 w-6" aria-hidden /></span><p className="mt-3 text-[14px] font-semibold">{a as string}</p><p className="text-[12.5px] text-paper-mute">{b as string}</p>{i < 3 && <ArrowRight className="absolute -right-3 top-4 hidden h-5 w-5 text-gold md:block" aria-hidden />}</div>); })}
        </div>
        <p className="mt-6 rounded-lg border border-sev-high/40 bg-sev-high/10 px-4 py-2.5 text-[13px] text-paper-dim">{L("Statut honnête : fonctionnel sur échantillons synthétiques, seuils à calibrer sur de vraies photos ; pas de lecture de numéro de série pour l'instant.", "Honest status: functional on synthetic samples, thresholds to calibrate on real photos; no serial-number reading yet.")}</p>
        <Link href="/vision" className="btn btn-gold mt-4"><Eye className="h-4 w-4" aria-hidden />{L("Ouvrir l'inspection visuelle", "Open visual inspection")}<ArrowRight className="h-4 w-4" aria-hidden /></Link>
      </Panel>

      <Statement eyebrow={L("Reporting intelligent", "Smart reporting")} sub={L("Le résumé ci-dessous est composé à partir des chiffres du backend, sans modèle de langage.", "The summary below is composed from the backend's figures, without a language model.")}>{L("Un rapport qui s'écrit seul", "A report that writes itself")}</Statement>
      <Panel variant="up">
        <p className="display max-w-3xl text-[22px] leading-snug">
          {rep ? (fr
            ? <>Sur la période, <b className="text-gold-bright">{num(k("orders_total"), lang, 0)} ordres</b> ont été suivis pour un rendement de <b className="text-gold-bright">{num(k("average_yield_pct"), lang, 1)} %</b>. <b className="text-sev-critical">{num(k("unexplained_g"), lang, 2)} g</b> restent inexpliqués sur {num(k("discrepancy_orders"), lang, 0)} ordres, et {rep.anomalies.length} anomalies attendent une investigation.</>
            : <>Over the period, <b className="text-gold-bright">{num(k("orders_total"), lang, 0)} orders</b> were tracked at a <b className="text-gold-bright">{num(k("average_yield_pct"), lang, 1)} %</b> yield. <b className="text-sev-critical">{num(k("unexplained_g"), lang, 2)} g</b> remain unexplained across {num(k("discrepancy_orders"), lang, 0)} orders, and {rep.anomalies.length} anomalies await investigation.</>) : "…"}
        </p>
        <div className="mt-5 flex flex-wrap gap-3"><Link href="/reports" className="btn btn-gold"><FileBarChart className="h-4 w-4" aria-hidden />{L("Ouvrir le rapport complet", "Open the full report")}</Link><Link href="/reports" className="btn"><FileText className="h-4 w-4" aria-hidden />CSV · PDF</Link></div>
      </Panel>
      <Reveal><p className="mt-8 flex items-center gap-2 text-[12.5px] text-paper-mute"><Sparkles className="h-4 w-4 text-gold" aria-hidden /><Brain className="h-4 w-4 text-gold" aria-hidden />{L("Toute l'IA est en lecture seule : elle n'écrit ni dans Odoo, ni dans la base analytique.", "All AI is read-only: it writes neither to Odoo nor to the analytical database.")}</p></Reveal>
    </>
  );
}
