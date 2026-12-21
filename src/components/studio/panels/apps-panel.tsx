"use client";

import { useMemo, useState, type ComponentType } from "react";
import { useTranslations } from "next-intl";
import {
  BadgeCheck,
  Download,
  Eraser,
  LayoutTemplate,
  Loader2,
  MessageCircle,
  Palette,
  Play,
  QrCode,
  ShieldCheck,
  Sparkles,
  Wand2,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { downloadBlob, svgToPngBlob } from "@/lib/render/export";
import { renderPage } from "@/lib/studio/render";
import { assessWhatsApp, WHATSAPP_EXPORT_WIDTH } from "@/lib/studio/whatsapp";
import { useStudio } from "@/stores/studio";
import { useStudioContext } from "../context";
import { ScoreRing } from "./check-panel";

// Applis : lanceurs réels vers les outils Marka déjà dans le Studio, plus le
// différenciateur « Prêt WhatsApp » — lisibilité mobile mesurée sur le document
// et export JPG adapté, parce qu'ici les créations vivent sur WhatsApp.

export function AppsPanel() {
  const t = useTranslations("studio.apps");
  const { openPanel, openDialog, present, brand } = useStudioContext();
  const doc = useStudio((s) => s.doc);
  const pageIndex = useStudio((s) => s.pageIndex);
  const name = useStudio((s) => s.meta?.name ?? "marka");
  const [exporting, setExporting] = useState(false);

  const report = useMemo(() => (doc ? assessWhatsApp(doc) : null), [doc]);

  const apps: { id: string; icon: ComponentType<{ className?: string }>; run(): void }[] = [
    { id: "qr", icon: QrCode, run: () => openPanel("qr") },
    { id: "ai", icon: Sparkles, run: () => openPanel("generate") },
    { id: "cutout", icon: Eraser, run: () => openPanel("uploads") },
    { id: "resize", icon: Wand2, run: () => openDialog("resize") },
    { id: "variations", icon: LayoutTemplate, run: () => openDialog("variations") },
    { id: "check", icon: ShieldCheck, run: () => openPanel("check") },
    { id: "present", icon: Play, run: present },
    { id: "brand", icon: Palette, run: () => openPanel("brand") },
  ];

  const exportWhatsApp = async () => {
    if (!doc) return;
    setExporting(true);
    try {
      const svg = renderPage(doc, pageIndex, { projectName: brand?.name });
      const blob = await svgToPngBlob(svg, {
        size: WHATSAPP_EXPORT_WIDTH,
        type: "image/jpeg",
        quality: 0.88,
      });
      const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "marka";
      downloadBlob(blob, `${slug}-whatsapp.jpg`);
      toast.success(t("whatsappExported"));
    } catch {
      toast.error(t("whatsappFailed"));
    } finally {
      setExporting(false);
    }
  };

  const showIssue = (page: number, elementId?: string) => {
    const state = useStudio.getState();
    if (state.pageIndex !== page) state.setPage(page);
    if (elementId) state.select([elementId]);
  };

  return (
    <div className="grid gap-4">
      <section className="grid gap-2 rounded-xl border border-emerald-600/30 bg-gradient-to-br from-emerald-50 to-amber-50 p-3 dark:from-emerald-950/40 dark:to-amber-950/30">
        <h3 className="flex items-center gap-1.5 text-xs font-semibold">
          <MessageCircle className="size-4 text-emerald-700 dark:text-emerald-400" aria-hidden="true" />
          {t("whatsappTitle")}
        </h3>
        <p className="text-[11px] leading-relaxed text-muted-foreground">{t("whatsappHelp")}</p>
        {report && (
          <>
            <div className="flex items-center gap-3">
              <div className="relative">
                <ScoreRing score={report.score} size={48} />
                <span className="absolute inset-0 flex items-center justify-center text-xs font-bold tabular-nums">{report.score}</span>
              </div>
              <div className="min-w-0 text-[11px] leading-relaxed">
                <p className="font-medium">
                  {report.score >= 85 ? t("whatsappReady") : report.score >= 60 ? t("whatsappAlmost") : t("whatsappFix")}
                </p>
                {report.smallestTextPx !== null && (
                  <p className="text-muted-foreground">{t("whatsappSmallest", { px: report.smallestTextPx })}</p>
                )}
              </div>
            </div>
            {report.issues.length > 0 && (
              <ul className="grid gap-1">
                {report.issues.slice(0, 6).map((issue, i) => (
                  <li key={`${issue.code}-${issue.elementId ?? i}`}>
                    <button
                      type="button"
                      onClick={() => showIssue(issue.pageIndex, issue.elementId)}
                      className="w-full rounded-md bg-background/70 px-2 py-1.5 text-left text-[11px] transition hover:bg-background"
                    >
                      {t(`whatsappIssues.${issue.code}`, { px: issue.screenPx ?? 0, page: issue.pageIndex + 1 })}
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </>
        )}
        <Button onClick={() => void exportWhatsApp()} disabled={!doc || exporting}>
          {exporting ? <Loader2 className="animate-spin" /> : <Download />}
          {t("whatsappExport")}
        </Button>
      </section>

      <section className="grid gap-2">
        <h3 className="flex items-center gap-1.5 text-xs font-semibold">
          <BadgeCheck className="size-3.5 text-primary" aria-hidden="true" />
          {t("launchers")}
        </h3>
        <div className="grid grid-cols-2 gap-1.5">
          {apps.map((app) => {
            const Icon = app.icon;
            return (
              <button
                key={app.id}
                type="button"
                onClick={app.run}
                className="grid gap-1 rounded-lg border bg-background px-2.5 py-2.5 text-left transition hover:-translate-y-0.5 hover:border-primary hover:shadow-sm focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
              >
                <Icon className="size-5 text-primary" />
                <span className="text-[11px] leading-tight font-semibold">{t(`items.${app.id}.title`)}</span>
                <span className="text-[10px] leading-snug text-muted-foreground">{t(`items.${app.id}.body`)}</span>
              </button>
            );
          })}
        </div>
      </section>
    </div>
  );
}
