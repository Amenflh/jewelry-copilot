"use client";
import Link from "next/link";
import { useState } from "react";
import { Bar, CartesianGrid, ComposedChart, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { ArrowUpRight, Calculator } from "lucide-react";
import { FilterBar } from "@/components/FilterBar";
import { Kpi, KpiDrawer } from "@/components/KpiDrawer";
import { AX, C, ChartTip, GRID } from "@/components/charts";
import { Chip, Empty, ErrorBox, Loading, PageHead, Panel, SeverityBadge } from "@/components/ui";
import { useApi } from "@/lib/api";
import { useApp } from "@/lib/app";
import { date, int, num } from "@/lib/format";
import { KpiResp } from "@/lib/types";
import { Table } from "@/components/ui";
import { HeroBackdrop } from "@/components/HeroBackdrop";
import { CountUp, GrowBar, Reveal, WhenVisible } from "@/components/motion";
import { ArrowRight, BadgeCheck, ChevronsDown, Factory, Scale, ShieldAlert, Sparkles } from "lucide-react";
import { useRouter } from "next/navigation";
import { Statement } from "@/components/Statement";
import { Tile } from "@/components/viz";
import { AiBand, OdooValue, ValueChain } from "@/components/OdooShowcase";

type Mats = { items: { material: string; name: string; category: string; committed_g: string; utilization_pct: string | null; available_stock: string; availability_pct: string | null; unit: string }[] };

function show(k: Kpi | undefined, lang: string): string {
  if (!k || k.value === null) return "—";
  if (k.unit === "days") return `${num(k.value, lang, 1)} ${lang === "fr" ? "j" : "d"}`;
  if (k.unit === "g") return `${num(k.value, lang, 1)} g`;
  if (k.unit === "%") return `${num(k.value, lang, 1)} %`;
  return int(k.value, lang);
}

export default function Overview() {
  const { t, lang, scope } = useApp();
  const { data, error, loading } = useApi<KpiResp>("/kpis", scope);
  const mats = useApi<Mats>("/materials/statistics", scope);
  const [open, setOpen] = useState<Kpi | null>(null);
  const [chapter, setChapter] = useState(0);
  const [q, setQ] = useState("");
  const router = useRouter();
  if (error) return <ErrorBox error={error} />;
  const k = data?.by_code;
  const sec = ["material_consumption_g", "fine_metal_committed_g", "recovery_rate_pct", "production_efficiency_pct", "on_time_rate_pct", "avg_production_days"];
  const weeks = (data?.trends ?? []).map((w) => ({ ...w, label: date(w.week_start, lang, true), committed: Number(w.committed_g), unexplained: Number(w.unexplained_g), rate: w.rejection_rate_pct ? Number(w.rejection_rate_pct) : null }));

  return (
    <>
      <section className="dark-zone relative -mx-4 -mt-[136px] mb-10 flex min-h-[100svh] flex-col justify-end overflow-hidden border-b border-line lg:-mx-8">
        <HeroBackdrop onChapter={setChapter} />
        <div className="absolute inset-0 bg-gradient-to-r from-ink via-ink/70 to-ink/10" aria-hidden />
        <div className="absolute inset-0 bg-gradient-to-b from-ink/70 via-transparent to-ink" aria-hidden />
        <div className="relative px-4 pb-10 pt-40 lg:px-8" style={{ transform: "translate3d(0, calc(var(--sy, 0) * -0.12px), 0)" }}>
          <h1 className="pop text-[14px] font-semibold uppercase tracking-[.3em] text-gold">{t("ov.title")}</h1>
          <p className="display pop mt-4 max-w-4xl text-[46px] font-medium leading-[1.05] sm:text-[72px]" style={{ animationDelay: ".1s" }}><span className="shine">{t("hero.tag")}</span></p>
          <p className="pop mt-5 max-w-xl text-[16px] text-paper-dim" style={{ animationDelay: ".25s" }}>{t("hero.lead")}</p>
          <form className="pop mt-8 max-w-2xl" style={{ animationDelay: ".4s" }} onSubmit={(e) => { e.preventDefault(); const v = q.trim(); if (v) router.push(`/copilot?q=${encodeURIComponent(v)}`); }}>
            <div className="flex items-center gap-2 rounded-full border border-gold-deep/70 bg-ink/50 p-1.5 pl-5 backdrop-blur-md transition-colors focus-within:border-gold">
              <Sparkles className="h-4 w-4 shrink-0 text-gold" aria-hidden />
              <input value={q} onChange={(e) => setQ(e.target.value)} className="min-w-0 flex-1 bg-transparent py-2 text-[15px] text-paper outline-none placeholder:text-paper-mute" placeholder={t("ov.ask")} aria-label={t("ov.ask")} maxLength={300} />
              <button className="btn btn-gold rounded-full px-5 py-2">{t("ov.ask.go")}<ArrowRight className="h-4 w-4" aria-hidden /></button>
            </div>
            <div className="mt-3 flex flex-wrap items-center gap-2 text-[12.5px]">
              {(lang === "fr" ? ["Quels ordres ont les plus grands écarts ?", "Trace le lot AU24-0318", "Quels fournisseurs livrent moins que déclaré ?"] : ["Which orders have the largest gaps?", "Trace lot AU24-0318", "Which suppliers deliver less than declared?"]).map((x) => (
                <button key={x} type="button" onClick={() => router.push(`/copilot?q=${encodeURIComponent(x)}`)} className="rounded-full border border-line bg-ink/40 px-3 py-1 text-paper-dim transition-colors hover:border-gold hover:text-gold-bright">{x}</button>))}
              <span className="ml-1 text-paper-mute">{t("ov.ask.hint")}</span>
            </div>
          </form>
          <div className="mt-10 flex flex-wrap items-end justify-between gap-6 border-t border-line/70 pt-5">
            <ol className="flex gap-6" aria-label="Chapters">
              {[t("hero.c1"), t("hero.c2"), t("hero.c3")].map((c, i) => (
                <li key={c} className={`text-[13px] transition-colors duration-700 ${chapter === i ? "text-gold-bright" : "text-paper-mute"}`}>
                  <span className="mb-2 block h-px w-full bg-line"><span className="block h-px bg-gold" style={{ width: chapter === i ? "100%" : "0%", transition: chapter === i ? "width 7.5s linear" : "none" }} /></span>{c}
                </li>
              ))}
            </ol>
            <span className="text-gold" style={{ animation: "cue 2.2s ease-in-out infinite" }} aria-label={t("hero.scroll")}><ChevronsDown className="h-6 w-6" aria-hidden /></span>
          </div>
        </div>
      </section>
      <FilterBar />
      {loading && !data ? <Loading rows={5} /> : data && k && (
        <div className="space-y-6">
          {/* Ledger strip: the four numbers a production manager reads first */}
          <section className="panel grid divide-y divide-line sm:grid-cols-2 sm:divide-y-0 lg:grid-cols-4 lg:divide-x">
            <div className="p-5">
              <p className="text-[13px] text-paper-dim">{t("kpi.orders_total")}</p>
              <p className="display mt-1 text-[44px] leading-none text-paper num"><CountUp value={data.orders.total} format={(n) => int(Math.round(n), lang)} /></p>
              <ul className="mt-4 space-y-1 text-[13px]">
                <li className="flex justify-between"><span className="text-paper-mute">{t("kpi.orders_in_progress")}</span><b className="num text-gold-bright">{data.orders.in_progress}</b></li>
                <li className="flex justify-between"><span className="text-paper-mute">{t("kpi.orders_completed")}</span><b className="num">{data.orders.completed}</b></li>
                <li className="flex justify-between"><span className="text-paper-mute">{t("kpi.orders_delayed")}</span><b className={`num ${data.orders.delayed ? "text-sev-high" : ""}`}>{data.orders.delayed}</b></li>
              </ul>
            </div>
            {(["average_yield_pct", "unexplained_g", "quality_rejection_rate_pct"] as const).map((c) => (
              <button key={c} onClick={() => setOpen(k[c])} className="group p-5 text-left transition-colors hover:bg-ink-3">
                <p className="flex items-center justify-between text-[13px] text-paper-dim">{t(`kpi.${c}`)}<Calculator className="h-3.5 w-3.5 text-paper-mute opacity-0 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100" aria-hidden /></p>
                <p className={`display mt-1 text-[44px] leading-none num ${c === "unexplained_g" && Number(k[c].value) > 0 ? "text-sev-critical" : "text-gold-bright"}`}><CountUp value={k[c].value === null ? null : Number(k[c].value)} format={(n) => show({ ...k[c], value: String(n) } as Kpi, lang)} /></p>
                <p className="mt-4 text-[12.5px] text-paper-mute">{c === "unexplained_g" ? `${int(k.discrepancy_orders.value, lang)} ${t("kpi.discrepancy_orders").toLowerCase()}` : c === "average_yield_pct" ? t("kpi.show") : `${int(k[c].inputs.rejected as number, lang)} / ${int(k[c].inputs.inspected as number, lang)}`}</p>
              </button>
            ))}
          </section>

          <div className="grid gap-5 sm:grid-cols-2 xl:grid-cols-4" aria-label={t("ov.pulse")}>
            <Tile label={t("ov.completed")} value={weeks.reduce((s, w) => s + w.completed, 0)} format={(x) => int(Math.round(x), lang)} spark={weeks.map((w) => w.completed)} caption={t("ov.pulse")} icon={<Factory className="h-4 w-4" />} />
            <Tile label={t("ov.committed")} value={weeks.reduce((s, w) => s + w.committed, 0)} format={(x) => `${num(x, lang, 0)} g`} spark={weeks.map((w) => w.committed)} tone="steel" icon={<Scale className="h-4 w-4" />} />
            <Tile label={t("ov.unexplained")} value={weeks.reduce((s, w) => s + w.unexplained, 0)} format={(x) => `${num(x, lang, 2)} g`} spark={weeks.map((w) => w.unexplained)} tone="crit" icon={<ShieldAlert className="h-4 w-4" />} />
            <Tile label={t("ov.quality")} value={weeks.length ? weeks.filter((w) => w.rate !== null).slice(-1)[0]?.rate ?? null : null} format={(x) => `${num(x, lang, 1)} %`} spark={weeks.map((w) => w.rate ?? 0)} tone="ok" icon={<BadgeCheck className="h-4 w-4" />} />
          </div>

          <div className="grid gap-6 xl:grid-cols-3">
            <Panel title={t("ov.trend")} sub={t("ov.trend.sub")} className="xl:col-span-2">
              <WhenVisible minH={256}><div className="h-64" aria-label={t("ov.trend")} role="img">
                <ResponsiveContainer>
                  <ComposedChart data={weeks} margin={{ left: -18, right: 6, top: 8 }}>
                    <CartesianGrid {...GRID} /><XAxis dataKey="label" {...AX} /><YAxis allowDecimals={false} {...AX} />
                    <Tooltip content={<ChartTip />} cursor={{ fill: "rgba(128,128,128,.10)" }} />
                    <Bar dataKey="started" name={t("ov.started")} fill="rgb(var(--bar))" radius={[3, 3, 0, 0]} />
                    <Bar dataKey="completed" name={t("ov.completed")} fill={C.gold} radius={[3, 3, 0, 0]} />
                  </ComposedChart>
                </ResponsiveContainer>
              </div></WhenVisible>
              <Legend items={[[t("ov.started"), "rgb(var(--bar))"], [t("ov.completed"), C.gold]]} />
            </Panel>
            <Panel title={t("ov.quality")} sub="%">
              <WhenVisible minH={256}><div className="h-64" role="img" aria-label={t("ov.quality")}>
                <ResponsiveContainer>
                  <LineChart data={weeks} margin={{ left: -18, right: 6, top: 8 }}>
                    <CartesianGrid {...GRID} /><XAxis dataKey="label" {...AX} /><YAxis {...AX} />
                    <Tooltip content={<ChartTip fmt={(_, v) => `${num(v, lang, 1)} %`} />} />
                    <Line dataKey="rate" name="%" stroke={C.steel} strokeWidth={2} dot={{ r: 2.5, fill: C.steel }} connectNulls />
                  </LineChart>
                </ResponsiveContainer>
              </div></WhenVisible>
            </Panel>
          </div>

          <div className="grid gap-6 xl:grid-cols-3">
            <Panel title={t("ov.material")} sub={t("ov.material.sub")} className="xl:col-span-2">
              <WhenVisible minH={240}><div className="h-60" role="img" aria-label={t("ov.material")}>
                <ResponsiveContainer>
                  <ComposedChart data={weeks} margin={{ left: -8, right: -8, top: 8 }}>
                    <CartesianGrid {...GRID} /><XAxis dataKey="label" {...AX} />
                    <YAxis yAxisId="a" {...AX} /><YAxis yAxisId="b" orientation="right" {...AX} />
                    <Tooltip content={<ChartTip fmt={(_, v) => `${num(v, lang, 1)} g`} />} cursor={{ fill: "rgba(128,128,128,.10)" }} />
                    <Bar yAxisId="a" dataKey="committed" name={t("ov.committed")} fill="rgb(var(--bar))" radius={[3, 3, 0, 0]} />
                    <Line yAxisId="b" dataKey="unexplained" name={t("ov.unexplained")} stroke={C.crit} strokeWidth={2} dot={{ r: 3, fill: C.crit }} />
                  </ComposedChart>
                </ResponsiveContainer>
              </div></WhenVisible>
              <Legend items={[[t("ov.committed"), "rgb(var(--bar))"], [t("ov.unexplained"), C.crit]]} />
            </Panel>
            <Panel title={t("kpi.show")} pad={false}>
              <dl className="divide-y divide-line-soft">
                {sec.map((c) => (
                  <button key={c} onClick={() => setOpen(k[c])} className="flex w-full items-center justify-between gap-3 px-4 py-2.5 text-left hover:bg-ink-3">
                    <dt className="text-[13px] text-paper-dim">{t(`kpi.${c}`)}</dt>
                    <dd className="num text-[14px] font-semibold text-paper">{show(k[c], lang)}</dd>
                  </button>
                ))}
              </dl>
            </Panel>
          </div>

          <Statement eyebrow="Odoo → SOFABI Jawelry" sub={t("ov.chain.sub")}>{t("ov.chain")}</Statement>
          <ValueChain />
          <Statement align="right" eyebrow={t("ov.ai.sub")} sub={lang === "fr" ? "Des agents qui répondent avec preuves, un modèle qui repère l'atypique, de la vision pour les pièces, des rapports qui s'écrivent seuls." : "Agents that answer with evidence, a model that spots the atypical, vision for the pieces, reports that write themselves."}>{t("ov.ai")}</Statement>
          <AiBand />
          <Statement eyebrow="Odoo 18" sub={t("ov.odoo.sub")}>{t("ov.odoo")}</Statement>
          <OdooValue />

          {mats.data && (
            <Panel title={t("ov.stock")} sub={t("ov.stock.sub")} pad={false}>
              <Table dense head={[t("mat.material"), t("mat.committed"), t("mat.util"), t("mat.stock"), ""]}>
                {mats.data.items.map((i) => (
                  <tr key={i.material}><td className="td"><span className="num font-medium">{i.material}</span> <span className="text-paper-mute">{i.name}</span></td>
                    <td className="td num">{i.category === "gemstone" ? "—" : num(i.committed_g, lang, 1)}</td><td className="td num">{i.utilization_pct ? `${num(i.utilization_pct, lang, 1)} %` : "—"}</td>
                    <td className="td num">{num(i.available_stock, lang, 1)} {i.unit}</td>
                    <td className="td w-40"><GrowBar pct={Number(i.availability_pct ?? 0)} /></td></tr>))}
              </Table>
            </Panel>)}

          <div className="grid gap-6 lg:grid-cols-2">
            <Panel title={t("ov.delayed")} pad={false}>
              {data.delayed_orders.length === 0 ? <p className="p-4 text-[13px] text-paper-mute">{t("ov.noDelay")}</p> : (
                <ul className="divide-y divide-line-soft">
                  {data.delayed_orders.map((o) => (
                    <li key={o.reference} className="flex items-center justify-between px-4 py-2.5">
                      <Chip href={`/production?order=${o.reference}`} tone="gold">{o.reference}</Chip>
                      <span className="text-[12.5px] text-paper-mute">{t(`status.${o.status}`)} · {date(o.planned_end, lang, true)}</span>
                      <b className="num text-sev-high">{t("ov.daysLate", { n: o.days_late })}</b>
                    </li>
                  ))}
                </ul>
              )}
            </Panel>
            <Panel title={t("ov.alerts")} actions={<Link href="/anomalies" className="inline-flex items-center gap-1 text-[12.5px] text-gold hover:text-gold-bright">{t("ov.allAlerts")}<ArrowUpRight className="h-3.5 w-3.5" aria-hidden /></Link>} pad={false}>
              {data.alerts.length === 0 ? <Empty /> : (
                <ul className="divide-y divide-line-soft">
                  {data.alerts.map((a) => (
                    <li key={a.id} className="flex items-start gap-3 px-4 py-2.5">
                      <SeverityBadge severity={a.severity} />
                      <div className="min-w-0 flex-1"><p className="truncate text-[13px] text-paper">{a.title}</p><p className="num text-[12px] text-paper-mute">{a.entity_ref} · {date(a.detected_on, lang, true)}</p></div>
                    </li>
                  ))}
                </ul>
              )}
            </Panel>
          </div>
        </div>
      )}
      {!loading && data && data.orders.total === 0 && <Empty />}
      {open && <KpiDrawer kpi={open} display={show(open, lang)} onClose={() => setOpen(null)} />}
    </>
  );
}

function Legend({ items }: { items: [string, string][] }) {
  return <div className="mt-2 flex gap-4 text-[12px] text-paper-mute">{items.map(([l, c]) => <span key={l} className="inline-flex items-center gap-1.5"><span className="h-2 w-2 rounded-sm" style={{ background: c }} />{l}</span>)}</div>;
}
