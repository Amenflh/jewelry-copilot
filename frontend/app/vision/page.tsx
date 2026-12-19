"use client";
import Link from "next/link";
import { DragEvent, useEffect, useRef, useState } from "react";
import { AlertTriangle, CheckCircle2, Eye, FlaskConical, ImageUp, ScanSearch, ShieldCheck, XCircle } from "lucide-react";
import { Panel, PageHead, Table } from "@/components/ui";
import { CountUp } from "@/components/motion";
import { Gauge } from "@/components/viz";
import { ApiError, call, useApi } from "@/lib/api";
import { useApp } from "@/lib/app";
import { num } from "@/lib/format";

type Defect = { kind: "scratch" | "pit" | "stain"; bbox: number[]; area_px: number; length_px: number; depth_levels: number };
type Result = {
  verdict: "pass" | "review" | "reject"; score: number; defect_count: number; defect_area_pct: number; by_kind: Record<string, number>; defects: Defect[];
  image_quality: { sharpness: number; brightness: number; clipped_pct: number; warnings: string[]; reliable: boolean }; annotated_png: string; piece_area_px: number; image_size: number[];
  method: { formula: string; trained_model: boolean; serial_ocr: boolean };
  quality_check_proposal: { model: string; result: string; defect: string | null; written: boolean; note: string };
  order_context: { reference: string; product: string; recorded_checks: number; recorded_failed_checks: number } | null;
};
type Status = { available: boolean; samples: string[]; limits: string[]; max_bytes: number };

const SAMPLE_LABEL: Record<string, [string, string]> = { clean: ["Pièce saine", "Clean piece"], scratched: ["Rayures", "Scratches"], pitted: ["Porosités", "Pitting"], damaged: ["Très abîmée", "Heavily damaged"] };
const VERDICT = {
  pass: { icon: CheckCircle2, cls: "text-ok border-ok/50", fr: "Conforme", en: "Pass", color: "#4fb88a" },
  review: { icon: AlertTriangle, cls: "text-sev-high border-sev-high/60", fr: "À contrôler", en: "Needs review", color: "#e39446" },
  reject: { icon: XCircle, cls: "text-sev-critical border-sev-critical/60", fr: "Rejet proposé", en: "Reject proposed", color: "#e5484d" },
} as const;
const KIND: Record<string, [string, string]> = { scratch: ["Rayure", "Scratch"], pit: ["Piqûre / porosité", "Pit / porosity"], stain: ["Tache", "Stain"] };
const WARN: Record<string, [string, string]> = { blurry: ["photo floue", "blurry photo"], too_dark: ["photo trop sombre", "photo too dark"], overexposed: ["photo surexposée", "overexposed photo"] };
const ERR: Record<string, [string, string]> = {
  image_too_large: ["Image trop lourde (6 Mo maximum).", "Image too large (6 MB max)."], unsupported_format: ["Format non pris en charge : PNG, JPEG ou WEBP.", "Unsupported format: PNG, JPEG or WEBP."],
  unreadable_image: ["Fichier illisible ou corrompu.", "Unreadable or corrupt file."], no_piece_detected: ["Aucune pièce détectée : utilisez un fond uni, contrasté.", "No piece detected: use a plain, contrasting background."],
  image_too_small: ["Image trop petite.", "Image too small."], empty_image: ["Image vide.", "Empty image."],
};

export default function Vision() {
  const { lang } = useApp();
  const fr = lang === "fr";
  const L = (a: string, b: string) => (fr ? a : b);
  const { data: st } = useApi<Status>("/vision/status");
  const [busy, setBusy] = useState(false);
  const [res, setRes] = useState<Result | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [order, setOrder] = useState("");
  const [drag, setDrag] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const url = useRef<string | null>(null);
  useEffect(() => () => { if (url.current) URL.revokeObjectURL(url.current); }, []);

  const run = async (opts: { file?: File; sample?: string }) => {
    setBusy(true); setErr(null);
    const ord = /^MO-\d{4}-\d{4}$/i.test(order.trim()) ? order.trim().toUpperCase() : undefined;
    try {
      let body: BodyInit | undefined; let type = "application/octet-stream";
      if (opts.file) {
        if (url.current) URL.revokeObjectURL(url.current);
        url.current = URL.createObjectURL(opts.file); setPreview(url.current); body = opts.file; type = opts.file.type || type;
      } else if (opts.sample) { if (url.current) { URL.revokeObjectURL(url.current); url.current = null; } setPreview(`/api/v1/vision/samples/${opts.sample}`); }
      const r = await call<Result>("/vision/inspect", { sample: opts.sample, order: ord }, { method: "POST", body, headers: { "Content-Type": type } });
      setRes(r);
    } catch (e) {
      setRes(null);
      const msg = (e as ApiError).message;
      setErr(ERR[msg] ? ERR[msg][fr ? 0 : 1] : L("Analyse impossible pour le moment.", "Analysis unavailable right now."));
    } finally { setBusy(false); }
  };
  const onDrop = (e: DragEvent) => { e.preventDefault(); setDrag(false); const f = e.dataTransfer.files?.[0]; if (f) void run({ file: f }); };
  const v = res ? VERDICT[res.verdict] : null;

  return (
    <>
      <PageHead title={L("Vision par ordinateur", "Computer vision")} subtitle={L("Inspection visuelle de surface : rayures, piqûres, taches. Résultat proposé comme contrôle qualité, jamais écrit dans Odoo.", "Visual surface inspection: scratches, pits, stains. Result proposed as a quality check, never written to Odoo.")} />

      <div className="grid gap-5 xl:grid-cols-[1fr_1.15fr]">
        <Panel title={L("Photo à inspecter", "Photo to inspect")} variant="left">
          <div onDragOver={(e) => { e.preventDefault(); setDrag(true); }} onDragLeave={() => setDrag(false)} onDrop={onDrop} onClick={() => input.current?.click()} role="button" tabIndex={0}
            onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); input.current?.click(); } }} aria-label={L("Choisir une photo", "Choose a photo")}
            className={`relative grid min-h-[220px] cursor-pointer place-items-center overflow-hidden rounded-xl border-2 border-dashed p-4 text-center transition-colors ${drag ? "border-gold bg-gold-wash" : "border-line hover:border-gold-deep"}`}>
            {preview ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={preview} alt={L("Photo envoyée", "Submitted photo")} className="max-h-[300px] w-auto rounded-lg object-contain" />
            ) : (
              <div><ImageUp className="mx-auto h-8 w-8 text-gold" aria-hidden /><p className="mt-3 text-[14px] text-paper">{L("Déposez une photo ici ou cliquez", "Drop a photo here or click")}</p><p className="mt-1 text-[12.5px] text-paper-mute">PNG · JPEG · WEBP · {L("6 Mo max", "6 MB max")}</p></div>
            )}
            {busy && <div className="scanline" aria-hidden />}
          </div>
          <input ref={input} type="file" accept="image/png,image/jpeg,image/webp" className="sr-only" onChange={(e) => { const f = e.target.files?.[0]; if (f) void run({ file: f }); e.target.value = ""; }} />

          <p className="mb-2 mt-5 flex items-center gap-2 text-[12.5px] text-paper-mute"><FlaskConical className="h-3.5 w-3.5 text-gold" aria-hidden />{L("Pas de photo sous la main ? Essayez un échantillon synthétique :", "No photo at hand? Try a synthetic sample:")}</p>
          <div className="flex flex-wrap gap-2">{(st?.samples ?? ["clean", "scratched", "pitted", "damaged"]).map((s) => <button key={s} disabled={busy} onClick={() => run({ sample: s })} className="btn">{SAMPLE_LABEL[s]?.[fr ? 0 : 1] ?? s}</button>)}</div>

          <label className="mt-5 block text-[12.5px] text-paper-mute">{L("Ordre de fabrication lié (facultatif)", "Linked manufacturing order (optional)")}
            <input className="field mt-1 block w-full max-w-xs" value={order} onChange={(e) => setOrder(e.target.value)} placeholder="MO-2026-0007" maxLength={14} /></label>
          {err && <p role="alert" className="mt-4 rounded-lg border border-sev-high/50 bg-sev-high/10 px-3 py-2 text-[13px] text-paper-dim">{err}</p>}
        </Panel>

        <Panel title={L("Résultat", "Result")} variant="right">
          {!res && !busy && <p className="py-10 text-center text-[13.5px] text-paper-mute"><ScanSearch className="mx-auto mb-3 h-8 w-8 text-gold-deep" aria-hidden />{L("Le résultat s'affichera ici.", "The result will appear here.")}</p>}
          {busy && <p className="py-10 text-center text-[13.5px] text-paper-dim"><span className="dots mr-2" aria-hidden><span /><span /><span /></span>{L("Analyse en cours…", "Analyzing…")}</p>}
          {res && v && !busy && (
            <div className="msg-in space-y-5">
              <div className="flex flex-wrap items-center gap-5">
                <Gauge value={res.score} label={L("score surface", "surface score")} format={(x) => `${num(x, lang, 0)}`} size={118} color={v.color} />
                <div>
                  <span className={`inline-flex items-center gap-2 rounded-full border px-3 py-1 text-[14px] font-semibold ${v.cls}`}><v.icon className="h-4 w-4" aria-hidden />{fr ? v.fr : v.en}</span>
                  <p className="mt-2 text-[13.5px] text-paper-dim"><b className="display text-[26px] text-gold-bright"><CountUp value={res.defect_count} format={(x) => String(Math.round(x))} /></b> {L("défaut(s) · surface touchée", "defect(s) · affected surface")} <b className="num text-paper">{num(res.defect_area_pct, lang, 2)} %</b></p>
                  <p className="mt-1 text-[12.5px] text-paper-mute">{(["scratch", "pit", "stain"] as const).map((k) => `${res.by_kind[k] ?? 0} ${KIND[k][fr ? 0 : 1].toLowerCase()}`).join(" · ")}</p>
                </div>
              </div>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={res.annotated_png} alt={L("Photo annotée : défauts encadrés et numérotés", "Annotated photo: defects boxed and numbered")} className="max-h-[320px] w-auto rounded-lg border border-line" />
              {!res.image_quality.reliable && (
                <p role="status" className="flex gap-2 rounded-lg border border-sev-high/50 bg-sev-high/10 px-3 py-2 text-[13px] text-paper-dim"><AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-sev-high" aria-hidden />
                  {L("Photo peu fiable", "Unreliable photo")} : {res.image_quality.warnings.map((w) => WARN[w]?.[fr ? 0 : 1] ?? w).join(", ")}. {L("Un résultat « conforme » ne serait pas sûr : refaites la photo.", "A “pass” would not be safe: retake the photo.")}</p>
              )}
            </div>
          )}
        </Panel>
      </div>

      {res && !busy && (
        <div className="mt-5 grid gap-5 xl:grid-cols-[1.2fr_1fr]">
          <Panel title={L("Défauts détectés", "Detected defects")} pad={false} variant="left">
            {res.defects.length === 0 ? <p className="p-5 text-[13.5px] text-paper-mute">{L("Aucun défaut de surface détecté.", "No surface defect detected.")}</p> : (
              <Table head={["#", L("Type", "Type"), L("Taille (px²)", "Size (px²)"), L("Longueur (px)", "Length (px)"), L("Contraste", "Contrast")]}>
                {res.defects.map((d, i) => <tr key={i}><td className="td num text-gold">{i + 1}</td><td className="td">{KIND[d.kind][fr ? 0 : 1]}</td><td className="td num">{d.area_px}</td><td className="td num">{num(d.length_px, lang, 0)}</td><td className="td num">{num(d.depth_levels, lang, 0)}</td></tr>)}
              </Table>
            )}
          </Panel>
          <div className="space-y-5">
            <Panel title={L("Contrôle qualité proposé", "Proposed quality check")} variant="right">
              <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 text-[13px]">
                <dt className="text-paper-mute">{L("Modèle Odoo", "Odoo model")}</dt><dd className="num">{res.quality_check_proposal.model}</dd>
                <dt className="text-paper-mute">{L("Résultat", "Result")}</dt><dd className="num">{res.quality_check_proposal.result}</dd>
                <dt className="text-paper-mute">{L("Défaut dominant", "Main defect")}</dt><dd>{res.quality_check_proposal.defect ? KIND[res.quality_check_proposal.defect]?.[fr ? 0 : 1] : "—"}</dd>
                <dt className="text-paper-mute">{L("Écrit dans Odoo", "Written to Odoo")}</dt><dd className="font-semibold text-ok">{L("Non — proposition seulement", "No — proposal only")}</dd>
              </dl>
              {res.order_context && <p className="mt-3 text-[13px] text-paper-dim">{L("Ordre", "Order")} <Link href={`/production?order=${res.order_context.reference}`} className="num text-gold hover:text-gold-bright">{res.order_context.reference}</Link> ({res.order_context.product}) : {res.order_context.recorded_failed_checks} {L("contrôle(s) en échec sur", "failed check(s) out of")} {res.order_context.recorded_checks}.</p>}
            </Panel>
            <Panel title={L("Qualité de la photo", "Photo quality")} variant="right">
              <p className="num text-[13px] text-paper-dim">{L("Netteté", "Sharpness")} {num(res.image_quality.sharpness, lang, 0)} · {L("luminosité", "brightness")} {num(res.image_quality.brightness, lang, 0)} · {L("saturation", "clipping")} {num(res.image_quality.clipped_pct, lang, 1)} %</p>
            </Panel>
          </div>
        </div>
      )}

      <Panel title={L("Ce que fait — et ne fait pas — cette analyse", "What this analysis does — and does not do")} className="mt-5" variant="up">
        <ul className="grid gap-2 text-[13.5px] text-paper-dim md:grid-cols-2">
          <li className="flex gap-2"><ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-ok" aria-hidden />{L("Analyse d'image classique (segmentation + contraste local), reproductible, sans réseau de neurones.", "Classical image analysis (segmentation + local contrast): reproducible, no neural network.")}</li>
          <li className="flex gap-2"><ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-ok" aria-hidden />{L("L'image n'est pas conservée : seul un résumé du résultat est journalisé.", "The image is not stored: only a result summary is logged.")}</li>
          <li className="flex gap-2"><AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-sev-high" aria-hidden />{L("Validée sur échantillons synthétiques uniquement : seuils à calibrer sur de vraies photos d'atelier.", "Validated on synthetic samples only: thresholds to calibrate on real workshop photos.")}</li>
          <li className="flex gap-2"><AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-sev-high" aria-hidden />{L("Fond uni et lumière homogène requis ; pas de lecture de numéro de série (OCR) pour l'instant.", "Plain background and even light required; no serial-number reading (OCR) yet.")}</li>
        </ul>
        {res && <p className="mt-4 flex items-start gap-2 text-[12px] text-paper-mute"><Eye className="mt-0.5 h-3.5 w-3.5 shrink-0 text-gold" aria-hidden /><span className="num">{res.method.formula}</span></p>}
      </Panel>
    </>
  );
}
