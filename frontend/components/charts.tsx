"use client";
export const AX = { stroke: "rgb(var(--paper-mute))", fontSize: 11, tickLine: false, axisLine: { stroke: "rgb(var(--line))" } } as const;
export const GRID = { stroke: "rgb(var(--line-soft))", strokeDasharray: "3 4", vertical: false } as const;
export const C = { gold: "rgb(var(--gold))", goldBright: "rgb(var(--gold-bright))", steel: "#6aa7dc", ok: "#4fb88a", crit: "#e8604f", high: "#e39446", mute: "#7e8ba6" };

type TipProps = { active?: boolean; payload?: { name: string; value: number | string; color: string }[]; label?: string; fmt?: (name: string, v: number | string) => string };
export function ChartTip({ active, payload, label, fmt }: TipProps) {
  if (!active || !payload?.length) return null;
  return (
    <div className="rounded-md border border-line bg-ink-3 px-3 py-2 text-[12px] shadow-lg">
      <div className="mb-1 text-paper-dim num">{label}</div>
      {payload.map((p) => (
        <div key={p.name} className="flex items-center gap-2 num"><span className="h-2 w-2 rounded-sm" style={{ background: p.color }} />{p.name}: <b className="text-paper">{fmt ? fmt(p.name, p.value) : p.value}</b></div>
      ))}
    </div>
  );
}
