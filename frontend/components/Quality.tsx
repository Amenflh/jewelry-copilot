"use client";
import { CircleAlert } from "lucide-react";
import { useApp } from "@/lib/app";
import { Panel } from "./ui";

export type Quality = { checks: { check: string; severity: string; count: number; examples: string[]; description: string }[]; failed: number; passed: number; total_issues: number };
export const STATUS_COLOR: Record<string, string> = { ok: "text-ok", partial: "text-sev-high", error: "text-sev-critical" };

export function QualityPanel({ q }: { q: Quality }) {
  const { t } = useApp();
  const bad = q.checks.filter((c) => c.count > 0);
  return (
    <Panel title={t("ds.quality")} sub={`${q.passed} ✓ · ${q.failed} ✗`}>
      {bad.length === 0 ? <p className="text-[13px] text-ok">{t("ds.qualityOk")}</p> : (
        <ul className="space-y-3">{bad.map((c) => (
          <li key={c.check} className="text-[13px]"><p className="flex items-center gap-2"><CircleAlert className="h-4 w-4 text-sev-high" aria-hidden /><b>{c.count}</b> {c.description}</p>
            <p className="num pl-6 text-[12px] text-paper-mute">{c.examples.join(", ")}</p></li>))}</ul>)}
    </Panel>
  );
}
