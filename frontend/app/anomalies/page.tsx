"use client";
import { useState } from "react";
import { Camera, ChevronDown, ChevronRight } from "lucide-react";
import { AnomalyBand } from "@/components/Bands";
import { FilterBar } from "@/components/FilterBar";
import { Disclosure, Empty, ErrorBox, EvidenceChips, Loading, PageHead, Panel, SeverityBadge } from "@/components/ui";
import { ApiError, call, useApi } from "@/lib/api";
import { useApp } from "@/lib/app";
import { SEV_COLOR, SEV_ORDER, date, num } from "@/lib/format";
import { Alert } from "@/lib/types";

type Resp = { count: number; items: Alert[]; by_severity: Record<string, number>; by_rule: Record<string, number>; thresholds: Record<string, string> };

export default function Anomalies() {
  const { t, lang, scope } = useApp();
  const [sev, setSev] = useState("");
  const [rule, setRule] = useState("");
  const [open, setOpen] = useState<string | null>(null);
  const [tick, setTick] = useState(0);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const all = useApi<Resp>("/anomalies", scope, tick);
  const { data, error, loading } = useApi<Resp>("/anomalies", { ...scope, severity: sev, rule }, tick);
  const total = Math.max(1, all.data?.count ?? 1);

  const snapshot = async () => {
    try { const r = await call<{ stored: number }>("/anomalies/refresh", {}, { method: "POST" }); setMsg({ ok: true, text: t("an.refreshed", { n: r.stored }) }); setTick((x) => x + 1); }
    catch (e) { setMsg({ ok: false, text: e instanceof ApiError && e.status === 403 ? t("ds.needManager") : String(e) }); }
  };

  return (
    <>
      <PageHead title={t("an.title")} subtitle={t("an.subtitle")} actions={<button className="btn" onClick={snapshot}><Camera className="h-4 w-4" aria-hidden />{t("an.refresh")}</button>} />
      {msg && <p role="status" className={`mb-4 text-[13px] ${msg.ok ? "text-ok" : "text-sev-high"}`}>{msg.text}</p>}
      <FilterBar show={["date", "material", "product", "supplier", "order"]} />
      <AnomalyBand />

      {all.data && (
        <section className="panel mb-6 p-4" aria-label="Severity distribution">
          <div className="flex h-3 overflow-hidden rounded bg-ink">{SEV_ORDER.map((s) => <div key={s} style={{ width: `${(all.data!.by_severity[s] / total) * 100}%`, background: SEV_COLOR[s] }} />)}</div>
          <div className="mt-3 flex flex-wrap gap-2">
            <button onClick={() => setSev("")} aria-pressed={!sev} className={`rounded border px-2.5 py-1 text-[13px] ${!sev ? "border-gold-deep text-gold-bright" : "border-line text-paper-dim"}`}>{t("an.allSev")} <b className="num">{all.data.count}</b></button>
            {SEV_ORDER.map((s) => (
              <button key={s} onClick={() => setSev(sev === s ? "" : s)} aria-pressed={sev === s} className={`inline-flex items-center gap-2 rounded border px-2.5 py-1 text-[13px] ${sev === s ? "border-gold-deep" : "border-line"} text-paper-dim`}>
                <span className="h-2 w-2 rounded-full" style={{ background: SEV_COLOR[s] }} />{t(`sev.${s}`)} <b className="num text-paper">{all.data!.by_severity[s]}</b>
              </button>))}
            <select className="field ml-auto" value={rule} onChange={(e) => setRule(e.target.value)} aria-label={t("an.allRules")}>
              <option value="">{t("an.allRules")}</option>
              {Object.entries(all.data.by_rule).map(([r, n]) => <option key={r} value={r}>{r} ({n})</option>)}
            </select>
          </div>
        </section>
      )}

      {error ? <ErrorBox error={error} onRetry={() => setTick((x) => x + 1)} /> : loading && !data ? <Loading rows={6} /> : !data?.items.length ? <Panel><Empty /></Panel> : (
        <ul className="space-y-2">
          {data.items.map((a) => {
            const isOpen = open === a.id;
            return (
              <li key={a.id} className="panel overflow-hidden" style={{ borderLeft: `3px solid ${SEV_COLOR[a.severity]}` }}>
                <button className="flex w-full items-center gap-3 px-4 py-3 text-left hover:bg-ink-3" aria-expanded={isOpen} onClick={() => setOpen(isOpen ? null : a.id)}>
                  {isOpen ? <ChevronDown className="h-4 w-4 shrink-0 text-paper-mute" aria-hidden /> : <ChevronRight className="h-4 w-4 shrink-0 text-paper-mute" aria-hidden />}
                  <SeverityBadge severity={a.severity} />
                  <span className="min-w-0 flex-1"><span className="block truncate text-[14px] font-medium">{a.title}</span><span className="num text-[12.5px] text-paper-mute">{a.entity_ref} · {date(a.detected_on, lang)}</span></span>
                  <span className="hidden text-right num text-[13px] sm:block"><span className="text-paper-mute">{t("an.measured")} </span><b>{num(a.measured, lang)} {unitLabel(a.unit, lang)}</b>{a.expected !== null && <span className="text-paper-mute"> / {t("an.expected")} {num(a.expected, lang)}</span>}</span>
                </button>
                {isOpen && (
                  <div className="grid gap-5 border-t border-line-soft bg-ink px-5 py-4 lg:grid-cols-2">
                    <div className="space-y-4">
                      <Block title={t("an.explain")}><p className="text-[13.5px]">{a.explanation}</p></Block>
                      <Block title={t("an.rule")}><p className="text-[13px] text-paper-dim">{a.detection_rule}</p>{a.rule === "ML_ISOLATION_FOREST" && <p className="mt-1 text-[12.5px] text-sev-medium">{t("an.ml")}</p>}</Block>
                      <Block title={t("an.evidence")}><EvidenceChips refs={a.evidence} /></Block>
                    </div>
                    <div className="space-y-4">
                      <Block title={t("an.invest")}><ul className="list-disc space-y-1 pl-4 text-[13px] text-paper-dim marker:text-gold">{a.investigation.map((x) => <li key={x}>{x}</li>)}</ul></Block>
                      <Block title={t("an.causes")}><ul className="list-disc space-y-1 pl-4 text-[13px] text-paper-dim marker:text-paper-mute">{a.possible_causes.map((x) => <li key={x}>{x}</li>)}</ul></Block>
                    </div>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
      {all.data && <div className="mt-6 panel p-4"><Disclosure label={t("an.thresholds")}><dl className="grid gap-x-8 gap-y-1 sm:grid-cols-2">{Object.entries(all.data.thresholds).map(([k, v]) => <div key={k} className="flex justify-between gap-3 text-[12.5px]"><dt className="text-paper-mute">{k.replaceAll("_", " ")}</dt><dd className="num">{v}</dd></div>)}</dl></Disclosure></div>}
    </>
  );
}
const UNITS: Record<string, [string, string]> = { days: ["j", "d"], checks: ["contrôles", "checks"] };
function unitLabel(u: string, lang: string) { return UNITS[u] ? UNITS[u][lang === "fr" ? 0 : 1] : u; }
function Block({ title, children }: { title: string; children: React.ReactNode }) { return <div><h3 className="mb-1 text-[12.5px] font-semibold text-gold">{title}</h3>{children}</div>; }
