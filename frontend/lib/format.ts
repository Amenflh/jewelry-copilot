// Display formatting only. Every figure shown is computed by the backend.
export function num(v: string | number | null | undefined, lang: string, digits = 2): string {
  if (v === null || v === undefined || v === "") return "—";
  const n = Number(v);
  if (!Number.isFinite(n)) return String(v);
  return new Intl.NumberFormat(lang === "fr" ? "fr-FR" : "en-GB", { minimumFractionDigits: digits, maximumFractionDigits: digits }).format(n);
}
export function int(v: number | string | null | undefined, lang: string) { return num(v, lang, 0); }
export function date(v: string | null | undefined, lang: string, short = false): string {
  if (!v) return "—";
  const d = new Date(v + (v.length === 10 ? "T00:00:00" : ""));
  return d.toLocaleDateString(lang === "fr" ? "fr-FR" : "en-GB", short ? { day: "2-digit", month: "short" } : { day: "2-digit", month: "short", year: "numeric" });
}
export const SEV_ORDER = ["critical", "high", "medium", "low"] as const;
export const SEV_COLOR: Record<string, string> = { critical: "#e8604f", high: "#e39446", medium: "#6aa7dc", low: "#7e8ba6" };
