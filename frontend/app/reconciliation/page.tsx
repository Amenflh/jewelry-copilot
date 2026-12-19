"use client";
import { Suspense } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { AlertTriangle } from "lucide-react";
import { ReconBand } from "@/components/Bands";
import { FilterBar } from "@/components/FilterBar";
import { Metal, WeightBalance } from "@/components/WeightBalance";
import { ClassBadge, Disclosure, Empty, ErrorBox, EvidenceChips, Loading, PageHead, Panel, Table } from "@/components/ui";
import { useApi } from "@/lib/api";
import { useApp } from "@/lib/app";
import { num } from "@/lib/format";

type Summary = { orders_evaluated: number; orders_with_unexplained: number; total_unexplained_g: string; aggregate_yield_pct: string | null; formula: string;
  items: { order: string; classification: string; unexplained_g: string | null; gap_g: string; issued_g: string; material: string; yield_pct: string | null }[] };
type Recon = { order: string; classification: string; metal: Metal; missing: string[]; cross_checks: { stage: string; ledger_g: string; scale_g: string; delta_g: string; within_tolerance: boolean }[];
  stones: { lot: string; material: string; issued_ct: string; set_ct: string; returned_ct: string; unaccounted_ct: string; unaccounted_g_equiv: string; status: string }[];
  formulas: { name: string; expression: string; values: string }[]; evidence: string[] };

function Inner() {
  const { t, lang, scope } = useApp();
  const router = useRouter();
  const sp = useSearchParams();
  const sum = useApi<Summary>("/reconciliation/summary", { ...scope, limit: 100 });
  const selected = sp.get("order") ?? sum.data?.items[0]?.order ?? null;
  const rec = useApi<Recon>(selected ? `/reconciliation/orders/${selected}` : null, { lang });

  return (
    <>
      <PageHead title={t("rc.title")} subtitle={t("rc.subtitle")} />
      <FilterBar show={["date", "material", "supplier"]} />
      <ReconBand />
      {sum.error ? <ErrorBox error={sum.error} /> : sum.loading && !sum.data ? <Loading rows={5} /> : sum.data && (
        <div className="grid gap-6 xl:grid-cols-[320px_1fr]">
          <Panel title={t("rc.orders")} sub={`${sum.data.orders_evaluated} · ${t("rc.totalUnexpl")}: ${num(sum.data.total_unexplained_g, lang)} g · ${t("rc.agg")}: ${num(sum.data.aggregate_yield_pct, lang)} %`} pad={false} className="self-start">
            {sum.data.items.length === 0 ? <Empty /> : (
              <ul className="max-h-[640px] divide-y divide-line-soft overflow-y-auto">
                {sum.data.items.map((o) => (
                  <li key={o.order}>
                    <button onClick={() => router.push(`/reconciliation?order=${o.order}`)} aria-current={o.order === selected} className={`flex w-full items-center gap-3 px-4 py-2.5 text-left hover:bg-ink-3 ${o.order === selected ? "bg-gold-wash" : ""}`}>
                      <span className="num text-[13px] font-medium">{o.order}</span>
                      <span className="ml-auto"><ClassBadge cls={o.classification} /></span>
                      <span className={`w-14 text-right num text-[12.5px] ${Number(o.unexplained_g) > 0 ? "text-sev-critical" : "text-paper-mute"}`}>{num(o.unexplained_g, lang)}</span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </Panel>

          <div className="space-y-6">
            {!selected ? <Panel><Empty text={t("rc.sel")} /></Panel> : rec.error ? <ErrorBox error={rec.error} /> : rec.loading && !rec.data ? <Loading rows={5} /> : rec.data && (
              <>
                <section className="panel p-5">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-center gap-3"><h2 className="display text-[28px] leading-none text-gold-bright num">{rec.data.order}</h2><ClassBadge cls={rec.data.classification} /></div>
                    <Link href={`/production?order=${rec.data.order}`} className="btn">{t("rc.openOrder")}</Link>
                  </div>
                  <p className="mt-3 num text-[13.5px] text-paper-dim">
                    {t("rc.issued")} {num(rec.data.metal.issued_g, lang)} − {t("rc.returned")} {num(rec.data.metal.returned_g, lang)} = <b className="text-paper">{t("rc.committed")} {num(rec.data.metal.committed_g, lang)} g</b>
                  </p>
                  {rec.data.classification === "incomplete" || rec.data.classification === "not_evaluated" ? (
                    <div className="mt-5 flex gap-3 rounded-md border border-sev-high/40 bg-sev-high/10 p-4 text-[13px]"><AlertTriangle className="h-4 w-4 shrink-0 text-sev-high" aria-hidden />
                      <div>{rec.data.missing.length > 0 && <p>{t("rc.missing")} : {rec.data.missing.join(", ")}</p>}{rec.data.classification === "not_evaluated" && <p>{t("cls.not_evaluated")}</p>}</div></div>
                  ) : (
                    <div className="mt-5"><WeightBalance m={rec.data.metal} /></div>
                  )}
                  <dl className="mt-6 grid grid-cols-2 gap-px overflow-hidden rounded-md border border-line bg-line sm:grid-cols-4">
                    {[[t("rc.gap"), rec.data.metal.gap_g, "g"], [t("rc.allowance"), rec.data.metal.normal_loss_allowance_g, "g"], [t("rc.tolerance"), rec.data.metal.tolerance_g, "g"], [t("rc.yield"), rec.data.metal.yield_pct, "%"]].map(([l, v, u]) => (
                      <div key={l as string} className="bg-ink-2 p-3"><dt className="text-[12px] text-paper-mute">{l}</dt><dd className="num text-[18px] font-semibold">{v ? `${num(v, lang)} ${u}` : "—"}</dd></div>
                    ))}
                  </dl>
                  <p className="mt-4 text-[12.5px] text-paper-mute">{t("rc.note")}</p>
                </section>

                <Panel title={t("rc.calc")} sub={sum.data.formula}>
                  <ul className="space-y-3">
                    {rec.data.formulas.map((f) => (
                      <li key={f.name}><Disclosure label={<span className="num">{f.name.replaceAll("_", " ")} <span className="font-normal text-paper-mute">= {f.values}</span></span>}><p className="font-mono text-[12.5px] text-paper-dim">{f.expression}</p></Disclosure></li>
                    ))}
                  </ul>
                </Panel>

                {rec.data.cross_checks.length > 0 && (
                  <Panel title={t("rc.cross")} pad={false}>
                    <Table dense head={[t("col.kind"), t("rc.ledger"), t("rc.scale"), t("rc.delta")]}>
                      {rec.data.cross_checks.map((c) => <tr key={c.stage}><td className="td">{c.stage}</td><td className="td num">{num(c.ledger_g, lang)} g</td><td className="td num">{num(c.scale_g, lang)} g</td><td className={`td num ${c.within_tolerance ? "text-ok" : "text-sev-high"}`}>{num(c.delta_g, lang)} g</td></tr>)}
                    </Table>
                  </Panel>
                )}
                {rec.data.stones.length > 0 && (
                  <Panel title={t("rc.stones")} sub="1 ct = 0,2 g" pad={false}>
                    <Table dense head={[t("col.lot"), t("rc.stoneIssued"), t("rc.stoneSet"), t("rc.stoneRet"), t("rc.stoneMiss")]}>
                      {rec.data.stones.map((s) => <tr key={s.lot}><td className="td num">{s.lot}</td><td className="td num">{num(s.issued_ct, lang)} ct</td><td className="td num">{num(s.set_ct, lang)} ct</td><td className="td num">{num(s.returned_ct, lang)} ct</td>
                        <td className={`td num ${s.status === "ok" ? "text-ok" : "text-sev-critical"}`}>{num(s.unaccounted_ct, lang)} ct ({num(s.unaccounted_g_equiv, lang)} g)</td></tr>)}
                    </Table>
                  </Panel>
                )}
                <Panel title={t("rc.evidence")}><EvidenceChips refs={rec.data.evidence} /></Panel>
              </>
            )}
          </div>
        </div>
      )}
    </>
  );
}
export default function Page() { return <Suspense fallback={<Loading />}><Inner /></Suspense>; }
