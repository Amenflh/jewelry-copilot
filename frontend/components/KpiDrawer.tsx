"use client";
import { X } from "lucide-react";
import { useEffect, useRef } from "react";
import { useApp } from "@/lib/app";
import { EvidenceChips } from "./ui";

export type Kpi = { code: string; value: string | null; unit: string; formula: string; inputs: Record<string, string | number>; evidence: string[] };

export function KpiDrawer({ kpi, display, onClose }: { kpi: Kpi; display: string; onClose: () => void }) {
  const { t } = useApp();
  const ref = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    ref.current?.focus();
    const h = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  }, [onClose]);
  return (
    <div className="fixed inset-0 z-40" role="dialog" aria-modal="true" aria-label={t(`kpi.${kpi.code}`)}>
      <div className="absolute inset-0 bg-black/55" onClick={onClose} />
      <aside className="absolute inset-y-0 right-0 w-full max-w-md overflow-y-auto border-l border-line bg-ink-2 p-6 animate-rise">
        <button ref={ref} className="btn absolute right-4 top-4" onClick={onClose} aria-label={t("od.close")}><X className="h-4 w-4" /></button>
        <p className="text-[12px] text-paper-mute">{t("kpi.formula")}</p>
        <h2 className="display text-2xl text-paper">{t(`kpi.${kpi.code}`)}</h2>
        <p className="display mt-3 text-5xl text-gold-bright num">{display}</p>
        <div className="mt-6 rounded-md border border-line bg-ink p-3 font-mono text-[12.5px] leading-relaxed text-paper-dim">{kpi.formula}</div>
        {Object.keys(kpi.inputs).length > 0 && (
          <div className="mt-6">
            <h3 className="mb-2 text-[13px] font-semibold">{t("kpi.inputs")}</h3>
            <dl className="divide-y divide-line-soft rounded-md border border-line">
              {Object.entries(kpi.inputs).map(([k, v]) => <div key={k} className="flex justify-between gap-4 px-3 py-2 text-[13px]"><dt className="text-paper-mute">{k.replaceAll("_", " ")}</dt><dd className="num text-paper">{String(v)}</dd></div>)}
            </dl>
          </div>
        )}
        {kpi.evidence.length > 0 && <div className="mt-6"><h3 className="mb-2 text-[13px] font-semibold">{t("kpi.evidence")}</h3><EvidenceChips refs={kpi.evidence} /></div>}
      </aside>
    </div>
  );
}
