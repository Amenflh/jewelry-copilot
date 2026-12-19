"use client";
import { useState } from "react";
import { ChevronRight, CircleAlert, CircleCheck, Lock, RefreshCw, Server } from "lucide-react";
import { DataModePill } from "@/components/Shell";
import { Quality, QualityPanel, STATUS_COLOR } from "@/components/Quality";
import { ErrorBox, Loading, PageHead, Panel, Spinner, Table } from "@/components/ui";
import { ApiError, call, useApi } from "@/lib/api";
import { useApp } from "@/lib/app";
import { date } from "@/lib/format";

type Log = { model: string; status: string; fetched: number; stored: number; unchanged: number; rejected: number; pages: number; message: string };
type Src = { data_mode: string; connector: string; real_odoo_configured: boolean; ping: { ok: boolean; error?: string; version?: string }; models: string[]; page_size: number; pipeline: string[];
  staged: Record<string, { records: number; last_synced: string | null; watermark: string | null }>; last_run: { id: number; kind: string; status: string; started_at: string; logs: Log[]; quality: Quality } | null; notes: string[] };

export default function Sources() {
  const { t, lang } = useApp();
  const [tick, setTick] = useState(0);
  const [faults, setFaults] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const { data, error, loading } = useApi<Src>("/sources", {}, tick);

  const run = async (kind: "incremental" | "full", model: string | null = null) => {
    setBusy(model ?? kind); setMsg(null);
    try {
      const r = await call<{ status: string; summary: { fetched: number; stored: number; rejected: number } }>(model ? `/sources/sync/${model}` : "/sources/sync", { kind, inject_faults: faults }, { method: "POST" });
      setMsg({ ok: r.status === "ok", text: `${t("ds.done", { model: model ?? "*", status: r.status })} — ${r.summary.fetched} / ${r.summary.stored} / ${r.summary.rejected}` });
      setTick((x) => x + 1);
    } catch (e) {
      const err = e as ApiError;
      setMsg({ ok: false, text: err.status === 403 ? t("ds.needManager") : err.status === 409 ? t("ds.busy") : String(err.message) });
    } finally { setBusy(null); }
  };

  return (
    <>
      <PageHead title={t("ds.title")} subtitle={t("ds.subtitle")} />
      {error ? <ErrorBox error={error} onRetry={() => setTick((x) => x + 1)} /> : loading && !data ? <Loading rows={5} /> : data && (
        <div className="space-y-6">
          <Panel title={t("ds.pipeline")}>
            <ol className="flex flex-wrap items-stretch gap-y-2" aria-label={t("ds.pipeline")}>
              {data.pipeline.map((step, i) => (
                <li key={step} className="flex items-center">
                  <span className={`rounded-md border px-3 py-2 text-[13px] ${i === 0 || i === 5 ? "border-gold-deep bg-gold-wash text-gold-bright" : "border-line bg-ink text-paper-dim"}`}>{step}</span>
                  {i < data.pipeline.length - 1 && <ChevronRight className="mx-1 h-4 w-4 text-paper-mute" aria-hidden />}
                </li>
              ))}
            </ol>
          </Panel>

          <section className="panel grid gap-px overflow-hidden bg-line sm:grid-cols-3">
            <div className="bg-ink-2 p-5"><p className="mb-2 text-[12.5px] text-paper-mute">{t("ds.status")}</p><DataModePill /><p className="mt-3 text-[13px] text-paper-dim">{data.real_odoo_configured ? t("mode.live.long") : t("ds.mock")}</p></div>
            <div className="bg-ink-2 p-5"><p className="mb-2 text-[12.5px] text-paper-mute">{t("ds.connector")}</p><p className="flex items-center gap-2 text-[15px] font-medium"><Server className="h-4 w-4 text-gold" aria-hidden />{data.connector}</p>
              <p className={`mt-2 flex items-center gap-1.5 text-[13px] ${data.ping.ok ? "text-ok" : "text-sev-critical"}`}>{data.ping.ok ? <CircleCheck className="h-4 w-4" aria-hidden /> : <CircleAlert className="h-4 w-4" aria-hidden />}{data.ping.ok ? t("ds.pingOk") : data.ping.error}{data.ping.version ? ` · ${data.ping.version}` : ""}</p></div>
            <div className="bg-ink-2 p-5"><p className="mb-2 text-[12.5px] text-paper-mute">Read-only</p><p className="flex gap-2 text-[13px] text-paper-dim"><Lock className="mt-0.5 h-4 w-4 shrink-0 text-gold" aria-hidden />{t("ds.readonly")}</p></div>
          </section>

          <Panel title={t("ds.models")} sub={t("ds.simulated")} pad={false} actions={
            <div className="flex flex-wrap items-center gap-3">
              <label className="flex items-center gap-2 text-[12.5px] text-paper-dim"><input type="checkbox" checked={faults} onChange={(e) => setFaults(e.target.checked)} className="accent-[rgb(var(--gold))]" />{t("ds.faults")}</label>
              <button className="btn" disabled={!!busy} onClick={() => run("full")}>{busy === "full" ? <Spinner /> : <RefreshCw className="h-4 w-4" aria-hidden />}{t("ds.runFull")}</button>
              <button className="btn btn-gold" disabled={!!busy} onClick={() => run("incremental")}>{busy === "incremental" ? <Spinner /> : <RefreshCw className="h-4 w-4" aria-hidden />}{t("ds.runInc")}</button>
            </div>}>
            {msg && <p role="status" className={`border-b border-line-soft px-4 py-2 text-[13px] ${msg.ok ? "text-ok" : "text-sev-high"}`}>{msg.text}</p>}
            <Table head={[t("col.model"), t("col.staged"), t("ds.watermark"), t("col.last"), ""]}>
              {data.models.map((m) => (
                <tr key={m}><td className="td num font-medium">{m}</td><td className="td num">{data.staged[m]?.records ?? 0}</td><td className="td num text-paper-mute">{data.staged[m]?.watermark ?? "—"}</td>
                  <td className="td num text-paper-mute">{data.staged[m]?.last_synced ? date(data.staged[m].last_synced, lang) : "—"}</td>
                  <td className="td text-right"><button className="btn" disabled={!!busy} onClick={() => run("full", m)}>{busy === m ? <Spinner /> : <RefreshCw className="h-3.5 w-3.5" aria-hidden />}{t("ds.sync")}</button></td></tr>
              ))}
            </Table>
          </Panel>

          {data.last_run && (
            <div className="grid gap-6 xl:grid-cols-2">
              <Panel title={`${t("ds.lastRun")} #${data.last_run.id}`} sub={`${data.last_run.kind} · ${data.last_run.status}`} pad={false}>
                <Table dense head={[t("col.model"), t("col.fetched"), t("col.stored"), t("ds.unchanged"), t("col.rejectedn"), t("col.message")]}>
                  {data.last_run.logs.map((l) => (
                    <tr key={l.model}><td className="td num">{l.model}</td><td className="td num">{l.fetched}</td><td className="td num">{l.stored}</td><td className="td num text-paper-mute">{l.unchanged}</td>
                      <td className={`td num ${l.rejected ? STATUS_COLOR.partial : ""}`}>{l.rejected}</td><td className="td max-w-[220px] truncate text-paper-mute" title={l.message}>{l.message || "—"}</td></tr>
                  ))}
                </Table>
              </Panel>
              <QualityPanel q={data.last_run.quality} />
            </div>
          )}
          <Panel title={t("ds.notes")}><ul className="list-disc space-y-1 pl-4 text-[13px] text-paper-dim marker:text-gold">{data.notes.map((n) => <li key={n}>{n}</li>)}</ul></Panel>
        </div>
      )}
    </>
  );
}
