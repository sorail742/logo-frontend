"use client";

import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useFormatter, useNow, useTranslations } from "next-intl";
import { Copy, LayoutTemplate, Loader2, MoreHorizontal, Palette, Play, Plus, Printer, RotateCcw, Search, Smartphone, Sparkles, Star, Trash2, Wand2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { PageHeader } from "@/components/common/page-header";
import { PlannerSection } from "@/components/studio/planner-section";
import { Link, useRouter } from "@/i18n/navigation";
import { useApiErrorToast } from "@/hooks/use-api-error";
import { useProject } from "@/hooks/use-project";
import { api } from "@/lib/api";
import { qk } from "@/lib/query-keys";
import { createDoc } from "@/lib/studio/doc";
import { customFormat, FORMAT_GROUPS, FORMATS, getFormat, type DesignFormat } from "@/lib/studio/formats";
import type { StudioDesignSummary } from "@/lib/studio/types";
import { cn } from "@/lib/utils";

// Studio du projet : créations (publications, affiches, flyers, cartes, présentations) et
// création d'un nouveau document au format choisi.

const QUICK = ["post-square", "story", "flyer-a5", "business-card", "slide", "facebook-cover"];

/** Dégradé propre à chaque format rapide : la tuile montre un mini-canevas, pas un contour gris. */
const QUICK_GRADIENTS: Record<string, string> = {
  "post-square": "from-emerald-500 to-teal-600",
  story: "from-amber-500 to-orange-600",
  "flyer-a5": "from-sky-500 to-cyan-600",
  "business-card": "from-violet-500 to-fuchsia-600",
  slide: "from-rose-500 to-pink-600",
  "facebook-cover": "from-indigo-500 to-blue-600",
};

function FormatShape({ format, className }: Readonly<{ format: DesignFormat; className?: string }>) {
  const ratio = format.width / format.height;
  const w = ratio >= 1 ? 40 : 40 * ratio;
  const h = ratio >= 1 ? 40 / ratio : 40;
  return (
    <span className={cn("flex size-11 items-center justify-center", className)} aria-hidden="true">
      <span className="rounded-[3px] border-2 border-current" style={{ width: w, height: Math.max(8, h) }} />
    </span>
  );
}

/** Mini-canevas coloré aux proportions du format, avec lignes de contenu factices. */
function FormatPreview({ format, gradient }: Readonly<{ format: DesignFormat; gradient: string }>) {
  const ratio = format.width / format.height;
  const w = ratio >= 1 ? 56 : Math.max(22, 56 * ratio);
  const h = ratio >= 1 ? Math.max(18, 56 / ratio) : 56;
  return (
    <span className="flex h-16 items-center justify-center" aria-hidden="true">
      <span
        className={cn("flex flex-col justify-end gap-1 rounded-md bg-gradient-to-br p-1.5 shadow-md transition group-hover:scale-105 motion-reduce:transition-none", gradient)}
        style={{ width: w, height: h }}
      >
        <span className="h-1 w-3/4 rounded-full bg-white/85" />
        <span className="h-1 w-1/2 rounded-full bg-white/55" />
      </span>
    </span>
  );
}

export function NewDesignDialog({ open, onOpenChange, initialFormat }: Readonly<{ open: boolean; onOpenChange(open: boolean): void; initialFormat?: string }>) {
  const t = useTranslations("studio.list");
  const tf = useTranslations("studio.formats");
  const onError = useApiErrorToast();
  const router = useRouter();
  const queryClient = useQueryClient();
  const { pid } = useProject();
  const [formatId, setFormatId] = useState(initialFormat ?? "post-square");
  const [custom, setCustom] = useState({ width: 1200, height: 1200 });
  const [name, setName] = useState("");
  const format = formatId === "custom" ? customFormat(custom.width, custom.height) : getFormat(formatId)!;
  const formatName = formatId === "custom" ? t("custom") : tf(`${formatId}.name`);

  const create = useMutation({
    mutationFn: () => api.studio.create(pid, { name: (name.trim().replace(/\s+/g, " ") || formatName).slice(0, 120).trimEnd(), format: format.id, doc: createDoc(format) }),
    onSuccess: (design) => {
      queryClient.invalidateQueries({ queryKey: qk.studio(pid) });
      onOpenChange(false);
      router.push(`/studio/${design.id}`);
    },
    onError,
  });

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90svh] overflow-y-auto sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle>{t("newTitle")}</DialogTitle>
          <DialogDescription>{t("newDescription")}</DialogDescription>
        </DialogHeader>
        <div className="grid gap-5">
          {FORMAT_GROUPS.map((group) => (
            <fieldset key={group} className="grid gap-2">
              <legend className="mb-1 text-xs font-semibold tracking-wide text-muted-foreground uppercase">{t(`groups.${group}`)}</legend>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                {FORMATS.filter((f) => f.group === group).map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => setFormatId(f.id)}
                    aria-pressed={formatId === f.id}
                    className={cn("flex items-center gap-2 rounded-xl border p-2 text-left transition", formatId === f.id ? "border-primary bg-primary/5 text-primary" : "text-muted-foreground hover:bg-muted")}
                  >
                    <FormatShape format={f} />
                    <span className="min-w-0">
                      <span className="block truncate text-sm font-medium text-foreground">{tf(`${f.id}.name`)}</span>
                      <span className="block text-[11px]">{f.print ? `${f.print.widthMm} × ${f.print.heightMm} mm` : `${f.width} × ${f.height} px`}</span>
                    </span>
                  </button>
                ))}
              </div>
            </fieldset>
          ))}
          <fieldset className="grid gap-2">
            <legend className="mb-1 text-xs font-semibold tracking-wide text-muted-foreground uppercase">{t("custom")}</legend>
            <div className="flex flex-wrap items-center gap-2">
              <Button variant={formatId === "custom" ? "default" : "outline"} size="sm" onClick={() => setFormatId("custom")}>
                {t("customUse")}
              </Button>
              <Input type="number" min={64} max={8000} value={custom.width} onChange={(e) => setCustom({ ...custom, width: Math.max(64, Math.min(8000, Number(e.target.value) || 64)) })} onFocus={() => setFormatId("custom")} className="h-8 w-24" aria-label={t("width")} />
              <span className="text-muted-foreground">×</span>
              <Input type="number" min={64} max={8000} value={custom.height} onChange={(e) => setCustom({ ...custom, height: Math.max(64, Math.min(8000, Number(e.target.value) || 64)) })} onFocus={() => setFormatId("custom")} className="h-8 w-24" aria-label={t("height")} />
              <span className="text-sm text-muted-foreground">px</span>
            </div>
          </fieldset>
          <label className="grid gap-1.5 text-sm font-medium">
            {t("name")}
            <Input value={name} onChange={(e) => setName(e.target.value)} placeholder={formatName} maxLength={120} />
          </label>
        </div>
        <DialogFooter>
          <Button size="lg" onClick={() => create.mutate()} disabled={create.isPending}>
            {create.isPending ? <Loader2 className="animate-spin" /> : <Sparkles />}
            {t("create")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function DesignCard({ design, canEdit, trash = false }: Readonly<{ design: StudioDesignSummary; canEdit: boolean; trash?: boolean }>) {
  const t = useTranslations("studio.list");
  const tp = useTranslations("studio.presentation");
  const router = useRouter();
  const tf = useTranslations("studio.formats");
  const format = useFormatter();
  const now = useNow({ updateInterval: 60_000 });
  const queryClient = useQueryClient();
  const onError = useApiErrorToast();
  const known = getFormat(design.format);
  const invalidate = () => {
    queryClient.invalidateQueries({ queryKey: qk.studio(design.projectId) });
    queryClient.invalidateQueries({ queryKey: qk.studioTrash(design.projectId) });
  };
  const favorite = useMutation({
    mutationFn: () => api.studio.setFavorite(design.id, !design.isFavorite),
    onSuccess: invalidate,
    onError,
  });
  const restore = useMutation({
    mutationFn: () => api.studio.undelete(design.id),
    onSuccess: () => {
      toast.success(t("restored"));
      invalidate();
    },
    onError,
  });
  const duplicate = useMutation({
    mutationFn: () => api.studio.duplicate(design.id),
    onSuccess: () => {
      toast.success(t("duplicated"));
      invalidate();
    },
    onError,
  });
  const remove = useMutation({
    mutationFn: () => api.studio.remove(design.id),
    onSuccess: () => {
      toast.success(t("trashed"));
      invalidate();
    },
    onError,
  });
  const [confirm, setConfirm] = useState(false);

  return (
    <div className="group relative overflow-hidden rounded-xl border bg-card shadow-xs transition hover:-translate-y-0.5 hover:shadow-md">
      <Link href={`/studio/${design.id}`} className="block" onClick={trash ? (e) => e.preventDefault() : undefined} aria-disabled={trash || undefined}>
        <div className="flex aspect-[4/3] items-center justify-center overflow-hidden bg-[repeating-conic-gradient(var(--color-muted)_0_25%,transparent_0_50%)] [background-size:16px_16px] p-3">
          {design.thumbnail ? (
            // eslint-disable-next-line @next/next/no-img-element -- aperçu en data URL
            <img src={design.thumbnail} alt="" className="max-h-full max-w-full rounded-sm shadow-md" />
          ) : (
<span className="flex size-16 items-center justify-center rounded-2xl bg-gradient-to-br from-primary to-emerald-700 text-white shadow-md">
              <LayoutTemplate className="size-8" aria-hidden="true" />
            </span>
          )}
        </div>
        <div className="grid gap-0.5 border-t px-3 py-2.5">
          <span className="truncate text-sm font-medium">{design.name}</span>
          <span className="truncate text-xs text-muted-foreground">
            {known ? tf(`${design.format}.name`) : `${design.width} × ${design.height}`} · {format.relativeTime(new Date(Math.min(Date.parse(design.updatedAt), now.getTime())), now)}
          </span>
        </div>
      </Link>
      {canEdit && !trash && (
        <button
          type="button"
          onClick={() => favorite.mutate()}
          disabled={favorite.isPending}
          aria-pressed={Boolean(design.isFavorite)}
          aria-label={design.isFavorite ? t("unfavorite") : t("favorite")}
          title={design.isFavorite ? t("unfavorite") : t("favorite")}
          className={cn(
            "absolute top-2 left-2 rounded-full p-1.5 shadow transition focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none",
            design.isFavorite ? "bg-amber-400 text-amber-950 opacity-100" : "bg-background/90 text-muted-foreground opacity-0 group-hover:opacity-100 focus-visible:opacity-100",
          )}
        >
          <Star className={cn("size-4", design.isFavorite && "fill-current")} aria-hidden="true" />
        </button>
      )}
      {canEdit && trash && (
        <Button size="sm" className="absolute top-2 right-2 shadow" onClick={() => restore.mutate()} disabled={restore.isPending}>
          <RotateCcw /> {t("restore")}
        </Button>
      )}
      {canEdit && !trash && (
        <DropdownMenu>
          <DropdownMenuTrigger render={<Button variant="secondary" size="icon-sm" className="absolute top-2 right-2 opacity-0 shadow transition group-hover:opacity-100 focus-visible:opacity-100 data-popup-open:opacity-100" aria-label={t("actions")} />}>
            <MoreHorizontal />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuItem onClick={() => router.push(`/studio/${design.id}?presenter=1`)}>
              <Play />
              {tp("present")}
            </DropdownMenuItem>
            <DropdownMenuItem onClick={() => duplicate.mutate()}>
              <Copy />
              {t("duplicate")}
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem variant="destructive" onClick={() => setConfirm(true)}>
              <Trash2 />
              {t("delete")}
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      )}
      <Dialog open={confirm} onOpenChange={setConfirm}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t("trashTitle")}</DialogTitle>
            <DialogDescription>{t("trashBody", { name: design.name })}</DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setConfirm(false)}>
              {t("cancel")}
            </Button>
            <Button
              variant="destructive"
              onClick={() => {
                setConfirm(false);
                remove.mutate();
              }}
            >
              {t("delete")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

export function StudioDesignsPage() {
  const t = useTranslations("studio.list");
  const tf = useTranslations("studio.formats");
  const { pid, can } = useProject();
  const canEdit = can("content.edit");
  const router = useRouter();
  const onError = useApiErrorToast();
  const [dialog, setDialog] = useState<{ format?: string } | null>(null);
  const [aiPrompt, setAiPrompt] = useState("");
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState<"recent" | "name">("recent");
  const [view, setView] = useState<"active" | "trash">("active");
  const createWithAi = useMutation({
    mutationFn: async () => {
      const format = getFormat("post-square")!;
      const design = await api.studio.create(pid, { name: t("aiName"), format: format.id, doc: createDoc(format) });
      return design;
    },
    onSuccess: (design) => router.push(`/studio/${design.id}?panneau=ia&prompt=${encodeURIComponent(aiPrompt.trim())}`),
    onError,
  });
  const activeQuery = useQuery({ queryKey: qk.studio(pid), queryFn: () => api.studio.list(pid) });
  const trashQuery = useQuery({ queryKey: qk.studioTrash(pid), queryFn: () => api.studio.list(pid, { trash: true }), enabled: view === "trash" });
  const designs = view === "trash" ? trashQuery.data : activeQuery.data;
  const isLoading = view === "trash" ? trashQuery.isLoading : activeQuery.isLoading;
  const visibleDesigns = (designs ?? [])
    .filter((design) => design.name.toLowerCase().includes(query.trim().toLowerCase()))
    .slice()
    .sort((a, b) => (sort === "name" ? a.name.localeCompare(b.name) : Number(Boolean(b.isFavorite)) - Number(Boolean(a.isFavorite)) || b.updatedAt.localeCompare(a.updatedAt)));

  const features = [
    { icon: LayoutTemplate, key: "templates" },
    { icon: Wand2, key: "resize" },
    { icon: Palette, key: "brand" },
    { icon: Printer, key: "print" },
  ] as const;

  return (
    <>
      <PageHeader
        title={t("title")}
        description={t("description")}
        actions={
          canEdit && (
            <Button size="lg" onClick={() => setDialog({})}>
              <Plus />
              {t("new")}
            </Button>
          )
        }
      />

      {canEdit && (
        <section className="mb-8 overflow-hidden rounded-3xl bg-gradient-to-br from-primary via-emerald-700 to-emerald-900 p-5 text-white shadow-md sm:p-6" aria-label={t("aiTitle")}>
          <h2 className="flex items-center gap-2 text-xl font-semibold tracking-tight">
            <Sparkles className="size-5" aria-hidden="true" />
            {t("aiTitle")}
          </h2>
          <p className="mt-1 max-w-2xl text-sm leading-relaxed text-white/85">{t("aiBody")}</p>
          <form
            className="mt-4 flex flex-col gap-2 sm:flex-row"
            onSubmit={(event) => {
              event.preventDefault();
              if (aiPrompt.trim().length >= 3) createWithAi.mutate();
            }}
          >
            <Input
              value={aiPrompt}
              onChange={(e) => setAiPrompt(e.target.value)}
              placeholder={t("aiPlaceholder")}
              maxLength={300}
              aria-label={t("aiTitle")}
              className="min-h-11 flex-1 border-white/30 bg-white text-foreground placeholder:text-muted-foreground"
            />
            <Button type="submit" size="lg" variant="secondary" disabled={createWithAi.isPending || aiPrompt.trim().length < 3}>
              {createWithAi.isPending ? <Loader2 className="animate-spin" /> : <Sparkles />}
              {t("aiButton")}
            </Button>
          </form>
        </section>
      )}

      {canEdit && (
        <section className="mb-8 grid gap-3" aria-label={t("quick")}>
          <h2 className="flex items-center gap-2 text-base font-semibold tracking-tight"><span className="h-5 w-1 rounded-full bg-gradient-to-b from-primary to-amber-500" aria-hidden="true" />{t("quick")}</h2>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
            {QUICK.map((id) => {
              const f = getFormat(id)!;
              return (
                <button key={id} type="button" onClick={() => setDialog({ format: id })} className="group flex min-h-11 flex-col items-center gap-1 rounded-2xl border bg-card p-3 text-center text-muted-foreground shadow-xs transition hover:-translate-y-0.5 hover:border-primary/50 hover:shadow-md focus-visible:ring-2 focus-visible:ring-primary focus-visible:outline-none motion-reduce:transition-none">
                  <FormatPreview format={f} gradient={QUICK_GRADIENTS[id] ?? "from-primary to-emerald-700"} />
                  <span className="text-xs font-medium text-foreground">{tf(`${id}.name`)}</span>
                  <span className="text-[10px]">{f.print ? `${f.print.widthMm} × ${f.print.heightMm} mm` : `${f.width} × ${f.height}`}</span>
                </button>
              );
            })}
          </div>
        </section>
      )}

      <section className="grid gap-3" aria-label={t("mine")}>
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="flex items-center gap-2 text-base font-semibold tracking-tight"><span className="h-5 w-1 rounded-full bg-gradient-to-b from-primary to-amber-500" aria-hidden="true" />{view === "trash" ? t("trash") : t("mine")}</h2>
          <div className="ml-auto flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
              <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder={t("search")} aria-label={t("search")} className="h-9 w-52 pl-8" />
            </div>
            <div className="flex rounded-lg bg-muted p-0.5 text-xs" role="radiogroup" aria-label={t("sort")}>
              {(["recent", "name"] as const).map((value) => (
                <button key={value} type="button" role="radio" aria-checked={sort === value} onClick={() => setSort(value)} className={cn("rounded-md px-2.5 py-1.5 transition", sort === value ? "bg-background font-medium shadow-sm" : "text-muted-foreground")}>
                  {t(value === "recent" ? "sortRecent" : "sortName")}
                </button>
              ))}
            </div>
            <Button variant={view === "trash" ? "default" : "outline"} size="sm" onClick={() => setView(view === "trash" ? "active" : "trash")} aria-pressed={view === "trash"}>
              <Trash2 /> {t("trash")}
            </Button>
          </div>
        </div>
        {isLoading ? (
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">{Array.from({ length: 4 }, (_, i) => <Skeleton key={i} className="aspect-[4/3.6] rounded-xl" />)}</div>
        ) : view === "trash" && !visibleDesigns.length ? (
          <div className="grid place-items-center gap-2 rounded-2xl border border-dashed p-8 text-center">
            <Trash2 className="size-8 text-muted-foreground" aria-hidden="true" />
            <p className="text-sm font-medium">{query ? t("noResults") : t("trashEmpty")}</p>
            <p className="text-xs text-muted-foreground">{t("trashEmptyBody")}</p>
          </div>
        ) : !designs?.length ? (
          <div className="grid gap-6 rounded-2xl border border-dashed p-8 md:grid-cols-[1fr_1.2fr] md:items-center">
            <div>
              <Smartphone className="mb-3 size-8 text-primary" aria-hidden="true" />
              <p className="text-lg font-semibold">{t("emptyTitle")}</p>
              <p className="mt-1 text-sm text-muted-foreground">{t("emptyBody")}</p>
              {canEdit && (
                <Button className="mt-4" onClick={() => setDialog({})}>
                  <Plus />
                  {t("new")}
                </Button>
              )}
            </div>
            <ul className="grid gap-3 sm:grid-cols-2">
              {features.map(({ icon: Icon, key }) => (
                <li key={key} className="rounded-xl bg-muted/60 p-3">
                  <Icon className="mb-1.5 size-4 text-primary" aria-hidden="true" />
                  <p className="text-sm font-medium">{t(`features.${key}.title`)}</p>
                  <p className="text-xs text-muted-foreground">{t(`features.${key}.body`)}</p>
                </li>
              ))}
            </ul>
          </div>
        ) : (
          visibleDesigns.length ? (
            <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">
              {visibleDesigns.map((design) => (
                <DesignCard key={design.id} design={design} canEdit={canEdit} trash={view === "trash"} />
              ))}
            </div>
          ) : (
            <p className="rounded-2xl border border-dashed p-8 text-center text-sm text-muted-foreground">{t("noResults")}</p>
          )
        )}
      </section>

      <PlannerSection designs={activeQuery.data ?? []} canEdit={canEdit} />

      {dialog && <NewDesignDialog key={dialog.format ?? "new"} open onOpenChange={(open) => !open && setDialog(null)} initialFormat={dialog.format} />}
    </>
  );
}
