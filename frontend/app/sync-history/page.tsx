"use client";
import { useState } from "react";
import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { AX, C, ChartTip, GRID } from "@/components/charts";
import { Empty, ErrorBox, Loading, PageHead, Panel, Table } from "@/components/ui";
import { useApi } from "@/lib/api";
import { useApp } from "@/lib/app";
import { num } from "@/lib/format";
import { Quality, QualityPanel, STATUS_COLOR } from "@/components/Quality";

type Hist = { runs: { id: number; started_at: string; kind: string; status: string; triggered_by: string; fetched: number; stored: number; unchanged: number; rejected: number; duration_s: number; quality_failed: number | null }[];
  snapshots: { id: number; taken_at: string; run_id: number; kpis: Record<string, string | number>; counts: Record<string, number> }[] };
type Detail = { id: number; logs: { model: string; status: string; fetched: number; stored: number; unchanged: number; rejected: number; message: string }[]; quality: Quality };

export default function SyncHistory() {
  const { t, lang } = useApp();
  const { data, error, loading } = useApi<Hist>("/sync/history", { limit: 30 });
  const [sel, setSel] = useState<number | null>(null);
  const detail = useApi<Detail>(sel ? `/sync/runs/${sel}` : null);
  const snaps = [...(data?.snapshots ?? [])].reverse().map((s) => ({ label: `#${s.run_id}`, yield: Number(s.kpis.average_yield_pct), anomalies: Number(s.kpis.anomalies), orders: Number(s.kpis.orders_total) }));
  const fmt = (ts: string) => new Date(ts + "Z").toLocaleString(lang === "fr" ? "fr-FR" : "en-GB", { dateStyle: "short", timeStyle: "medium" });
  return (
    <>
      <PageHead title={t("sh.title")} subtitle={t("sh.subtitle")} />
      {error ? <ErrorBox error={error} /> : loading && !data ? <Loading rows={5} /> : data && (
        <div className="space-y-6">
          <Panel title={t("sh.trend")} sub={t("sh.trend.sub")}>
            {snaps.length < 2 ? <p className="text-[13px] text-paper-mute">{snaps.length === 1 ? `${t("sh.yield")}: ${num(snaps[0].yield, lang)} · ${t("sh.anoms")}: ${snaps[0].anomalies} · ${t("sh.orders")}: ${snaps[0].orders}` : t("state.empty")}</p> : (
              <div className="h-56" role="img" aria-label={t("sh.trend")}><ResponsiveContainer><LineChart data={snaps} margin={{ left: -12, right: 8, top: 8 }}>
                <CartesianGrid {...GRID} /><XAxis dataKey="label" {...AX} /><YAxis {...AX} /><Tooltip content={<ChartTip />} />
                <Line dataKey="yield" name={t("sh.yield")} stroke={C.gold} strokeWidth={2} dot={{ r: 3 }} /><Line dataKey="anomalies" name={t("sh.anoms")} stroke={C.crit} strokeWidth={2} dot={{ r: 3 }} />
              </LineChart></ResponsiveContainer></div>)}
          </Panel>
          <Panel title={t("sh.runs")} pad={false}>
            {data.runs.length === 0 ? <Empty /> : (
              <Table head={["#", t("col.date"), t("sh.kind"), t("ds.status"), t("sh.by"), t("col.fetched"), t("col.stored"), t("ds.unchanged"), t("col.rejectedn"), t("sh.quality"), t("sh.duration")]}>
                {data.runs.map((r) => (
                  <tr key={r.id} tabIndex={0} className={`cursor-pointer hover:bg-ink-3 ${sel === r.id ? "bg-gold-wash" : ""}`} onClick={() => setSel(r.id)} onKeyDown={(e) => e.key === "Enter" && setSel(r.id)} aria-selected={sel === r.id}>
                    <td className="td num">{r.id}</td><td className="td num text-paper-mute">{fmt(r.started_at)}</td><td className="td">{r.kind}</td><td className={`td font-medium ${STATUS_COLOR[r.status]}`}>{r.status}</td><td className="td">{r.triggered_by}</td>
                    <td className="td num">{r.fetched}</td><td className="td num">{r.stored}</td><td className="td num text-paper-mute">{r.unchanged}</td><td className="td num">{r.rejected}</td><td className="td num">{r.quality_failed ?? "—"}</td><td className="td num">{r.duration_s}</td>
                  </tr>))}
              </Table>)}
          </Panel>
          {sel && detail.data && (
            <div className="grid gap-6 xl:grid-cols-2">
              <Panel title={`${t("sh.detail")} #${sel}`} pad={false}>
                <Table dense head={[t("col.model"), t("col.fetched"), t("col.stored"), t("col.rejectedn"), t("col.message")]}>
                  {detail.data.logs.map((l) => <tr key={l.model}><td className="td num">{l.model}</td><td className="td num">{l.fetched}</td><td className="td num">{l.stored}</td><td className="td num">{l.rejected}</td><td className="td max-w-[240px] truncate text-paper-mute" title={l.message}>{l.message || "—"}</td></tr>)}
                </Table>
              </Panel>
              <QualityPanel q={detail.data.quality} />
            </div>)}
        </div>
      )}
    </>
  );
}
