"use client";

import { useTranslations } from "next-intl";
import { FlaskConical, Sparkles } from "lucide-react";
import { cn } from "@/lib/utils";

/**
 * Origine d'un résultat de génération : IA réelle (Groq, Cloudflare) ou
 * démonstration, avec sa cause réelle quand le serveur la connaît.
 * Rien ne s'affiche tant que le fournisseur est inconnu.
 */
export function AiProviderBadge({
  provider,
  demoReason,
}: {
  provider?: string | null;
  /** Cause réelle du repli démo : le badge la dit au lieu de deviner. */
  demoReason?: "not-configured" | "provider-quota" | "provider-error" | null;
}) {
  const t = useTranslations("common");
  if (!provider) return null;
  const demo = provider === "mock" || provider === "demo";
  const demoLabel =
    demoReason === "not-configured"
      ? t("aiDemoNotConfigured")
      : demoReason === "provider-quota"
        ? t("aiDemoQuota")
        : demoReason === "provider-error"
          ? t("aiDemoError")
          : t("aiDemo");
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium",
        demo
          ? "border-amber-300 bg-amber-50 text-amber-800 dark:border-amber-700 dark:bg-amber-950 dark:text-amber-200"
          : "border-emerald-300 bg-emerald-50 text-emerald-800 dark:border-emerald-700 dark:bg-emerald-950 dark:text-emerald-200",
      )}
    >
      {demo ? <FlaskConical className="size-3.5" /> : <Sparkles className="size-3.5" />}
      {demo ? demoLabel : t("aiReal")}
    </span>
  );
}
