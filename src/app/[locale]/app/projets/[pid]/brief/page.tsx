"use client";

import type { CSSProperties, ReactNode } from "react";
import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useTranslations } from "next-intl";
import { ArrowRight, Check, Loader2, Sparkles } from "lucide-react";
import { toast } from "sonner";
import { useRouter } from "@/i18n/navigation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Field } from "@/components/common/field";
import { NativeSelect } from "@/components/common/native-select";
import { TagInput } from "@/components/common/tag-input";
import { useApiErrorToast } from "@/hooks/use-api-error";
import { useProject } from "@/hooks/use-project";
import { api } from "@/lib/api";
import { qk } from "@/lib/query-keys";
import { ENTITY_TYPES, NAME_STYLES, type Brief, type EntityType } from "@/lib/types";
import { cn } from "@/lib/utils";

const EMPTY_BRIEF: Brief = {
  sector: "",
  mission: "",
  values: [],
  audience: "",
  languages: ["fr"],
  nameStyles: [],
  maxLength: null,
  mustInclude: [],
  mustAvoid: [],
  tone: "",
};

// Brief envoyé = brief relu : même normalisation que le serveur
// (blancs réduits, listes sans vides ni doublons).
const normalizeText = (value: string) => value.trim().replace(/\s+/g, " ");
const normalizeTags = (values: string[]) => {
  const seen = new Set<string>();
  return values.map(normalizeText).filter((value) => {
    if (value === "" || seen.has(value.toLowerCase())) return false;
    seen.add(value.toLowerCase());
    return true;
  });
};
const normalizeBrief = (brief: Brief): Brief => ({
  ...brief,
  sector: normalizeText(brief.sector),
  mission: normalizeText(brief.mission),
  values: normalizeTags(brief.values),
  audience: normalizeText(brief.audience),
  mustInclude: normalizeTags(brief.mustInclude),
  mustAvoid: normalizeTags(brief.mustAvoid),
  tone: normalizeText(brief.tone),
});

const delay = (ms: number) => ({ animationDelay: `${ms}ms` }) as CSSProperties;
const bigInput = "h-14 rounded-2xl px-4 text-base md:text-base";
const bigTags =
  "[&>div]:min-h-14 [&>div]:rounded-2xl [&>div]:px-3 [&>div]:py-2 [&_input]:h-10 [&_input]:text-base [&_span]:rounded-full [&_span]:px-3 [&_span]:py-1.5 [&_span]:text-sm [&_span]:font-semibold";

function Section({
  number,
  title,
  body,
  step,
  children,
}: {
  number: string;
  title: string;
  body: string;
  step: number;
  children: ReactNode;
}) {
  return (
    <section
      className="marka-rise rounded-[2rem] border bg-card p-5 shadow-sm sm:p-7"
      style={delay(step * 70)}
    >
      <div className="mb-6 flex items-start gap-4">
        <span
          className="flex size-12 shrink-0 items-center justify-center rounded-full bg-primary text-lg font-black text-primary-foreground"
          aria-hidden="true"
        >
          {number}
        </span>
        <span>
          <span className="block text-2xl font-black tracking-tight">{title}</span>
          <span className="mt-1 block text-base text-muted-foreground">{body}</span>
        </span>
      </div>
      <div className="grid gap-5 sm:grid-cols-2">{children}</div>
    </section>
  );
}

function BriefForm() {
  const t = useTranslations();
  const router = useRouter();
  const queryClient = useQueryClient();
  const onError = useApiErrorToast();
  const { project, pid, can } = useProject();
  // Monté par BriefPage une fois le projet chargé : les valeurs initiales viennent du projet.
  const [brief, setBrief] = useState<Brief>(project?.brief ?? EMPTY_BRIEF);
  const [entityType, setEntityType] = useState<EntityType>(project?.entityType ?? "ASSOCIATION");

  const save = useMutation({
    mutationFn: async (goNext: boolean) => {
      if (project && entityType !== project.entityType) await api.projects.update(pid, { entityType });
      const updated = await api.projects.saveBrief(pid, normalizeBrief(brief));
      return { updated, goNext };
    },
    onSuccess: ({ updated, goNext }) => {
      queryClient.setQueryData(qk.project(pid), updated);
      toast.success(t("app.brief.saved"));
      if (goNext) router.push(`/app/projets/${pid}/noms`);
    },
    onError,
  });

  const set = <K extends keyof Brief>(key: K, value: Brief[K]) => setBrief((current) => ({ ...current, [key]: value }));
  const toggle = <T extends string>(list: T[], value: T) => (list.includes(value) ? list.filter((v) => v !== value) : [...list, value]);
  const readOnly = !can("content.edit");
  const checks = [
    { label: t("app.brief.sector"), done: !!brief.sector.trim() },
    { label: t("app.brief.mission"), done: !!brief.mission.trim() },
    { label: t("app.brief.values"), done: brief.values.length > 0 },
    { label: t("app.brief.audience"), done: !!brief.audience.trim() },
    { label: t("app.brief.tone"), done: !!brief.tone.trim() },
    { label: t("app.brief.styles"), done: brief.nameStyles.length > 0 },
  ];
  const pct = Math.round((checks.filter((check) => check.done).length / checks.length) * 100);
  const dirty =
    entityType !== project?.entityType ||
    JSON.stringify(normalizeBrief(brief)) !== JSON.stringify(normalizeBrief(project?.brief ?? EMPTY_BRIEF));
  const initial = (brief.sector.trim() || project?.title || "M").charAt(0).toUpperCase();
  const ring = 2 * Math.PI * 52;

  return (
    <form
      className="grid gap-6"
      onSubmit={(event) => {
        event.preventDefault();
        save.mutate(true);
      }}
    >
      <header className="marka-rise">
        <p className="inline-flex items-center gap-2 rounded-full bg-primary/10 px-4 py-2 text-sm font-black text-primary">
          <Sparkles className="size-4" aria-hidden="true" />
          {t("app.brief.heroBadge")}
        </p>
        <h1 className="mt-4 text-4xl font-black tracking-tight sm:text-5xl">{t("app.brief.heroTitle")}</h1>
        <p className="mt-3 max-w-2xl text-lg text-muted-foreground">{t("app.brief.description")}</p>
      </header>

      <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_380px]">
        <fieldset disabled={readOnly} className="grid gap-6">
          <Section number="1" title={t("app.brief.section1")} body={t("app.brief.section1Body")} step={1}>
            <Field label={t("app.brief.entityType")} htmlFor="entityType">
              <NativeSelect
                id="entityType"
                className="[&_select]:h-14 [&_select]:rounded-2xl [&_select]:px-4 [&_select]:text-base"
                value={entityType}
                onChange={(e) => setEntityType(e.target.value as EntityType)}
              >
                {ENTITY_TYPES.map((type) => (
                  <option key={type} value={type}>
                    {t(`common.entityTypes.${type}`)}
                  </option>
                ))}
              </NativeSelect>
            </Field>
            <Field label={t("app.brief.sector")} htmlFor="sector">
              <Input
                id="sector"
                className={bigInput}
                value={brief.sector}
                onChange={(e) => set("sector", e.target.value)}
                placeholder={t("app.brief.sectorPlaceholder")}
                required
              />
            </Field>
            <Field
              label={t("app.brief.mission")}
              htmlFor="mission"
              hint={t("app.brief.missionCount", { count: brief.mission.length })}
              className="sm:col-span-2"
            >
              <Textarea
                id="mission"
                className="min-h-32 rounded-2xl px-4 py-3 text-base md:text-base"
                value={brief.mission}
                maxLength={500}
                rows={4}
                onChange={(e) => set("mission", e.target.value)}
                placeholder={t("app.brief.missionPlaceholder")}
              />
            </Field>
          </Section>

          <Section number="2" title={t("app.brief.section2")} body={t("app.brief.section2Body")} step={2}>
            <Field label={t("app.brief.values")} htmlFor="values" className={bigTags}>
              <TagInput id="values" value={brief.values} onChange={(v) => set("values", v)} placeholder={t("app.brief.valuesPlaceholder")} />
            </Field>
            <Field label={t("app.brief.audience")} htmlFor="audience">
              <Input
                id="audience"
                className={bigInput}
                value={brief.audience}
                onChange={(e) => set("audience", e.target.value)}
                placeholder={t("app.brief.audiencePlaceholder")}
              />
            </Field>
            <Field label={t("app.brief.tone")} htmlFor="tone">
              <Input
                id="tone"
                className={bigInput}
                value={brief.tone}
                onChange={(e) => set("tone", e.target.value)}
                placeholder={t("app.brief.tonePlaceholder")}
              />
            </Field>
            <Field label={t("app.brief.maxLength")} htmlFor="maxLength" hint={t("app.brief.maxLengthHint")}>
              <Input
                id="maxLength"
                className={bigInput}
                type="number"
                min={3}
                max={40}
                inputMode="numeric"
                value={brief.maxLength ?? ""}
                onChange={(e) => set("maxLength", e.target.value ? Number(e.target.value) : null)}
              />
            </Field>
          </Section>

          <Section number="3" title={t("app.brief.section3")} body={t("app.brief.section3Body")} step={3}>
            <fieldset className="grid gap-3 sm:col-span-2">
              <legend className="mb-2 text-base font-bold">{t("app.brief.styles")}</legend>
              <div className="flex flex-wrap gap-2.5">
                {NAME_STYLES.map((style) => {
                  const selected = brief.nameStyles.includes(style);
                  return (
                    <button
                      key={style}
                      type="button"
                      aria-pressed={selected}
                      onClick={() => set("nameStyles", toggle(brief.nameStyles, style))}
                      className={cn(
                        "inline-flex min-h-12 items-center gap-2 rounded-full border px-5 text-base font-bold transition duration-200 motion-reduce:transition-none",
                        selected
                          ? "border-primary bg-primary text-primary-foreground shadow-md"
                          : "bg-card hover:-translate-y-0.5 hover:border-primary/50 hover:shadow-sm motion-reduce:hover:translate-y-0",
                      )}
                    >
                      {selected ? <Check className="marka-pop size-5" aria-hidden="true" /> : null}
                      {t(`app.nameStyles.${style}`)}
                    </button>
                  );
                })}
              </div>
            </fieldset>
            <fieldset className="grid gap-3 sm:col-span-2">
              <legend className="mb-2 text-base font-bold">{t("app.brief.languages")}</legend>
              <div className="flex flex-wrap gap-2.5">
                {(["fr", "en"] as const).map((lang) => {
                  const selected = brief.languages.includes(lang);
                  return (
                    <label
                      key={lang}
                      className={cn(
                        "inline-flex min-h-14 cursor-pointer items-center gap-3 rounded-2xl border px-5 text-base font-bold transition duration-200 motion-reduce:transition-none",
                        selected ? "border-primary bg-primary/10 text-primary" : "bg-card hover:border-primary/50",
                      )}
                    >
                      <input
                        type="checkbox"
                        className="size-5 accent-[var(--primary)]"
                        checked={selected}
                        onChange={() => set("languages", toggle(brief.languages, lang))}
                      />
                      {t(`app.languages.${lang}`)}
                    </label>
                  );
                })}
              </div>
            </fieldset>
            <Field label={t("app.brief.mustInclude")} htmlFor="mustInclude" className={bigTags}>
              <TagInput id="mustInclude" value={brief.mustInclude} onChange={(v) => set("mustInclude", v)} />
            </Field>
            <Field label={t("app.brief.mustAvoid")} htmlFor="mustAvoid" className={bigTags}>
              <TagInput id="mustAvoid" value={brief.mustAvoid} onChange={(v) => set("mustAvoid", v)} />
            </Field>
          </Section>
        </fieldset>

        <aside
          className="marka-rise marka-living-shadow rounded-[2rem] border bg-card p-6 shadow-sm xl:sticky xl:top-6"
          style={delay(140)}
          aria-label={t("app.brief.previewTitle")}
        >
          <div className="flex items-center gap-5">
            <div className="relative size-28 shrink-0" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label={t("app.brief.completion", { pct })}>
              <svg viewBox="0 0 120 120" className="size-28 -rotate-90" aria-hidden="true">
                <circle cx="60" cy="60" r="52" fill="none" strokeWidth="10" className="stroke-muted" />
                <circle
                  cx="60"
                  cy="60"
                  r="52"
                  fill="none"
                  strokeWidth="10"
                  strokeLinecap="round"
                  className="stroke-primary transition-[stroke-dashoffset] duration-700 ease-out motion-reduce:transition-none"
                  strokeDasharray={ring}
                  strokeDashoffset={ring - (ring * pct) / 100}
                />
              </svg>
              <span key={initial} className="marka-pop absolute inset-0 flex items-center justify-center text-4xl font-black text-primary">
                {initial}
              </span>
            </div>
            <div className="min-w-0">
              <p className="text-2xl font-black tracking-tight">{t("app.brief.previewTitle")}</p>
              <p className="mt-1 text-base font-bold text-primary">{t("app.brief.completion", { pct })}</p>
            </div>
          </div>

          <p className="mt-5 text-lg leading-relaxed">
            {brief.mission.trim() ? brief.mission.trim() : <span className="text-muted-foreground">{t("app.brief.previewEmpty")}</span>}
          </p>

          {brief.values.length || brief.nameStyles.length ? (
            <div className="mt-4 flex flex-wrap gap-2">
              {brief.values.map((value) => (
                <span key={value} className="marka-pop rounded-full bg-primary/10 px-3.5 py-1.5 text-sm font-bold text-primary">
                  {value}
                </span>
              ))}
              {brief.nameStyles.map((style) => (
                <span key={style} className="marka-pop rounded-full bg-amber-100 px-3.5 py-1.5 text-sm font-bold text-amber-900">
                  {t(`app.nameStyles.${style}`)}
                </span>
              ))}
            </div>
          ) : null}

          <ul className="mt-6 grid gap-2.5">
            {checks.map((check, index) => (
              <li key={check.label} className="marka-rise flex items-center gap-3 text-base" style={delay(index * 50)}>
                <span
                  className={cn(
                    "flex size-7 shrink-0 items-center justify-center rounded-full transition duration-300 motion-reduce:transition-none",
                    check.done ? "bg-primary text-primary-foreground" : "bg-muted text-transparent",
                  )}
                  aria-hidden="true"
                >
                  <Check className="size-4" />
                </span>
                <span className={check.done ? "font-bold" : "text-muted-foreground"}>{check.label}</span>
              </li>
            ))}
          </ul>

          <p className="mt-6 border-t pt-4 text-sm text-muted-foreground">{t("app.brief.previewHint")}</p>
        </aside>
      </div>

      {!readOnly && (
        <div className="sticky bottom-4 flex flex-wrap items-center justify-end gap-3 rounded-[1.5rem] border bg-card/95 p-3 shadow-lg backdrop-blur">
          {dirty ? (
            <span className="mr-auto inline-flex items-center gap-2 px-2 text-sm font-bold text-amber-700">
              <span className="size-2.5 rounded-full bg-amber-500" aria-hidden="true" />
              {t("app.brief.unsaved")}
            </span>
          ) : null}
          <Button type="button" variant="outline" className="h-14 rounded-full px-7 text-base font-bold" onClick={() => save.mutate(false)} disabled={save.isPending}>
            {t("common.actions.save")}
          </Button>
          <Button type="submit" className="h-14 rounded-full px-8 text-base font-black" disabled={save.isPending || !brief.sector.trim()}>
            {save.isPending ? <Loader2 className="size-5 animate-spin motion-reduce:animate-none" aria-hidden="true" /> : null}
            {t("app.brief.saveAndContinue")}
            <ArrowRight className="size-5" aria-hidden="true" />
          </Button>
        </div>
      )}
    </form>
  );
}

export default function BriefPage() {
  const { project } = useProject();
  if (!project) return null;
  return <BriefForm key={project.id} />;
}
