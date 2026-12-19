"use client";
import Link from "next/link";
import { ReactNode, useState } from "react";
import { AlertTriangle, ChevronDown, ChevronRight, Loader2, SearchX, WifiOff } from "lucide-react";
import { ApiError } from "@/lib/api";
import { useApp } from "@/lib/app";
import { SEV_COLOR } from "@/lib/format";
import { Reveal } from "./motion";

export function PageHead({ title, subtitle, actions }: { title: string; subtitle?: string; actions?: ReactNode }) {
  return (
    <div className="mb-7 flex flex-wrap items-end justify-between gap-4">
      <div className="max-w-2xl">
        <h1 className="display pop text-[34px] font-medium leading-tight text-paper">{title}</h1>
        <div className="rule-draw mt-2 w-40" aria-hidden />
        {subtitle && <p className="pop mt-2.5 text-[14px] text-paper-dim" style={{ animationDelay: ".15s" }}>{subtitle}</p>}
      </div>
      {actions}
    </div>
  );
}

export function Panel({ title, sub, actions, children, className = "", pad = true, variant = "auto" }: { title?: string; sub?: string; actions?: ReactNode; children: ReactNode; className?: string; pad?: boolean; variant?: "auto" | "up" | "left" | "right" | "zoom" | "fade" }) {
  return (
    <Reveal variant={variant} className={className} as="section"><div className="panel h-full">
      {(title || actions) && (
        <header className="flex items-start justify-between gap-3 border-b border-line-soft px-4 py-3">
          <div>
            <h2 className="text-[14px] font-semibold text-paper">{title}</h2>
            {sub && <p className="text-[12px] text-paper-mute">{sub}</p>}
          </div>
          {actions}
        </header>
      )}
      <div className={pad ? "p-4" : ""}>{children}</div>
    </div></Reveal>
  );
}

export function SeverityBadge({ severity }: { severity: string }) {
  const { t } = useApp();
  const c = SEV_COLOR[severity] ?? "#7e8ba6";
  return (
    <span className="inline-flex items-center gap-1.5 rounded px-1.5 py-0.5 text-[12px] font-medium" style={{ background: c + "22", color: c }}>
      <span className="h-1.5 w-1.5 rounded-full" style={{ background: c }} />
      {t(`sev.${severity}`)}
    </span>
  );
}

const CLS_COLOR: Record<string, string> = { unexplained_discrepancy: "#e8604f", data_inconsistency: "#e39446", incomplete: "#e39446", normal_process_loss: "#4fb88a", measurement_difference: "#6aa7dc", not_evaluated: "#7e8ba6" };
export function ClassBadge({ cls }: { cls: string }) {
  const { t } = useApp();
  const c = CLS_COLOR[cls] ?? "#7e8ba6";
  return <span className="inline-flex items-center rounded px-1.5 py-0.5 text-[12px] font-medium" style={{ background: c + "22", color: c }}>{t(`cls.${cls}`)}</span>;
}

export function StatusBadge({ status }: { status: string }) {
  const { t } = useApp();
  const c = status === "done" ? "#4fb88a" : status === "in_progress" ? "#c9a24b" : "#7e8ba6";
  return <span className="inline-flex items-center gap-1.5 text-[12px]" style={{ color: c }}><span className="h-1.5 w-1.5 rounded-full" style={{ background: c }} />{t(`status.${status}`)}</span>;
}

export function Chip({ children, href, tone = "neutral" }: { children: ReactNode; href?: string; tone?: "neutral" | "gold" }) {
  const cls = `inline-flex items-center rounded border px-1.5 py-0.5 text-[12px] num ${tone === "gold" ? "border-gold-deep text-gold-bright" : "border-line text-paper-dim"} ${href ? "hover:border-gold-deep hover:text-gold-bright" : ""}`;
  return href ? <Link href={href} className={cls}>{children}</Link> : <span className={cls}>{children}</span>;
}

export function refHref(ref: string): string | undefined {
  if (/^MO-\d{4}-\d{4}/.test(ref)) return `/production?order=${ref.split("/")[0]}`;
  if (/^(AU\d{2}|AG925)-\d{4}$|^STN-/.test(ref)) return `/traceability?lot=${ref}`;
  return undefined;
}
export function EvidenceChips({ refs, max = 14 }: { refs: string[]; max?: number }) {
  const [all, setAll] = useState(false);
  const shown = all ? refs : refs.slice(0, max);
  return (
    <div className="flex flex-wrap gap-1.5">
      {shown.map((r) => <Chip key={r} href={refHref(r)}>{r}</Chip>)}
      {refs.length > max && !all && <button className="text-[12px] text-gold hover:underline" onClick={() => setAll(true)}>+{refs.length - max}</button>}
    </div>
  );
}

export function Loading({ rows = 3 }: { rows?: number }) {
  const { t } = useApp();
  return (
    <div role="status" aria-label={t("state.loading")} className="space-y-2">
      {Array.from({ length: rows }).map((_, i) => <div key={i} className="h-9 animate-pulse rounded bg-ink-3" style={{ opacity: 1 - i * 0.2 }} />)}
    </div>
  );
}
export function Spinner() { return <Loader2 className="h-4 w-4 animate-spin text-gold" aria-hidden />; }

export function ErrorBox({ error, onRetry }: { error: ApiError | Error | string; onRetry?: () => void }) {
  const { t } = useApp();
  const status = typeof error === "string" ? -1 : error instanceof ApiError ? error.status : -1;
  const msg = typeof error === "string" ? error : error.message;
  const text = status === 0 ? t("state.error.network") : status === 401 ? t("state.error.auth") : t("state.error.generic", { msg });
  const Icon = status === 0 ? WifiOff : AlertTriangle;
  return (
    <div role="alert" className="flex items-start gap-3 rounded-panel border border-sev-critical/40 bg-sev-critical/10 p-4">
      <Icon className="mt-0.5 h-4 w-4 shrink-0 text-sev-critical" aria-hidden />
      <div className="flex-1 text-[13px] text-paper">{text}</div>
      {onRetry && <button className="btn" onClick={onRetry}>{t("retry")}</button>}
    </div>
  );
}

export function Empty({ text }: { text?: string }) {
  const { t } = useApp();
  return <div className="flex flex-col items-center gap-2 py-10 text-paper-mute"><SearchX className="h-5 w-5" aria-hidden /><p className="text-[13px]">{text ?? t("state.empty")}</p></div>;
}

export function Table({ head, children, dense = false }: { head: string[]; children: ReactNode; dense?: boolean }) {
  return (
    <div className="overflow-x-auto">
      <table className={`w-full border-collapse ${dense ? "text-[12.5px]" : ""}`}>
        <thead><tr className="border-b border-line">{head.map((h, i) => <th key={i} className="th">{h}</th>)}</tr></thead>
        <tbody className="divide-y divide-line-soft">{children}</tbody>
      </table>
    </div>
  );
}

export function Disclosure({ label, children, defaultOpen = false }: { label: ReactNode; children: ReactNode; defaultOpen?: boolean }) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <div>
      <button className="flex w-full items-center gap-1.5 text-left text-[13px] font-medium text-paper hover:text-gold-bright" aria-expanded={open} onClick={() => setOpen(!open)}>
        {open ? <ChevronDown className="h-4 w-4" aria-hidden /> : <ChevronRight className="h-4 w-4" aria-hidden />}{label}
      </button>
      {open && <div className="mt-2 pl-5">{children}</div>}
    </div>
  );
}
