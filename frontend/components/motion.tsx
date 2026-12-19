"use client";
import { CSSProperties, ReactNode, useEffect, useRef, useState } from "react";

const reduced = () => typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/** True once the element has entered the viewport (one-shot). */
export function useInView<T extends HTMLElement>(margin = "0px 0px -8% 0px") {
  const ref = useRef<T>(null);
  const [seen, setSeen] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el || seen) return;
    if (reduced() || typeof IntersectionObserver === "undefined") { setSeen(true); return; }
    const io = new IntersectionObserver((es) => { if (es.some((e) => e.isIntersecting)) { setSeen(true); io.disconnect(); } }, { rootMargin: margin, threshold: 0.06 });
    io.observe(el);
    return () => io.disconnect();
  }, [seen, margin]);
  return [ref, seen] as const;
}

type Variant = "auto" | "up" | "left" | "right" | "zoom" | "fade";
/** Scroll reveal. `lazy` mounts children only when visible, so charts animate on arrival. */
export function Reveal({ children, variant = "up", delay = 0, className = "", lazy = false, minH, as: Tag = "div" }: { children: ReactNode; variant?: Variant; delay?: number; className?: string; lazy?: boolean; minH?: number; as?: "div" | "section" | "li" }) {
  const [ref, seen] = useInView<HTMLElement>();
  const style = { "--d": `${delay}ms`, ...(lazy && !seen && minH ? { minHeight: minH } : {}) } as CSSProperties;
  const T = Tag as "div";
  return <T ref={ref as React.RefObject<HTMLDivElement>} data-v={variant} className={`rv ${seen ? "in" : ""} ${className}`} style={style}>{lazy && !seen ? null : children}</T>;
}

/** Mounts children only once scrolled into view (for Recharts entrance animations). */
export function WhenVisible({ children, minH = 200 }: { children: ReactNode; minH?: number }) {
  const [ref, seen] = useInView<HTMLDivElement>("0px 0px -4% 0px");
  return <div ref={ref} style={{ minHeight: seen ? undefined : minH }}>{seen ? children : null}</div>;
}

/** Animates a number from 0 to `value` when visible. `format` renders each frame. */
export function CountUp({ value, format, duration = 1400 }: { value: number | null; format: (n: number) => string; duration?: number }) {
  const [ref, seen] = useInView<HTMLSpanElement>("0px");
  const [n, setN] = useState(0);
  useEffect(() => {
    if (!seen || value === null) return;
    if (reduced()) { setN(value); return; }
    let raf = 0; const t0 = performance.now();
    const step = (t: number) => {
      const p = Math.max(0, Math.min(1, (t - t0) / duration)); // rAF timestamps can precede t0: never go negative
      setN(value * (1 - Math.pow(1 - p, 4)));
      if (p < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [seen, value, duration]);
  return <span ref={ref} className="num">{value === null ? "—" : format(seen ? n : 0)}</span>;
}

/** Horizontal bar that grows to `pct` when visible. */
export function GrowBar({ pct, className = "bg-gold" }: { pct: number; className?: string }) {
  const [ref, seen] = useInView<HTMLDivElement>("0px");
  return <div ref={ref} className="h-1.5 overflow-hidden rounded bg-ink" aria-hidden><div className={`h-1.5 rounded ${className}`} style={{ width: seen ? `${Math.max(0, Math.min(100, pct))}%` : 0, transition: "width 1.2s cubic-bezier(.2,.7,.2,1) .15s" }} /></div>;
}

/** Thin gold progress line tied to page scroll + spotlight position on panels + parallax variables. */
export function ScrollEffects() {
  useEffect(() => {
    const bar = document.getElementById("scroll-progress");
    let raf = 0;
    const onScroll = () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => {
        const h = document.documentElement;
        const p = h.scrollHeight - h.clientHeight > 0 ? h.scrollTop / (h.scrollHeight - h.clientHeight) : 0;
        if (bar) bar.style.transform = `scaleX(${p})`;
        h.style.setProperty("--sy", String(h.scrollTop));
      });
    };
    let moveRaf = 0; let last: PointerEvent | null = null;
    const onMove = () => {
      moveRaf = 0;
      const e = last; if (!e) return;
      const el = (e.target as HTMLElement | null)?.closest<HTMLElement>(".panel");
      // release any panel the pointer has left
      document.querySelectorAll<HTMLElement>(".panel[data-tilt]").forEach((p) => { if (p !== el) { p.style.setProperty("--rx", "0deg"); p.style.setProperty("--ry", "0deg"); delete p.dataset.tilt; } });
      if (!el) return;
      const r = el.getBoundingClientRect();
      el.style.setProperty("--mx", `${e.clientX - r.left}px`); el.style.setProperty("--my", `${e.clientY - r.top}px`);
      el.style.setProperty("--ry", `${((e.clientX - r.left) / r.width - 0.5) * 5}deg`); el.style.setProperty("--rx", `${-((e.clientY - r.top) / r.height - 0.5) * 4}deg`);
      el.dataset.tilt = "1";
    };
    const onPointer = (e: PointerEvent) => { last = e; if (!moveRaf) moveRaf = requestAnimationFrame(onMove); };
    // Any bare .panel (not already inside a Reveal) gets the same scroll reveal automatically.
    const io = typeof IntersectionObserver === "undefined" ? null : new IntersectionObserver((es) => es.forEach((e) => { if (e.isIntersecting) { e.target.classList.add("in"); io?.unobserve(e.target); } }), { rootMargin: "0px 0px -8% 0px", threshold: 0.06 });
    const tag = () => {
      if (!io || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
      document.querySelectorAll<HTMLElement>("main .panel:not([data-auto])").forEach((el) => {
        el.dataset.auto = "1";
        if (el.closest(".rv")) return;
        el.classList.add("rv"); el.dataset.v = "auto"; io.observe(el);
      });
    };
    tag();
    // The DOM changes constantly (charts, tables, spinners): coalesce those mutations into one scan per frame.
    let tagRaf = 0;
    const mo = new MutationObserver(() => { if (!tagRaf) tagRaf = requestAnimationFrame(() => { tagRaf = 0; tag(); }); });
    mo.observe(document.body, { childList: true, subtree: true });
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("pointermove", onPointer, { passive: true });
    return () => { mo.disconnect(); io?.disconnect(); window.removeEventListener("scroll", onScroll); window.removeEventListener("pointermove", onPointer); cancelAnimationFrame(raf); cancelAnimationFrame(moveRaf); cancelAnimationFrame(tagRaf); };
  }, []);
  return <div aria-hidden className="pointer-events-none fixed inset-x-0 top-0 z-50 h-[2px]"><div id="scroll-progress" className="h-full origin-left bg-gradient-to-r from-gold-deep via-gold-bright to-gold" style={{ transform: "scaleX(0)" }} /></div>;
}
