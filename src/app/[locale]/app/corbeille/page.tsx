"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useFormatter, useNow, useTranslations } from "next-intl";
import { ArchiveRestore, FolderKanban, Hourglass, Loader2, Lock, RefreshCw, ShieldCheck, Sparkles, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { ButtonLink } from "@/components/common/button-link";
import { Button } from "@/components/ui/button";
import { useApiErrorToast } from "@/hooks/use-api-error";
import { useWorkspace } from "@/hooks/use-workspace";
import { api } from "@/lib/api";
import { qk } from "@/lib/query-keys";
import { cn } from "@/lib/utils";

/** Fenêtre de récupération réelle côté serveur : 30 jours après la suppression. */
const RETENTION_DAYS = 30;
const DAY_MS = 86_400_000;

/** Médaillons qui tournent sans se répéter d'une carte à la suivante. */
const MEDALLIONS = [
  "from-emerald-600 to-teal-700",
  "from-amber-500 to-orange-600",
  "from-teal-600 to-emerald-800",
  "from-orange-500 to-amber-600",
] as const;

function daysLeft(deletedAt: string, now: Date): number {
  const deleted = Date.parse(deletedAt);
  if (Number.isNaN(deleted)) return RETENTION_DAYS;
  return Math.min(RETENTION_DAYS, Math.max(0, Math.ceil((deleted + RETENTION_DAYS * DAY_MS - now.getTime()) / DAY_MS)));
}

export default function TrashPage() {
  const t = useTranslations("app.trash");
  const format = useFormatter();
  const now = useNow({ updateInterval: 60_000 });
  const { workspace, can } = useWorkspace();
  const queryClient = useQueryClient();
  const onError = useApiErrorToast();
  const filters = { trash: true };
  const allowed = can("trash.view");
  const query = useQuery({
    queryKey: qk.projects(workspace?.id ?? "none", filters),
    queryFn: () => api.projects.list(workspace!.id, filters),
    enabled: Boolean(workspace) && allowed,
  });
  // Le plus urgent d'abord : celui qui disparaît le plus tôt ouvre la liste.
  const projects = [...(query.data ?? [])].sort(
    (a, b) => Date.parse(a.deletedAt ?? "") - Date.parse(b.deletedAt ?? ""),
  );
  const restore = useMutation({
    mutationFn: api.projects.restore,
    onSuccess: () => {
      toast.success(t("restored"));
      queryClient.invalidateQueries({ queryKey: ["workspaces", workspace?.id, "projects"] });
    },
    onError,
  });

  return (
    <div className="mx-auto w-full max-w-4xl">
      <header className="marka-living-shadow relative overflow-hidden rounded-[2rem] bg-gradient-to-br from-emerald-950 via-emerald-800 to-amber-600 px-6 py-8 text-white sm:px-10 sm:py-10">
        <div className="marka-aurora pointer-events-none absolute -right-16 -top-24 size-72 rounded-full bg-amber-400/30 blur-3xl" aria-hidden="true" />
        <div className="marka-aurora pointer-events-none absolute -bottom-28 left-1/4 size-64 rounded-full bg-emerald-300/25 blur-3xl" aria-hidden="true" />
        <div className="relative flex flex-col gap-6 sm:flex-row sm:items-end sm:justify-between">
          <div className="min-w-0">
            <p className="inline-flex items-center gap-2 rounded-full bg-white/15 px-4 py-1.5 text-sm font-bold backdrop-blur">
              <ShieldCheck className="size-4" aria-hidden="true" />
              {t("kicker")}
            </p>
            <h1 className="mt-4 text-4xl font-black tracking-tight text-balance sm:text-5xl">{t("title")}</h1>
            <p className="mt-3 max-w-xl text-lg leading-relaxed text-white/85">{t("description")}</p>
            <p role="status" className="mt-5 inline-flex items-center gap-2 rounded-full bg-amber-400 px-4 py-2 text-base font-black text-emerald-950">
              <Hourglass className="size-5" aria-hidden="true" />
              {t("count", { count: projects.length })}
            </p>
          </div>
          <span
            className="marka-float flex size-24 shrink-0 items-center justify-center rounded-[2rem] bg-white/15 shadow-xl shadow-emerald-950/30 backdrop-blur sm:size-28"
            aria-hidden="true"
          >
            <Trash2 className="size-12 sm:size-14" />
          </span>
        </div>
      </header>

      {workspace && !allowed ? (
        <section className="relative mt-6 overflow-hidden rounded-[2rem] border border-emerald-900/10 bg-gradient-to-br from-emerald-50 via-white to-amber-50 px-6 py-12 text-center dark:from-emerald-950/40 dark:via-card dark:to-amber-950/30 sm:px-10">
          <span className="relative mx-auto flex size-20 items-center justify-center rounded-[1.75rem] bg-gradient-to-br from-emerald-700 to-teal-800 text-white shadow-xl shadow-emerald-900/25">
            <Lock className="size-10" aria-hidden="true" />
          </span>
          <p className="relative mt-6 text-3xl font-black text-balance">{t("ownerOnly")}</p>
          <p className="relative mx-auto mt-3 max-w-lg text-lg leading-relaxed text-muted-foreground">{t("ownerOnlyBody")}</p>
          <ButtonLink href="/app" className="marka-format relative mt-7 h-14 rounded-full px-8 text-base font-black shadow-lg shadow-emerald-900/20">
            <FolderKanban className="size-5" aria-hidden="true" />
            {t("backToProjects")}
          </ButtonLink>
        </section>
      ) : query.isPending ? (
        <div className="mt-6 space-y-4" aria-busy="true">
          <p role="status" className="text-base font-bold text-muted-foreground">
            {t("loading")}
          </p>
          {[0, 1, 2].map((index) => (
            <div key={index} className="flex animate-pulse gap-4 rounded-[1.75rem] border bg-card p-6 motion-reduce:animate-none" aria-hidden="true">
              <div className="size-16 shrink-0 rounded-3xl bg-emerald-600/15" />
              <div className="min-w-0 flex-1 space-y-3 py-1">
                <div className="h-5 w-2/5 rounded-full bg-emerald-600/15" />
                <div className="h-4 w-3/5 rounded-full bg-amber-500/20" />
                <div className="h-3 w-full rounded-full bg-emerald-600/10" />
              </div>
            </div>
          ))}
        </div>
      ) : query.isError ? (
        <section className="mt-6 rounded-[2rem] border border-amber-500/40 bg-amber-500/10 px-6 py-10 text-center sm:px-10">
          <span className="mx-auto flex size-16 items-center justify-center rounded-3xl bg-gradient-to-br from-amber-500 to-orange-600 text-white shadow-lg shadow-amber-600/30">
            <Trash2 className="size-8" aria-hidden="true" />
          </span>
          <p className="mt-5 text-2xl font-black text-balance">{t("errorTitle")}</p>
          <p className="mx-auto mt-2 max-w-md text-base leading-relaxed text-muted-foreground">{t("errorBody")}</p>
          <Button
            type="button"
            onClick={() => query.refetch()}
            disabled={query.isFetching}
            className="marka-format mt-6 h-14 rounded-full px-8 text-base font-black"
          >
            <RefreshCw className={cn("size-5", query.isFetching && "animate-spin motion-reduce:animate-none")} aria-hidden="true" />
            {t("retry")}
          </Button>
        </section>
      ) : projects.length === 0 ? (
        <section className="relative mt-6 overflow-hidden rounded-[2rem] border border-emerald-900/10 bg-gradient-to-br from-amber-50 via-white to-emerald-50 px-6 py-12 text-center dark:from-amber-950/30 dark:via-card dark:to-emerald-950/40 sm:px-10">
          <div className="pointer-events-none absolute -left-10 -top-16 size-48 rounded-full bg-amber-400/25 blur-3xl" aria-hidden="true" />
          <div className="pointer-events-none absolute -bottom-16 -right-10 size-48 rounded-full bg-emerald-400/20 blur-3xl" aria-hidden="true" />
          <span className="marka-float relative mx-auto flex size-20 items-center justify-center rounded-[1.75rem] bg-gradient-to-br from-amber-500 to-emerald-600 text-white shadow-xl shadow-emerald-900/25">
            <Sparkles className="size-10" aria-hidden="true" />
          </span>
          <p className="relative mt-6 text-3xl font-black text-balance">{t("empty")}</p>
          <p className="relative mx-auto mt-3 max-w-lg text-lg leading-relaxed text-muted-foreground">{t("emptyBody")}</p>
          <ButtonLink href="/app" className="marka-format relative mt-7 h-14 rounded-full px-8 text-base font-black shadow-lg shadow-emerald-900/20">
            <FolderKanban className="size-5" aria-hidden="true" />
            {t("backToProjects")}
          </ButtonLink>
        </section>
      ) : (
        <ul className="mt-6 space-y-4">
          {projects.map((project, index) => {
            const name = project.chosenName?.value ?? project.title;
            const left = project.deletedAt ? daysLeft(project.deletedAt, now) : RETENTION_DAYS;
            const urgent = left <= 3;
            const soon = left <= 7;
            const stepsDone = Object.values(project.progress).filter(Boolean).length;
            const restoring = restore.isPending && restore.variables === project.id;
            return (
              <li
                key={project.id}
                className={cn(
                  "marka-rise marka-living-shadow rounded-[1.75rem] border bg-card p-5 sm:p-6",
                  urgent && "border-orange-500/60 ring-1 ring-orange-500/30",
                  !urgent && soon && "border-amber-500/50 ring-1 ring-amber-500/25",
                )}
                style={{ animationDelay: `${Math.min(index, 8) * 60}ms` }}
              >
                <div className="flex flex-col gap-5 sm:flex-row sm:items-center">
                  <span
                    className={cn(
                      "flex size-16 shrink-0 items-center justify-center rounded-3xl bg-gradient-to-br text-2xl font-black text-white shadow-lg shadow-emerald-900/20 sm:size-20 sm:text-3xl",
                      MEDALLIONS[index % MEDALLIONS.length],
                    )}
                    aria-hidden="true"
                  >
                    {name.trim().charAt(0).toUpperCase() || "M"}
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-xl font-black leading-snug sm:text-2xl">{name}</p>
                    <p className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-base font-bold text-muted-foreground">
                      {project.deletedAt && (
                        <time dateTime={project.deletedAt}>
                          {t("deletedOn", { date: format.dateTime(new Date(project.deletedAt), { dateStyle: "medium" }) })}
                        </time>
                      )}
                      {stepsDone > 0 && <span>{t("stepsDone", { count: stepsDone })}</span>}
                    </p>
                    <p
                      className={cn(
                        "mt-3 inline-flex items-center gap-2 rounded-full px-3.5 py-1.5 text-sm font-black",
                        urgent
                          ? "bg-orange-500/15 text-orange-800 dark:text-orange-300"
                          : soon
                            ? "bg-amber-500/15 text-amber-800 dark:text-amber-300"
                            : "bg-emerald-600/10 text-emerald-800 dark:text-emerald-300",
                      )}
                    >
                      <Hourglass className="size-4" aria-hidden="true" />
                      {t("daysLeft", { count: left })}
                    </p>
                  </div>
                  {can("project.delete") && (
                    <Button
                      type="button"
                      onClick={() => restore.mutate(project.id)}
                      disabled={restoring}
                      className="marka-format h-14 shrink-0 rounded-full px-7 text-base font-black shadow-lg shadow-emerald-900/20"
                    >
                      {restoring ? (
                        <Loader2 className="size-5 animate-spin motion-reduce:animate-none" aria-hidden="true" />
                      ) : (
                        <ArchiveRestore className="size-5" aria-hidden="true" />
                      )}
                      {t("restore")}
                    </Button>
                  )}
                </div>
                <div
                  className="mt-5 h-3 overflow-hidden rounded-full bg-emerald-950/10 dark:bg-white/10"
                  role="progressbar"
                  aria-valuemin={0}
                  aria-valuemax={RETENTION_DAYS}
                  aria-valuenow={left}
                  aria-label={t("daysLeft", { count: left })}
                >
                  <div
                    className={cn(
                      "marka-countdown h-full rounded-full",
                      urgent
                        ? "bg-gradient-to-r from-orange-600 to-amber-500"
                        : "bg-gradient-to-r from-emerald-700 via-emerald-500 to-amber-500",
                    )}
                    style={{ width: `${Math.max(4, (left / RETENTION_DAYS) * 100)}%` }}
                  />
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
