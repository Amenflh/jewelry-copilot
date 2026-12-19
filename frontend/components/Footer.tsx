"use client";
import Link from "next/link";
import { Bot, Database, FileText, Server, ShieldCheck, Sparkles } from "lucide-react";
import { useApp } from "@/lib/app";
import { Logo } from "./Logo";

const NAVIGATION = [["/presentation", "nav.presentation"], ["/", "nav.overview"], ["/traceability", "nav.traceability"], ["/production", "nav.production"], ["/reconciliation", "nav.reconciliation"], ["/anomalies", "nav.anomalies"], ["/copilot", "nav.copilot"]] as const;
const PLATFORM = [["/reports", "nav.reports"], ["/data-sources", "nav.sources"], ["/sync-history", "nav.history"], ["/settings", "nav.settings"]] as const;

export function Footer() {
  const { t, meta } = useApp();
  const link = "block py-1.5 text-[15px] text-paper-dim transition-colors hover:text-gold-bright";
  const title = "mb-4 text-[13px] font-semibold uppercase tracking-[.3em] text-gold";
  return (
    <footer className="relative mt-10 overflow-hidden border-t border-line bg-ink/60">
      <div className="mx-auto grid max-w-[1400px] gap-10 px-6 pb-6 pt-14 sm:grid-cols-2 lg:grid-cols-4 lg:px-10">
        <div>
          <Link href="/" className="flex items-center gap-3"><Logo size={44} /><span className="leading-none"><span className="block text-[22px] font-extrabold uppercase tracking-[.2em]">SOFABI</span><span className="mt-1 block text-[12px] uppercase tracking-[.42em] text-gold">Jawelry</span></span></Link>
          <p className="mt-5 max-w-xs text-[15px] leading-relaxed text-paper-dim">{t("ft.tagline")}</p>
          <ul className="mt-4 space-y-1.5 text-[13.5px] text-paper-dim">
            {["Aristote", "Ptolémée", "Darwin"].map((n) => <li key={n} className="flex items-center gap-2"><span className="h-1.5 w-1.5 rounded-full bg-gold" />{n}</li>)}
          </ul>
          <p className="mt-5 flex max-w-xs items-start gap-2 border border-line px-3 py-2.5 text-[12px] uppercase tracking-[.14em] text-paper-dim"><ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-gold" aria-hidden />{t("ft.demo")}</p>
        </div>
        <nav aria-label="Footer navigation"><h2 className={title}>{t("ft.navigation")}</h2>{NAVIGATION.map(([h, k]) => <Link key={h} href={h} className={link}>{t(k)}</Link>)}</nav>
        <div><h2 className={title}>{t("nav.group.platform")}</h2>{PLATFORM.map(([h, k]) => <Link key={h} href={h} className={link}>{t(k)}</Link>)}<a className={link} href="/api/v1/health" target="_blank" rel="noreferrer">API · /health</a></div>
        <div>
          <h2 className={title}>{t("ft.project")}</h2>
          <div className="border border-line bg-ink/60 p-4 text-[13.5px] text-paper-dim">{t("ft.scope")}</div>
          <ul className="mt-5 space-y-3 text-[14.5px] text-paper-dim">
            <li className="flex items-center gap-3"><Database className="h-4 w-4 text-gold" aria-hidden />Odoo 18 → PostgreSQL</li>
            <li className="flex items-center gap-3"><Server className="h-4 w-4 text-gold" aria-hidden />FastAPI · Python 3.12</li>
            <li className="flex items-center gap-3"><Bot className="h-4 w-4 text-gold" aria-hidden />LangGraph · Ollama</li>
            <li className="flex items-center gap-3"><Sparkles className="h-4 w-4 text-gold" aria-hidden />Next.js · React</li>
            <li className="flex items-center gap-3"><FileText className="h-4 w-4 text-gold" aria-hidden />v{meta?.version ?? "—"} · {t("ft.fr_en")}</li>
          </ul>
        </div>
      </div>
      <div className="mx-auto flex max-w-[1400px] flex-wrap justify-between gap-2 px-6 pb-3 text-[12.5px] text-paper-mute lg:px-10"><span>© 2026 SOFABI Jawelry — {t("ft.rights")}</span><span>{t("ft.fiction")}</span></div>
      <div aria-hidden className="pointer-events-none relative -mb-[3.2vw] select-none overflow-hidden text-center leading-[.9]">
        <span className="block whitespace-nowrap font-extrabold uppercase" style={{ fontSize: "clamp(56px, 12.4vw, 230px)", letterSpacing: "-.01em", WebkitTextStroke: "1px rgba(201,162,75,.45)", background: "linear-gradient(180deg, rgba(201,162,75,.42), rgba(10,16,28,0) 85%)", WebkitBackgroundClip: "text", backgroundClip: "text", color: "transparent" }}>SOFABI JAWELRY</span>
      </div>
    </footer>
  );
}
