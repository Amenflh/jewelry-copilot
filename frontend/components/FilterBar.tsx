"use client";
import { RotateCcw } from "lucide-react";
import { useApp } from "@/lib/app";

export function FilterBar({ show = ["date", "material", "product", "supplier", "order"] }: { show?: string[] }) {
  const { t, lang, meta, filters, setFilters, companyId } = useApp();
  const set = (k: keyof typeof filters, v: string) => setFilters({ ...filters, [k]: v });
  const dirty = Object.values(filters).some(Boolean);
  const products = meta?.products.filter((p) => !companyId || p.company_id === companyId) ?? [];
  const suppliers = meta?.suppliers.filter((s) => !companyId || s.company_id === companyId) ?? [];
  const label = "flex flex-col gap-1 text-[12px] text-paper-mute";
  return (
    <div className="mb-6 flex flex-wrap items-end gap-3 rounded-panel border border-line-soft bg-ink-2/60 px-4 py-3" role="group" aria-label={t("filters")}>
      {show.includes("date") && (<>
        <label className={label}>{t("filters.from")}<input type="date" className="field" value={filters.date_from} onChange={(e) => set("date_from", e.target.value)} /></label>
        <label className={label}>{t("filters.to")}<input type="date" className="field" value={filters.date_to} onChange={(e) => set("date_to", e.target.value)} /></label>
      </>)}
      {show.includes("material") && (
        <label className={label}>{t("filters.material")}
          <select className="field" value={filters.material} onChange={(e) => set("material", e.target.value)}>
            <option value="">{t("filters.all")}</option>
            {meta?.materials.filter((m) => m.category !== "gemstone").map((m) => <option key={m.code} value={m.code}>{m.code} · {lang === "fr" ? m.name_fr : m.name_en}</option>)}
          </select>
        </label>)}
      {show.includes("product") && (
        <label className={label}>{t("filters.product")}
          <select className="field" value={filters.product} onChange={(e) => set("product", e.target.value)}>
            <option value="">{t("filters.all")}</option>
            {products.map((p) => <option key={p.code} value={p.code}>{p.code} · {lang === "fr" ? p.name_fr : p.name_en}</option>)}
          </select>
        </label>)}
      {show.includes("supplier") && (
        <label className={label}>{t("filters.supplier")}
          <select className="field max-w-[220px]" value={filters.supplier} onChange={(e) => set("supplier", e.target.value)}>
            <option value="">{t("filters.all")}</option>
            {suppliers.map((s) => <option key={s.code} value={s.code}>{s.code} · {s.name.replace(" (fictif)", "")}</option>)}
          </select>
        </label>)}
      {show.includes("order") && (
        <label className={label}>{t("filters.order")}
          <input className="field w-[150px]" placeholder="MO-2026-0007" value={filters.order} onChange={(e) => set("order", e.target.value.toUpperCase())} />
        </label>)}
      {dirty && <button className="btn" onClick={() => setFilters({ date_from: "", date_to: "", material: "", product: "", supplier: "", order: "" })}><RotateCcw className="h-3.5 w-3.5" aria-hidden />{t("filters.reset")}</button>}
    </div>
  );
}
