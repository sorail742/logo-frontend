"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useFormatter, useNow, useTranslations } from "next-intl";
import { ArrowRight, CalendarDays, Check, Globe, LayoutTemplate, Mail, Package, Plus, Shapes, Sparkles, Type } from "lucide-react";
import { ButtonLink } from "@/components/common/button-link";
import { NativeSelect } from "@/components/common/native-select";
import { LogoPreview } from "@/components/brand/logo-preview";
import { CommentsPanel } from "@/components/projects/comments-panel";
import { useApiErrorToast } from "@/hooks/use-api-error";
import { useProject } from "@/hooks/use-project";
import { Link } from "@/i18n/navigation";
import { api } from "@/lib/api";
import { qk } from "@/lib/query-keys";
import { mix } from "@/lib/render/color";
import { cssFontFamily, getFont } from "@/lib/render/fonts";
import { pairedBody } from "@/lib/studio/brand";
import { PROJECT_STATUSES, type ProjectStatus } from "@/lib/types";
import { cn } from "@/lib/utils";

const bigButton = "h-14 rounded-full px-8 text-base font-bold";
const card = "rounded-[2rem] border bg-card p-6 shadow-sm sm:p-8";

export default function ProjectOverviewPage() {
  const t = useTranslations();
  const format = useFormatter();
  // Heure de référence des durées relatives (« il y a 3 minutes »), rafraîchie chaque minute.
  const now = useNow({ updateInterval: 60_000 });
  const { project, pid, can } = useProject();
  const queryClient = useQueryClient();
  const onError = useApiErrorToast();
  const { data: activity } = useQuery({ queryKey: qk.activity(pid), queryFn: () => api.projects.activity(pid) });
  const { data: designs } = useQuery({ queryKey: qk.studio(pid), queryFn: () => api.studio.list(pid) });
  const update = useMutation({
    mutationFn: (status: ProjectStatus) => api.projects.update(pid, { status }),
    onSuccess: (data) => queryClient.setQueryData(qk.project(pid), data),
    onError,
  });

  if (!project) return null;
  const steps = [
    { key: "brief", href: "brief" },
    { key: "name", href: "noms" },
    { key: "logo", href: "logos" },
    { key: "signatures", href: "signatures" },
    { key: "kit", href: "kit" },
  ] as const;
  const next = steps.find((step) => !project.progress[step.key]);
  const done = steps.filter((step) => project.progress[step.key]).length;
  const pct = Math.round((done / steps.length) * 100);
  const stepLabel: Record<(typeof steps)[number]["key"], string> = {
    brief: t("app.steps.brief"),
    name: t("app.steps.names"),
    logo: t("app.steps.logos"),
    signatures: t("app.steps.signatures"),
    kit: t("app.steps.kit"),
  };
  const spec = project.previewSpec ?? null;
  const name = project.chosenName?.value ?? project.title;
  const heading = spec ? getFont(spec.fontId) : null;
  const body = spec ? getFont(pairedBody({ fontId: spec.fontId, fontWeight: spec.fontWeight }).fontId) : null;
  const palette = spec ? [spec.colors.primary, spec.colors.secondary, spec.colors.text, spec.colors.background] : [];
  const canEdit = can("content.edit");
  const created = format.dateTime(new Date(project.createdAt), { day: "numeric", month: "long", year: "numeric" });

  return (
    <div className="grid gap-5 xl:grid-cols-[1fr_340px]">
      <div className="grid min-w-0 content-start gap-5">
        {/* Fiche de marque : le logo domine, fond crème propre, vert en accent. */}
        <section className="marka-rise overflow-hidden rounded-[2rem] border bg-card shadow-sm">
          <div className="grid lg:grid-cols-[1.15fr_1fr]">
            <div
              className="flex min-h-72 items-center justify-center bg-amber-50/70 p-8 sm:min-h-96"
              style={{ background: spec ? `radial-gradient(circle at 30% 20%, #ffffff, ${mix(spec.colors.primary, "#ffffff", 0.9)})` : undefined }}
            >
              {spec ? (
                <LogoPreview spec={spec} className="aspect-[2/1] w-full max-w-md bg-transparent" />
              ) : (
                <span className="grid justify-items-center gap-4 text-center">
                  <span className="flex size-32 items-center justify-center rounded-[2.25rem] bg-emerald-700 text-6xl font-black text-primary-foreground shadow-xl shadow-emerald-700/25" aria-hidden="true">
                    {name.trim().charAt(0).toUpperCase() || "M"}
                  </span>
                  <span className="text-base font-medium text-muted-foreground">{t("app.overview.logoSoon")}</span>
                </span>
              )}
            </div>
            <div className="grid content-start gap-6 p-6 sm:p-8">
              <div>
                <p className="inline-flex rounded-full bg-emerald-700/10 px-4 py-1.5 text-sm font-bold text-emerald-800">{t("app.overview.brand")}</p>
                <h1 className="mt-3 text-4xl font-black tracking-tight text-balance sm:text-5xl">{name}</h1>
                <p className="mt-2 text-lg text-muted-foreground">{project.chosenName ? project.chosenName.meaning : t("app.overview.noName")}</p>
                <p className="mt-4 inline-flex items-center gap-2 text-sm font-medium text-muted-foreground">
                  <CalendarDays className="size-4" aria-hidden="true" />
                  {t("app.overview.created", { date: created })}
                </p>
              </div>
              {palette.length > 0 && (
                <div>
                  <p className="mb-2.5 text-sm font-bold">{t("app.overview.palette")}</p>
                  <div className="flex gap-2.5">
                    {palette.map((color, i) => (
                      <span key={i} className="grid flex-1 gap-1.5">
                        <span className="h-14 rounded-2xl border border-black/5 shadow-xs" style={{ background: color }} />
                        <span className="font-mono text-xs font-medium text-muted-foreground uppercase">{color.slice(1)}</span>
                      </span>
                    ))}
                  </div>
                </div>
              )}
              {heading && body && (
                <div className="grid grid-cols-2 gap-3">
                  <div className="rounded-2xl bg-muted/60 p-4">
                    <p className="text-sm font-medium text-muted-foreground">{t("app.overview.headingFont")}</p>
                    <p className="truncate text-2xl" style={{ fontFamily: cssFontFamily(heading.id), fontWeight: 700 }}>
                      {heading.name}
                    </p>
                  </div>
                  <div className="rounded-2xl bg-muted/60 p-4">
                    <p className="text-sm font-medium text-muted-foreground">{t("app.overview.bodyFont")}</p>
                    <p className="truncate text-2xl" style={{ fontFamily: cssFontFamily(body.id) }}>
                      {body.name}
                    </p>
                  </div>
                </div>
              )}
              <div className="flex flex-wrap gap-3">
                <ButtonLink href={`/app/projets/${pid}/studio`} className={bigButton}>
                  <Sparkles className="size-5" />
                  {t("app.overview.openStudio")}
                </ButtonLink>
                <ButtonLink href={`/app/projets/${pid}/kit`} variant="outline" className={bigButton}>
                  <Package className="size-5" />
                  {t("app.overview.kitLink")}
                </ButtonLink>
              </div>
            </div>
          </div>
        </section>

        {/* Création rapide : grandes tuiles blanches, une seule touche ambre. */}
        <section aria-label={t("app.overview.quickTitle")}>
          <h2 className="mb-4 text-3xl font-black tracking-tight">{t("app.overview.quickTitle")}</h2>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-5">
            {[
              { href: "noms", label: t("app.overview.quickNames"), Icon: Type, cls: "bg-emerald-700" },
              { href: "logos", label: t("app.overview.quickLogos"), Icon: Shapes, cls: "bg-emerald-700" },
              { href: "signatures", label: t("app.overview.quickSignatures"), Icon: Mail, cls: "bg-emerald-700" },
              { href: "studio", label: t("app.overview.quickStudio"), Icon: LayoutTemplate, cls: "bg-amber-500" },
              { href: "site", label: t("app.overview.quickSite"), Icon: Globe, cls: "bg-emerald-700" },
            ].map(({ href, label, Icon, cls }, i) => (
              <Link
                key={href}
                href={`/app/projets/${pid}/${href}`}
                style={{ animationDelay: `${i * 60}ms` }}
                className="marka-rise marka-living-shadow group grid content-between gap-6 rounded-[1.75rem] border bg-card p-5 focus-visible:ring-2 focus-visible:ring-primary focus-visible:outline-none"
              >
                <span className={cn("flex size-14 items-center justify-center rounded-2xl text-white shadow-sm", cls)}>
                  <Icon className="size-7" aria-hidden="true" />
                </span>
                <span className="flex items-end justify-between gap-2">
                  <span className="text-base leading-snug font-bold">{label}</span>
                  <ArrowRight className="size-5 shrink-0 text-emerald-700 transition-transform group-hover:translate-x-1 motion-reduce:transition-none" aria-hidden="true" />
                </span>
              </Link>
            ))}
          </div>
        </section>

        {/* Avancement : grand pourcentage, étapes en grandes cartes. */}
        <section className={card} aria-label={t("app.overview.title")}>
          <div className="flex flex-wrap items-end justify-between gap-3">
            <h2 className="text-3xl font-black tracking-tight">{t("app.overview.title")}</h2>
            <p className="text-base font-bold text-emerald-800">
              {pct} % · {t("app.overview.stepsDone", { done, total: steps.length })}
            </p>
          </div>
          <div className="mt-5 h-4 overflow-hidden rounded-full bg-muted" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label={t("app.overview.progressPct", { pct })}>
            <div className="h-full rounded-full bg-emerald-600 transition-[width] duration-500 motion-reduce:transition-none" style={{ width: `${pct}%` }} />
          </div>
          <ol className="mt-5 grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
            {steps.map((step, i) => {
              const ok = project.progress[step.key];
              const current = next?.key === step.key;
              return (
                <li key={step.key}>
                  <Link
                    href={`/app/projets/${pid}/${step.href}`}
                    style={{ animationDelay: `${i * 60}ms` }}
                    className={cn(
                      "marka-rise flex min-h-20 items-center gap-3 rounded-2xl border bg-card p-4 transition hover:border-primary/40 hover:shadow-md focus-visible:ring-2 focus-visible:ring-primary focus-visible:outline-none motion-reduce:transition-none",
                      ok && "border-emerald-600/30 bg-emerald-50/60",
                      current && "border-primary ring-2 ring-primary/20",
                    )}
                  >
                    <span className={cn("flex size-11 shrink-0 items-center justify-center rounded-full text-base font-black", ok ? "bg-emerald-700 text-white" : current ? "bg-amber-500 text-white" : "bg-muted text-muted-foreground")}>
                      {ok ? <Check className="size-5" /> : i + 1}
                    </span>
                    <span className="text-base leading-snug font-bold">{stepLabel[step.key]}</span>
                  </Link>
                </li>
              );
            })}
          </ol>
          {next && canEdit && (
            <ButtonLink href={`/app/projets/${pid}/${next.href}`} className={cn(bigButton, "mt-6")}>
              {t("app.overview.next")} : {stepLabel[next.key]}
              <ArrowRight className="size-5" />
            </ButtonLink>
          )}
        </section>

        {/* Créations du Studio : aperçus grands, compteur réel. */}
        <section className={card} aria-label={t("app.overview.studioTitle")}>
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <h2 className="text-3xl font-black tracking-tight">{t("app.overview.studioTitle")}</h2>
              <p className="mt-1 text-base font-medium text-muted-foreground">{t("app.overview.designsCount", { count: designs?.length ?? 0 })}</p>
            </div>
            <Link href={`/app/projets/${pid}/studio`} className="flex min-h-11 items-center text-base font-bold text-emerald-800 hover:underline">
              {t("app.overview.seeAll")}
            </Link>
          </div>
          <div className="mt-5 grid grid-cols-2 gap-4 sm:grid-cols-4">
            {(designs ?? []).slice(0, canEdit ? 3 : 4).map((design, i) => (
              <Link key={design.id} href={`/studio/${design.id}`} style={{ animationDelay: `${i * 60}ms` }} className="marka-rise group grid gap-2">
                <span className="marka-living-shadow flex aspect-square items-center justify-center overflow-hidden rounded-[1.5rem] border bg-muted/40 p-3 group-hover:border-primary">
                  {design.thumbnail ? (
                    // eslint-disable-next-line @next/next/no-img-element -- aperçu en data URL
                    <img src={design.thumbnail} alt="" className="max-h-full max-w-full rounded-lg shadow-sm" />
                  ) : (
                    <LayoutTemplate className="size-10 text-muted-foreground" aria-hidden="true" />
                  )}
                </span>
                <span className="truncate text-base font-bold">{design.name}</span>
              </Link>
            ))}
            {canEdit && (
              <Link href={`/app/projets/${pid}/studio`} className="group grid gap-2">
                <span className="flex aspect-square flex-col items-center justify-center gap-3 rounded-[1.5rem] border-2 border-dashed p-4 text-center text-base font-bold text-muted-foreground transition group-hover:border-primary group-hover:text-primary motion-reduce:transition-none">
                  <Plus className="size-8" aria-hidden="true" />
                  {t("app.overview.newDesign")}
                </span>
                {!designs?.length && <span className="text-sm text-muted-foreground">{t("app.overview.studioEmpty")}</span>}
              </Link>
            )}
          </div>
        </section>

        <CommentsPanel pid={pid} targetType="PROJECT" targetId={pid} />
      </div>

      <div className="grid content-start gap-5">
        <section className={card} aria-label={t("app.overview.status")}>
          <h2 className="text-2xl font-black tracking-tight">{t("app.overview.status")}</h2>
          <p className="mt-1.5 text-base text-muted-foreground">{t("app.overview.statusHint")}</p>
          <NativeSelect
            className="mt-5 [&>select]:h-14 [&>select]:rounded-full [&>select]:pr-11 [&>select]:pl-5 [&>select]:text-base [&>select]:font-bold"
            value={project.status}
            onChange={(e) => update.mutate(e.target.value as ProjectStatus)}
            disabled={!canEdit}
            aria-label={t("app.overview.status")}
          >
            {PROJECT_STATUSES.map((status) => (
              <option key={status} value={status}>
                {t(`common.projectStatus.${status}`)}
              </option>
            ))}
          </NativeSelect>
        </section>
        <section className={card} aria-label={t("app.overview.activity")}>
          <h2 className="text-2xl font-black tracking-tight">{t("app.overview.activity")}</h2>
          {activity?.length ? (
            <ol className="relative mt-5 grid gap-5 text-base before:absolute before:top-2 before:bottom-2 before:left-[7px] before:w-0.5 before:rounded-full before:bg-emerald-700/15">
              {activity.map((item, i) => (
                <li key={item.id} style={{ animationDelay: `${Math.min(i, 8) * 50}ms` }} className="marka-rise relative pl-8">
                  <span className="absolute top-1.5 left-0 size-4 rounded-full border-[3px] border-background bg-emerald-600" aria-hidden="true" />
                  <span className="font-bold">{item.actor}</span> {item.action}
                  <span className="block text-sm text-muted-foreground">{format.relativeTime(new Date(Math.min(Date.parse(item.createdAt), now.getTime())), now)}</span>
                </li>
              ))}
            </ol>
          ) : (
            <p className="mt-4 text-base text-muted-foreground">{t("app.overview.noActivity")}</p>
          )}
        </section>
      </div>
    </div>
  );
}
