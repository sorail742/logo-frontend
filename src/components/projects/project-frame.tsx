"use client";

import type { ReactNode } from "react";
import { useTranslations } from "next-intl";
import { FileQuestion } from "lucide-react";
import { Skeleton } from "@/components/ui/skeleton";
import { EmptyState } from "@/components/common/empty-state";
import { useProject } from "@/hooks/use-project";

export function ProjectFrame({ children }: Readonly<{ children: ReactNode }>) {
  const t = useTranslations();
  const { project, isLoading, error } = useProject();

  if (error) return <EmptyState icon={FileQuestion} title={t("app.errors.projectNotFound")} />;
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

      {children}
    </div>
  );
}
