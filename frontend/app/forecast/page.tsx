"use client";
import { ChangeEvent, useMemo, useRef, useState } from "react";
import { AlertTriangle, ArrowDownRight, ArrowUpRight, CalendarRange, Coins, Gem, Layers, LineChart as LineIcon, PackageX, Upload } from "lucide-react";
import { Area, CartesianGrid, ComposedChart, Line, ResponsiveContainer, Tooltip, XAxis, YAxis, ReferenceLine } from "recharts";
import { ErrorBox, Loading, PageHead, Panel, Table } from "@/components/ui";
import { AX, C, ChartTip, GRID } from "@/components/charts";
import { CountUp } from "@/components/motion";
import { ApiError, call, useApi } from "@/lib/api";
import { useApp } from "@/lib/app";
import { int, num } from "@/lib/format";

type Pt = { month: string; value: number; low?: number; high?: number };
type Series = { history: Pt[]; forecast: Pt[]; next_12m: number; last_12m: number; growth_pct: number };
type Mat = { material: string; name: string; unit: string; stock_now: number; need_monthly: number[]; need_next_months: number; runout_in_months: number | null; suggested_purchase: number; status: "ok" | "watch" | "short" };
type Overview = {
  as_of: string; currency: string; money_visible: boolean; history_through: string; peak: string;
  units_total: Series; revenue_total?: Series;
  collections: { collection: string; units: Series; unit_price: number | null; revenue?: { next_12m: number; last_12m: number; growth_pct: number } }[];
  materials: { months: string[]; cover_months: number; items: Mat[]; safety_factor: number; formula: string };
  assumptions: { markup: number; price_basis: string };
};
type Upload = { series: Series; points: number; from: string; to: string };

const MONTHS = [["janv.", "Jan"], ["févr.", "Feb"], ["mars", "Mar"], ["avr.", "Apr"], ["mai", "May"], ["juin", "Jun"], ["juil.", "Jul"], ["août", "Aug"], ["sept.", "Sep"], ["oct.", "Oct"], ["nov.", "Nov"], ["déc.", "Dec"]];
const COLLECTION: Record<string, [string, string]> = { ring: ["Bagues", "Rings"], pendant: ["Pendentifs", "Pendants"], earrings: ["Boucles d'oreilles", "Earrings"], bracelet: ["Bracelets", "Bracelets"], necklace: ["Colliers", "Necklaces"], bangle: ["Joncs", "Bangles"], medal: ["Médailles", "Medals"] };
const ERR: Record<string, [string, string]> = {
  too_short: ["Il faut au moins 24 mois consécutifs.", "At least 24 consecutive months are needed."], gap_in_months: ["Des mois manquent dans la série : complétez-les.", "Some months are missing: fill the gaps."],
  bad_row: ["Une ligne est invalide (date AAAA-MM, valeur positive).", "A row is invalid (YYYY-MM date, non-negative value)."], bad_format: ["Format attendu : une ligne d'en-tête puis date,valeur.", "Expected: a header line, then date,value."],
  file_too_large: ["Fichier trop volumineux (250 Ko max).", "File too large (250 KB max)."], empty_file: ["Fichier vide.", "Empty file."], series_level_zero: ["La série est nulle sur les 12 derniers mois.", "The series is zero over the last 12 months."],
  bad_encoding: ["Encodage non pris en charge : utilisez UTF-8.", "Unsupported encoding: use UTF-8."], too_long: ["Série trop longue.", "Series too long."],
};
const SAMPLE_CSV = "date,value\n" + Array.from({ length: 36 }, (_, i) => `${2023 + Math.floor(i / 12)}-${String((i % 12) + 1).padStart(2, "0")},${Math.round(200 * (1 + i * 0.01) * [0.8, 0.9, 0.9, 1, 1.1, 1.1, 1.0, 0.9, 1, 1.05, 1.2, 1.7][i % 12])}`).join("\n");

function mlabel(m: string, lang: string, short = true) {
  const [y, mo] = m.split("-");
  return `${MONTHS[Number(mo) - 1][lang === "fr" ? 0 : 1]} ${short ? y.slice(2) : y}`;
}

function Chart({ s, lang, height = 300, color = C.gold, fmt, split = true }: { s: Series; lang: string; height?: number; color?: string; fmt: (v: number) => string; split?: boolean }) {
  const last = s.history[s.history.length - 1];
  const data = useMemo(() => [
    ...s.history.map((p) => ({ m: p.month, hist: p.value, fc: undefined as number | undefined, band: undefined as number[] | undefined })),
    { m: last.month, hist: last.value, fc: last.value, band: [last.value, last.value] },
    ...s.forecast.map((p) => ({ m: p.month, hist: undefined as number | undefined, fc: p.value, band: [p.low ?? p.value, p.high ?? p.value] })),
  ], [s, last]);
  return (
    <div style={{ height }} role="img" aria-label={lang === "fr" ? "Historique et prévision sur 12 mois" : "History and 12-month forecast"}>
      <ResponsiveContainer width="100%" height="100%">
        <ComposedChart data={data} margin={{ top: 10, right: 12, left: 0, bottom: 0 }}>
          <defs><linearGradient id={`g${color.length}`} x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor={color} stopOpacity={0.35} /><stop offset="100%" stopColor={color} stopOpacity={0.04} /></linearGradient></defs>
          <CartesianGrid {...GRID} />
          <XAxis dataKey="m" {...AX} tickFormatter={(m: string) => mlabel(m, lang)} interval={Math.max(0, Math.floor(data.length / 9) - 1)} />
          <YAxis {...AX} width={52} tickFormatter={(v: number) => (v >= 1e6 ? `${(v / 1e6).toFixed(1)}M` : v >= 1e3 ? `${Math.round(v / 1e3)}k` : String(v))} />
          <Tooltip content={<ChartTip fmt={(n, v) => (n === "band" ? "" : fmt(Number(v)))} />} labelFormatter={(m) => mlabel(String(m), lang, false)} />
          {split && <ReferenceLine x={last.month} stroke={C.mute} strokeDasharray="3 4" />}
          <Area type="monotone" dataKey="band" name={lang === "fr" ? "Fourchette 80 %" : "80 % range"} stroke="none" fill={`url(#g${color.length})`} isAnimationActive animationDuration={900} />
          <Line type="monotone" dataKey="hist" name={lang === "fr" ? "Réel" : "Actual"} stroke={C.steel} strokeWidth={2} dot={false} connectNulls isAnimationActive animationDuration={800} />
          <Line type="monotone" dataKey="fc" name={lang === "fr" ? "Prévision" : "Forecast"} stroke={color} strokeWidth={2.4} strokeDasharray="6 4" dot={{ r: 2.5, fill: color }} connectNulls isAnimationActive animationDuration={1100} />
        </ComposedChart>
      </ResponsiveContainer>
    </div>
  );
}

function Growth({ pct }: { pct: number }) {
  const up = pct >= 0;
  const Icon = up ? ArrowUpRight : ArrowDownRight;
  return <span className={`inline-flex items-center gap-0.5 num text-[12px] font-semibold ${up ? "text-ok" : "text-sev-high"}`}><Icon className="h-3.5 w-3.5" aria-hidden />{up ? "+" : ""}{pct.toFixed(1)} %</span>;
}

function Big({ icon: Icon, label, children, hint }: { icon: typeof Coins; label: string; children: React.ReactNode; hint?: React.ReactNode }) {
  return (
    <div className="pop border-l-2 border-gold/70 pl-4">
      <p className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[.14em] text-paper-mute"><Icon className="h-3.5 w-3.5 text-gold" aria-hidden />{label}</p>
      <p className="display mt-1 text-[30px] font-medium leading-none text-gold-bright num">{children}</p>
      {hint && <div className="mt-1.5 text-[12px] text-paper-dim">{hint}</div>}
    </div>
  );
}

const TABS = [["total", "Vue d'ensemble", "Overview", LineIcon], ["coll", "Collections", "Collections", Layers], ["stock", "Matières et stocks", "Materials & stock", Gem], ["mine", "Ma série", "My series", Upload]] as const;
type TabKey = (typeof TABS)[number][0];

export default function Forecast() {
  const { lang } = useApp();
  const fr = lang === "fr";
  const L = (a: string, b: string) => (fr ? a : b);
  const [tab, setTab] = useState<TabKey>("total");
  const [cover, setCover] = useState(3);
  const [pick, setPick] = useState<string | null>(null);
  const { data, error } = useApi<Overview>("/forecast/overview", { cover_months: cover, lang });
  const eur = (v: number) => `${int(Math.round(v), lang)} €`;
  const cname = (c: string) => COLLECTION[c]?.[fr ? 0 : 1] ?? c;

  if (error) return <><PageHead title={L("Prévisions", "Forecasts")} /><ErrorBox error={error} /></>;
  if (!data) return <><PageHead title={L("Prévisions", "Forecasts")} subtitle={L("Calcul du modèle…", "Fitting the model…")} /><Loading rows={4} /></>;

  const best = data.collections[0];
  const selected = data.collections.find((c) => c.collection === pick) ?? best;
  const short = data.materials.items.filter((x) => x.status === "short");

  return (
    <>
      <PageHead title={L("Prévisions", "Forecasts")} subtitle={L("Revenus, ventes par collection et besoins en matières sur 12 mois, avec fourchette d'incertitude.", "Revenue, sales per collection and raw-material needs over 12 months, with an uncertainty range.")} />

      <div className="mb-6 grid grid-cols-2 gap-x-6 gap-y-5 lg:grid-cols-4">
        <Big icon={Layers} label={L("Pièces, 12 prochains mois", "Pieces, next 12 months")} hint={<><Growth pct={data.units_total.growth_pct} /> {L("vs 12 mois passés", "vs last 12 months")}</>}><CountUp value={data.units_total.next_12m} format={(n) => int(Math.round(n), lang)} /></Big>
        {data.revenue_total
          ? <Big icon={Coins} label={L("Revenu prévu", "Forecast revenue")} hint={<><Growth pct={data.revenue_total.growth_pct} /> · {L("hypothèse de prix fictive", "fictional price assumption")}</>}><CountUp value={data.revenue_total.next_12m / 1e6} format={(n) => `${num(n, lang, 2)} M€`} /></Big>
          : <Big icon={Coins} label={L("Revenu prévu", "Forecast revenue")} hint={L("Réservé aux responsables", "Managers only")}>—</Big>}
        <Big icon={CalendarRange} label={L("Pic attendu", "Expected peak")} hint={L("mois le plus fort des 12 prochains", "strongest of the next 12 months")}>{mlabel(data.peak, lang, false)}</Big>
        <Big icon={PackageX} label={L("Matières à commander", "Materials to order")} hint={L(`pour couvrir ${data.materials.cover_months} mois`, `to cover ${data.materials.cover_months} months`)}><CountUp value={short.length} format={(n) => String(Math.round(n))} /></Big>
      </div>

      <div className="mb-5 flex flex-wrap gap-1.5 border-b border-line-soft pb-3" role="tablist">
        {TABS.map(([k, a, b, Icon]) => (
          <button key={k} role="tab" aria-selected={tab === k} onClick={() => setTab(k)} className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-[13px] font-medium transition-colors ${tab === k ? "bg-gold text-ink" : "text-paper-dim hover:text-gold-bright"}`}><Icon className="h-3.5 w-3.5" aria-hidden />{L(a, b)}</button>
        ))}
      </div>

      <div key={tab} className="page-enter space-y-5">
        {tab === "total" && (<>
          {data.revenue_total && (
            <Panel title={L("Revenu mensuel", "Monthly revenue")} sub={L("Historique réel puis prévision, avec la fourchette à 80 %", "Actuals then forecast, with the 80 % range")}>
              <Chart s={data.revenue_total} lang={lang} fmt={eur} />
            </Panel>)}
          <Panel title={L("Pièces vendues par mois", "Pieces sold per month")} sub={L("Toutes collections", "All collections")}>
            <Chart s={data.units_total} lang={lang} color={C.steel} fmt={(v) => `${int(Math.round(v), lang)} ${L("pièces", "pcs")}`} height={260} />
          </Panel>
          {short.length > 0 && (
            <div className="flex items-start gap-3 border-l-2 border-sev-high pl-4">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-sev-high" aria-hidden />
              <p className="text-[13px] text-paper-dim">{L(`Attention : ${short.map((s) => s.material).join(", ")} ne couvre${short.length > 1 ? "nt" : ""} pas les ${data.materials.cover_months} prochains mois.`, `Heads-up: ${short.map((s) => s.material).join(", ")} will not cover the next ${data.materials.cover_months} months.`)} <button className="font-semibold text-gold-bright hover:underline" onClick={() => setTab("stock")}>{L("Voir les besoins", "See needs")}</button></p>
            </div>)}
        </>)}

        {tab === "coll" && (<>
          <div className="grid gap-5 lg:grid-cols-[1fr_340px]">
            <Panel title={cname(selected.collection)} sub={L("Pièces par mois", "Pieces per month")} actions={<Growth pct={selected.units.growth_pct} />}>
              <Chart s={selected.units} lang={lang} fmt={(v) => `${int(Math.round(v), lang)} ${L("pièces", "pcs")}`} height={280} />
              {selected.revenue && <p className="mt-2 text-[12.5px] text-paper-dim">{L("Revenu prévu", "Forecast revenue")} : <b className="text-paper num">{eur(selected.revenue.next_12m)}</b> · {L("12 mois passés", "last 12 months")} {eur(selected.revenue.last_12m)}</p>}
            </Panel>
            <Panel title={L("Classement des collections", "Collection ranking")} sub={L("12 prochains mois — cliquez pour afficher", "Next 12 months — click to display")} pad={false}>
              <ul className="divide-y divide-line-soft">
                {data.collections.map((c, i) => {
                  const mx = data.collections[0].units.next_12m;
                  return (
                    <li key={c.collection}>
                      <button onClick={() => setPick(c.collection)} aria-pressed={c.collection === selected.collection} className={`relative w-full px-4 py-2.5 text-left transition-colors hover:bg-ink-3/60 ${c.collection === selected.collection ? "bg-ink-3/70" : ""}`}>
                        <span className="absolute inset-y-0 left-0 bg-gold/10 transition-all duration-700" style={{ width: `${(c.units.next_12m / mx) * 100}%` }} aria-hidden />
                        <span className="relative flex items-center justify-between gap-3 text-[13px]"><span><span className="num mr-2 text-paper-mute">{i + 1}</span><b className="text-paper">{cname(c.collection)}</b></span><span className="num text-paper-dim">{int(Math.round(c.units.next_12m), lang)} <Growth pct={c.units.growth_pct} /></span></span>
                      </button>
                    </li>);
                })}
              </ul>
            </Panel>
          </div>
          <Panel title={L("Détail par collection", "Detail per collection")} pad={false}>
            <Table head={[L("Collection", "Collection"), L("Pièces (12 m)", "Pieces (12 m)"), L("12 mois passés", "Last 12 m"), L("Évolution", "Change"), ...(data.money_visible ? [L("Prix unitaire", "Unit price"), L("Revenu prévu", "Forecast revenue")] : [])]}>
              {data.collections.map((c) => (
                <tr key={c.collection}><td className="font-medium">{cname(c.collection)}</td><td className="num">{int(Math.round(c.units.next_12m), lang)}</td><td className="num text-paper-dim">{int(Math.round(c.units.last_12m), lang)}</td><td><Growth pct={c.units.growth_pct} /></td>
                  {data.money_visible && <><td className="num">{c.unit_price !== null ? eur(c.unit_price) : "—"}</td><td className="num">{c.revenue ? eur(c.revenue.next_12m) : "—"}</td></>}</tr>))}
            </Table>
          </Panel>
        </>)}

        {tab === "stock" && (<>
          <div className="flex flex-wrap items-center gap-3 text-[13px] text-paper-dim">
            <label htmlFor="cover">{L("Fenêtre de couverture", "Cover window")}</label>
            <input id="cover" type="range" min={1} max={6} value={cover} onChange={(e) => setCover(Number(e.target.value))} className="accent-[rgb(var(--gold))]" />
            <b className="num text-paper">{cover} {L("mois", "months")}</b>
            <span className="text-paper-mute">· {L("marge de sécurité", "safety margin")} +{Math.round((data.materials.safety_factor - 1) * 100)} %</span>
          </div>
          <Panel title={L("Besoins en matières et couverture du stock", "Material needs and stock cover")} sub={L("Pièces prévues × grammes par pièce (nomenclatures) comparés au stock disponible", "Forecast pieces × grams per piece (bills of materials) vs available stock")} pad={false}>
            <Table head={[L("Matière", "Material"), L("Stock", "Stock"), L(`Besoin ${cover} mois`, `Need ${cover} mo`), L("Rupture dans", "Runs out in"), L("Achat conseillé", "Suggested purchase"), L("État", "Status")]}>
              {data.materials.items.map((x) => (
                <tr key={x.material}>
                  <td><b className="text-paper">{x.material}</b> <span className="text-paper-mute">{x.name}</span></td>
                  <td className="num">{num(x.stock_now, lang, 0)} {x.unit}</td><td className="num">{num(x.need_next_months, lang, 0)} {x.unit}</td>
                  <td className="num">{x.runout_in_months ? `${x.runout_in_months} ${L("mois", "mo")}` : L("> 12 mois", "> 12 mo")}</td>
                  <td className={`num ${x.suggested_purchase > 0 ? "font-semibold text-gold-bright" : "text-paper-mute"}`}>{x.suggested_purchase > 0 ? `${num(x.suggested_purchase, lang, 0)} ${x.unit}` : "—"}</td>
                  <td><span className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${x.status === "short" ? "bg-sev-critical/15 text-sev-critical" : x.status === "watch" ? "bg-sev-high/15 text-sev-high" : "bg-ok/15 text-ok"}`}>{x.status === "short" ? L("À commander", "Order") : x.status === "watch" ? L("À surveiller", "Watch") : L("Couvert", "Covered")}</span></td>
                </tr>))}
            </Table>
          </Panel>
          <p className="text-[12px] text-paper-mute"><b>{L("Formule", "Formula")} :</b> {data.materials.formula}</p>
        </>)}

        {tab === "mine" && <MySeries lang={lang} />}
      </div>
    </>
  );
}

function MySeries({ lang }: { lang: string }) {
  const fr = lang === "fr";
  const L = (a: string, b: string) => (fr ? a : b);
  const [res, setRes] = useState<Upload | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  async function send(raw: string | File) {
    setBusy(true); setErr(null);
    try { setRes(await call<Upload>("/forecast/upload", undefined, { method: "POST", body: raw, headers: { "Content-Type": "text/csv" } })); }
    catch (e) { setRes(null); const msg = (e as ApiError).message; setErr(ERR[msg] ? ERR[msg][fr ? 0 : 1] : L("Prévision impossible pour le moment.", "Forecast unavailable right now.")); }
    finally { setBusy(false); }
  }
  const pick = (e: ChangeEvent<HTMLInputElement>) => { const f = e.target.files?.[0]; if (f) void send(f); e.target.value = ""; };
  return (
    <>
      <Panel title={L("Prévoir votre propre série", "Forecast your own series")} sub={L("CSV mensuel : en-tête puis « AAAA-MM,valeur » — au moins 24 mois consécutifs. Rien n'est enregistré.", "Monthly CSV: a header then “YYYY-MM,value” — at least 24 consecutive months. Nothing is stored.")}>
        <div className="flex flex-wrap items-center gap-3">
          <input ref={input} type="file" accept=".csv,text/csv,text/plain" className="sr-only" onChange={pick} aria-label="CSV" />
          <button className="btn btn-gold" disabled={busy} onClick={() => input.current?.click()}><Upload className="h-4 w-4" aria-hidden />{busy ? L("Calcul…", "Computing…") : L("Choisir un fichier CSV", "Choose a CSV file")}</button>
          <button className="btn" disabled={busy} onClick={() => void send(SAMPLE_CSV)}>{L("Essayer avec un exemple", "Try an example")}</button>
        </div>
        {err && <p role="alert" className="mt-3 flex items-center gap-2 text-[13px] text-sev-high"><AlertTriangle className="h-4 w-4" aria-hidden />{err}</p>}
      </Panel>
      {res && (
        <Panel title={`${res.from} → ${res.to}`} sub={`${res.points} ${L("mois lus", "months read")}`} actions={<Growth pct={res.series.growth_pct} />}>
          <Chart s={res.series} lang={lang} fmt={(v) => num(v, lang, 0)} />
          <p className="mt-2 text-[12.5px] text-paper-dim">{L("12 prochains mois", "Next 12 months")} : <b className="text-paper num">{num(res.series.next_12m, lang, 0)}</b> · {L("12 mois passés", "last 12 months")} <span className="num">{num(res.series.last_12m, lang, 0)}</span></p>
        </Panel>)}
    </>
  );
}
