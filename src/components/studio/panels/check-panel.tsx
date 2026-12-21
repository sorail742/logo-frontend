"use client";

import { useMemo } from "react";
import { useTranslations } from "next-intl";
import { CircleAlert, CircleCheck, Info, MessageCircle, TriangleAlert, Wand2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { checkDesign, fixAll, qualityScore, type QualityIssue } from "@/lib/studio/quality";
import { assessWhatsApp } from "@/lib/studio/whatsapp";
import { accessibilityAudit, readingOrder } from "@/lib/studio/wave2";
import { useStudio } from "@/stores/studio";
import { cn } from "@/lib/utils";
import { useStudioContext } from "../context";

// Contrôle qualité en continu : score, problèmes par gravité, corrections en un clic.

const SEVERITY = {
  error: { icon: CircleAlert, className: "text-destructive" },
  warning: { icon: TriangleAlert, className: "text-amber-600 dark:text-amber-400" },
  info: { icon: Info, className: "text-sky-600 dark:text-sky-400" },
} as const;

export function useQuality() {
  const doc = useStudio((s) => s.doc);
  const { brand } = useStudioContext();
  return useMemo(() => (doc ? checkDesign(doc, brand) : []), [doc, brand]);
}

export function ScoreRing({ score, size = 56 }: { score: number; size?: number }) {
  const r = size / 2 - 4;
  const c = 2 * Math.PI * r;
  const color = score >= 85 ? "stroke-emerald-500" : score >= 60 ? "stroke-amber-500" : "stroke-destructive";
  return (
    <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} aria-hidden="true" className="-rotate-90">
      <circle cx={size / 2} cy={size / 2} r={r} className="fill-none stroke-muted" strokeWidth={5} />
      <circle cx={size / 2} cy={size / 2} r={r} className={cn("fill-none transition-all", color)} strokeWidth={5} strokeLinecap="round" strokeDasharray={`${(score / 100) * c} ${c}`} />
    </svg>
  );
}

export function CheckPanel() {
  const t = useTranslations("studio.check");
  const tApps = useTranslations("studio.apps");
  const { openPanel } = useStudioContext();
  const doc = useStudio((s) => s.doc);
  const pageIndex = useStudio((s) => s.pageIndex);
  const whatsapp = useMemo(() => (doc ? assessWhatsApp(doc) : null), [doc]);
  const audit = useMemo(() => (doc ? accessibilityAudit(doc) : []), [doc]);
  const issues = useQuality();
  const score = qualityScore(issues);
  const fixable = issues.filter((i) => i.fix);
  const state = useStudio.getState();

  const show = (issue: QualityIssue) => {
    if (state.pageIndex !== issue.pageIndex) state.setPage(issue.pageIndex);
    if (issue.elementId) state.select([issue.elementId]);
  };
  const fix = (issue: QualityIssue) => {
    if (doc?.pages[issue.pageIndex]?.locked) return;
    state.change((d) => issue.fix!(d));
    toast.success(t("fixed"));
  };

  return (
    <div className="grid gap-4">
      <div className="flex items-center gap-3 rounded-xl border p-3">
        <div className="relative">
          <ScoreRing score={score} />
          <span className="absolute inset-0 flex items-center justify-center text-sm font-bold tabular-nums">{score}</span>
        </div>
        <div className="min-w-0">
          <p className="text-sm font-semibold">{score >= 85 ? t("great") : score >= 60 ? t("good") : t("needsWork")}</p>
          <p className="text-[11px] text-muted-foreground">{t("summary", { errors: issues.filter((i) => i.severity === "error").length, warnings: issues.filter((i) => i.severity === "warning").length })}</p>
        </div>
      </div>
      {whatsapp && (
        <button
          type="button"
          onClick={() => openPanel("apps")}
          className="flex items-center gap-3 rounded-xl border border-emerald-600/30 bg-gradient-to-br from-emerald-50 to-amber-50 p-3 text-left transition hover:shadow-sm dark:from-emerald-950/40 dark:to-amber-950/30"
        >
          <MessageCircle className="size-6 shrink-0 text-emerald-700 dark:text-emerald-400" aria-hidden="true" />
          <span className="min-w-0">
            <span className="block text-xs font-semibold">
              {tApps("whatsappTitle")} · {whatsapp.score}/100
            </span>
            <span className="block text-[11px] leading-relaxed text-muted-foreground">
              {whatsapp.score >= 85 ? tApps("whatsappReady") : tApps("whatsappFix")}
            </span>
          </span>
        </button>
      )}
      <AccessibilitySection audit={audit} page={doc?.pages[pageIndex]} onShow={(page, elementId) => { if (state.pageIndex !== page) state.setPage(page); state.select([elementId]); }} />
      {fixable.length > 1 && (
        <Button
          onClick={() => {
            state.change((d) => fixAll(d, fixable));
            toast.success(t("fixedAll", { count: fixable.length }));
          }}
        >
          <Wand2 />
          {t("fixAll", { count: fixable.length })}
        </Button>
      )}
      {!issues.length ? (
        <div className="grid place-items-center gap-2 py-6 text-center">
          <CircleCheck className="size-8 text-emerald-500" aria-hidden="true" />
          <p className="text-sm font-medium">{t("perfect")}</p>
          <p className="text-xs text-muted-foreground">{t("perfectBody")}</p>
        </div>
      ) : (
        <ul className="grid gap-1.5">
          {issues.map((issue) => {
            const { icon: Icon, className } = SEVERITY[issue.severity];
            return (
              <li key={issue.id} className="grid gap-1.5 rounded-lg border p-2.5">
                <div className="flex gap-2">
                  <Icon className={cn("mt-0.5 size-4 shrink-0", className)} aria-hidden="true" />
                  <div className="min-w-0">
                    <p className="text-xs font-medium">{t(`codes.${issue.code}.title`, issue.params ?? {})}</p>
                    <p className="text-[11px] leading-relaxed text-muted-foreground">{t(`codes.${issue.code}.body`, issue.params ?? {})}</p>
                  </div>
                </div>
                <div className="flex justify-end gap-1.5">
                  <span className="mr-auto self-center text-[10px] text-muted-foreground">{t("page", { number: issue.pageIndex + 1 })}</span>
                  {issue.elementId && (
                    <Button variant="ghost" size="xs" onClick={() => show(issue)}>
                      {t("show")}
                    </Button>
                  )}
                  {issue.fix && (
                    <Button variant="outline" size="xs" onClick={() => fix(issue)}>
                      {t("fix")}
                    </Button>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}


function AccessibilitySection({
  audit,
  page,
  onShow,
}: Readonly<{
  audit: ReturnType<typeof accessibilityAudit>;
  page: { elements: import("@/lib/studio/types").DesignElement[] } | undefined;
  onShow(pageIndex: number, elementId: string): void;
}>) {
  const t = useTranslations("studio.wave2.accessibility");
  const ti = useTranslations("studio.inspector.types");
  const failures = audit.filter((item) => !item.ok);
  const order = page ? readingOrder(page as never) : [];
  const label = (el: import("@/lib/studio/types").DesignElement) =>
    el.name || (el.type === "text" ? el.text.split("\n")[0]!.slice(0, 36) || ti("text") : el.type === "image" ? el.alt?.slice(0, 36) || ti("image") : ti(el.type));
  return (
    <section className="grid gap-2 rounded-xl border p-3" aria-label={t("title")}>
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-xs font-semibold">{t("title")}</h3>
        <span className={failures.length ? "rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-medium text-amber-800 dark:bg-amber-950 dark:text-amber-300" : "rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-medium text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300"}>
          {failures.length ? t("issues", { count: failures.length }) : t("allOk")}
        </span>
      </div>
      <p className="text-[11px] leading-relaxed text-muted-foreground">{t("help")}</p>
      {failures.length > 0 && (
        <ul className="grid gap-1.5">
          {failures.slice(0, 12).map((item) => (
            <li key={item.id}>
              <button type="button" onClick={() => onShow(item.pageIndex, item.elementId)} className="grid w-full gap-0.5 rounded-lg bg-muted/60 px-2.5 py-2 text-left transition hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none">
                <span className="truncate text-xs font-medium">{item.label || t("missingAltLabel")}</span>
                <span className="text-[11px] text-muted-foreground">
                  {item.kind === "contrast"
                    ? t("contrast", { ratio: item.value, threshold: item.threshold, page: item.pageIndex + 1 })
                    : item.kind === "tinyText"
                      ? t("tinyText", { size: item.value, minimum: item.threshold, page: item.pageIndex + 1 })
                      : t("missingAlt", { page: item.pageIndex + 1 })}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
      {order.length > 0 && (
        <div className="grid gap-1.5">
          <h4 className="text-[11px] font-semibold">{t("readingOrder")}</h4>
          <ol className="grid gap-1">
            {order.map((el, i) => (
              <li key={el.id}>
                <button type="button" onClick={() => onShow(useStudio.getState().pageIndex, el.id)} className="flex w-full items-center gap-2 rounded-md px-2 py-1 text-left text-[11px] transition hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none">
                  <span className="flex size-5 shrink-0 items-center justify-center rounded-full bg-primary/10 font-semibold text-primary tabular-nums">{i + 1}</span>
                  <span className="truncate">{label(el)}</span>
                  <span className="ml-auto shrink-0 text-muted-foreground">{ti(el.type)}</span>
                </button>
              </li>
            ))}
          </ol>
        </div>
      )}
    </section>
  );
}
