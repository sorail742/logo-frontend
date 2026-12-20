"use client";

import { useDeferredValue, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslations } from "next-intl";
import { FolderPlus, Globe, LayoutTemplate, Mail, Plus, Presentation, Search, Shapes, Smartphone, Sparkles, Type, Wallet, type LucideIcon } from "lucide-react";
import { toast } from "sonner";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { ButtonLink } from "@/components/common/button-link";
import { EmptyState } from "@/components/common/empty-state";
import { NativeSelect } from "@/components/common/native-select";
import { PageHeader } from "@/components/common/page-header";
import { ProjectCard } from "@/components/projects/project-card";
import { useApiErrorToast } from "@/hooks/use-api-error";
import { useWorkspace } from "@/hooks/use-workspace";
import { Link } from "@/i18n/navigation";
import { cn } from "@/lib/utils";
import { useSessionStore } from "@/stores/session";
import { api } from "@/lib/api";
import { qk } from "@/lib/query-keys";
import { ENTITY_TYPES, PROJECT_STATUSES, type EntityType, type ProjectStatus } from "@/lib/types";

export default function DashboardPage() {
  const t = useTranslations();
  const { workspace, can } = useWorkspace();
  const queryClient = useQueryClient();
  const onError = useApiErrorToast();
  const [q, setQ] = useState("");
  const [entityType, setEntityType] = useState<EntityType | "">("");
  const [status, setStatus] = useState<ProjectStatus | "">("");
  // Titre stocké normalisé côté serveur : la recherche l'est aussi,
  // sinon un copier-coller avec blancs multiples ne trouve rien.
  const deferredQ = useDeferredValue(q).trim().replace(/\s+/g, " ");
  const filters = { q: deferredQ, entityType, status };

  const { data: projects, isLoading } = useQuery({
    queryKey: qk.projects(workspace?.id ?? "none", filters),
    queryFn: () => api.projects.list(workspace!.id, filters),
    enabled: Boolean(workspace),
  });

  const refresh = () => queryClient.invalidateQueries({ queryKey: ["workspaces", workspace?.id, "projects"] });
  const duplicate = useMutation({
    mutationFn: api.projects.duplicate,
    onSuccess: () => {
      toast.success(t("app.dashboard.duplicated"));
      refresh();
    },
    onError,
  });
  const remove = useMutation({
    mutationFn: api.projects.remove,
    onSuccess: () => {
      toast.success(t("app.dashboard.deleted"));
      refresh();
    },
    onError,
  });

  const hasFilters = Boolean(deferredQ || entityType || status);
  const user = useSessionStore((s) => s.user);
  const latest = projects?.[0];
  const quick: { key: string; href: string; icon: LucideIcon; tone: string; disabled?: boolean }[] = [
    { key: "newProject", href: "/app/projets/nouveau", icon: Plus, tone: "bg-white text-primary", disabled: !can("project.create") },
    { key: "studio", href: latest ? `/app/projets/${latest.id}/studio` : "/app/projets/nouveau", icon: Sparkles, tone: "bg-amber-300 text-amber-950" },
    { key: "names", href: "/outils/generateur-de-noms", icon: Type, tone: "bg-emerald-200 text-emerald-950" },
    { key: "signature", href: "/outils/signature-email", icon: Mail, tone: "bg-sky-200 text-sky-950" },
  ];

  const base = latest ? `/app/projets/${latest.id}` : "/app/projets/nouveau";
  const formats: { key: string; href: string; icon: LucideIcon; tone: string }[] = [
    { key: "ai", href: latest ? `${base}/studio` : base, icon: Sparkles, tone: "from-primary to-emerald-700" },
    { key: "logo", href: latest ? `${base}/logos` : base, icon: Shapes, tone: "from-amber-500 to-orange-600" },
    { key: "name", href: latest ? `${base}/noms` : base, icon: Type, tone: "from-emerald-500 to-teal-600" },
    { key: "flyer", href: latest ? `${base}/studio` : base, icon: LayoutTemplate, tone: "from-sky-500 to-cyan-600" },
    { key: "card", href: latest ? `${base}/studio` : base, icon: Wallet, tone: "from-violet-500 to-fuchsia-600" },
    { key: "slide", href: latest ? `${base}/studio` : base, icon: Presentation, tone: "from-rose-500 to-pink-600" },
    { key: "story", href: latest ? `${base}/studio` : base, icon: Smartphone, tone: "from-indigo-500 to-blue-600" },
    { key: "site", href: latest ? `${base}/site` : base, icon: Globe, tone: "from-teal-500 to-emerald-600" },
  ];

  return (
    <>
      <section className="relative isolate mb-10 overflow-hidden rounded-3xl bg-gradient-to-br from-emerald-100 via-teal-50 to-amber-100 p-6 shadow-sm ring-1 ring-primary/10 dark:from-emerald-950 dark:via-teal-950 dark:to-amber-950 sm:p-8">
        <div className="absolute -top-24 -right-16 -z-10 size-72 rounded-full bg-amber-300/30 blur-3xl" aria-hidden="true" />
        <p className="text-center text-sm font-medium text-primary">{t("app.dashboard.hello", { name: user?.fullName.split(" ")[0] ?? "" })}</p>
        <h1 className="mt-1 text-center text-3xl font-semibold tracking-tight text-balance sm:text-4xl">{t("app.dashboard.createToday")}</h1>
        <div className="relative mx-auto mt-6 max-w-2xl">
          <Search className="pointer-events-none absolute top-1/2 left-4 size-5 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
          <Input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder={t("app.dashboard.search")}
            aria-label={t("app.dashboard.search")}
            className="min-h-12 rounded-full border-primary/20 bg-background pl-11 shadow-md"
          />
        </div>
        <nav className="mt-7 flex gap-2 overflow-x-auto pb-1 [scrollbar-width:none] sm:justify-center [&::-webkit-scrollbar]:hidden" aria-label={t("app.dashboard.createToday")}>
          {formats.map(({ key, href, icon: Icon, tone }) => (
            <Link key={key} href={href} className="group flex w-20 shrink-0 flex-col items-center gap-2 rounded-2xl p-2 text-center transition hover:bg-white/60 focus-visible:ring-2 focus-visible:ring-primary focus-visible:outline-none dark:hover:bg-white/10">
              <span className={cn("flex size-12 items-center justify-center rounded-2xl bg-gradient-to-br text-white shadow-md transition group-hover:-translate-y-0.5 group-hover:scale-105 motion-reduce:transition-none", tone)}>
                <Icon className="size-6" aria-hidden="true" />
              </span>
              <span className="text-xs leading-tight font-medium">{t(`app.dashboard.formats.${key}`)}</span>
            </Link>
          ))}
        </nav>
        <div className="mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {quick
            .filter((item) => !item.disabled)
            .map(({ key, href, icon: Icon, tone }) => (
              <Link key={key} href={href} className="group flex min-h-11 items-center gap-3 rounded-2xl bg-background/80 p-3 ring-1 ring-primary/10 backdrop-blur transition hover:bg-background hover:shadow-md focus-visible:ring-2 focus-visible:ring-primary focus-visible:outline-none">
                <span className={cn("flex size-10 shrink-0 items-center justify-center rounded-xl shadow-sm transition group-hover:scale-105", tone)}>
                  <Icon className="size-5" aria-hidden="true" />
                </span>
                <span className="min-w-0">
                  <span className="block text-sm font-semibold">{t(`app.dashboard.quick.${key}.title`)}</span>
                  <span className="block truncate text-xs text-muted-foreground">{t(`app.dashboard.quick.${key}.body`)}</span>
                </span>
              </Link>
            ))}
        </div>
      </section>
      <PageHeader
        title={t("app.dashboard.continueCreating")}
        description={t("app.dashboard.description")}
        actions={
          can("project.create") && (
            <ButtonLink href="/app/projets/nouveau" size="lg">
              <Plus />
              {t("app.nav.newProject")}
            </ButtonLink>
          )
        }
      />
      <div className="mb-5 grid gap-2 sm:grid-cols-[200px_200px] sm:justify-end">
        <NativeSelect value={entityType} onChange={(e) => setEntityType(e.target.value as EntityType | "")} aria-label={t("app.dashboard.allTypes")}>
          <option value="">{t("app.dashboard.allTypes")}</option>
          {ENTITY_TYPES.map((type) => (
            <option key={type} value={type}>
              {t(`common.entityTypes.${type}`)}
            </option>
          ))}
        </NativeSelect>
        <NativeSelect value={status} onChange={(e) => setStatus(e.target.value as ProjectStatus | "")} aria-label={t("app.dashboard.allStatuses")}>
          <option value="">{t("app.dashboard.allStatuses")}</option>
          {PROJECT_STATUSES.map((value) => (
            <option key={value} value={value}>
              {t(`common.projectStatus.${value}`)}
            </option>
          ))}
        </NativeSelect>
      </div>

      {isLoading || !projects ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {Array.from({ length: 3 }, (_, i) => (
            <Skeleton key={i} className="aspect-[4/3] rounded-xl" />
          ))}
        </div>
      ) : projects.length === 0 ? (
        hasFilters ? (
          <p className="py-10 text-center text-sm text-muted-foreground">{t("app.dashboard.noResults")}</p>
        ) : (
          <EmptyState
            icon={FolderPlus}
            title={t("app.dashboard.empty")}
            description={t("app.dashboard.emptyBody")}
            action={
              can("project.create") && (
                <ButtonLink href="/app/projets/nouveau" size="lg">
                  {t("app.nav.newProject")}
                </ButtonLink>
              )
            }
          />
        )
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {projects.map((project) => (
            <ProjectCard
              key={project.id}
              project={project}
              onDuplicate={can("project.create") ? () => duplicate.mutate(project.id) : undefined}
              onDelete={can("project.delete") ? () => window.confirm(t("app.dashboard.deleteConfirm")) && remove.mutate(project.id) : undefined}
            />
          ))}
        </div>
      )}
    </>
  );
}
