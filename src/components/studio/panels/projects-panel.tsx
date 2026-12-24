"use client";

import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslations } from "next-intl";
import { Copy, FolderOpen, Loader2, Plus, Search, Star } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useApiErrorToast } from "@/hooks/use-api-error";
import { Link, useRouter } from "@/i18n/navigation";
import { api } from "@/lib/api";
import { qk } from "@/lib/query-keys";
import { createDoc } from "@/lib/studio/doc";
import { getFormat } from "@/lib/studio/formats";
import { useStudio } from "@/stores/studio";
import { cn } from "@/lib/utils";
import { useStudioContext } from "../context";

// Projets dans l'éditeur : créations récentes du projet, ouvrir, dupliquer,
// nouvelle création au même format — sans quitter le Studio.

export function ProjectsPanel() {
  const t = useTranslations("studio.projectsPanel");
  const { projectId, flush, canEdit } = useStudioContext();
  const queryClient = useQueryClient();
  const router = useRouter();
  const onError = useApiErrorToast();
  const currentId = useStudio((s) => s.meta?.id);
  const format = useStudio((s) => s.meta?.format ?? "");

  const designs = useQuery({
    queryKey: qk.studio(projectId),
    queryFn: () => api.studio.list(projectId),
    enabled: Boolean(projectId),
  });

  const invalidate = () => queryClient.invalidateQueries({ queryKey: qk.studio(projectId) });

  const duplicate = useMutation({
    mutationFn: async (sdid: string) => {
      await flush();
      return api.studio.duplicate(sdid);
    },
    onSuccess: () => {
      invalidate();
      toast.success(t("duplicated"));
    },
    onError,
  });

  const create = useMutation({
    mutationFn: async () => {
      const spec = getFormat(format) ?? { width: 1080, height: 1080 };
      await flush();
      return api.studio.create(projectId, {
        name: t("newName"),
        format: getFormat(format) ? format : "custom",
        doc: createDoc(spec),
      });
    },
    onSuccess: (design) => {
      invalidate();
      toast.success(t("created"));
      router.push(`/studio/${design.id}`);
    },
    onError,
  });

  const [query, setQuery] = useState("");
  const favorite = useMutation({
    mutationFn: (design: { id: string; isFavorite?: boolean }) => api.studio.setFavorite(design.id, !design.isFavorite),
    onSuccess: invalidate,
    onError,
  });
  const list = (designs.data ?? [])
    .filter((design) => design.name.toLowerCase().includes(query.trim().toLowerCase()))
    .slice()
    .sort((a, b) => Number(Boolean(b.isFavorite)) - Number(Boolean(a.isFavorite)) || b.updatedAt.localeCompare(a.updatedAt));

  return (
    <div className="grid gap-3">
      <p className="text-xs leading-relaxed text-muted-foreground">{t("intro")}</p>
      <div className="relative">
        <Search className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
        <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder={t("search")} aria-label={t("search")} className="h-8 pl-8 text-xs" />
      </div>
      <Button onClick={() => create.mutate()} disabled={!canEdit || create.isPending}>
        {create.isPending ? <Loader2 className="animate-spin" /> : <Plus />}
        {t("newSameFormat")}
      </Button>
      {designs.isPending ? (
        <div className="grid grid-cols-2 gap-2" aria-label={t("loading")}>
          {Array.from({ length: 4 }, (_, i) => (
            <div key={i} className="aspect-square animate-pulse rounded-lg bg-muted" />
          ))}
        </div>
      ) : designs.isError ? (
        <p className="rounded-lg border border-dashed p-3 text-xs text-muted-foreground">{t("error")}</p>
      ) : !list.length ? (
        <div className="grid place-items-center gap-2 rounded-lg border border-dashed p-6 text-center">
          <FolderOpen className="size-7 text-muted-foreground" aria-hidden="true" />
          <p className="text-xs text-muted-foreground">{t("empty")}</p>
        </div>
      ) : (
        <ul className="grid grid-cols-2 gap-2">
          {list.map((design) => {
            const current = design.id === currentId;
            return (
              <li key={design.id} className={cn("group overflow-hidden rounded-lg border bg-background", current && "border-primary ring-1 ring-primary")}>
                <Link
                  href={`/studio/${design.id}`}
                  aria-current={current ? "true" : undefined}
                  className="block focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
                  onClick={() => void flush()}
                >
                  <span className="flex aspect-square items-center justify-center overflow-hidden bg-muted">
                    {design.thumbnail ? (
                      // Aperçu produit par l'éditeur (data URL), pas une image distante.
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={design.thumbnail} alt="" className="size-full object-cover" />
                    ) : (
                      <FolderOpen className="size-8 text-muted-foreground/60" aria-hidden="true" />
                    )}
                  </span>
                  <span className="block truncate px-2 pt-1.5 text-[11px] font-medium">{design.name}</span>
                  <span className="block px-2 pb-1 text-[10px] text-muted-foreground">
                    {current ? t("current") : design.format}
                  </span>
                </Link>
                <div className="flex border-t">
                  <Button
                    variant="ghost"
                    size="xs"
                    className={cn("rounded-none px-2", design.isFavorite && "text-amber-600")}
                    disabled={!canEdit || favorite.isPending}
                    onClick={() => favorite.mutate(design)}
                    aria-pressed={Boolean(design.isFavorite)}
                    aria-label={design.isFavorite ? t("unfavorite") : t("favorite")}
                    title={design.isFavorite ? t("unfavorite") : t("favorite")}
                  >
                    <Star className={design.isFavorite ? "fill-current" : undefined} />
                  </Button>
                  <Button
                    variant="ghost"
                    size="xs"
                    className="flex-1 rounded-none"
                    disabled={!canEdit || duplicate.isPending}
                    onClick={() => duplicate.mutate(design.id)}
                  >
                    <Copy />
                    {t("duplicate")}
                  </Button>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
