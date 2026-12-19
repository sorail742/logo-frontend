"use client";

import type { ReactNode } from "react";
import { useTranslations } from "next-intl";
import { Check, FileQuestion, Globe, Shirt, Sparkles, type LucideIcon } from "lucide-react";
import { Link, usePathname } from "@/i18n/navigation";
import { Skeleton } from "@/components/ui/skeleton";
import { EmptyState } from "@/components/common/empty-state";
import { useProject } from "@/hooks/use-project";
import { cn } from "@/lib/utils";

const STEPS = [
  { id: "overview", path: "", done: null },
  { id: "brief", path: "/brief", done: "brief" },
  { id: "names", path: "/noms", done: "name" },
  { id: "logos", path: "/logos", done: "logo" },
  { id: "signatures", path: "/signatures", done: "signatures" },
  { id: "kit", path: "/kit", done: "kit" },
  { id: "studio", path: "/studio", done: null },
  { id: "textile", path: "/textile", done: null },
  { id: "site", path: "/site", done: "site" },
] as const;

/** Outils libres, après le parcours de marque : icône plutôt que numéro. */
const STEP_ICONS: Partial<Record<(typeof STEPS)[number]["id"], LucideIcon>> = {
  studio: Sparkles,
  textile: Shirt,
  site: Globe,
};

export function ProjectFrame({ children }: Readonly<{ children: ReactNode }>) {
  const t = useTranslations();
  const pathname = usePathname();
  const { project, pid, isLoading, error } = useProject();

  if (error) return <EmptyState icon={FileQuestion} title={t("app.errors.projectNotFound")} />;
  const base = `/app/projets/${pid}`;
  const title = project?.chosenName?.value ?? project?.title ?? "";

  return (
    <div>
      <div className="no-print mb-5">
        {isLoading || !project ? (
          <Skeleton className="h-12 w-72" />
        ) : (
          <div className="flex flex-wrap items-center gap-3">
            <span
              className="flex size-12 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-primary to-emerald-700 text-xl font-bold text-primary-foreground shadow-md shadow-primary/20"
              aria-hidden="true"
            >
              {title.trim().charAt(0).toUpperCase() || "M"}
            </span>
            <div className="min-w-0">
              <h1 className="truncate text-2xl font-semibold tracking-tight">{title}</h1>
              <p className="mt-0.5 flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
                <span>{t(`common.entityTypes.${project.entityType}`)}</span>
                <span aria-hidden="true">·</span>
                <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-100 px-2 py-0.5 text-xs font-medium text-amber-900 dark:bg-amber-950 dark:text-amber-200">
                  <span className="size-1.5 rounded-full bg-amber-500" aria-hidden="true" />
                  {t(`common.projectStatus.${project.status}`)}
                </span>
              </p>
            </div>
          </div>
        )}
      </div>

      <nav className="no-print mb-6" aria-label="Étapes du projet">
        <ol className="flex gap-1 overflow-x-auto rounded-2xl border bg-card p-1.5 shadow-xs [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          {STEPS.map((step, index) => {
            const href = `${base}${step.path}`;
            const active = step.path ? pathname.startsWith(href) : pathname === base;
            const done = Boolean(step.done && project?.progress[step.done]);
            const Icon = STEP_ICONS[step.id];
            return (
              <li key={step.id} className="flex items-center">
                {index === 6 && <span className="mx-1 h-6 w-px shrink-0 bg-border" aria-hidden="true" />}
                <Link
                  href={href}
                  aria-current={active ? "step" : undefined}
                  className={cn(
                    "flex min-h-11 items-center gap-2 rounded-xl px-3 py-2 text-sm whitespace-nowrap transition focus-visible:ring-2 focus-visible:ring-primary focus-visible:outline-none motion-reduce:transition-none",
                    active
                      ? "bg-primary font-semibold text-primary-foreground shadow-sm"
                      : "text-muted-foreground hover:bg-muted hover:text-foreground",
                  )}
                >
                  <span
                    className={cn(
                      "flex size-5 shrink-0 items-center justify-center rounded-full text-[11px] font-semibold",
                      done
                        ? active
                          ? "bg-white/25 text-white"
                          : "bg-primary text-primary-foreground"
                        : active
                          ? "bg-white/25 text-white"
                          : "bg-muted text-muted-foreground",
                    )}
                    aria-hidden="true"
                  >
                    {done ? <Check className="size-3" /> : Icon ? <Icon className="size-3" /> : index}
                  </span>
                  {t(`app.steps.${step.id}`)}
                </Link>
              </li>
            );
          })}
        </ol>
      </nav>
      {children}
    </div>
  );
}
