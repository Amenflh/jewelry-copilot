"use client";
import { useState } from "react";
import { PageHead, Panel, ErrorBox, Loading, Table } from "@/components/ui";
import { useApi } from "@/lib/api";
import { useApp } from "@/lib/app";

type S = { role: string; auth_mode: string; data_mode: string; as_of: string; thresholds: Record<string, string>; cors_origins: string[]; ollama: { available: boolean; model: string; reason: string | null; enabled: boolean }; security: string[] };
type Audit = { items: { id: number; at: string; role: string; action: string; detail: Record<string, unknown> }[] };

export default function Settings() {
  const { t, lang, setLang, reloadMeta, meta } = useApp();
  const { data, error, loading } = useApi<S>("/settings");
  const isAdmin = meta?.role === "admin"; // the audit log is admin-only: do not even ask (a 403 would only add noise)
  const audit = useApi<Audit>(isAdmin ? "/audit" : null, { limit: 12 });
  const [key, setKey] = useState(typeof window !== "undefined" ? window.localStorage.getItem("jic_api_key") ?? "" : "");
  const [saved, setSaved] = useState(false);
  return (
    <>
      <PageHead title={t("st.title")} subtitle={t("st.subtitle")} />
      <div className="grid gap-6 xl:grid-cols-2">
        <Panel title={t("st.language")}>
          <div className="flex gap-2">{(["fr", "en"] as const).map((l) => <button key={l} className={`btn ${lang === l ? "btn-gold" : ""}`} aria-pressed={lang === l} onClick={() => setLang(l)}>{l === "fr" ? "Français" : "English"}</button>)}</div>
        </Panel>
        <Panel title={t("st.key")} sub={t("st.keyHelp")}>
          <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); window.localStorage.setItem("jic_api_key", key.trim()); setSaved(true); reloadMeta(); }}>
            <input className="field flex-1" type="password" autoComplete="off" value={key} onChange={(e) => { setKey(e.target.value); setSaved(false); }} aria-label={t("st.key")} />
            <button className="btn btn-gold">{t("st.save")}</button>
          </form>
          {saved && <p role="status" className="mt-2 text-[13px] text-ok">{t("st.saved")}</p>}
        </Panel>
      </div>
      {error ? <div className="mt-6"><ErrorBox error={error} /></div> : loading && !data ? <div className="mt-6"><Loading /></div> : data && (
        <div className="mt-6 grid gap-6 xl:grid-cols-2">
          <Panel title={t("st.access")} pad={false}>
            <dl className="divide-y divide-line-soft text-[13px]">
              {[[t("role"), data.role], [t("st.authMode"), data.auth_mode === "open_demo" ? t("st.open") : t("st.apikey")], [t("top.asOf"), data.as_of], [t("st.cors"), data.cors_origins.join(", ")],
                [t("st.ollama"), data.ollama.available ? `${data.ollama.model} ✓` : `${data.ollama.model} (${data.ollama.reason ?? "off"})`], ["Odoo", data.data_mode]].map(([l, v]) => (
                <div key={l} className="flex justify-between gap-4 px-4 py-2.5"><dt className="text-paper-mute">{l}</dt><dd className="num text-right">{v}</dd></div>))}
            </dl>
          </Panel>
          <Panel title={t("st.security")}><ul className="list-disc space-y-1 pl-4 text-[13px] text-paper-dim marker:text-gold">{data.security.map((s) => <li key={s}>{s}</li>)}</ul></Panel>
          <Panel title={t("st.rules")} className="xl:col-span-2" pad={false}>
            <dl className="grid sm:grid-cols-2 xl:grid-cols-3">{Object.entries(data.thresholds).map(([k, v]) => <div key={k} className="flex justify-between gap-3 border-b border-line-soft px-4 py-2 text-[12.5px]"><dt className="text-paper-mute">{k.replaceAll("_", " ")}</dt><dd className="num text-right">{v}</dd></div>)}</dl>
          </Panel>
          <Panel title={t("st.audit")} className="xl:col-span-2" pad={false}>
            {meta && (!isAdmin || audit.error) ? <p className="p-4 text-[13px] text-paper-mute">{t("st.auditNeed")}</p> : audit.data ? (
              <Table dense head={[t("st.when"), t("role"), t("st.action"), "Detail"]}>
                {audit.data.items.map((a) => <tr key={a.id}><td className="td num text-paper-mute">{new Date(a.at + "Z").toLocaleString(lang === "fr" ? "fr-FR" : "en-GB")}</td><td className="td">{a.role}</td><td className="td num">{a.action}</td><td className="td max-w-[420px] truncate text-paper-mute" title={JSON.stringify(a.detail)}>{JSON.stringify(a.detail)}</td></tr>)}
              </Table>) : <Loading rows={2} />}
          </Panel>
        </div>
      )}
    </>
  );
}
