"use client";
import { Suspense, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Bar, BarChart, CartesianGrid, Cell, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { X } from "lucide-react";
import { ProductionBand } from "@/components/Bands";
import { FilterBar } from "@/components/FilterBar";
import { AX, C, ChartTip, GRID } from "@/components/charts";
import { Chip, ClassBadge, Empty, ErrorBox, EvidenceChips, Loading, PageHead, Panel, SeverityBadge, StatusBadge, Table } from "@/components/ui";
import { useApi } from "@/lib/api";
import { useApp } from "@/lib/app";
import { date, num } from "@/lib/format";
import { Alert } from "@/lib/types";

type Row = { reference: string; product: string; product_code: string; material: string; status: string; qty_planned: number; qty_produced: number; planned_end: string; days_late: number; classification: string; issued_g: string; unexplained_g: string | null; yield_pct: string | null };
type Detail = {
  reference: string; status: string; product: { code: string; name: string }; customer: string | null;
  bom: { reference: string; net_weight_g: string; normal_loss_pct: string; scrap_pct: string; material: string };
  quantities: { planned: number; produced: number; rejected: number; reworked: number };
  dates: { planned_start: string; planned_end: string; actual_start: string | null; actual_end: string | null };
  work_orders: { sequence: number; work_center: string; name: string; status: string; planned_minutes: number; actual_minutes: number | null }[];
  movements: { reference: string; kind: string; qty: string; unit: string; lot: string; date: string }[];
  measurements: { reference: string; stage: string; value: string; unit: string; date: string }[];
  quality_checks: { reference: string; work_center: string; result: string; defect: string | null; rejected: number; inspected: number }[];
  reconciliation: { classification: string; metal: { unexplained_g: string | null; yield_pct: string | null; gap_g: string | null; committed_g: string } };
  anomalies: Alert[]; evidence: string[];
};
type WC = { items: { code: string; name: string; planned_min: number; actual_min: number; efficiency_pct: string | null; completed: number }[] };
type QS = { rejection_rate_pct: string | null; by_work_center: { code: string; name: string; rejected: number; inspected: number; rejection_rate_pct: string | null }[]; by_defect: { defect: string; rejected: number }[] };

function Inner() {
  const { t, lang, scope } = useApp();
  const router = useRouter();
  const sp = useSearchParams();
  const openRef = sp.get("order");
  const [status, setStatus] = useState("");
  const orders = useApi<{ total: number; items: Row[] }>("/production/orders", { ...scope, status, limit: 200 });
  const wc = useApi<WC>("/production/work-centers", scope);
  const qs = useApi<QS>("/quality/statistics", scope);
  const eff = (wc.data?.items ?? []).map((w) => ({ name: w.name, eff: w.efficiency_pct ? Number(w.efficiency_pct) : 0 }));
  const rej = (qs.data?.by_work_center ?? []).map((w) => ({ name: w.name, rate: w.rejection_rate_pct ? Number(w.rejection_rate_pct) : 0 }));

  return (
    <>
      <PageHead title={t("pr.title")} subtitle={t("pr.subtitle")} />
      <FilterBar />
      <ProductionBand />
      <div className="mb-6 grid gap-6 lg:grid-cols-3">
        <Panel title={t("pr.wc")} sub={t("pr.wc.sub")}>
          <div className="h-52" role="img" aria-label={t("pr.wc")}>
            <ResponsiveContainer><BarChart data={eff} layout="vertical" margin={{ left: 20, right: 12 }}>
              <CartesianGrid {...GRID} horizontal={false} vertical /><XAxis type="number" domain={[0, 120]} {...AX} /><YAxis type="category" dataKey="name" width={96} {...AX} />
              <Tooltip content={<ChartTip fmt={(_, v) => `${num(v, lang, 1)} %`} />} cursor={{ fill: "rgba(128,128,128,.10)" }} />
              <Bar dataKey="eff" name="%" radius={[0, 3, 3, 0]}>{eff.map((e, i) => <Cell key={i} fill={e.eff >= 100 ? C.ok : e.eff >= 90 ? C.gold : C.high} />)}</Bar>
            </BarChart></ResponsiveContainer>
          </div>
        </Panel>
        <Panel title={t("pr.quality")} sub={`${num(qs.data?.rejection_rate_pct, lang)} %`}>
          <div className="h-52" role="img" aria-label={t("pr.quality")}>
            <ResponsiveContainer><BarChart data={rej} layout="vertical" margin={{ left: 20, right: 12 }}>
              <CartesianGrid {...GRID} horizontal={false} vertical /><XAxis type="number" {...AX} /><YAxis type="category" dataKey="name" width={96} {...AX} />
              <Tooltip content={<ChartTip fmt={(_, v) => `${num(v, lang, 1)} %`} />} cursor={{ fill: "rgba(128,128,128,.10)" }} />
              <Bar dataKey="rate" name="%" fill={C.steel} radius={[0, 3, 3, 0]} />
            </BarChart></ResponsiveContainer>
          </div>
        </Panel>
        <Panel title={t("pr.defects")} pad={false}>
          {qs.data?.by_defect.length ? <ul className="divide-y divide-line-soft">{qs.data.by_defect.map((d) => <li key={d.defect} className="flex justify-between px-4 py-2.5 text-[13px]"><span>{d.defect.replaceAll("_", " ")}</span><b className="num">{d.rejected}</b></li>)}</ul> : <Empty />}
        </Panel>
      </div>

      <Panel title={t("pr.orders")} sub={orders.data ? `${orders.data.total}` : ""} pad={false}
        actions={<select className="field" value={status} onChange={(e) => setStatus(e.target.value)} aria-label={t("pr.status")}><option value="">{t("pr.allStatus")}</option>{["planned", "in_progress", "done"].map((s) => <option key={s} value={s}>{t(`status.${s}`)}</option>)}</select>}>
        {orders.error ? <div className="p-4"><ErrorBox error={orders.error} /></div> : orders.loading && !orders.data ? <div className="p-4"><Loading rows={6} /></div> : !orders.data?.items.length ? <Empty /> : (
          <Table head={[t("col.order"), t("col.product"), t("col.material"), t("col.status"), t("col.qty"), t("col.end"), t("col.late"), t("col.result"), t("col.unexplained")]}>
            {orders.data.items.map((o) => (
              <tr key={o.reference} tabIndex={0} className="cursor-pointer hover:bg-ink-3 focus-visible:bg-ink-3" onClick={() => router.push(`/production?order=${o.reference}`)} onKeyDown={(e) => e.key === "Enter" && router.push(`/production?order=${o.reference}`)}>
                <td className="td num font-medium text-gold-bright">{o.reference}</td><td className="td">{o.product}</td><td className="td num">{o.material}</td><td className="td"><StatusBadge status={o.status} /></td>
                <td className="td num">{o.qty_produced} / {o.qty_planned}</td><td className="td num">{date(o.planned_end, lang, true)}</td>
                <td className={`td num ${o.days_late ? "text-sev-high" : "text-paper-mute"}`}>{o.days_late ? `${o.days_late} ${t("common.unit.days")}` : "—"}</td>
                <td className="td"><ClassBadge cls={o.classification} /></td><td className={`td num ${Number(o.unexplained_g) > 0 ? "text-sev-critical" : ""}`}>{o.unexplained_g ? num(o.unexplained_g, lang) : "—"}</td>
              </tr>
            ))}
          </Table>
        )}
      </Panel>
      {openRef && <OrderDrawer reference={openRef} onClose={() => router.push("/production")} />}
    </>
  );
}

function OrderDrawer({ reference, onClose }: { reference: string; onClose: () => void }) {
  const { t, lang } = useApp();
  const { data, error, loading } = useApi<Detail>(`/production/orders/${reference}`, { lang });
  return (
    <div className="fixed inset-0 z-40" role="dialog" aria-modal="true" aria-label={t("od.title")}>
      <div className="absolute inset-0 bg-black/55" onClick={onClose} />
      <aside className="absolute inset-y-0 right-0 w-full max-w-2xl overflow-y-auto border-l border-line bg-ink-2 p-6 animate-rise">
        <button className="btn absolute right-4 top-4" onClick={onClose} aria-label={t("od.close")} autoFocus><X className="h-4 w-4" /></button>
        {error ? <ErrorBox error={error} /> : loading || !data ? <Loading rows={6} /> : (
          <div className="space-y-6">
            <div>
              <p className="text-[13px] text-paper-dim">{data.product.name} ({data.product.code}) · {data.customer?.replace(" (fictif)", "")}</p>
              <h2 className="display text-[34px] leading-none text-gold-bright num">{data.reference}</h2>
              <div className="mt-2 flex items-center gap-3"><StatusBadge status={data.status} /><ClassBadge cls={data.reconciliation.classification} />
                <Link href={`/reconciliation?order=${data.reference}`} className="text-[13px] text-gold hover:text-gold-bright">{t("od.open")}</Link></div>
            </div>
            <dl className="grid grid-cols-2 gap-px overflow-hidden rounded-md border border-line bg-line sm:grid-cols-4">
              {[[t("col.qty"), `${data.quantities.produced} / ${data.quantities.planned}`], [t("col.rejected"), String(data.quantities.rejected)], [t("rc.yield"), data.reconciliation.metal.yield_pct ? `${num(data.reconciliation.metal.yield_pct, lang)} %` : "—"], [t("col.unexplained"), data.reconciliation.metal.unexplained_g ? `${num(data.reconciliation.metal.unexplained_g, lang)} g` : "—"]].map(([l, v]) => (
                <div key={l} className="bg-ink-2 p-3"><dt className="text-[12px] text-paper-mute">{l}</dt><dd className="num text-[17px] font-semibold">{v}</dd></div>))}
            </dl>
            <Panel title={t("od.dates")} pad={false}><Table dense head={["", t("od.planned"), t("od.actual")]}>
              <tr><td className="td text-paper-mute">Début / Start</td><td className="td num">{date(data.dates.planned_start, lang)}</td><td className="td num">{date(data.dates.actual_start, lang)}</td></tr>
              <tr><td className="td text-paper-mute">Fin / End</td><td className="td num">{date(data.dates.planned_end, lang)}</td><td className="td num">{date(data.dates.actual_end, lang)}</td></tr>
            </Table></Panel>
            <Panel title={t("od.wo")} pad={false}>
              <ul className="divide-y divide-line-soft">{data.work_orders.map((w) => {
                const max = Math.max(w.planned_minutes, w.actual_minutes ?? 0);
                return (
                  <li key={w.sequence} className="px-4 py-2.5">
                    <div className="flex justify-between text-[13px]"><span>{w.sequence}. {w.name}</span><span className="num text-paper-mute">{w.planned_minutes} / {w.actual_minutes ?? "—"} min</span></div>
                    <div className="mt-1.5 space-y-1" aria-hidden>
                      <div className="h-1.5 rounded bg-[rgb(var(--bar))]" style={{ width: `${(w.planned_minutes / max) * 100}%` }} />
                      {w.actual_minutes && <div className="h-1.5 rounded" style={{ width: `${(w.actual_minutes / max) * 100}%`, background: w.actual_minutes >= 1.5 * w.planned_minutes ? C.crit : C.gold }} />}
                    </div>
                  </li>);
              })}</ul>
            </Panel>
            <Panel title={t("od.bom")}><p className="num text-[13px] text-paper-dim">{data.bom.reference} · {data.bom.material} · {num(data.bom.net_weight_g, lang)} g · {data.bom.normal_loss_pct} % / {data.bom.scrap_pct} %</p></Panel>
            <Panel title={t("od.meas")} pad={false}><Table dense head={[t("col.ref"), t("col.kind"), t("col.qtyval")]}>
              {[...data.measurements.map((m) => ({ r: m.reference, k: m.stage, v: `${num(m.value, lang)} ${m.unit}` })), ...data.movements.map((m) => ({ r: m.reference, k: `${m.kind} · ${m.lot}`, v: `${num(m.qty, lang)} ${m.unit}` }))].map((x) => <tr key={x.r}><td className="td num text-paper-dim">{x.r}</td><td className="td">{x.k}</td><td className="td num">{x.v}</td></tr>)}
            </Table></Panel>
            {data.anomalies.length > 0 && <Panel title={t("nav.anomalies")} pad={false}><ul className="divide-y divide-line-soft">{data.anomalies.map((a) => <li key={a.id} className="flex gap-3 px-4 py-3"><SeverityBadge severity={a.severity} /><p className="text-[13px]">{a.explanation}</p></li>)}</ul></Panel>}
            <Panel title={t("rc.evidence")}><EvidenceChips refs={data.evidence} /></Panel>
          </div>
        )}
      </aside>
    </div>
  );
}
export default function Page() { return <Suspense fallback={<Loading />}><Inner /></Suspense>; }
