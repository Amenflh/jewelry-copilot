"use client";
import { useApp } from "@/lib/app";
import { num } from "@/lib/format";

export type Metal = {
  issued_g: string; returned_g: string; committed_g: string; incorporated_g: string | null; recovered_g: string; reusable_scrap_g: string; gap_g: string | null;
  normal_loss_allowance_g: string; tolerance_g: string; normal_loss_explained_g: string | null; measurement_difference_g: string | null; unexplained_g: string | null;
  unexplained_pct: string | null; yield_pct: string | null; bom_requirement_g: string; fine_metal_committed_g: string | null;
};

// The signature element: committed metal as one bar, split into where every gram went.
export function WeightBalance({ m }: { m: Metal }) {
  const { t, lang } = useApp();
  const committed = Number(m.committed_g) || 1;
  const parts = [
    { key: "rc.incorporated", v: m.incorporated_g, color: "#c9a24b" },
    { key: "rc.scrap", v: m.reusable_scrap_g, color: "#6aa7dc" },
    { key: "rc.recovered", v: m.recovered_g, color: "#4fb88a" },
    { key: "rc.normal", v: m.normal_loss_explained_g, color: "#7e8ba6" },
    { key: "rc.measure", v: m.measurement_difference_g, color: "#3d4f73" },
    { key: "rc.unexpl", v: m.unexplained_g, color: "#e8604f" },
  ].filter((p) => p.v !== null && Number(p.v) > 0);
  return (
    <div>
      <div className="flex h-11 w-full origin-left animate-sweep overflow-hidden rounded-md border border-line bg-ink" role="img"
        aria-label={parts.map((p) => `${t(p.key)} ${num(p.v, lang)} g`).join(", ")}>
        {parts.map((p) => (
          <div key={p.key} style={{ width: `${(Number(p.v) / committed) * 100}%`, background: p.key === "rc.unexpl" ? `repeating-linear-gradient(135deg, ${p.color}, ${p.color} 5px, #b9483a 5px, #b9483a 10px)` : p.color, minWidth: Number(p.v) > 0 ? 3 : 0 }}
            title={`${t(p.key)}: ${num(p.v, lang)} g`} />
        ))}
      </div>
      <ul className="mt-3 grid gap-x-6 gap-y-1.5 sm:grid-cols-2 lg:grid-cols-3">
        {parts.map((p) => (
          <li key={p.key} className="flex items-center gap-2 text-[13px]">
            <span className="h-2.5 w-2.5 rounded-sm" style={{ background: p.color }} />
            <span className="text-paper-dim">{t(p.key)}</span>
            <b className="ml-auto num">{num(p.v, lang)} g</b>
            <span className="w-14 text-right text-[12px] text-paper-mute num">{num((Number(p.v) / committed) * 100, lang, 1)} %</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
