"use client";

import { Suspense, useState } from "react";
import { useSearchParams } from "next/navigation";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslations } from "next-intl";
import { Check, ImagePlus, PenTool, Plus, Shapes, Sparkles, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { ButtonLink } from "@/components/common/button-link";
import { CreditCost } from "@/components/common/credit-cost";
import { EmptyState } from "@/components/common/empty-state";
import { AiProviderBadge } from "@/components/common/ai-provider-badge";
import { JobProgress } from "@/components/common/job-progress";
import { ImportLogoDialog } from "@/components/logos/import-logo-dialog";
import { LogoCard, type RelaunchKind } from "@/components/logos/logo-card";
import { useApiErrorToast } from "@/hooks/use-api-error";
import { useJob } from "@/hooks/use-job";
import { useProject } from "@/hooks/use-project";
import { api, newIdempotencyKey, type LogoGenerationInput } from "@/lib/api";
import { CREDIT_COSTS } from "@/lib/credits";
import { qk } from "@/lib/query-keys";
import { LOGO_STYLES, LOGO_TYPES, type Logo, type LogoStyle, type LogoType } from "@/lib/types";
import { cn } from "@/lib/utils";

const delay = (ms: number) => ({ animationDelay: `${ms}ms` });

const RELAUNCH_FEEDBACK: Record<RelaunchKind, string> = {
  simpler: "plus simple",
  otherIcon: "autre icône",
  sameColors: "mêmes couleurs",
};

function LogosContent() {
  const t = useTranslations("logos");
  const queryClient = useQueryClient();
  const onError = useApiErrorToast();
  const searchParams = useSearchParams();
  const { project, pid, can } = useProject();
  const [type, setType] = useState<LogoType>("ICON_TEXT");
  const [style, setStyle] = useState<LogoStyle>("MODERN");
  const [engine, setEngine] = useState<LogoGenerationInput["engine"]>("SVG_COMPOSER");
  const [customPalette, setCustomPalette] = useState<string[] | null>(null);
  const [jobId, setJobId] = useState<string | null>(null);
  const [importOpen, setImportOpen] = useState(searchParams.get("import") === "1");

  const { data: logos = [] } = useQuery({ queryKey: qk.logos(pid), queryFn: () => api.logos.list(pid) });
  const job = useJob(jobId, {
    invalidate: [qk.logos(pid), qk.project(pid)],
    onDone: (event) => event.status === "SUCCEEDED" && toast.success(t("batchReady")),
  });

  const generate = useMutation({
    mutationFn: (input: Partial<LogoGenerationInput>) =>
      api.logos.generate(pid, { type, style, engine, palette: customPalette ?? undefined, ...input }, newIdempotencyKey()),
    onSuccess: ({ jobId }) => setJobId(jobId),
    onError,
  });
  const favorite = useMutation({
    mutationFn: (logo: Logo) => api.logos.update(logo.id, { isFavorite: !logo.isFavorite }),
    onSuccess: (updated) => {
      queryClient.setQueryData<Logo[]>(qk.logos(pid), (list) => list?.map((l) => (l.id === updated.id ? updated : l)));
      queryClient.invalidateQueries({ queryKey: qk.project(pid) });
    },
    onError,
  });
  const importLogo = useMutation({
    mutationFn: (input: { svg?: string; pngDataUrl?: string; palette: string[] }) => api.logos.importLogo(pid, input),
    onSuccess: () => {
      toast.success(t("imported"));
      setImportOpen(false);
      queryClient.invalidateQueries({ queryKey: qk.logos(pid) });
      queryClient.invalidateQueries({ queryKey: qk.project(pid) });
    },
    onError,
  });

  const canEdit = can("generation.run");
  const busy = generate.isPending || job.running;
  const cost = engine === "IMAGE_VECTORIZE" ? CREDIT_COSTS.LOGOS_IMAGE_VECTORIZE : CREDIT_COSTS.LOGOS_SVG_COMPOSER;

  return (
    <>
      <header className="marka-rise mb-8 flex flex-wrap items-end justify-between gap-5">
        <div className="min-w-0">
          <p className="inline-flex items-center gap-2 rounded-full bg-primary/10 px-4 py-2 text-sm font-black text-primary">
            <Shapes className="size-4" aria-hidden="true" />
            {t("heroBadge")}
          </p>
          <h1 className="mt-4 text-4xl font-black tracking-tight sm:text-5xl">{t("heroTitle")}</h1>
          <p className="mt-3 max-w-2xl text-lg text-muted-foreground">{t("description")}</p>
          {logos.length > 0 && (
            <p className="mt-3 text-base font-black text-primary">{t("count", { count: logos.length })}</p>
          )}
        </div>
        {canEdit && (
          <Button variant="outline" onClick={() => setImportOpen(true)} className="h-14 rounded-full px-7 text-base font-black">
            <ImagePlus className="size-5" />
            {t("import")}
          </Button>
        )}
      </header>

      {project && !project.chosenName && (
        <div className="marka-rise mb-6 flex flex-wrap items-center justify-between gap-4 rounded-[2rem] border border-dashed bg-card p-6 text-base font-semibold shadow-sm" style={delay(60)}>
          <span>{t("noName")}</span>
          <ButtonLink href={`/app/projets/${pid}/noms`} variant="outline" className="h-14 rounded-full px-7 text-base font-black">
            {t("chooseName")}
          </ButtonLink>
        </div>
      )}

      {canEdit && (
        <section className="marka-rise mb-8 grid gap-7 rounded-[2rem] border bg-card p-6 shadow-sm sm:p-7" style={delay(120)} aria-label={t("params")}>
            <h2 className="text-2xl font-black tracking-tight">{t("params")}</h2>
            <fieldset>
              <legend className="mb-3 text-base font-black">{t("type")}</legend>
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                {LOGO_TYPES.map((value) => (
                  <label key={value} className={cn("flex min-h-20 cursor-pointer items-center justify-between gap-2 rounded-[1.25rem] border-2 px-5 py-4 text-base font-black transition duration-200 hover:-translate-y-0.5 motion-reduce:transition-none motion-reduce:hover:translate-y-0 has-[:focus-visible]:ring-3 has-[:focus-visible]:ring-ring/50", type === value ? "border-primary bg-primary/5 text-primary" : "hover:bg-muted")}>
                    <input type="radio" name="type" className="sr-only" checked={type === value} onChange={() => setType(value)} />
                    {t(`types.${value}`)}
                    {type === value && <Check className="marka-pop size-5 shrink-0" aria-hidden="true" />}
                  </label>
                ))}
              </div>
            </fieldset>
            <fieldset>
              <legend className="mb-3 text-base font-black">{t("style")}</legend>
              <div className="flex flex-wrap gap-2">
                {LOGO_STYLES.map((value) => (
                  <button key={value} type="button" aria-pressed={style === value} onClick={() => setStyle(value)} className={cn("inline-flex h-12 items-center gap-1.5 rounded-full border px-5 text-base font-bold transition duration-200 hover:-translate-y-0.5 motion-reduce:transition-none motion-reduce:hover:translate-y-0", style === value ? "border-primary bg-primary text-primary-foreground" : "hover:bg-muted")}>
                    {style === value && <Check className="marka-pop size-4" aria-hidden="true" />}
                    {t(`styles.${value}`)}
                  </button>
                ))}
              </div>
            </fieldset>
            <fieldset className="grid gap-2">
              <legend className="mb-3 text-base font-black">{t("palette")}</legend>
              <label className="flex min-h-12 items-center gap-3 text-base font-semibold">
                <input type="radio" name="palette" className="size-5 accent-[var(--primary)]" checked={!customPalette} onChange={() => setCustomPalette(null)} />
                {t("paletteAuto")}
              </label>
              <label className="flex min-h-12 items-center gap-3 text-base font-semibold">
                <input type="radio" name="palette" className="size-5 accent-[var(--primary)]" checked={Boolean(customPalette)} onChange={() => setCustomPalette(["#0f766e", "#f59e0b"])} />
                {t("paletteCustom")}
              </label>
              {customPalette && (
                <div className="marka-pop flex flex-wrap items-center gap-3 pl-8">
                  {customPalette.map((hex, index) => (
                    <span key={index} className="flex items-center gap-2 rounded-[1rem] border p-2">
                      <input
                        type="color"
                        value={hex}
                        onChange={(e) => setCustomPalette((list) => list!.map((c, i) => (i === index ? e.target.value : c)))}
                        className="size-11 cursor-pointer rounded-xl border-0 bg-transparent"
                        aria-label={`${t("palette")} ${index + 1}`}
                      />
                      <span className="font-mono text-sm font-bold">{hex.toUpperCase()}</span>
                      {customPalette.length > 2 && (
                        <button type="button" onClick={() => setCustomPalette((list) => list!.filter((_, i) => i !== index))} aria-label="×">
                          <X className="size-5" />
                        </button>
                      )}
                    </span>
                  ))}
                  {customPalette.length < 4 && (
                    <Button variant="outline" onClick={() => setCustomPalette((list) => [...list!, "#111827"])} className="h-12 rounded-full px-5 text-base font-bold">
                      <Plus />
                      {t("addColor")}
                    </Button>
                  )}
                </div>
              )}
            </fieldset>
            <fieldset>
              <legend className="mb-3 text-base font-black">{t("engine")}</legend>
              <div className="grid gap-3 sm:grid-cols-2">
                {(["SVG_COMPOSER", "IMAGE_VECTORIZE"] as const).map((value) => (
                  <label key={value} className={cn("flex min-h-24 cursor-pointer items-start justify-between gap-3 rounded-[1.25rem] border-2 p-5 transition duration-200 hover:-translate-y-0.5 motion-reduce:transition-none motion-reduce:hover:translate-y-0 has-[:focus-visible]:ring-3 has-[:focus-visible]:ring-ring/50", engine === value ? "border-primary bg-primary/5" : "hover:bg-muted")}>
                    <input type="radio" name="engine" className="sr-only" checked={engine === value} onChange={() => setEngine(value)} />
                    <span>
                      <span className="flex items-center gap-2 text-lg font-black">{engine === value && <Check className="marka-pop size-5 text-primary" aria-hidden="true" />}{t(`engines.${value}`)}</span>
                      <span className="mt-1 block text-base text-muted-foreground">{t(`engines.${value}Body`)}</span>
                    </span>
                    <CreditCost cost={value === "IMAGE_VECTORIZE" ? CREDIT_COSTS.LOGOS_IMAGE_VECTORIZE : CREDIT_COSTS.LOGOS_SVG_COMPOSER} />
                  </label>
                ))}
              </div>
            </fieldset>
            <div className="flex flex-wrap items-center justify-end gap-4">
              <CreditCost cost={cost} />
              <Button onClick={() => generate.mutate({})} disabled={busy} className="h-14 rounded-full px-9 text-base font-black">
                <Sparkles className={cn("size-5", busy && "animate-pulse motion-reduce:animate-none")} />
                {t("generate")}
              </Button>
            </div>
            <JobProgress event={job.event} running={job.running} />
            <AiProviderBadge provider={job.event?.provider} />
        </section>
      )}

      {logos.length === 0 && !busy ? (
        <EmptyState icon={PenTool} title={t("empty")} description={t("emptyBody")} />
      ) : (
        <div className="grid gap-5 sm:grid-cols-2 xl:grid-cols-3">
          {logos.map((logo, index) => (
            <LogoCard
              key={logo.id}
              delayMs={Math.min(index, 8) * 60}
              logo={logo}
              pid={pid}
              canEdit={canEdit}
              onFavorite={() => favorite.mutate(logo)}
              onRelaunch={(kind) =>
                generate.mutate({
                  feedback: RELAUNCH_FEEDBACK[kind],
                  referenceLogoId: logo.id,
                  palette: kind === "sameColors" ? [logo.current.spec.colors.primary, logo.current.spec.colors.secondary, logo.current.spec.colors.text, logo.current.spec.colors.background] : customPalette ?? undefined,
                })
              }
            />
          ))}
        </div>
      )}

      <ImportLogoDialog open={importOpen} onOpenChange={setImportOpen} onImport={(input) => importLogo.mutate(input)} busy={importLogo.isPending} />
    </>
  );
}

export default function LogosPage() {
  return (
    <Suspense>
      <LogosContent />
    </Suspense>
  );
}
