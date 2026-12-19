"use client";

import { useTranslations } from "next-intl";
import { RotateCcw, Sparkles } from "lucide-react";

/** Écran d'erreur du main IA : message clair et relance, jamais d'écran vide. */
export default function IaError({ reset }: { error: Error; reset: () => void }) {
  const t = useTranslations("app.aiChat");
  const common = useTranslations("common");
  return (
    <div className="mx-auto flex w-full max-w-xl flex-col items-center px-4 py-16 text-center">
      <span className="flex h-16 w-16 items-center justify-center rounded-3xl bg-gradient-to-br from-emerald-500 to-teal-600 text-white shadow-lg shadow-emerald-600/25">
        <Sparkles aria-hidden className="h-8 w-8" />
      </span>
      <h1 className="mt-6 text-2xl font-bold tracking-tight">{t("loadErrorTitle")}</h1>
      <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{t("loadErrorBody")}</p>
      <button
        type="button"
        onClick={reset}
        className="mt-8 inline-flex min-h-11 items-center gap-2 rounded-full bg-amber-500 px-6 text-sm font-semibold text-white shadow-md shadow-amber-500/30 transition hover:bg-amber-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500 focus-visible:ring-offset-2 motion-reduce:transition-none"
      >
        <RotateCcw aria-hidden className="h-4 w-4" />
        {common("retry")}
      </button>
    </div>
  );
}
