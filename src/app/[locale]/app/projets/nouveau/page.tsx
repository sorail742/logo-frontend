"use client";

import type { CSSProperties } from "react";
import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useTranslations } from "next-intl";
import {
  AppWindow,
  ArrowRight,
  Building2,
  CalendarDays,
  Check,
  HandHeart,
  Layers,
  Loader2,
  Mail,
  PenTool,
  Route,
  Shapes,
  Sparkles,
  Type,
} from "lucide-react";
import { toast } from "sonner";
import { useRouter } from "@/i18n/navigation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useApiErrorToast } from "@/hooks/use-api-error";
import { useWorkspace } from "@/hooks/use-workspace";
import { api } from "@/lib/api";
import { ENTITY_TYPES, type EntityType } from "@/lib/types";
import { cn } from "@/lib/utils";

const TYPE_ICONS: Record<EntityType, typeof HandHeart> = {
  ASSOCIATION: HandHeart,
  APPLICATION: AppWindow,
  PLATFORM: Layers,
  COMPANY: Building2,
  EVENT: CalendarDays,
  OTHER: Shapes,
};

type Path = "full" | "hasName" | "hasLogo" | "emailOnly";
const PATHS: { id: Path; icon: typeof Route }[] = [
  { id: "full", icon: Route },
  { id: "hasName", icon: Type },
  { id: "hasLogo", icon: PenTool },
  { id: "emailOnly", icon: Mail },
];

const delay = (ms: number) => ({ "--d": `${ms}ms` }) as CSSProperties;

function StepHeading({ number, title, body }: { number: string; title: string; body?: string }) {
  return (
    <div className="flex items-start gap-4">
      <span className="flex size-11 shrink-0 items-center justify-center rounded-full bg-primary text-base font-black text-primary-foreground">
        {number}
      </span>
      <span>
        <span className="block text-xl font-black tracking-tight sm:text-2xl">{title}</span>
        {body ? <span className="mt-1 block text-base text-muted-foreground">{body}</span> : null}
      </span>
    </div>
  );
}

export default function NewProjectPage() {
  const t = useTranslations();
  const router = useRouter();
  const queryClient = useQueryClient();
  const onError = useApiErrorToast();
  const { workspace } = useWorkspace();
  const [entityType, setEntityType] = useState<EntityType>("ASSOCIATION");
  const [title, setTitle] = useState("");
  const [path, setPath] = useState<Path>("full");
  const [existingName, setExistingName] = useState("");

  const create = useMutation({
    mutationFn: () => {
      const clean = (value: string) => value.trim().replace(/\s+/g, " ");
      const cleanName = clean(existingName);
      return api.projects.create(workspace!.id, {
        title: clean(title) || cleanName || t(`common.entityTypes.${entityType}`),
        entityType,
        existingName: path === "hasName" && cleanName ? cleanName : undefined,
      });
    },
    onSuccess: (project) => {
      toast.success(t("app.newProject.created"));
      queryClient.invalidateQueries({ queryKey: ["workspaces", workspace?.id, "projects"] });
      const next: Record<Path, string> = {
        full: `/app/projets/${project.id}/brief`,
        hasName: `/app/projets/${project.id}/logos`,
        hasLogo: `/app/projets/${project.id}/logos?import=1`,
        emailOnly: `/app/projets/${project.id}/signatures?onglet=email`,
      };
      router.push(next[path]);
    },
    onError,
  });

  const canSubmit = Boolean(workspace) && (path !== "hasName" || existingName.trim().length >= 2);
  const displayName =
    (path === "hasName" && existingName.trim()) || title.trim() || t("app.newProject.previewEmpty");
  const initials = displayName
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((word) => word[0]?.toUpperCase())
    .join("");
  const TypeIcon = TYPE_ICONS[entityType];
  const doneCount = 2 + (path !== "hasName" || existingName.trim().length >= 2 ? 1 : 0);

  return (
    <div className="mx-auto w-full max-w-6xl">
      <header className="marka-new-in" style={delay(0)}>
        <span className="inline-flex items-center gap-2 rounded-full bg-primary/10 px-4 py-2 text-sm font-bold text-primary">
          <Sparkles className="size-4" aria-hidden="true" />
          {t("app.newProject.kicker")}
        </span>
        <h1 className="mt-4 text-4xl font-black tracking-tight sm:text-5xl">{t("app.newProject.title")}</h1>
        <p className="mt-3 max-w-2xl text-lg text-muted-foreground">{t("app.newProject.description")}</p>
      </header>

      <div className="mt-8 grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_360px]">
        <form
          className="grid gap-6"
          onSubmit={(event) => {
            event.preventDefault();
            if (canSubmit) create.mutate();
          }}
        >
          <fieldset className="marka-new-in rounded-[2rem] border bg-card p-5 shadow-sm sm:p-7" style={delay(70)}>
            <legend className="sr-only">{t("app.brief.entityType")}</legend>
            <StepHeading number="01" title={t("app.newProject.stepType")} />
            <div className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-3">
              {ENTITY_TYPES.map((type, index) => {
                const Icon = TYPE_ICONS[type];
                const selected = entityType === type;
                return (
                  <label
                    key={type}
                    style={delay(index * 60)}
                    className={cn(
                      "marka-new-card relative flex min-h-32 cursor-pointer flex-col items-center justify-center gap-3 rounded-3xl border-2 p-4 text-center text-base font-bold has-[:focus-visible]:ring-3 has-[:focus-visible]:ring-ring/50",
                      selected
                        ? "border-primary bg-primary/5 text-primary shadow-[0_18px_36px_-20px_var(--primary)]"
                        : "border-border bg-background hover:border-primary/40",
                    )}
                  >
                    <input
                      type="radio"
                      name="entityType"
                      value={type}
                      checked={selected}
                      onChange={() => setEntityType(type)}
                      className="sr-only"
                    />
                    {selected ? (
                      <span key="check" className="marka-new-check absolute top-3 right-3 flex size-7 items-center justify-center rounded-full bg-primary text-primary-foreground">
                        <Check className="size-4" aria-hidden="true" />
                      </span>
                    ) : null}
                    <span className={cn("flex size-14 items-center justify-center rounded-2xl", selected ? "bg-primary text-primary-foreground" : "bg-primary/10 text-primary")}>
                      <Icon className="size-7" aria-hidden="true" />
                    </span>
                    {t(`common.entityTypes.${type}`)}
                  </label>
                );
              })}
            </div>
          </fieldset>

          <section className="marka-new-in rounded-[2rem] border bg-card p-5 shadow-sm sm:p-7" style={delay(140)}>
            <StepHeading number="02" title={t("app.newProject.stepTitle")} body={t("app.newProject.stepTitleBody")} />
            <label htmlFor="title" className="mt-6 block text-base font-bold">
              {t("app.newProject.workingTitle")}
            </label>
            <Input
              id="title"
              value={title}
              maxLength={120}
              onChange={(e) => setTitle(e.target.value)}
              placeholder={t("app.newProject.workingTitlePlaceholder")}
              className="mt-2 h-14 rounded-2xl px-5 text-lg md:text-lg"
            />
            <p className="mt-2 text-sm text-muted-foreground" aria-live="polite">
              {t("app.newProject.titleCount", { count: title.length })}
            </p>
          </section>

          <fieldset className="marka-new-in rounded-[2rem] border bg-card p-5 shadow-sm sm:p-7" style={delay(210)}>
            <legend className="sr-only">{t("app.newProject.start")}</legend>
            <StepHeading number="03" title={t("app.newProject.stepPath")} />
            <div className="mt-6 grid gap-3 sm:grid-cols-2">
              {PATHS.map(({ id, icon: Icon }, index) => {
                const selected = path === id;
                return (
                  <label
                    key={id}
                    style={delay(index * 60)}
                    className={cn(
                      "marka-new-card relative flex min-h-36 cursor-pointer gap-4 rounded-3xl border-2 p-5 has-[:focus-visible]:ring-3 has-[:focus-visible]:ring-ring/50",
                      selected
                        ? "border-primary bg-primary/5 shadow-[0_18px_36px_-20px_var(--primary)]"
                        : "border-border bg-background hover:border-primary/40",
                    )}
                  >
                    <input type="radio" name="path" value={id} checked={selected} onChange={() => setPath(id)} className="sr-only" />
                    {selected ? (
                      <span key="check" className="marka-new-check absolute top-3 right-3 flex size-7 items-center justify-center rounded-full bg-primary text-primary-foreground">
                        <Check className="size-4" aria-hidden="true" />
                      </span>
                    ) : null}
                    <span className={cn("flex size-14 shrink-0 items-center justify-center rounded-2xl", selected ? "bg-primary text-primary-foreground" : "bg-primary/10 text-primary")}>
                      <Icon className="size-7" aria-hidden="true" />
                    </span>
                    <span>
                      <span className="block pr-8 text-lg font-black">{t(`app.newProject.paths.${id}`)}</span>
                      <span className="mt-1 block text-base text-muted-foreground">{t(`app.newProject.paths.${id}Body`)}</span>
                    </span>
                  </label>
                );
              })}
            </div>
            {path === "hasName" ? (
              <div className="marka-new-in mt-5">
                <label htmlFor="existingName" className="block text-base font-bold">
                  {t("app.newProject.existingName")}
                </label>
                <Input
                  id="existingName"
                  value={existingName}
                  maxLength={40}
                  onChange={(e) => setExistingName(e.target.value)}
                  autoFocus
                  aria-describedby="existingNameHint"
                  className="mt-2 h-14 rounded-2xl px-5 text-lg md:text-lg"
                />
                <p id="existingNameHint" className="mt-2 text-sm text-muted-foreground">
                  {t("app.newProject.nameHint")}
                </p>
              </div>
            ) : null}
          </fieldset>

          <Button
            type="submit"
            disabled={!canSubmit || create.isPending}
            className="marka-new-cta h-14 w-full rounded-full text-lg font-black"
          >
            {create.isPending ? <Loader2 className="size-5 animate-spin" aria-hidden="true" /> : null}
            {t("app.newProject.create")}
            <ArrowRight className="size-5" aria-hidden="true" />
          </Button>
        </form>

        <aside
          className="marka-new-in marka-living-shadow rounded-[2rem] border bg-card p-6 lg:sticky lg:top-6"
          style={delay(160)}
          aria-label={t("app.newProject.preview")}
        >
          <p className="text-sm font-black tracking-wide text-primary uppercase">{t("app.newProject.preview")}</p>
          <div className="mt-6 flex flex-col items-center text-center">
            <span key={initials} className="marka-new-monogram flex size-28 items-center justify-center rounded-[2rem] bg-primary text-4xl font-black text-primary-foreground shadow-[0_24px_44px_-20px_var(--primary)]">
              {initials || <TypeIcon className="size-12" aria-hidden="true" />}
            </span>
            <p className="mt-5 line-clamp-2 min-h-16 text-2xl font-black tracking-tight">{displayName}</p>
            <span className="mt-2 inline-flex items-center gap-2 rounded-full bg-primary/10 px-4 py-2 text-sm font-bold text-primary">
              <TypeIcon className="size-4" aria-hidden="true" />
              {t(`common.entityTypes.${entityType}`)}
            </span>
            <span className="mt-5 flex items-center gap-2" aria-hidden="true">
              <span className="size-5 rounded-full bg-primary" />
              <span className="size-5 rounded-full bg-[var(--brand-accent)]" />
              <span className="size-5 rounded-full border bg-background" />
            </span>
          </div>
          <div className="mt-7 border-t pt-5">
            <p className="text-sm font-bold text-muted-foreground">{t("app.newProject.nextStep")}</p>
            <p key={path} className="marka-new-in mt-1 text-lg font-black">
              {t(`app.newProject.nextSteps.${path}`)}
            </p>
            <div
              className="mt-5 h-3 overflow-hidden rounded-full bg-primary/10"
              role="progressbar"
              aria-valuemin={0}
              aria-valuemax={3}
              aria-valuenow={doneCount}
              aria-label={t("app.newProject.ready")}
            >
              <div className="marka-new-bar h-full rounded-full bg-primary" style={{ width: `${(doneCount / 3) * 100}%` }} />
            </div>
            <p className="mt-3 flex items-center gap-2 text-base font-bold text-primary">
              <Check className="size-5" aria-hidden="true" />
              {t("app.newProject.ready")}
            </p>
          </div>
        </aside>
      </div>
    </div>
  );
}
