"use client";

import type { CSSProperties } from "react";
import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslations } from "next-intl";
import { ArrowRight, Check, Columns3, Sparkles, Type } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { ButtonLink } from "@/components/common/button-link";
import { CreditCost } from "@/components/common/credit-cost";
import { EmptyState } from "@/components/common/empty-state";
import { AiProviderBadge } from "@/components/common/ai-provider-badge";
import { JobProgress } from "@/components/common/job-progress";
import { AvailabilityResults, NameCard } from "@/components/names/name-card";
import { useApiErrorToast } from "@/hooks/use-api-error";
import { useJob } from "@/hooks/use-job";
import { useProject } from "@/hooks/use-project";
import { api, newIdempotencyKey, type NameGenerationInput } from "@/lib/api";
import { CREDIT_COSTS } from "@/lib/credits";
import { qk } from "@/lib/query-keys";
import type { NameSuggestion } from "@/lib/types";
import { cn } from "@/lib/utils";

type Filter = "all" | "favorites" | "rejected";
const delay = (ms: number) => ({ animationDelay: `${ms}ms` }) as CSSProperties;
const CHIPS = ["shorter", "serious", "playful", "local"] as const;
const CHIP_FEEDBACK: Record<(typeof CHIPS)[number], string> = {
  shorter: "plus court",
  serious: "plus sérieux",
  playful: "plus ludique",
  local: "langues locales",
};

export default function NamesPage() {
  const t = useTranslations("names");
  const tc = useTranslations("common");
  const queryClient = useQueryClient();
  const onError = useApiErrorToast();
  const { project, pid, can } = useProject();
  const [filter, setFilter] = useState<Filter>("all");
  const [feedback, setFeedback] = useState("");
  const [chips, setChips] = useState<string[]>([]);
  const [jobId, setJobId] = useState<string | null>(null);
  const [checking, setChecking] = useState<Set<string>>(new Set());
  const [compare, setCompare] = useState<string[]>([]);
  const [compareOpen, setCompareOpen] = useState(false);

  const { data: names = [] } = useQuery({ queryKey: qk.names(pid), queryFn: () => api.names.list(pid, { rejected: true }) });
  const job = useJob(jobId, {
    invalidate: [qk.names(pid), qk.project(pid)],
    onDone: (event) => event.status === "SUCCEEDED" && toast.success(t("batchReady")),
  });

  const patchCache = (updated: NameSuggestion) =>
    queryClient.setQueryData<NameSuggestion[]>(qk.names(pid), (list) => list?.map((n) => (n.id === updated.id ? updated : n)));

  const generate = useMutation({
    mutationFn: (input: NameGenerationInput) => api.names.generate(pid, input, newIdempotencyKey()),
    onSuccess: ({ jobId }) => setJobId(jobId),
    onError,
  });
  const update = useMutation({
    mutationFn: ({ id, patch }: { id: string; patch: { isFavorite?: boolean; isRejected?: boolean } }) => api.names.update(id, patch),
    onSuccess: patchCache,
    onError,
  });
  const vote = useMutation({ mutationFn: ({ id, value }: { id: string; value: -1 | 1 }) => api.names.vote(id, value), onSuccess: patchCache, onError });
  const choose = useMutation({
    mutationFn: (name: NameSuggestion) => api.names.choose(pid, name.id),
    onSuccess: (updated, name) => {
      queryClient.setQueryData(qk.project(pid), updated);
      queryClient.invalidateQueries({ queryKey: qk.names(pid) });
      toast.success(t("chosenToast", { name: name.value }));
    },
    onError,
  });

  const check = async (name: NameSuggestion) => {
    setChecking((s) => new Set(s).add(name.id));
    try {
      const checks = await api.names.check(name.id);
      queryClient.setQueryData<NameSuggestion[]>(qk.names(pid), (list) => list?.map((n) => (n.id === name.id ? { ...n, checks } : n)));
      queryClient.invalidateQueries({ queryKey: qk.names(pid) });
    } catch (error) {
      onError(error);
    } finally {
      setChecking((s) => {
        const next = new Set(s);
        next.delete(name.id);
        return next;
      });
    }
  };

  const launch = (extra: Partial<NameGenerationInput> = {}) => {
    const text = [...chips.map((c) => CHIP_FEEDBACK[c as keyof typeof CHIP_FEEDBACK]), feedback.trim().replace(/\s+/g, " ")].filter(Boolean).join(", ");
    generate.mutate({ feedback: [text, extra.feedback].filter(Boolean).join(", ") || undefined, referenceNameId: extra.referenceNameId });
  };

  const toggleCompare = (id: string) =>
    setCompare((list) => {
      if (list.includes(id)) return list.filter((v) => v !== id);
      if (list.length >= 4) {
        toast.info(t("compareMax"));
        return list;
      }
      return [...list, id];
    });

  const favorites = names.filter((n) => n.isFavorite && !n.isRejected);
  const rejected = names.filter((n) => n.isRejected);
  const visible = filter === "favorites" ? favorites : filter === "rejected" ? rejected : names.filter((n) => !n.isRejected);
  const busy = generate.isPending || job.running;
  const canEdit = can("generation.run");

  return (
    <>
      <header className="marka-rise mb-8 flex flex-wrap items-end justify-between gap-5">
        <div className="min-w-0">
          <p className="inline-flex items-center gap-2 rounded-full bg-primary/10 px-4 py-2 text-sm font-black text-primary">
            <Type className="size-4" aria-hidden="true" />
            {t("heroBadge")}
          </p>
          <h1 className="mt-4 text-4xl font-black tracking-tight sm:text-5xl">{t("heroTitle")}</h1>
          <p className="mt-3 max-w-2xl text-lg text-muted-foreground">{t("description")}</p>
        </div>
        {compare.length > 1 && (
          <Button variant="outline" onClick={() => setCompareOpen(true)} className="h-14 rounded-full px-7 text-base font-black">
            <Columns3 />
            {t("compare", { count: compare.length })}
          </Button>
        )}
      </header>

      {project?.chosenName && (
        <section className="marka-rise marka-living-shadow mb-6 flex flex-wrap items-center gap-5 rounded-[2rem] border bg-[#fffaf0] p-6 shadow-sm dark:bg-card sm:p-7" style={delay(60)}>
          <span aria-hidden="true" className="flex size-20 shrink-0 items-center justify-center rounded-[1.5rem] bg-primary text-4xl font-black text-primary-foreground">
            {project.chosenName.value.trim().charAt(0).toUpperCase()}
          </span>
          <div className="min-w-0 flex-1">
            <p className="inline-flex items-center gap-2 text-sm font-black text-primary">
              <Check className="size-4" aria-hidden="true" />
              {t("chosen")}
            </p>
            <p className="mt-1 break-words text-3xl font-black tracking-tight sm:text-4xl">{project.chosenName.value}</p>
            <p className="mt-1 text-base text-muted-foreground">{t("chosenBody")}</p>
          </div>
          <ButtonLink href={`/app/projets/${pid}/logos`} className="h-14 rounded-full px-8 text-base font-black">
            {t("logoCta")}
            <ArrowRight />
          </ButtonLink>
        </section>
      )}

      {!project?.brief && canEdit && (
        <div className="marka-rise mb-6 flex flex-wrap items-center justify-between gap-4 rounded-[2rem] border border-dashed bg-card p-6 text-base font-semibold shadow-sm" style={delay(60)}>
          <span>{t("noBrief")}</span>
          <ButtonLink href={`/app/projets/${pid}/brief`} variant="outline" className="h-14 rounded-full px-7 text-base font-black">
            {t("fillBrief")}
          </ButtonLink>
        </div>
      )}

      {canEdit && (
        <div className="marka-rise mb-8 grid gap-5 rounded-[2rem] border bg-card p-6 shadow-sm sm:p-7" style={delay(120)}>
          <p className="text-2xl font-black tracking-tight">{t("feedback")}</p>
          <div className="flex flex-wrap gap-3">
            {CHIPS.map((chip) => {
              const selected = chips.includes(chip);
              return (
                <button
                  key={chip}
                  type="button"
                  aria-pressed={selected}
                  onClick={() => setChips((list) => (selected ? list.filter((c) => c !== chip) : [...list, chip]))}
                  className={cn("inline-flex min-h-12 items-center gap-2 rounded-full border px-5 text-base font-bold transition duration-200 motion-reduce:transition-none", selected ? "border-primary bg-primary text-primary-foreground shadow-md" : "bg-card hover:-translate-y-0.5 hover:border-primary/50 hover:shadow-sm motion-reduce:hover:translate-y-0")}
                >
                  {selected && <Check className="marka-pop size-5" aria-hidden="true" />}
                  {t(`chips.${chip}`)}
                </button>
              );
            })}
          </div>
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
            <Input value={feedback} onChange={(e) => setFeedback(e.target.value)} placeholder={t("feedbackPlaceholder")} aria-label={t("feedback")} className="h-14 flex-1 rounded-2xl px-4 text-base md:text-base" />
            <div className="flex items-center gap-3">
              <CreditCost cost={CREDIT_COSTS.NAMES_BATCH} />
              <Button onClick={() => launch()} disabled={busy} className="h-14 rounded-full px-8 text-base font-black">
                <Sparkles />
                {names.length ? tc("actions.regenerate") : t("generate")}
              </Button>
            </div>
          </div>
          <JobProgress event={job.event} running={job.running} />
          <AiProviderBadge provider={job.event?.provider} />
        </div>
      )}

      {names.length > 0 && (
        <div className="marka-rise mb-6 flex flex-wrap gap-2" role="tablist" aria-label="Filtres" style={delay(180)}>
          {(["all", "favorites", "rejected"] as const).map((key) => (
            <button
              key={key}
              type="button"
              role="tab"
              aria-selected={filter === key}
              onClick={() => setFilter(key)}
              className={cn("inline-flex min-h-12 items-center rounded-full border px-6 text-base font-bold transition duration-200 motion-reduce:transition-none", filter === key ? "border-primary bg-primary text-primary-foreground shadow-md" : "bg-card text-muted-foreground hover:border-primary/50 hover:text-foreground")}
            >
              {t(`filters.${key}`, { count: key === "favorites" ? favorites.length : key === "rejected" ? rejected.length : names.length - rejected.length })}
            </button>
          ))}
        </div>
      )}

      {names.length === 0 && !busy ? (
        <EmptyState icon={Type} title={t("empty")} description={t("emptyBody")} />
      ) : (
        <div className="grid gap-6 md:grid-cols-2">
          {visible.map((name, index) => (
            <NameCard
              key={name.id}
              style={delay(Math.min(index, 9) * 60)}
              name={name}
              brief={project?.brief}
              isChosen={project?.chosenName?.id === name.id}
              canEdit={canEdit}
              canVote={can("comment.create")}
              checking={checking.has(name.id)}
              compareSelected={compare.includes(name.id)}
              onFavorite={() => update.mutate({ id: name.id, patch: { isFavorite: !name.isFavorite } })}
              onReject={() => update.mutate({ id: name.id, patch: { isRejected: !name.isRejected } })}
              onCheck={() => check(name)}
              onSimilar={() => launch({ feedback: "plus proche de celui-ci", referenceNameId: name.id })}
              onChoose={() => {
                if (project?.chosenName && !window.confirm(t("changeWarning"))) return;
                choose.mutate(name);
                if (!name.checks.length) check(name);
              }}
              onVote={(value) => vote.mutate({ id: name.id, value })}
              onToggleCompare={() => toggleCompare(name.id)}
            />
          ))}
        </div>
      )}

      <Dialog open={compareOpen} onOpenChange={setCompareOpen}>
        <DialogContent className="sm:max-w-5xl">
          <DialogHeader>
            <DialogTitle className="text-3xl font-black tracking-tight">{t("compareTitle")}</DialogTitle>
            <DialogDescription>{t("compareHint")}</DialogDescription>
          </DialogHeader>
          <div className="grid max-h-[70vh] gap-4 overflow-y-auto sm:grid-cols-2 lg:grid-cols-4">
            {names
              .filter((n) => compare.includes(n.id))
              .map((name) => (
                <div key={name.id} className="grid content-start gap-3 rounded-[1.5rem] border bg-card p-5 shadow-sm">
                  <p className="break-words text-2xl font-black tracking-tight">{name.value}</p>
                  <p className="text-sm font-bold text-primary">{t(`styles.${name.style}`)}</p>
                  <p className="text-base leading-relaxed">{name.meaning}</p>
                  {name.score != null && <p className="text-base font-black">{t("score", { score: name.score })}</p>}
                  <p className="text-sm text-muted-foreground">{t("votes", { count: name.votes })}</p>
                  <AvailabilityResults checks={name.checks} />
                </div>
              ))}
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
