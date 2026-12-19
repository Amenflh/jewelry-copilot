"use client";
import { Suspense, useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { AlertCircle, Award, Boxes, Factory, FileCheck2, PackageCheck, Search, Truck, Warehouse } from "lucide-react";
import { Chip, ClassBadge, Empty, ErrorBox, EvidenceChips, Loading, PageHead, Panel, SeverityBadge, StatusBadge, Table } from "@/components/ui";
import { ApiError, useApi } from "@/lib/api";
import { useApp } from "@/lib/app";
import { date, num } from "@/lib/format";
import { Alert } from "@/lib/types";

type Trace = {
  reference: string; material: { code: string; name: string; karat: number | null; fineness: number | null }; supplier: { code: string; name: string; country: string };
  received_on: string; initial_qty: string; unit: string; fine_metal_initial_g: string | null; currency: string;
  purchase_order: { reference: string; ordered_on: string; ordered_qty: string; amount: string; currency: string } | null;
  receipt: { reference: string; declared_qty: string; measured_qty: string; unit: string; variance_pct: string } | null;
  certificates: { reference: string; kind: string; issuer: string; issued_on: string; document_ref: string }[];
  manufacturing_orders: { reference: string; product: string; status: string; issued_from_lot: string; unit: string; classification: string; unexplained_g: string | null }[];
  movements: { reference: string; kind: string; qty: string; unit: string; date: string; order: string | null }[];
  quality_checks: { reference: string; order: string; work_center: string; result: string; defect: string | null; rejected: number; inspected: number; date: string }[];
  finished_products: { order: string; product: string; quantity: number; net_metal_g: string; produced_on: string }[];
  shipments: { reference: string; customer: string; carrier: string; shipped_on: string; serials: number; orders: string[] }[];
  lot_reconciliation: { initial: string; issued: string; returned: string; theoretical_stock: string; physical_stock: string | null; gap: string | null; status: string; unit: string; formula: string };
  timeline: { date: string; type: string; ref: string; title: string; detail: string }[];
  gaps: { code: string; text: string }[]; anomalies: Alert[]; evidence: string[];
};
type LotRow = { reference: string; material: string; material_name: string; supplier: string; received_on: string; initial_qty: string; unit: string };

const EVENT_COLOR: Record<string, string> = { purchase_order: "#7e8ba6", certificate: "#6aa7dc", reception: "#4fb88a", issue: "#c9a24b", return: "#7e8ba6", recovery: "#4fb88a", scrap: "#e39446", quality: "#6aa7dc", mo_start: "#c9a24b", mo_end: "#e6c776", finished_product: "#e6c776", shipment: "#4fb88a", stock_count: "#7e8ba6" };

function Inner() {
  const { t, lang, scope } = useApp();
  const router = useRouter();
  const sp = useSearchParams();
  const lot = sp.get("lot") ?? "AU24-0318";
  const [input, setInput] = useState(lot);
  const [hidden, setHidden] = useState<Set<string>>(new Set());
  useEffect(() => { setInput(lot); }, [lot]);
  const { data, error, loading } = useApi<Trace>(`/traceability/lots/${encodeURIComponent(lot)}`, { lang, company_id: scope.company_id });
  const list = useApi<{ items: LotRow[] }>("/traceability/lots", { limit: 60, lang, company_id: scope.company_id });
  const go = (ref: string) => router.push(`/traceability?lot=${encodeURIComponent(ref.trim().toUpperCase())}`);
  const types = data ? Array.from(new Set(data.timeline.map((e) => e.type))) : [];

  return (
    <>
      <PageHead title={t("tr.title")} subtitle={t("tr.subtitle")} />
      <form onSubmit={(e) => { e.preventDefault(); if (input.trim()) go(input); }} className="mb-3 flex max-w-xl gap-2" role="search">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-2.5 top-2 h-4 w-4 text-paper-mute" aria-hidden />
          <input className="field w-full pl-8" list="lots" value={input} onChange={(e) => setInput(e.target.value)} placeholder={t("tr.search")} aria-label={t("tr.search")} />
          <datalist id="lots">{list.data?.items.map((l) => <option key={l.reference} value={l.reference}>{l.material_name}</option>)}</datalist>
        </div>
        <button className="btn btn-gold">{t("tr.go")}</button>
      </form>
      <div className="mb-6 flex flex-wrap items-center gap-1.5">
        <span className="mr-1 text-[12px] text-paper-mute">{t("tr.suggestions")}</span>
        {list.data?.items.filter((l) => l.unit === "g").slice(0, 8).map((l) => <button key={l.reference} onClick={() => go(l.reference)} className={`rounded border px-1.5 py-0.5 text-[12px] num ${l.reference === lot ? "border-gold-deep text-gold-bright" : "border-line text-paper-dim hover:border-gold-deep"}`}>{l.reference}</button>)}
      </div>

      {error instanceof ApiError && error.status === 404 ? <Panel><Empty text={t("tr.notFound")} /></Panel> : error ? <ErrorBox error={error} /> : loading && !data ? <Loading rows={6} /> : data && (
        <div className="space-y-6">
          <section className="panel p-5">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div>
                <p className="text-[13px] text-paper-dim">{data.material.name}{data.material.fineness ? ` · ${data.material.fineness} ‰` : ""}</p>
                <h2 className="display text-[40px] leading-none text-gold-bright num">{data.reference}</h2>
              </div>
              <dl className="grid grid-cols-2 gap-x-8 gap-y-2 text-[13px] sm:grid-cols-4">
                <Fact label={t("tr.supplier")} value={data.supplier.name.replace(" (fictif)", "")} />
                <Fact label={t("tr.received")} value={date(data.received_on, lang)} />
                <Fact label={t("tr.initial")} value={`${num(data.initial_qty, lang)} ${data.unit}`} />
                <Fact label={t("tr.fine")} value={data.fine_metal_initial_g ? `${num(data.fine_metal_initial_g, lang)} g` : "—"} />
              </dl>
            </div>
            <Chain data={data} />
          </section>

          <div className="grid gap-6 xl:grid-cols-3">
            <Panel title={t("tr.timeline")} className="xl:col-span-2">
              <div className="mb-4 flex flex-wrap gap-1.5">
                {types.map((ty) => {
                  const off = hidden.has(ty);
                  return (
                    <button key={ty} aria-pressed={!off} onClick={() => { const n = new Set(hidden); off ? n.delete(ty) : n.add(ty); setHidden(n); }}
                      className={`inline-flex items-center gap-1.5 rounded border px-2 py-0.5 text-[12px] ${off ? "border-line text-paper-mute" : "border-line text-paper"}`}>
                      <span className="h-2 w-2 rounded-full" style={{ background: off ? "rgb(var(--bar))" : EVENT_COLOR[ty] }} />{data.timeline.find((e) => e.type === ty)?.title}
                    </button>
                  );
                })}
              </div>
              <ol className="relative ml-2 border-l border-line">
                {data.timeline.filter((e) => !hidden.has(e.type)).map((e, i) => (
                  <li key={e.ref + e.type + i} className="relative pb-4 pl-6">
                    <span className="absolute -left-[5px] top-1.5 h-2.5 w-2.5 rounded-full ring-4 ring-ink-2" style={{ background: EVENT_COLOR[e.type] }} />
                    <div className="flex flex-wrap items-baseline gap-x-3"><span className="num text-[12px] text-paper-mute">{date(e.date, lang)}</span><span className="text-[13.5px] font-medium">{e.title}</span><Chip href={e.ref.startsWith("MO-") ? `/production?order=${e.ref}` : undefined}>{e.ref}</Chip></div>
                    {e.detail && <p className="mt-0.5 text-[12.5px] text-paper-dim">{e.detail}</p>}
                  </li>
                ))}
              </ol>
            </Panel>
            <div className="space-y-6">
              <Panel title={t("tr.gaps")}>
                {data.gaps.length === 0 ? <p className="text-[13px] text-ok">{t("tr.nogaps")}</p> : (
                  <ul className="space-y-2">{data.gaps.map((g, i) => <li key={i} className="flex gap-2 text-[13px]"><AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-sev-high" aria-hidden />{g.text}</li>)}</ul>
                )}
              </Panel>
              <Panel title={t("tr.stock")} sub={data.lot_reconciliation.formula}>
                <dl className="space-y-1.5 text-[13px]">
                  <Row l={t("tr.initial")} v={`${num(data.lot_reconciliation.initial, lang)} ${data.unit}`} />
                  <Row l={t("rc.issued")} v={`− ${num(data.lot_reconciliation.issued, lang)}`} />
                  <Row l={t("rc.returned")} v={`+ ${num(data.lot_reconciliation.returned, lang)}`} />
                  <Row l={t("rc.theoretical")} v={`${num(data.lot_reconciliation.theoretical_stock, lang)} ${data.unit}`} strong />
                  <Row l={t("rc.physical")} v={data.lot_reconciliation.physical_stock ? `${num(data.lot_reconciliation.physical_stock, lang)} ${data.unit}` : t("rc.noCount")} />
                  {data.lot_reconciliation.gap && <Row l={t("rc.gap")} v={`${num(data.lot_reconciliation.gap, lang)} ${data.unit}`} tone={data.lot_reconciliation.status === "gap" ? "text-sev-high" : "text-ok"} />}
                </dl>
              </Panel>
              <Panel title={t("tr.certs")}>
                {data.certificates.length === 0 ? <Empty /> : <ul className="space-y-2">{data.certificates.map((c) => (
                  <li key={c.reference} className="flex gap-2 text-[13px]"><FileCheck2 className="mt-0.5 h-4 w-4 shrink-0 text-gold" aria-hidden /><div><p>{c.kind}</p><p className="num text-[12px] text-paper-mute">{c.reference} · {c.document_ref} · {date(c.issued_on, lang, true)}</p></div></li>
                ))}</ul>}
              </Panel>
            </div>
          </div>

          <Panel title={t("tr.orders")} pad={false}>
            <Table head={[t("col.order"), t("col.product"), t("col.status"), t("col.issued"), t("col.result"), t("col.unexplained")]}>
              {data.manufacturing_orders.map((o) => (
                <tr key={o.reference}><td className="td"><Chip href={`/production?order=${o.reference}`} tone="gold">{o.reference}</Chip></td><td className="td">{o.product}</td><td className="td"><StatusBadge status={o.status} /></td>
                  <td className="td num">{num(o.issued_from_lot, lang)} {o.unit}</td><td className="td"><ClassBadge cls={o.classification} /></td><td className="td num">{o.unexplained_g ? num(o.unexplained_g, lang) : "—"}</td></tr>
              ))}
            </Table>
          </Panel>

          <div className="grid gap-6 xl:grid-cols-2">
            <Panel title={t("tr.movements")} pad={false}>
              <Table dense head={[t("col.date"), t("col.ref"), t("col.kind"), t("col.qtyval"), t("col.order")]}>
                {data.movements.map((m) => <tr key={m.reference}><td className="td num">{date(m.date, lang, true)}</td><td className="td num text-paper-dim">{m.reference}</td><td className="td">{m.kind}</td><td className="td num">{num(m.qty, lang)} {m.unit}</td><td className="td num">{m.order ?? "—"}</td></tr>)}
              </Table>
            </Panel>
            <div className="space-y-6">
              <Panel title={t("tr.quality")} pad={false}>
                {data.quality_checks.length === 0 ? <Empty /> : <Table dense head={[t("col.ref"), t("col.order"), t("col.wc"), t("col.defect"), t("col.rejected")]}>
                  {data.quality_checks.map((q) => <tr key={q.reference}><td className="td num text-paper-dim">{q.reference}</td><td className="td num">{q.order}</td><td className="td">{q.work_center}</td><td className="td">{q.defect ?? "—"}</td><td className={`td num ${q.rejected ? "text-sev-high" : ""}`}>{q.rejected}/{q.inspected}</td></tr>)}
                </Table>}
              </Panel>
              <Panel title={`${t("tr.finished")} · ${t("tr.shipments")}`} pad={false}>
                <Table dense head={[t("col.order"), t("tr.finished"), t("tr.shipments"), t("col.customer")]}>
                  {data.finished_products.map((f) => {
                    const sh = data.shipments.filter((s) => s.orders.includes(f.order));
                    return <tr key={f.order}><td className="td num">{f.order}</td><td className="td num">{f.quantity} × {f.product}<br /><span className="text-[12px] text-paper-mute">{num(f.net_metal_g, lang)} g</span></td><td className="td num">{sh.map((s) => s.reference).join(", ") || <span className="text-sev-high">—</span>}</td><td className="td">{sh[0]?.customer.replace(" (fictif)", "") ?? "—"}</td></tr>;
                  })}
                </Table>
              </Panel>
            </div>
          </div>

          {data.anomalies.length > 0 && (
            <Panel title={t("tr.anoms")} pad={false}>
              <ul className="divide-y divide-line-soft">{data.anomalies.map((a) => <li key={a.id} className="flex items-start gap-3 px-4 py-3"><SeverityBadge severity={a.severity} /><div><p className="text-[13.5px]">{a.title} <span className="num text-paper-mute">{a.entity_ref}</span></p><p className="text-[12.5px] text-paper-dim">{a.explanation}</p></div></li>)}</ul>
            </Panel>
          )}
          <Panel title={t("rc.evidence")}><EvidenceChips refs={data.evidence} /></Panel>
        </div>
      )}
    </>
  );
}

function Fact({ label, value }: { label: string; value: string }) { return <div><dt className="text-[12px] text-paper-mute">{label}</dt><dd className="num text-paper">{value}</dd></div>; }
function Row({ l, v, strong, tone }: { l: string; v: string; strong?: boolean; tone?: string }) { return <div className={`flex justify-between gap-3 ${strong ? "border-t border-line pt-1.5 font-semibold" : ""}`}><dt className="text-paper-mute">{l}</dt><dd className={`num ${tone ?? ""}`}>{v}</dd></div>; }

function Chain({ data }: { data: Trace }) {
  const { t } = useApp();
  const nodes = [
    { icon: Warehouse, label: t("tr.supplier"), value: data.supplier.code, ok: true },
    { icon: FileCheck2, label: t("tr.po"), value: data.purchase_order?.reference ?? "—", ok: !!data.purchase_order },
    { icon: Boxes, label: t("tr.receipt"), value: data.receipt?.reference ?? "—", ok: !!data.receipt },
    { icon: Award, label: t("tr.certs"), value: String(data.certificates.length), ok: data.certificates.length > 0 },
    { icon: Factory, label: t("tr.orders"), value: String(data.manufacturing_orders.length), ok: data.manufacturing_orders.length > 0 },
    { icon: PackageCheck, label: t("tr.finished"), value: String(data.finished_products.length), ok: data.finished_products.length > 0 },
    { icon: Truck, label: t("tr.shipments"), value: String(data.shipments.length), ok: data.shipments.length > 0 },
  ];
  return (
    <ol className="mt-6 grid grid-cols-2 gap-px overflow-hidden rounded-md border border-line bg-line sm:grid-cols-4 lg:grid-cols-7" aria-label="Chain">
      {nodes.map((n, i) => (
        <li key={i} className="bg-ink-2 p-3">
          <n.icon className={`h-4 w-4 ${n.ok ? "text-gold" : "text-sev-high"}`} aria-hidden />
          <p className="mt-2 truncate text-[12px] text-paper-mute">{n.label}</p>
          <p className={`num truncate text-[13px] font-medium ${n.ok ? "text-paper" : "text-sev-high"}`}>{n.value}</p>
        </li>
      ))}
    </ol>
  );
}

export default function Page() { return <Suspense fallback={<Loading />}><Inner /></Suspense>; }
