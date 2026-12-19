"use client";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { FormEvent, ReactNode, useEffect, useState } from "react";
import { Activity, TrendingUp, Bot, Database, ScanEye, FileText, Gem, History, Layers, LayoutDashboard, LogOut, Menu, PanelLeftClose, PanelLeftOpen, Brain, Moon, Presentation, Sun, Scale, Search, Settings, ShieldAlert, X } from "lucide-react";
import { ApiError, prefetchApi, useApi } from "@/lib/api";
import { useApp } from "@/lib/app";
import { date } from "@/lib/format";
import { ErrorBox } from "./ui";
import { Logo } from "./Logo";
import { ScrollEffects } from "./motion";
import { Footer } from "./Footer";
import { CommandPalette } from "./CommandPalette";

export const NAV = [
  { group: "nav.group.analyse", items: [
    { href: "/presentation", key: "nav.presentation", icon: Presentation },
    { href: "/", key: "nav.overview", icon: LayoutDashboard },
    { href: "/traceability", key: "nav.traceability", icon: Layers },
    { href: "/production", key: "nav.production", icon: Activity },
    { href: "/reconciliation", key: "nav.reconciliation", icon: Scale },
    { href: "/anomalies", key: "nav.anomalies", icon: ShieldAlert },
    { href: "/copilot", key: "nav.copilot", icon: Bot },
    { href: "/intelligence", key: "nav.intelligence", icon: Brain },
    { href: "/vision", key: "nav.vision", icon: ScanEye },
    { href: "/forecast", key: "nav.forecast", icon: TrendingUp },
  ] },
  { group: "nav.group.platform", items: [
    { href: "/reports", key: "nav.reports", icon: FileText },
    { href: "/data-sources", key: "nav.sources", icon: Database },
    { href: "/sync-history", key: "nav.history", icon: History },
    { href: "/settings", key: "nav.settings", icon: Settings },
  ] },
];

/** Data each page needs first: fetched when the pointer or focus reaches its link, so the page paints from cache on arrival. */
const WARM: Record<string, [string, boolean][]> = {
  "/": [["/kpis", true], ["/materials/statistics", true], ["/overview/value-chain", true]],
  "/production": [["/production/orders", true], ["/production/work-centers", true], ["/quality/statistics", true], ["/overview/value-chain", true]],
  "/reconciliation": [["/reconciliation/summary", true], ["/overview/value-chain", true]],
  "/anomalies": [["/anomalies", true], ["/overview/value-chain", true]],
  "/intelligence": [["/copilot/status", false], ["/reconciliation/summary", true], ["/reports/summary", true]],
  "/copilot": [["/copilot/status", false]],
  "/reports": [["/reports/summary", true], ["/overview/value-chain", true]],
  "/vision": [["/vision/status", false]],
  "/sync-history": [["/sync/history", false]],
  "/traceability": [["/traceability/lots", true]],
};

function useWarm() {
  const { scope } = useApp();
  return (href: string) => () => {
    for (const [p, scoped] of WARM[href] ?? []) {
      if (p === "/production/orders") prefetchApi(p, { ...scope, limit: 200 });
      else if (p === "/reconciliation/summary" && href === "/reconciliation") prefetchApi(p, { ...scope, limit: 100 });
      else if (p === "/traceability/lots") prefetchApi(p, { limit: 60, lang: scope.lang, company_id: scope.company_id });
      else if (p === "/sync/history") prefetchApi(p, { limit: 30 });
      else prefetchApi(p, scoped ? scope : undefined);
    }
  };
}

function Nav({ onNavigate }: { onNavigate?: () => void }) {
  const { t } = useApp();
  const path = usePathname();
  const warm = useWarm();
  return (
    <nav aria-label="Main" className="flex-1 space-y-6 overflow-y-auto px-3 py-4">
      {NAV.map((g) => (
        <div key={g.group}>
          <p className="px-2 pb-1.5 text-[12px] text-paper-mute">{t(g.group)}</p>
          <ul className="space-y-0.5">
            {g.items.map(({ href, key, icon: Icon }) => {
              const active = href === "/" ? path === "/" : path.startsWith(href);
              return (
                <li key={href}>
                  <Link href={href} onClick={onNavigate} onMouseEnter={warm(href)} onFocus={warm(href)} onTouchStart={warm(href)} aria-current={active ? "page" : undefined}
                    className={`group flex items-center gap-2.5 rounded-md px-2.5 py-2 text-[13.5px] transition-colors ${active ? "bg-gold-wash text-gold-bright" : "text-paper-dim hover:bg-ink-3 hover:text-paper"}`}>
                    <Icon className={`h-4 w-4 ${active ? "text-gold" : "text-paper-mute group-hover:text-paper-dim"}`} aria-hidden />
                    {t(key)}
                    {active && <span className="ml-auto h-4 w-0.5 rounded bg-gold" />}
                  </Link>
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </nav>
  );
}

function Brand({ compact = false }: { compact?: boolean }) {
  return (
    <Link href="/" className="flex items-center gap-3" aria-label="SOFABI Jawelry">
      <Logo size={compact ? 30 : 36} />
      <span className="leading-none">
        <span className="block text-[19px] font-extrabold uppercase tracking-[.2em] text-paper">SOFABI</span>
        <span className="mt-1 block text-[11px] uppercase tracking-[.42em] text-gold">Jawelry</span>
      </span>
    </Link>
  );
}

export function DataModePill() {
  const { t, meta } = useApp();
  const live = meta ? !meta.data_mode.startsWith("DEMO") : false;
  return (
    <span title={live ? t("mode.live.long") : t("mode.demo.long")} className={`inline-flex items-center gap-1.5 rounded border px-2 py-1 text-[12px] font-semibold ${live ? "border-ok/50 text-ok" : "border-gold-deep text-gold-bright"}`}>
      <span className={`h-1.5 w-1.5 rounded-full ${live ? "bg-ok" : "bg-gold"}`} />{live ? t("mode.live") : t("mode.demo")}
    </span>
  );
}

const TOP_LINKS = [["/presentation", "nav.presentation"], ["/", "nav.overview"], ["/production", "nav.production"], ["/anomalies", "nav.anomalies"], ["/intelligence", "nav.intelligence"], ["/reports", "nav.reports"]] as const;

function ThemeToggle() {
  const { t } = useApp();
  const [light, setLight] = useState(false);
  useEffect(() => { setLight(document.documentElement.dataset.theme === "light"); }, []);
  const flip = () => {
    const next = !light; setLight(next);
    document.documentElement.classList.add("theme-anim");
    if (next) document.documentElement.dataset.theme = "light"; else delete document.documentElement.dataset.theme;
    try { window.localStorage.setItem("jic_theme", next ? "light" : "dark"); } catch { /* ignore */ }
    window.setTimeout(() => document.documentElement.classList.remove("theme-anim"), 500);
  };
  return <button onClick={flip} aria-pressed={light} aria-label={t("top.theme")} title={t("top.theme")} className="btn h-10 w-10 justify-center rounded-full p-0">{light ? <Moon className="h-[18px] w-[18px]" /> : <Sun className="h-[18px] w-[18px]" />}</button>;
}

function Header({ onToggle, collapsed, scrolled }: { onToggle: () => void; collapsed: boolean; scrolled: boolean }) {
  const { t, lang, setLang, meta } = useApp();
  const path = usePathname();
  const signOut = () => { window.localStorage.removeItem("jic_api_key"); window.location.assign("/login"); };
  return (
    <header className={`${path === "/" && !scrolled ? "dark-zone " : ""}fixed inset-x-0 top-0 z-40 flex h-16 items-center gap-4 px-4 transition-[background-color,backdrop-filter,border-color] duration-500 lg:px-8 ${scrolled ? "border-b border-line bg-ink/80 backdrop-blur-xl" : "border-b border-transparent bg-gradient-to-b from-ink/70 to-transparent"}`}>
      <button className="btn h-10 w-10 justify-center rounded-full p-0" onClick={onToggle} aria-label={t("top.sidebar")} aria-expanded={!collapsed} title={t("top.sidebar")}>
        <span className="hidden lg:block">{collapsed ? <PanelLeftOpen className="h-[18px] w-[18px]" /> : <PanelLeftClose className="h-[18px] w-[18px]" />}</span>
        <Menu className="h-[18px] w-[18px] lg:hidden" />
      </button>
      <Brand />
      <nav aria-label="Top" className="mx-auto hidden items-center gap-7 xl:flex">
        {TOP_LINKS.map(([href, key]) => {
          const active = href === "/" ? path === "/" : path.startsWith(href);
          return <Link key={href} href={href} aria-current={active ? "page" : undefined} className={`relative py-1 text-[13px] font-medium uppercase tracking-[.08em] transition-colors after:absolute after:inset-x-0 after:-bottom-0.5 after:h-px after:origin-left after:scale-x-0 after:bg-gold after:transition-transform hover:text-paper hover:after:scale-x-100 ${active ? "text-gold-bright after:scale-x-100" : "text-paper-dim"}`}>{t(key)}</Link>;
        })}
      </nav>
      <div className="ml-auto flex items-center gap-3 xl:ml-0">
        <span className="hidden items-center gap-1.5 text-[12px] text-paper-mute md:inline-flex"><Gem className="h-3.5 w-3.5 text-gold" aria-hidden /><span className="text-paper-dim">{meta?.role ?? "—"}</span></span>
        <ThemeToggle />
        {meta?.auth_mode === "api_key" && <button onClick={signOut} aria-label={t("login.logout")} title={t("login.logout")} className="btn h-10 w-10 justify-center rounded-full p-0"><LogOut className="h-[18px] w-[18px]" /></button>}
        <div className="flex overflow-hidden rounded-md border border-line text-[12px]" role="group" aria-label="Language">
          {(["fr", "en"] as const).map((l) => (
            <button key={l} onClick={() => setLang(l)} aria-pressed={lang === l} className={`px-3 py-2 font-semibold tracking-wider ${lang === l ? "bg-gold text-ink" : "text-paper-dim hover:bg-ink-3"}`}>{l.toUpperCase()}</button>
          ))}
        </div>
      </div>
    </header>
  );
}

function SubHeader({ scrolled }: { scrolled: boolean }) {
  const { t, lang, meta, companyId, setCompanyId } = useApp();
  const pathname = usePathname();
  const router = useRouter();
  const [q, setQ] = useState("");
  const submit = (e: FormEvent) => {
    e.preventDefault();
    const v = q.trim().toUpperCase();
    if (!v) return;
    if (/^MO-/.test(v)) router.push(`/production?order=${encodeURIComponent(v)}`);
    else router.push(`/traceability?lot=${encodeURIComponent(v)}`);
    setQ("");
  };
  return (
    <div className={`${pathname === "/" && !scrolled ? "dark-zone " : ""}fixed inset-x-0 top-16 z-30 flex h-14 items-center gap-3 px-4 transition-[background-color,backdrop-filter] duration-500 lg:px-8 ${scrolled ? "border-b border-line-soft bg-ink-2/75 backdrop-blur-xl" : "bg-ink/20 backdrop-blur-[2px]"}`}>
      <form onSubmit={submit} role="search" className="relative min-w-[160px] max-w-md flex-1">
        <Search className="pointer-events-none absolute left-3 top-[9px] h-4 w-4 text-paper-mute" aria-hidden />
        <input className="field w-full rounded-full bg-ink/60 pl-9" value={q} onChange={(e) => setQ(e.target.value)} placeholder={t("top.search")} aria-label={t("top.search")} />
      </form>
      <label className="flex items-center gap-2 text-[12px] text-paper-mute">
        <span className="sr-only">{t("top.company")}</span>
        <select className="field max-w-[150px] rounded-full bg-ink/60 sm:max-w-[240px]" value={companyId ?? ""} onChange={(e) => setCompanyId(e.target.value ? Number(e.target.value) : null)} aria-label={t("top.company")}>
          <option value="">{t("top.allCompanies")}</option>
          {meta?.companies.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </select>
      </label>
      <button onClick={() => window.dispatchEvent(new Event("open-palette"))} className="hidden items-center gap-2 rounded-full border border-line bg-ink/50 px-3 py-1.5 text-[12px] text-paper-mute transition-colors hover:border-gold-deep hover:text-paper lg:flex" aria-label="Command palette"><kbd className="num">Ctrl K</kbd></button>
      <div className="ml-auto hidden items-center gap-4 md:flex">
        {meta && <span className="text-[12px] text-paper-mute">{t("top.asOf")}: <span className="num text-paper-dim">{date(meta.as_of, lang)}</span></span>}
        <SyncPulse />
      </div>
    </div>
  );
}

/** Heartbeat of the Odoo → analytical DB pipeline: last synchronization, live from /sync/history. */
function SyncPulse() {
  const { t } = useApp();
  const { data } = useApi<{ runs: { id: number; status: string; started_at: string }[] }>("/sync/history", { limit: 1 });
  const r = data?.runs?.[0];
  const ok = r?.status === "ok";
  return (
    <Link href="/sync-history" title={t("sync.pulse.tip")} className="flex items-center gap-2 rounded-full border border-line bg-ink/50 px-3 py-1.5 text-[12px] text-paper-dim transition-colors hover:border-gold-deep hover:text-paper">
      <span className="relative flex h-2 w-2"><span className={`absolute inline-flex h-full w-full animate-ping rounded-full opacity-60 ${ok ? "bg-ok" : "bg-sev-high"}`} /><span className={`relative inline-flex h-2 w-2 rounded-full ${ok ? "bg-ok" : "bg-sev-high"}`} /></span>
      Odoo · {r ? `${t("sync.pulse")} #${r.id}` : "…"}
    </Link>
  );
}

const IMMERSIVE = ["/presentation", "/login"];

export function Shell({ children }: { children: ReactNode }) {
  const { t, metaError, reloadMeta } = useApp();
  const [drawer, setDrawer] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const path = usePathname();
  const router = useRouter();
  // A missing or rejected API key sends the visitor to the sign-in page instead of a bare error.
  useEffect(() => { if (metaError === "auth" && !path.startsWith("/login")) router.replace("/login"); }, [metaError, path, router]);
  useEffect(() => { try { setCollapsed(window.localStorage.getItem("jic_sidebar") === "closed"); } catch { /* ignore */ } }, []);
  useEffect(() => {
    const on = () => setScrolled(window.scrollY > 40);
    on(); window.addEventListener("scroll", on, { passive: true });
    return () => window.removeEventListener("scroll", on);
  }, []);
  useEffect(() => { setDrawer(false); }, [path]);
  // A new page opens at its top at once. The global `scroll-behavior: smooth` would otherwise make the browser
  // visibly slide from the old scroll position, which read as a jerky transition.
  useEffect(() => {
    const h = document.documentElement;
    h.style.scrollBehavior = "auto";
    window.scrollTo(0, 0);
    const id = requestAnimationFrame(() => { h.style.scrollBehavior = ""; });
    return () => cancelAnimationFrame(id);
  }, [path]);
  const toggle = () => {
    if (window.matchMedia("(min-width: 1024px)").matches) {
      setCollapsed((c) => { try { window.localStorage.setItem("jic_sidebar", c ? "open" : "closed"); } catch { /* ignore */ } return !c; });
    } else setDrawer(true);
  };
  if (IMMERSIVE.some((p) => path.startsWith(p))) return <><ScrollEffects />{children}</>;
  return (
    <div className="min-h-screen">
      <ScrollEffects /><CommandPalette />
      <Header onToggle={toggle} collapsed={collapsed} scrolled={scrolled} />
      <SubHeader scrolled={scrolled} />
      <aside aria-label="Sidebar" className={`fixed bottom-0 left-0 top-[120px] z-20 hidden w-[248px] flex-col border-r border-line bg-ink-2/80 backdrop-blur-xl transition-transform duration-500 ease-[cubic-bezier(.2,.7,.2,1)] lg:flex ${collapsed ? "-translate-x-full" : "translate-x-0"}`}>
        <Nav />
      </aside>
      {drawer && (
        <div className="fixed inset-0 z-50 lg:hidden" role="dialog" aria-modal="true">
          <div className="absolute inset-0 bg-black/60" onClick={() => setDrawer(false)} />
          <aside className="absolute inset-y-0 left-0 flex w-72 flex-col border-r border-line bg-ink-2">
            <button className="btn absolute right-3 top-3" onClick={() => setDrawer(false)} aria-label="Close"><X className="h-4 w-4" /></button>
            <div className="px-5 py-5"><Brand compact /></div><Nav onNavigate={() => setDrawer(false)} />
          </aside>
        </div>
      )}
      <div className={`min-w-0 transition-[padding] duration-500 ease-[cubic-bezier(.2,.7,.2,1)] ${collapsed ? "lg:pl-0" : "lg:pl-[248px]"}`}>
        <main className="px-4 pb-14 pt-[136px] lg:px-8">
          {metaError ? <ErrorBox error={metaError === "network" ? new ApiError(0, "network") : metaError === "auth" ? new ApiError(401, "auth") : "error"} onRetry={reloadMeta} /> : <div key={path} className="page-enter">{children}</div>}
        </main>
        <Footer />
      </div>
    </div>
  );
}
