"use client";
import { Download, Printer } from "lucide-react";
import { ReportBand } from "@/components/Bands";
import { FilterBar } from "@/components/FilterBar";
import { EvidenceChips, ErrorBox, Loading, PageHead, Panel, SeverityBadge, Table } from "@/components/ui";
import { useApi } from "@/lib/api";
import { useApp } from "@/lib/app";
import { date, num } from "@/lib/format";
import { Alert } from "@/lib/types";
import { Kpi } from "@/components/KpiDrawer";

type Report = {
  generated_for: string; data_mode: string; kpis: Kpi[]; disclaimer: string;
  weight_reconciliation: { items: { order: string; classification_label: string; issued_g: string; gap_g: string; unexplained_g: string | null; yield_pct: string | null }[]; aggregate_yield_pct: string | null };
  materials: { items: { material: string; name: string; category: string; committed_g: string; utilization_pct: string | null; available_stock: string; unit: string }[] };
  suppliers: { items: { supplier: string; name: string; receipts: number; mean_variance_pct: string | null; worst_variance_pct: string | null; receipts_over_threshold: number; systematic_shortfall: boolean }[] };
  anomalies: Alert[];
};

function csvCell(v: unknown) { const s = String(v ?? ""); return /[",\n;]/.test(s) ? `"${s.replaceAll('"', '""')}"` : s; }

export default function Reports() {
  const { t, lang, scope } = useApp();
  const { data, error, loading } = useApi<Report>("/reports/summary", scope);
  const exportCsv = () => {
    if (!data) return;
    const head = ["severity", "rule", "entity", "measured", "expected", "unit", "detected_on", "title", "explanation"];
    const rows = data.anomalies.map((a) => [a.severity, a.rule, a.entity_ref, a.measured, a.expected, a.unit, a.detected_on, a.title, a.explanation]);
    const blob = new Blob(["﻿" + [head, ...rows].map((r) => r.map(csvCell).join(";")).join("\n")], { type: "text/csv;charset=utf-8" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob); a.download = `anomalies-${data.generated_for}.csv`; a.click(); URL.revokeObjectURL(a.href);
  };
  const val = (k: Kpi) => k.value === null ? "—" : k.unit === "%" ? `${num(k.value, lang, 1)} %` : k.unit === "g" ? `${num(k.value, lang, 2)} g` : k.unit === "days" ? `${num(k.value, lang, 1)} ${t("common.unit.days")}` : num(k.value, lang, 0);
  return (
    <>
      <PageHead title={t("rp.title")} subtitle={t("rp.subtitle")} actions={
        <div className="flex gap-2 print:hidden"><button className="btn" onClick={exportCsv} disabled={!data}><Download className="h-4 w-4" aria-hidden />{t("rp.csv")}</button>
          <button className="btn btn-gold" onClick={() => window.print()}><Printer className="h-4 w-4" aria-hidden />{t("rp.print")}</button></div>} />
      <div className="print:hidden"><FilterBar /></div>
      <ReportBand />
      {error ? <ErrorBox error={error} /> : loading && !data ? <Loading rows={6} /> : data && (
        <article className="space-y-6">
          <p className="text-[13px] text-paper-dim">{t("rp.generated")} <b className="num text-paper">{date(data.generated_for, lang)}</b> · {data.data_mode}</p>
          <Panel title={t("rp.kpis")} pad={false}>
            <dl className="grid sm:grid-cols-2 lg:grid-cols-3">{data.kpis.map((k) => <div key={k.code} className="flex justify-between gap-3 border-b border-line-soft px-4 py-2.5 text-[13px]"><dt className="text-paper-dim">{t(`kpi.${k.code}`)}</dt><dd className="num font-semibold">{val(k)}</dd></div>)}</dl>
          </Panel>
          <Panel title={t("rp.recon")} sub={`${t("rc.agg")}: ${num(data.weight_reconciliation.aggregate_yield_pct, lang)} %`} pad={false}>
            <Table dense head={[t("col.order"), t("col.result"), t("col.issued"), t("rc.gap"), t("col.unexplained"), t("col.yield")]}>
              {data.weight_reconciliation.items.map((i) => <tr key={i.order}><td className="td num">{i.order}</td><td className="td">{i.classification_label}</td><td className="td num">{num(i.issued_g, lang)}</td><td className="td num">{num(i.gap_g, lang)}</td><td className="td num">{i.unexplained_g ? num(i.unexplained_g, lang) : "—"}</td><td className="td num">{i.yield_pct ? `${num(i.yield_pct, lang)} %` : "—"}</td></tr>)}
            </Table>
          </Panel>
          <div className="grid gap-6 xl:grid-cols-2">
            <Panel title={t("ov.stock")} pad={false}>
              <Table dense head={[t("mat.material"), t("mat.committed"), t("mat.util"), t("mat.stock")]}>
                {data.materials.items.map((i) => <tr key={i.material}><td className="td num">{i.material}</td><td className="td num">{i.category === "gemstone" ? "—" : num(i.committed_g, lang)}</td><td className="td num">{i.utilization_pct ? `${num(i.utilization_pct, lang, 1)} %` : "—"}</td><td className="td num">{num(i.available_stock, lang)} {i.unit}</td></tr>)}
              </Table>
            </Panel>
            <Panel title={t("rp.suppliers")} pad={false}>
              <Table dense head={[t("sup.supplier"), t("sup.receipts"), t("sup.mean"), t("sup.worst"), t("sup.over")]}>
                {data.suppliers.items.map((i) => <tr key={i.supplier}><td className="td"><span className="num">{i.supplier}</span>{i.systematic_shortfall && <span className="ml-2 text-[12px] text-sev-high">{t("sup.flag")}</span>}</td><td className="td num">{i.receipts}</td><td className="td num">{num(i.mean_variance_pct, lang)}</td><td className="td num">{num(i.worst_variance_pct, lang)}</td><td className="td num">{i.receipts_over_threshold}</td></tr>)}
              </Table>
            </Panel>
          </div>
          <Panel title={t("nav.anomalies")} sub={t("an.count", { n: data.anomalies.length })} pad={false}>
            <ul className="divide-y divide-line-soft">{data.anomalies.map((a) => (
              <li key={a.id + a.entity_ref} className="px-4 py-3 text-[13px]"><div className="flex items-center gap-3"><SeverityBadge severity={a.severity} /><b>{a.title}</b><span className="num text-paper-mute">{a.entity_ref}</span></div>
                <p className="mt-1 text-paper-dim">{a.explanation}</p><div className="mt-2"><EvidenceChips refs={a.evidence} max={6} /></div></li>))}</ul>
          </Panel>
          <p className="text-[12.5px] text-paper-mute">{data.disclaimer}</p>
        </article>
      )}
    </>
  );
}
