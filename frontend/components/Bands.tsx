"use client";
import { ReactNode } from "react";
import { BadgeCheck, Factory, ShieldAlert, Truck } from "lucide-react";
import { useValueChain } from "./OdooShowcase";
import { BarList, Donut, Gauge, Tile } from "./viz";
import { Panel } from "./ui";
import { useApi } from "@/lib/api";
import { useApp } from "@/lib/app";
import { SEV_COLOR, int, num } from "@/lib/format";

const Row = ({ children }: { children: ReactNode }) => <div className="mb-6 grid gap-5 sm:grid-cols-2 xl:grid-cols-4">{children}</div>;

/** Production: efficiency / punctuality / yield gauges, order-status donut, station overruns. */
export function ProductionBand() {
  const { lang, scope } = useApp();
  const fr = lang === "fr";
  const { data: v } = useValueChain(scope);
  if (!v) return null;
  const o = v.mrp.orders;
  return (
    <div className="mb-6 grid gap-5 xl:grid-cols-[1.2fr_1fr_1fr]">
      <Panel title={fr ? "Performance de fabrication" : "Manufacturing performance"} variant="left">
        <div className="grid grid-cols-3 gap-2"><Gauge value={v.mrp.efficiency_pct} label={fr ? "Efficacité" : "Efficiency"} format={(x) => `${num(x, lang, 0)} %`} size={112} /><Gauge value={v.mrp.on_time_pct} label={fr ? "À l'heure" : "On time"} format={(x) => `${num(x, lang, 0)} %`} size={112} color="rgb(var(--ok))" /><Gauge value={v.mrp.yield_pct} label={fr ? "Rendement" : "Yield"} format={(x) => `${num(x, lang, 1)} %`} size={112} color="#6aa7dc" /></div>
      </Panel>
      <Panel title={fr ? "Ordres par statut" : "Orders by status"} variant="zoom">
        <Donut size={124} items={[{ label: fr ? "Terminés" : "Completed", value: o.completed, color: "rgb(var(--ok))" }, { label: fr ? "En cours" : "In progress", value: o.in_progress, color: "rgb(var(--gold))" }, { label: fr ? "Planifiés" : "Planned", value: o.planned, color: "#6aa7dc" }, { label: fr ? "En retard" : "Late", value: o.delayed, color: "#e39446" }]} center={<span className="display text-[26px]">{o.total}</span>} />
      </Panel>
      <Panel title={fr ? "Dépassement de temps par poste" : "Time overrun per station"} variant="right">
        <BarList color="#6aa7dc" items={v.maintenance.centers.map((c) => ({ label: c.name, value: c.overrun_pct ?? 0 }))} fmt={(x) => `${x > 0 ? "+" : ""}${num(x, lang, 1)} %`} />
      </Panel>
    </div>
  );
}

type Rec = { orders_evaluated: number; orders_with_unexplained: number; total_unexplained_g: string; aggregate_yield_pct: string | null; items: { classification: string; classification_label: string }[] };
const CLS = ["#4fb88a", "#6aa7dc", "#e39446", "#e8604f", "#7e8ba6"];
export function ReconBand() {
  const { lang, scope } = useApp();
  const fr = lang === "fr";
  const { data } = useApi<Rec>("/reconciliation/summary", scope);
  if (!data) return null;
  const by: Record<string, number> = {}; data.items.forEach((i) => (by[i.classification_label] = (by[i.classification_label] ?? 0) + 1));
  return (
    <div className="mb-6 grid gap-5 xl:grid-cols-[auto_1fr_1fr]">
      <Panel variant="left"><Gauge value={data.aggregate_yield_pct === null ? null : Number(data.aggregate_yield_pct)} label={fr ? "Rendement agrégé" : "Aggregate yield"} format={(x) => `${num(x, lang, 1)} %`} size={150} sub={`${data.orders_evaluated} ${fr ? "ordres évalués" : "orders evaluated"}`} /></Panel>
      <Panel title={fr ? "Classification des ordres" : "Order classification"} variant="zoom"><Donut size={120} items={Object.entries(by).map(([label, value], i) => ({ label, value, color: CLS[i % CLS.length] }))} /></Panel>
      <div className="grid gap-5 sm:grid-cols-2 xl:grid-cols-1">
        <Tile label={fr ? "Inexpliqué total" : "Total unexplained"} value={Number(data.total_unexplained_g)} format={(x) => `${num(x, lang, 2)} g`} tone="crit" icon={<ShieldAlert className="h-4 w-4" />} caption={`${data.orders_with_unexplained} ${fr ? "ordres à investiguer" : "orders to investigate"}`} />
      </div>
    </div>
  );
}

type An = { count: number; by_severity: Record<string, number>; by_rule: Record<string, number> };
export function AnomalyBand() {
  const { lang, scope } = useApp();
  const fr = lang === "fr";
  const { data } = useApi<An>("/anomalies", scope);
  if (!data) return null;
  const sev = ["critical", "high", "medium", "low"].map((s) => ({ label: s, value: data.by_severity[s] ?? 0, color: SEV_COLOR[s] }));
  const rules = Object.entries(data.by_rule).sort((a, b) => b[1] - a[1]).slice(0, 6).map(([label, value]) => ({ label: label.replaceAll("_", " ").toLowerCase(), value }));
  return (
    <div className="mb-6 grid gap-5 xl:grid-cols-[1fr_1.3fr]">
      <Panel title={fr ? "Gravité" : "Severity"} variant="left"><Donut size={124} items={sev} center={<span className="display text-[26px]">{data.count}</span>} /></Panel>
      <Panel title={fr ? "Règles les plus déclenchées" : "Most triggered rules"} variant="right"><BarList items={rules} color="#e39446" fmt={(x) => int(x, lang)} /></Panel>
    </div>
  );
}

export function ReportBand() {
  const { lang, scope } = useApp();
  const fr = lang === "fr";
  const { data: v } = useValueChain(scope);
  if (!v) return null;
  return (
    <Row>
      <Tile label={fr ? "Ordres de fabrication" : "Manufacturing orders"} value={v.mrp.orders.total} format={(x) => int(Math.round(x), lang)} spark={v.mrp.weekly.map((w) => w.started)} icon={<Factory className="h-4 w-4" />} />
      <Tile label={fr ? "Taux de rejet" : "Rejection rate"} value={v.quality.rejection_pct} format={(x) => `${num(x, lang, 1)} %`} tone="ok" icon={<BadgeCheck className="h-4 w-4" />} />
      <Tile label={fr ? "Anomalies" : "Anomalies"} value={v.anomalies.total} format={(x) => int(Math.round(x), lang)} tone="crit" icon={<ShieldAlert className="h-4 w-4" />} />
      <Tile label={fr ? "Expéditions" : "Shipments"} value={v.delivery.shipments} format={(x) => int(Math.round(x), lang)} tone="steel" icon={<Truck className="h-4 w-4" />} caption={`${v.delivery.serials} ${fr ? "numéros de série" : "serial numbers"}`} />
    </Row>
  );
}
