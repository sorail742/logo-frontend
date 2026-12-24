"use client";

import { useDeferredValue, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslations } from "next-intl";
import { ArrowRight, FolderPlus, Globe, LayoutGrid, LayoutTemplate, List, Mail, Plus, Presentation, Search, Shapes, Smartphone, Sparkles, Type, Wallet, type LucideIcon } from "lucide-react";
import { toast } from "sonner";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { ButtonLink } from "@/components/common/button-link";
import { NativeSelect } from "@/components/common/native-select";
import { ProjectCard } from "@/components/projects/project-card";
import { useApiErrorToast } from "@/hooks/use-api-error";
import { useWorkspace } from "@/hooks/use-workspace";
import { Link, useRouter } from "@/i18n/navigation";
import { cn } from "@/lib/utils";
import { useSessionStore } from "@/stores/session";
import { api } from "@/lib/api";
import { qk } from "@/lib/query-keys";
import { ENTITY_TYPES, PROJECT_STATUSES, type EntityType, type ProjectStatus } from "@/lib/types";

export default function DashboardPage() {
  const t = useTranslations();
  const router = useRouter();
  const { workspace, can } = useWorkspace();
  const queryClient = useQueryClient();
  const onError = useApiErrorToast();
  const [q, setQ] = useState("");
  const [entityType, setEntityType] = useState<EntityType | "">("");
  const [status, setStatus] = useState<ProjectStatus | "">("");
  const [sort, setSort] = useState<"recent" | "name">("recent");
  const [view, setView] = useState<"grid" | "list">("grid");
  const [prompt, setPrompt] = useState("");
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
  const shown = projects ? [...projects].sort((a, b) => sort === "name" ? (a.chosenName?.value ?? a.title).localeCompare(b.chosenName?.value ?? b.title) : 0) : projects;
  const clearFilters = () => { setQ(""); setEntityType(""); setStatus(""); };
  const user = useSessionStore((s) => s.user);
  const latest = projects?.[0];
  const quick: { key: string; href: string; icon: LucideIcon; tone: string; disabled?: boolean }[] = [
    { key: "newProject", href: "/app/projets/nouveau", icon: Plus, tone: "bg-white text-primary", disabled: !can("project.create") },
    { key: "studio", href: latest ? `/app/projets/${latest.id}/studio` : "/app/projets/nouveau", icon: Sparkles, tone: "bg-amber-300 text-amber-950" },
    { key: "names", href: "/outils/generateur-de-noms", icon: Type, tone: "bg-emerald-200 text-emerald-950" },
    { key: "signature", href: "/outils/signature-email", icon: Mail, tone: "bg-amber-100 text-amber-950" },
  ];

  const base = latest ? `/app/projets/${latest.id}` : "/app/projets/nouveau";
  const formats: { key: string; href: string; icon: LucideIcon; tone: string }[] = [
    { key: "ai", href: latest ? `${base}/studio` : base, icon: Sparkles, tone: "from-primary to-emerald-700" },
    { key: "logo", href: latest ? `${base}/logos` : base, icon: Shapes, tone: "from-amber-500 to-orange-600" },
    { key: "name", href: latest ? `${base}/noms` : base, icon: Type, tone: "from-emerald-500 to-teal-600" },
    { key: "flyer", href: latest ? `${base}/studio` : base, icon: LayoutTemplate, tone: "from-teal-500 to-emerald-600" },
    { key: "card", href: latest ? `${base}/studio` : base, icon: Wallet, tone: "from-amber-600 to-yellow-500" },
    { key: "slide", href: latest ? `${base}/studio` : base, icon: Presentation, tone: "from-orange-500 to-amber-500" },
    { key: "story", href: latest ? `${base}/studio` : base, icon: Smartphone, tone: "from-emerald-600 to-teal-500" },
    { key: "site", href: latest ? `${base}/site` : base, icon: Globe, tone: "from-teal-500 to-emerald-600" },
  ];

  return (
    <>
      <section className="marka-rise relative isolate mb-10 overflow-hidden rounded-[2rem] bg-gradient-to-br from-emerald-900 via-emerald-800 to-teal-900 p-6 text-white shadow-2xl sm:p-10">
        <div className="marka-aurora absolute -top-24 -right-16 -z-10 size-80 rounded-full bg-amber-400/30 blur-3xl" aria-hidden="true" />
        <div className="marka-aurora absolute -bottom-32 -left-16 -z-10 size-80 rounded-full bg-emerald-400/25 blur-3xl" aria-hidden="true" />
        <p className="text-center text-base font-bold text-amber-300">{t("app.dashboard.hello", { name: user?.fullName.split(" ")[0] ?? "" })}</p>
        <h1 className="mx-auto mt-2 max-w-3xl text-center text-4xl font-black tracking-tight text-balance sm:text-5xl">{t("app.dashboard.createToday")}</h1>
        <form className="mx-auto mt-7 flex max-w-2xl items-center gap-2 rounded-full bg-white p-2 shadow-xl" onSubmit={(e) => { e.preventDefault(); router.push(`/app/ia${prompt.trim() ? `?prompt=${encodeURIComponent(prompt.trim())}` : ""}`); }}>
          <Sparkles className="ml-3 size-6 shrink-0 text-emerald-700" aria-hidden="true" />
          <input value={prompt} onChange={(e) => setPrompt(e.target.value)} placeholder={t("app.dashboard.prompt")} aria-label={t("app.dashboard.prompt")} className="min-h-12 min-w-0 flex-1 bg-transparent text-base text-slate-900 outline-none placeholder:text-slate-500" />
          <button type="submit" className="inline-flex min-h-14 shrink-0 items-center gap-2 rounded-full bg-emerald-700 px-6 text-base font-black text-white transition hover:bg-emerald-600 focus-visible:ring-4 focus-visible:ring-amber-300 focus-visible:outline-none">
            {t("app.dashboard.create")} <ArrowRight className="size-5" aria-hidden="true" />
          </button>
        </form>
        <nav className="mt-8 flex gap-1 overflow-x-auto pb-1 [scrollbar-width:none] lg:justify-center [&::-webkit-scrollbar]:hidden" aria-label={t("app.dashboard.createToday")}>
          {formats.map(({ key, href, icon: Icon, tone }) => (
            <Link key={key} href={href} className="group flex w-24 shrink-0 flex-col items-center gap-2 rounded-3xl p-2 text-center transition hover:bg-white/10 focus-visible:ring-2 focus-visible:ring-amber-300 focus-visible:outline-none">
              <span className={cn("flex size-14 items-center justify-center rounded-full bg-gradient-to-br text-white shadow-lg transition group-hover:-translate-y-1 group-hover:scale-105 motion-reduce:transition-none", tone)}>
                <Icon className="size-7" aria-hidden="true" />
              </span>
              <span className="text-sm leading-tight font-bold">{t(`app.dashboard.formats.${key}`)}</span>
            </Link>
          ))}
        </nav>
        <div className="mt-7 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {quick.filter((item) => !item.disabled).map(({ key, href, icon: Icon, tone }) => (
            <Link key={key} href={href} className="marka-living-shadow group flex min-h-20 items-center gap-3 rounded-3xl bg-white/95 p-4 text-slate-900 focus-visible:ring-4 focus-visible:ring-amber-300 focus-visible:outline-none">
              <span className={cn("flex size-12 shrink-0 items-center justify-center rounded-2xl shadow-sm transition group-hover:scale-105", tone)}><Icon className="size-6" aria-hidden="true" /></span>
              <span className="min-w-0">
                <span className="block text-base font-black">{t(`app.dashboard.quick.${key}.title`)}</span>
                <span className="block text-sm text-slate-600">{t(`app.dashboard.quick.${key}.body`)}</span>
              </span>
            </Link>
          ))}
        </div>
      </section>
      <div className="mb-5 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h2 className="text-3xl font-black tracking-tight sm:text-4xl">{t("app.dashboard.continueCreating")}</h2>
          <p className="mt-1 text-base text-muted-foreground">{t("app.dashboard.description")}{projects ? ` · ${t("app.dashboard.count", { count: projects.length })}` : ""}</p>
        </div>
        {can("project.create") && (
          <ButtonLink href="/app/projets/nouveau" size="lg" className="min-h-14 rounded-full px-7 text-base font-black">
            <Plus /> {t("app.nav.newProject")}
          </ButtonLink>
        )}
      </div>
      <div className="mb-6 flex flex-wrap items-center gap-2">
        <div className="relative min-w-56 flex-1">
          <Search className="pointer-events-none absolute top-1/2 left-4 size-5 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
          <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder={t("app.dashboard.search")} aria-label={t("app.dashboard.search")} className="min-h-14 rounded-full pl-11 text-base shadow-sm" />
        </div>
        <NativeSelect value={entityType} onChange={(e) => setEntityType(e.target.value as EntityType | "")} aria-label={t("app.dashboard.allTypes")} className="[&_select]:min-h-14 [&_select]:rounded-full [&_select]:px-5 [&_select]:text-base">
          <option value="">{t("app.dashboard.allTypes")}</option>
          {ENTITY_TYPES.map((type) => <option key={type} value={type}>{t(`common.entityTypes.${type}`)}</option>)}
        </NativeSelect>
        <NativeSelect value={sort} onChange={(e) => setSort(e.target.value as "recent" | "name")} aria-label={t("app.dashboard.sortRecent")} className="[&_select]:min-h-14 [&_select]:rounded-full [&_select]:px-5 [&_select]:text-base">
          <option value="recent">{t("app.dashboard.sortRecent")}</option>
          <option value="name">{t("app.dashboard.sortName")}</option>
        </NativeSelect>
        <div className="flex rounded-full border p-1" role="group" aria-label={t("app.dashboard.grid")}>
          <button type="button" onClick={() => setView("grid")} aria-pressed={view === "grid"} aria-label={t("app.dashboard.grid")} className={cn("flex min-h-12 min-w-12 items-center justify-center rounded-full", view === "grid" && "bg-primary text-primary-foreground")}><LayoutGrid className="size-5" /></button>
          <button type="button" onClick={() => setView("list")} aria-pressed={view === "list"} aria-label={t("app.dashboard.list")} className={cn("flex min-h-12 min-w-12 items-center justify-center rounded-full", view === "list" && "bg-primary text-primary-foreground")}><List className="size-5" /></button>
        </div>
      </div>
      <div className="mb-6 flex gap-2 overflow-x-auto pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        <button type="button" onClick={() => setStatus("")} aria-pressed={status === ""} className={cn("min-h-12 shrink-0 rounded-full px-5 text-base font-bold ring-1 ring-border transition", status === "" ? "bg-emerald-700 text-white" : "bg-card hover:bg-muted")}>{t("app.dashboard.all")}</button>
        {PROJECT_STATUSES.map((value) => (
          <button key={value} type="button" onClick={() => setStatus(value)} aria-pressed={status === value} className={cn("min-h-12 shrink-0 rounded-full px-5 text-base font-bold ring-1 ring-border transition", status === value ? "bg-emerald-700 text-white" : "bg-card hover:bg-muted")}>{t(`common.projectStatus.${value}`)}</button>
        ))}
      </div>

      {isLoading || !shown ? (
        <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {Array.from({ length: 6 }, (_, i) => <Skeleton key={i} className="aspect-[4/3] rounded-[1.75rem]" />)}
        </div>
      ) : shown.length === 0 ? (
        hasFilters ? (
          <div className="rounded-[2rem] bg-gradient-to-br from-amber-100 to-emerald-50 p-10 text-center dark:from-amber-950 dark:to-emerald-950">
            <Search className="mx-auto size-14 text-amber-600" aria-hidden="true" />
            <h3 className="mt-4 text-2xl font-black">{t("app.dashboard.noResults")}</h3>
            <p className="mx-auto mt-2 max-w-md text-base text-muted-foreground">{t("app.dashboard.noResultsBody")}</p>
            <button type="button" onClick={clearFilters} className="mt-6 inline-flex min-h-14 items-center rounded-full bg-emerald-700 px-7 text-base font-black text-white">{t("app.dashboard.clear")}</button>
          </div>
        ) : (
          <div className="relative isolate overflow-hidden rounded-[2rem] bg-gradient-to-br from-emerald-900 to-teal-900 p-10 text-center text-white sm:p-14">
            <div className="marka-aurora absolute -top-20 right-0 -z-10 size-72 rounded-full bg-amber-400/30 blur-3xl" aria-hidden="true" />
            <FolderPlus className="marka-float mx-auto size-16 text-amber-300" aria-hidden="true" />
            <h3 className="mx-auto mt-5 max-w-xl text-3xl font-black text-balance sm:text-4xl">{t("app.dashboard.emptyTitle")}</h3>
            <p className="mx-auto mt-3 max-w-lg text-lg text-emerald-50">{t("app.dashboard.emptyBody")}</p>
            {can("project.create") && (
              <ButtonLink href="/app/projets/nouveau" size="lg" className="mt-7 min-h-14 rounded-full bg-white px-8 text-base font-black text-emerald-900 hover:bg-amber-100">
                {t("app.dashboard.start")} <ArrowRight />
              </ButtonLink>
            )}
          </div>
        )
      ) : (
        <div className={view === "grid" ? "grid gap-5 sm:grid-cols-2 lg:grid-cols-3" : "grid gap-4"}>
          {shown.map((project, i) => (
            <div key={project.id} className="marka-rise" style={{ animationDelay: `${Math.min(i, 8) * 60}ms` }}>
              <ProjectCard
                project={project}
                onDuplicate={can("project.create") ? () => duplicate.mutate(project.id) : undefined}
                onDelete={can("project.delete") ? () => window.confirm(t("app.dashboard.deleteConfirm")) && remove.mutate(project.id) : undefined}
              />
            </div>
          ))}
        </div>
      )}
    </>
  );
}
