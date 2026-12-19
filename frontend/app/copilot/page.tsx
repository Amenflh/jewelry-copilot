"use client";
import { FormEvent, Fragment, ReactNode, useEffect, useRef, useState } from "react";
import { Bot, CircleCheck, Mic, Send, ShieldCheck, Wrench } from "lucide-react";
import { Disclosure, ErrorBox, EvidenceChips, PageHead, Panel } from "@/components/ui";
import { ApiError, call, useApi } from "@/lib/api";
import { useApp } from "@/lib/app";

type Status = { ollama: { available: boolean; reason: string | null; model: string }; tools: { name: string; description: string }[]; guarantees: string[] };
type Reply = { answer: string; commentary: string | null; llm_status: string; language: string; intent: string; tool: string | null; evidence: string[]; steps: { node: string; detail: string }[]; mode: string };
type SpeechRec = { lang: string; interimResults: boolean; start: () => void; onresult: ((e: { results: { transcript: string }[][] }) => void) | null; onend: (() => void) | null; onerror: (() => void) | null };
type Msg = { id: number; role: "user"; text: string } | { id: number; role: "bot"; reply: Reply; pending?: boolean; q: string } | { id: number; role: "err"; error: ApiError };

const SUGGEST = {
  fr: ["Quelle est la situation de production actuelle ?", "Quels ordres ont les plus grands écarts de poids inexpliqués cette semaine, et quelles sont les causes possibles ?", "Trace le lot AU24-0318", "Pourquoi MO-2026-0007 est-il signalé ?", "Quel est le rendement moyen de l'or 18K ?", "Quels ordres sont en retard ?", "Résume les problèmes qualité de ce mois"],
  en: ["What is the current production status?", "Which manufacturing orders had the highest unexplained gold discrepancies this week, and what are the possible causes?", "Trace gold lot AU24-0318", "Explain why MO-2026-0007 was flagged", "What is the average yield for 18K gold?", "Which production orders are delayed?", "Summarize quality problems this month"],
};

const FOLLOW: Record<"fr" | "en", Record<string, string[]>> = {
  fr: { status: ["Quels ordres sont en retard ?", "Quels ordres ont les plus grands écarts inexpliqués cette semaine ?"], delayed: ["Quelle est la situation de production actuelle ?", "Résume les problèmes qualité de ce mois"],
    weight_variance: ["Pourquoi MO-2026-0007 est-il signalé ?", "Quelles anomalies sont critiques ?"], yield: ["Quels ordres ont les plus grands écarts inexpliqués cette semaine ?", "Quelle est la consommation d'or par titrage ?"],
    explain_order: ["Trace le lot AU24-0318", "Quels fournisseurs livrent moins que déclaré ?"], order_details: ["Pourquoi cet ordre est-il signalé ?", "Quels ordres sont en retard ?"], trace_lot: ["Quels fournisseurs livrent moins que déclaré ?", "Pourquoi MO-2026-0007 est-il signalé ?"],
    quality: ["Quels ordres sont en retard ?", "Quelles anomalies sont critiques ?"], anomalies: ["Pourquoi MO-2026-0007 est-il signalé ?", "Quels fournisseurs livrent moins que déclaré ?"], materials: ["Quel est le rendement moyen de l'or 18K ?", "Quels fournisseurs livrent moins que déclaré ?"], suppliers: ["Trace le lot AU24-0318", "Quelles anomalies sont critiques ?"] },
  en: { status: ["Which production orders are delayed?", "Which orders had the highest unexplained discrepancies this week?"], delayed: ["What is the current production status?", "Summarize quality problems this month"],
    weight_variance: ["Explain why MO-2026-0007 was flagged", "Which anomalies are critical?"], yield: ["Which orders had the highest unexplained discrepancies this week?", "What is the gold consumption by purity?"],
    explain_order: ["Trace gold lot AU24-0318", "Which suppliers deliver less weight than declared?"], order_details: ["Explain why this order was flagged", "Which production orders are delayed?"], trace_lot: ["Which suppliers deliver less weight than declared?", "Explain why MO-2026-0007 was flagged"],
    quality: ["Which production orders are delayed?", "Which anomalies are critical?"], anomalies: ["Explain why MO-2026-0007 was flagged", "Which suppliers deliver less weight than declared?"], materials: ["What is the average yield for 18K gold?", "Which suppliers deliver less weight than declared?"], suppliers: ["Trace gold lot AU24-0318", "Which anomalies are critical?"] },
};

function inline(s: string): ReactNode[] {
  return s.split(/(\*\*[^*]+\*\*)/g).map((p, i) => (p.startsWith("**") ? <strong key={i} className="font-semibold text-paper">{p.slice(2, -2)}</strong> : <Fragment key={i}>{p}</Fragment>));
}
function Rich({ text }: { text: string }) {
  const lines = text.split("\n");
  return (
    <div className="space-y-1.5 text-[14px] leading-relaxed text-paper-dim">
      {lines.map((l, i) => l.startsWith("- ") ? <p key={i} className="flex gap-2 pl-1"><span className="mt-2 h-1 w-1 shrink-0 rounded-full bg-gold" aria-hidden /><span>{inline(l.slice(2))}</span></p> : <p key={i}>{inline(l)}</p>)}
    </div>
  );
}

export default function Copilot() {
  const { t, lang, companyId } = useApp();
  const { data: status } = useApi<Status>("/copilot/status");
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [q, setQ] = useState("");
  const [busy, setBusy] = useState(false);
  const [useLlm, setUseLlm] = useState(false);
  const end = useRef<HTMLDivElement>(null);
  const [listening, setListening] = useState(false);
  const asked = useRef(false);
  const seq = useRef(0);
  useEffect(() => { end.current?.scrollIntoView({ behavior: "smooth", block: "end" }); }, [msgs.length, busy]);

  // Two phases: the deterministic answer (figures + evidence) appears at once; the optional LLM commentary
  // is fetched afterwards and attached to the same message, so a slow local model never blocks the answer.
  const ask = async (text: string) => {
    if (!text.trim() || busy) return;
    const wantLlm = useLlm && !!status?.ollama.available;
    const body = { question: text, lang, company_id: companyId };
    setMsgs((m) => [...m, { id: ++seq.current, role: "user", text }]);
    setQ(""); setBusy(true);
    try {
      const reply = await call<Reply>("/copilot/ask", {}, { method: "POST", body: JSON.stringify({ ...body, use_llm: false }) });
      const id = ++seq.current;
      const canComment = wantLlm && reply.intent !== "unknown" && !!reply.tool;
      setMsgs((m) => [...m, { id, role: "bot", reply, pending: canComment, q: text }]);
      setBusy(false);
      if (canComment) {
        call<{ commentary: string | null; llm_status: string }>("/copilot/commentary", {}, { method: "POST", body: JSON.stringify(body) })
          .then((c) => setMsgs((m) => m.map((x) => (x.id === id && x.role === "bot" ? { ...x, pending: false, reply: { ...x.reply, commentary: c.commentary, llm_status: c.llm_status, mode: c.commentary ? "llm_commentary" : x.reply.mode } } : x))))
          .catch(() => setMsgs((m) => m.map((x) => (x.id === id && x.role === "bot" ? { ...x, pending: false } : x))));
      }
    } catch (e) { setMsgs((m) => [...m, { id: ++seq.current, role: "err", error: e as ApiError }]); setBusy(false); }
  };

  // /copilot?q=... (from the overview ask-bar or the command palette) is asked once on arrival.
  useEffect(() => {
    if (asked.current) return; asked.current = true;
    const pre = new URLSearchParams(window.location.search).get("q");
    if (pre) void ask(pre);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  // Voice input through the browser's own speech recognition (nothing is sent to our servers).
  const [SR, setSR] = useState<(new () => SpeechRec) | undefined>(undefined); // detected after mount so server and client markup match
  useEffect(() => { const w = window as unknown as { SpeechRecognition?: new () => SpeechRec; webkitSpeechRecognition?: new () => SpeechRec }; setSR(() => w.SpeechRecognition ?? w.webkitSpeechRecognition); }, []);
  const listen = () => {
    if (!SR) return;
    const r = new SR(); r.lang = lang === "fr" ? "fr-FR" : "en-US"; r.interimResults = false;
    r.onresult = (e) => { setQ(e.results[0][0].transcript); }; r.onend = () => setListening(false); r.onerror = () => setListening(false);
    setListening(true); r.start();
  };

  return (
    <>
      <PageHead title={t("cp.title")} subtitle={t("cp.subtitle")} />
      <div className="grid gap-6 xl:grid-cols-[1fr_320px]">
        <section className="panel flex min-h-[560px] flex-col">
          <div className="flex-1 space-y-5 overflow-y-auto p-5" aria-live="polite">
            {msgs.length === 0 && (
              <div className="py-6">
                <Bot className="mb-3 h-6 w-6 text-gold" aria-hidden />
                <p className="mb-4 max-w-md text-[14px] text-paper-dim">{t("cp.empty")}</p>
                <p className="mb-2 text-[12.5px] text-paper-mute">{t("cp.try")}</p>
                <div className="flex flex-col items-start gap-2">{SUGGEST[lang].map((s) => <button key={s} onClick={() => ask(s)} className="rounded-md border border-line px-3 py-1.5 text-left text-[13px] text-paper-dim hover:border-gold-deep hover:text-paper">{s}</button>)}</div>
              </div>
            )}
            {msgs.map((m, i) => m.role === "user" ? (
              <div key={m.id} className="msg-in flex justify-end"><p className="max-w-[80%] rounded-lg bg-gold-wash px-4 py-2.5 text-[14px] text-paper ring-1 ring-gold-deep/50">{m.text}</p></div>
            ) : m.role === "err" ? <ErrorBox key={m.id} error={m.error} /> : (
              <article key={m.id} className="msg-in max-w-[92%] space-y-3">
                <Rich text={m.reply.answer} />
                {m.pending && <p className="flex items-center gap-2 text-[12.5px] text-paper-mute" aria-live="polite"><span className="dots" aria-hidden><span /><span /><span /></span>{t("cp.thinking")}</p>}
                {m.reply.commentary && <div className="rounded-md border border-line bg-ink p-3"><p className="mb-1 text-[12px] text-gold">{t("cp.commentary")}</p><p className="text-[13.5px] text-paper-dim">{m.reply.commentary}</p></div>}
                {m.reply.evidence.length > 0 && <div><p className="mb-1 text-[12px] text-paper-mute">{t("cp.evidence")}</p><EvidenceChips refs={m.reply.evidence} max={10} /></div>}
                <Disclosure label={<span className="text-[12.5px] text-paper-mute">{t("cp.trace")} · {t(m.reply.mode === "deterministic" ? "cp.mode.deterministic" : "cp.mode.llm")}</span>}>
                  <ol className="space-y-1">{m.reply.steps.map((s, k) => <li key={k} className="flex gap-2 text-[12.5px]"><CircleCheck className="mt-0.5 h-3.5 w-3.5 text-ok" aria-hidden /><span className="num text-paper-mute">{s.node}</span><span className="text-paper-dim">{s.detail}</span></li>)}</ol>
                </Disclosure>
                {i === msgs.length - 1 && !m.pending && (FOLLOW[lang][m.reply.intent] ?? []).length > 0 && (
                  <div className="flex flex-wrap gap-2 pt-1">{FOLLOW[lang][m.reply.intent].map((f) => <button key={f} onClick={() => ask(f)} disabled={busy} className="rounded-full border border-line px-3 py-1 text-[12.5px] text-paper-dim transition-colors hover:border-gold-deep hover:text-paper disabled:opacity-50">{f}</button>)}</div>
                )}
              </article>
            ))}
            {busy && <p className="msg-in flex items-center gap-2 text-[13px] text-paper-mute" aria-live="polite"><span className="dots" aria-hidden><span /><span /><span /></span>{t("cp.thinking")}</p>}
            <div ref={end} />
          </div>
          <form onSubmit={(e: FormEvent) => { e.preventDefault(); ask(q); }} className="border-t border-line p-3">
            <div className="flex gap-2">
              <input className="field flex-1" value={q} onChange={(e) => setQ(e.target.value)} placeholder={t("cp.placeholder")} aria-label={t("cp.placeholder")} maxLength={500} />
              {SR && <button type="button" onClick={listen} className={`btn ${listening ? "border-gold bg-gold/20 text-gold-bright" : ""}`} aria-label={t("cp.voice")} title={t("cp.voice")}><Mic className={`h-4 w-4 ${listening ? "animate-pulse" : ""}`} aria-hidden /></button>}
              <button className="btn btn-gold" disabled={busy || !q.trim()}><Send className="h-4 w-4" aria-hidden />{t("cp.send")}</button>
            </div>
            <label className={`mt-2 flex items-center gap-2 text-[12.5px] ${status?.ollama.available ? "text-paper-dim" : "text-paper-mute"}`}>
              <input type="checkbox" checked={useLlm && !!status?.ollama.available} disabled={!status?.ollama.available} onChange={(e) => setUseLlm(e.target.checked)} className="accent-[rgb(var(--gold))]" />
              {t("cp.llm")} — {status?.ollama.available ? t("cp.llm.on", { model: status.ollama.model }) : t("cp.llm.off")}
            </label>
          </form>
        </section>

        <aside className="space-y-6">
          <Panel title={t("cp.guard")}>
            <ul className="space-y-2">{status?.guarantees.map((g) => <li key={g} className="flex gap-2 text-[12.5px] text-paper-dim"><ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-ok" aria-hidden />{g}</li>)}</ul>
          </Panel>
          <Panel title={t("cp.tools")}>
            <ul className="space-y-2.5">{status?.tools.map((tool) => <li key={tool.name} className="flex gap-2"><Wrench className="mt-0.5 h-3.5 w-3.5 shrink-0 text-gold" aria-hidden /><div><p className="num text-[12.5px]">{tool.name}()</p><p className="text-[12px] text-paper-mute">{tool.description}</p></div></li>)}</ul>
          </Panel>
        </aside>
      </div>
    </>
  );
}
