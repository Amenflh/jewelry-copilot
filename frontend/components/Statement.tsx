"use client";
import { ReactNode, useEffect, useRef } from "react";

/** Big text block without any background: extruded 3D lettering that tilts and drifts with scroll. */
export function Statement({ eyebrow, children, sub, align = "left" }: { eyebrow?: string; children: ReactNode; sub?: ReactNode; align?: "left" | "right" | "center" }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = ref.current; if (!el || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    let raf = 0;
    const tick = () => {
      raf = 0; const r = el.getBoundingClientRect(); const vh = window.innerHeight;
      const p = Math.max(-1, Math.min(1, ((r.top + r.height / 2) - vh / 2) / (vh / 2)));   // +1 below centre, -1 above
      el.style.setProperty("--rx", `${p * 26}deg`); el.style.setProperty("--tz", `${-Math.abs(p) * 80}px`); el.style.setProperty("--tx", `${p * (align === "right" ? -40 : 40) * (window.innerWidth < 640 ? 0.25 : 1)}px`); el.style.setProperty("--o", String(1 - Math.abs(p) * 0.65));
    };
    const on = () => { if (!raf) raf = requestAnimationFrame(tick); };
    tick(); window.addEventListener("scroll", on, { passive: true }); window.addEventListener("resize", on);
    return () => { window.removeEventListener("scroll", on); window.removeEventListener("resize", on); cancelAnimationFrame(raf); };
  }, [align]);
  return (
    <div className={`overflow-x-clip py-10 ${align === "right" ? "text-right" : align === "center" ? "text-center" : ""}`} style={{ perspective: "1000px" }}>
      <div ref={ref} className="statement" style={{ transformOrigin: align === "right" ? "100% 50%" : "0 50%" }}>
        {eyebrow && <p className="mb-3 text-[13px] font-semibold uppercase tracking-[.34em] text-gold">{eyebrow}</p>}
        <h2 className="text3d display text-[40px] font-medium leading-[1.05] sm:text-[64px]">{children}</h2>
        {sub && <p className={`mt-4 max-w-2xl text-[15.5px] text-paper-dim ${align === "right" ? "ml-auto" : align === "center" ? "mx-auto" : ""}`}>{sub}</p>}
      </div>
    </div>
  );
}
