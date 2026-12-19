"use client";
import { FormEvent, useEffect, useState } from "react";
import { KeyRound, LogIn, ShieldCheck } from "lucide-react";
import { Logo } from "@/components/Logo";
import { ApiError, call } from "@/lib/api";
import { useApp } from "@/lib/app";

type MetaLite = { role: string; auth_mode: string };

/** Sign-in screen. The backend authenticates with one API key per role (viewer < manager < admin); with no key configured it runs in
 *  open demo mode and this page offers to enter directly. The key is only kept in this browser (localStorage). */
export default function LoginPage() {
  const { t, lang, setLang } = useApp();
  const [mode, setMode] = useState<"checking" | "key" | "demo" | "network">("checking");
  const [key, setKey] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const enter = () => window.location.assign("/");

  useEffect(() => {
    let live = true;
    call<MetaLite>("/meta")
      .then((m) => { if (!live) return; if (m.auth_mode === "open_demo") setMode("demo"); else enter(); })
      .catch((e: ApiError) => { if (live) setMode(e.status === 401 ? "key" : "network"); });
    return () => { live = false; };
  }, []);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const k = key.trim();
    if (!k) return;
    setBusy(true); setError(null);
    try {
      await call<MetaLite>("/meta", undefined, { headers: { "X-API-Key": k } });
      window.localStorage.setItem("jic_api_key", k);
      enter();
    } catch (err) {
      setError(err instanceof ApiError && err.status === 401 ? t("login.invalid") : t("state.error.network"));
      setBusy(false);
    }
  };

  return (
    <main className="relative grid min-h-screen place-items-center overflow-hidden bg-ink px-4 py-10">
      <div aria-hidden className="pointer-events-none absolute inset-0" style={{ background: "radial-gradient(55% 60% at 80% 15%, rgba(201,162,75,.16), transparent 70%), radial-gradient(50% 60% at 8% 92%, rgba(40,70,130,.30), transparent 70%)" }} />
      <div className="absolute right-4 top-4 flex overflow-hidden rounded-md border border-line text-[12px]" role="group" aria-label="Language">
        {(["fr", "en"] as const).map((l) => (
          <button key={l} onClick={() => setLang(l)} aria-pressed={lang === l} className={`px-3 py-2 font-semibold tracking-wider ${lang === l ? "bg-gold text-ink" : "text-paper-dim hover:bg-ink-3"}`}>{l.toUpperCase()}</button>
        ))}
      </div>

      <section className="relative w-full max-w-md rounded-lg border border-line bg-ink-2/80 p-8 shadow-2xl backdrop-blur-xl" aria-labelledby="login-title">
        <div className="flex items-center gap-3">
          <Logo size={44} />
          <span className="leading-none">
            <span className="block text-[20px] font-extrabold uppercase tracking-[.2em]">SOFABI</span>
            <span className="mt-1 block text-[10px] uppercase tracking-[.5em] text-gold">Jawelry</span>
          </span>
        </div>
        <h1 id="login-title" className="display mt-8 text-[30px] leading-tight text-paper">{t("login.title")}</h1>
        <p className="mt-2 text-[13px] text-paper-dim">{t("login.subtitle")}</p>

        {mode === "checking" && <p className="mt-8 text-[13px] text-paper-mute" role="status">{t("state.loading")}</p>}

        {mode === "network" && (
          <div className="mt-8 space-y-4">
            <p className="text-[13px] text-sev-critical" role="alert">{t("state.error.network")}</p>
            <button className="btn" onClick={() => window.location.reload()}>{t("retry")}</button>
          </div>
        )}

        {mode === "key" && (
          <form onSubmit={submit} className="mt-8 space-y-4">
            <label className="block">
              <span className="mb-1.5 flex items-center gap-2 text-[12px] font-semibold uppercase tracking-wider text-paper-mute"><KeyRound className="h-3.5 w-3.5 text-gold" aria-hidden />{t("st.key")}</span>
              <input className="field w-full" type="password" autoComplete="current-password" autoFocus value={key} onChange={(e) => { setKey(e.target.value); setError(null); }} aria-invalid={!!error} aria-describedby={error ? "login-err" : undefined} />
            </label>
            {error && <p id="login-err" className="text-[13px] text-sev-critical" role="alert">{error}</p>}
            <button type="submit" className="btn btn-gold w-full justify-center" disabled={busy || !key.trim()}><LogIn className="h-4 w-4" aria-hidden />{busy ? t("state.loading") : t("login.submit")}</button>
            <p className="text-[12px] text-paper-mute">{t("login.help")}</p>
          </form>
        )}

        {mode === "demo" && (
          <div className="mt-8 space-y-4">
            <p className="flex items-start gap-2 text-[13px] text-paper-dim"><ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-gold" aria-hidden />{t("login.demo")}</p>
            <button className="btn btn-gold w-full justify-center" onClick={enter} autoFocus><LogIn className="h-4 w-4" aria-hidden />{t("login.enterDemo")}</button>
          </div>
        )}
      </section>
    </main>
  );
}
