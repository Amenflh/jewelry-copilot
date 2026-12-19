"use client";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { Bot, CornerDownLeft, Layers, Search } from "lucide-react";
import { useApp } from "@/lib/app";
import { NAV } from "./Shell";

/** Ctrl/⌘ K: jump to any page, open an order or lot by reference, or hand the sentence to the copilot. */
export function CommandPalette() {
  const { t, lang } = useApp();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const [sel, setSel] = useState(0);
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => {
    const k = (e: KeyboardEvent) => { if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") { e.preventDefault(); setOpen((o) => !o); setQ(""); setSel(0); } else if (e.key === "Escape") setOpen(false); };
    const o = () => { setOpen(true); setQ(""); setSel(0); };
    window.addEventListener("keydown", k); window.addEventListener("open-palette", o);
    return () => { window.removeEventListener("keydown", k); window.removeEventListener("open-palette", o); };
  }, []);
  useEffect(() => { if (open) setTimeout(() => input.current?.focus(), 30); }, [open]);
  const items = useMemo(() => {
    const v = q.trim(); const up = v.toUpperCase();
    const pages = NAV.flatMap((g) => g.items).map((i) => ({ label: t(i.key), hint: i.href, icon: i.icon, run: () => router.push(i.href) })).filter((i) => !v || i.label.toLowerCase().includes(v.toLowerCase()));
    const dyn: typeof pages = []; const ask: typeof pages = [];
    if (/^MO-\d{4}-\d{4}$/.test(up)) dyn.push({ label: `${lang === "fr" ? "Ouvrir l'ordre" : "Open order"} ${up}`, hint: "production", icon: Layers, run: () => router.push(`/production?order=${up}`) });
    if (/^(AU\d{2}|AG925)-\d{4}$/.test(up)) dyn.push({ label: `${lang === "fr" ? "Tracer le lot" : "Trace lot"} ${up}`, hint: "traceability", icon: Layers, run: () => router.push(`/traceability?lot=${up}`) });
    if (v.length > 3) ask.push({ label: `${lang === "fr" ? "Demander au copilote" : "Ask the copilot"} : « ${v} »`, hint: "AI", icon: Bot, run: () => router.push(`/copilot?q=${encodeURIComponent(v)}`) });
    return [...dyn, ...pages, ...ask];
  }, [q, t, lang, router]);
  if (!open) return null;
  const go = (i: number) => { items[i]?.run(); setOpen(false); };
  return (
    <div className="fixed inset-0 z-[60] grid place-items-start justify-center bg-black/55 p-4 pt-[14vh] backdrop-blur-sm" role="dialog" aria-modal="true" aria-label="Command palette" onClick={() => setOpen(false)}>
      <div className="animate-rise w-full max-w-xl overflow-hidden rounded-2xl border border-gold-deep bg-ink-2 shadow-2xl" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center gap-3 border-b border-line px-4"><Search className="h-4 w-4 text-gold" aria-hidden />
          <input ref={input} value={q} onChange={(e) => { setQ(e.target.value); setSel(0); }} onKeyDown={(e) => { if (e.key === "ArrowDown") { e.preventDefault(); setSel((s) => Math.min(items.length - 1, s + 1)); } else if (e.key === "ArrowUp") { e.preventDefault(); setSel((s) => Math.max(0, s - 1)); } else if (e.key === "Enter") go(sel); }}
            className="w-full bg-transparent py-4 text-[15px] outline-none placeholder:text-paper-mute" placeholder={lang === "fr" ? "Page, MO-2026-0007, AU24-0318 ou une question…" : "Page, MO-2026-0007, AU24-0318 or a question…"} aria-label="Search" /></div>
        <ul className="max-h-[50vh] overflow-y-auto p-2" role="listbox">
          {items.map((it, i) => <li key={it.label + i} role="option" aria-selected={i === sel}><button onMouseEnter={() => setSel(i)} onClick={() => go(i)} className={`flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-left text-[14px] ${i === sel ? "bg-gold-wash text-gold-bright" : "text-paper-dim"}`}><it.icon className="h-4 w-4 shrink-0" aria-hidden /><span className="truncate">{it.label}</span><span className="ml-auto text-[11.5px] text-paper-mute">{it.hint}</span>{i === sel && <CornerDownLeft className="h-3.5 w-3.5" aria-hidden />}</button></li>)}
          {items.length === 0 && <li className="px-3 py-6 text-center text-[13px] text-paper-mute">—</li>}
        </ul>
      </div>
    </div>
  );
}
