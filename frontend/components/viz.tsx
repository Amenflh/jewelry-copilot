"use client";
import { ReactNode, useId } from "react";
import { CountUp, useInView } from "./motion";

/** Animated radial gauge (value 0..max). Fills when scrolled into view. */
export function Gauge({ value, max = 100, label, format, color = "rgb(var(--gold))", size = 132, sub }: { value: number | null; max?: number; label: string; format: (n: number) => string; color?: string; size?: number; sub?: string }) {
  const [ref, seen] = useInView<HTMLDivElement>("0px");
  const r = 52, C = 2 * Math.PI * r, arc = C * 0.75;
  const p = value === null ? 0 : Math.max(0, Math.min(1, value / max));
  return (
    <div ref={ref} className="flex flex-col items-center text-center">
      <div className="relative" style={{ width: size, height: size }}>
        <svg viewBox="0 0 120 120" width={size} height={size} role="img" aria-label={`${label}: ${value === null ? "—" : format(value)}`} style={{ transform: "rotate(135deg)" }}>
          <circle cx="60" cy="60" r={r} fill="none" stroke="rgb(var(--line))" strokeWidth="8" strokeLinecap="round" strokeDasharray={`${arc} ${C}`} />
          <circle cx="60" cy="60" r={r} fill="none" stroke={color} strokeWidth="8" strokeLinecap="round" strokeDasharray={`${seen ? arc * p : 0} ${C}`} style={{ transition: "stroke-dasharray 1.6s cubic-bezier(.2,.7,.2,1) .2s", filter: "drop-shadow(0 0 6px rgb(var(--gold) / .45))" }} />
        </svg>
        <div className="absolute inset-0 grid place-items-center"><span className="display text-[24px] font-medium leading-none text-paper"><CountUp value={value} format={format} /></span></div>
      </div>
      <p className="-mt-2 text-[12.5px] font-medium text-paper-dim">{label}</p>
      {sub && <p className="text-[11.5px] text-paper-mute">{sub}</p>}
    </div>
  );
}

/** Self-drawing area sparkline. */
export function Spark({ data, color = "rgb(var(--gold))", height = 44, className = "" }: { data: number[]; color?: string; height?: number; className?: string }) {
  const id = useId().replace(/:/g, "");
  const [ref, seen] = useInView<HTMLDivElement>("0px");
  if (data.length < 2) return <div ref={ref} style={{ height }} />;
  const W = 200, H = 50, mx = Math.max(...data), mn = Math.min(...data), span = mx - mn || 1;
  const pts = data.map((v, i) => [(i / (data.length - 1)) * W, H - 4 - ((v - mn) / span) * (H - 10)]);
  const line = pts.map(([x, y], i) => `${i ? "L" : "M"}${x.toFixed(1)} ${y.toFixed(1)}`).join(" ");
  return (
    <div ref={ref} className={className} style={{ height }}>
      <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" width="100%" height="100%" aria-hidden>
        <defs><linearGradient id={id} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor={color} stopOpacity=".35" /><stop offset="1" stopColor={color} stopOpacity="0" /></linearGradient></defs>
        <path d={`${line} L${W} ${H} L0 ${H} Z`} fill={`url(#${id})`} style={{ opacity: seen ? 1 : 0, transition: "opacity 1s .6s" }} />
        <path d={line} fill="none" stroke={color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" pathLength={1} style={{ strokeDasharray: 1, strokeDashoffset: seen ? 0 : 1, transition: "stroke-dashoffset 1.6s cubic-bezier(.2,.7,.2,1) .1s", vectorEffect: "non-scaling-stroke" }} />
      </svg>
    </div>
  );
}

/** Donut with legend. */
export function Donut({ items, size = 120, center }: { items: { label: string; value: number; color: string }[]; size?: number; center?: ReactNode }) {
  const [ref, seen] = useInView<HTMLDivElement>("0px");
  const total = items.reduce((s, i) => s + i.value, 0) || 1;
  const r = 40, C = 2 * Math.PI * r;
  let acc = 0;
  return (
    <div ref={ref} className="flex items-center gap-5">
      <div className="relative shrink-0" style={{ width: size, height: size }}>
        <svg viewBox="0 0 100 100" width={size} height={size} role="img" aria-label={items.map((i) => `${i.label} ${i.value}`).join(", ")} style={{ transform: "rotate(-90deg)" }}>
          <circle cx="50" cy="50" r={r} fill="none" stroke="rgb(var(--line-soft))" strokeWidth="13" />
          {items.map((i) => { const len = (i.value / total) * C; const off = acc; acc += len; return <circle key={i.label} cx="50" cy="50" r={r} fill="none" stroke={i.color} strokeWidth="13" strokeDasharray={`${seen ? Math.max(0, len - 1.5) : 0} ${C}`} strokeDashoffset={-off} style={{ transition: "stroke-dasharray 1.3s cubic-bezier(.2,.7,.2,1) .2s" }} />; })}
        </svg>
        {center && <div className="absolute inset-0 grid place-items-center text-center">{center}</div>}
      </div>
      <ul className="min-w-0 space-y-1.5 text-[12.5px]">{items.map((i) => <li key={i.label} className="flex items-center gap-2"><span className="h-2.5 w-2.5 shrink-0 rounded-sm" style={{ background: i.color }} /><span className="truncate text-paper-dim">{i.label}</span><b className="num ml-auto pl-3 text-paper">{i.value}</b></li>)}</ul>
    </div>
  );
}

/** Horizontal labelled bars that grow on view. */
export function BarList({ items, color = "rgb(var(--gold))", fmt }: { items: { label: string; value: number; hint?: string }[]; color?: string; fmt?: (n: number) => string }) {
  const [ref, seen] = useInView<HTMLUListElement>("0px");
  const mx = Math.max(...items.map((i) => Math.abs(i.value)), 1);
  return (
    <ul ref={ref} className="space-y-2.5">{items.map((i, n) => (
      <li key={i.label}><div className="mb-1 flex justify-between text-[12.5px]"><span className="text-paper-dim">{i.label}</span><b className="num text-paper">{fmt ? fmt(i.value) : i.value}{i.hint ? <span className="ml-1 font-normal text-paper-mute">{i.hint}</span> : null}</b></div>
        <div className="h-1.5 overflow-hidden rounded bg-line-soft"><div className="h-1.5 rounded" style={{ background: color, width: seen ? `${(Math.abs(i.value) / mx) * 100}%` : 0, transition: `width 1.2s cubic-bezier(.2,.7,.2,1) ${0.1 + n * 0.08}s` }} /></div></li>))}</ul>
  );
}

/** KPI tile: label, animated value, optional sparkline and caption. */
export function Tile({ label, value, format, spark, caption, tone = "gold", icon }: { label: string; value: number | null; format: (n: number) => string; spark?: number[]; caption?: string; tone?: "gold" | "ok" | "crit" | "steel"; icon?: ReactNode }) {
  const col = { gold: "rgb(var(--gold))", ok: "rgb(var(--ok))", crit: "#e8604f", steel: "#6aa7dc" }[tone];
  return (
    <div className="panel flex flex-col justify-between overflow-hidden p-4" style={{ minHeight: 132 }}>
      <div className="flex items-start justify-between gap-2"><p className="text-[12.5px] text-paper-dim">{label}</p>{icon && <span style={{ color: col }}>{icon}</span>}</div>
      <p className="display mt-1 text-[34px] leading-none" style={{ color: col }}><CountUp value={value} format={format} /></p>
      {spark ? <Spark data={spark} color={col} height={34} className="mt-2" /> : <div className="h-[34px]" />}
      {caption && <p className="mt-1 text-[11.5px] text-paper-mute">{caption}</p>}
    </div>
  );
}
