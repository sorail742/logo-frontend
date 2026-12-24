"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslations } from "next-intl";
import { Check, CloudOff, Eye, Globe, LayoutTemplate, Loader2, Mail, Palette, Rocket } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useApiErrorToast } from "@/hooks/use-api-error";
import { useProject } from "@/hooks/use-project";
import { api, errorMessage } from "@/lib/api";
import { qk } from "@/lib/query-keys";
import type { SiteContent, SiteSectionType } from "@/lib/render/site";
import type { Logo, Website } from "@/lib/types";
import { SiteContentPanel, type MediaActions } from "./site-content-panel";
import { SiteMessagesPanel } from "./site-messages-panel";
import { buildSiteHtml, SitePreview } from "./site-preview";
import { SitePublishPanel, SiteStatus } from "./site-publish-panel";
import { SiteStylePanel } from "./site-style-panel";

/** Délai entre la dernière modification et la sauvegarde automatique. */
const AUTOSAVE_MS = 800;

type SaveState = "idle" | "saving" | "saved" | "error";

/** Retire une image téléversée des sections qui l'utilisent (même règle que l'API). */
function withoutMedia(content: SiteContent, mediaId: string): SiteContent {
  return {
    ...content,
    sections: content.sections.map((section) => {
      if (section.type === "hero" && section.image?.kind === "media" && section.image.id === mediaId) return { ...section, image: null };
      if (section.type === "gallery") return { ...section, images: section.images.filter((img) => img.kind !== "media" || img.id !== mediaId) };
      return section;
    }),
  };
}

function SaveIndicator({ state }: Readonly<{ state: SaveState }>) {
  const t = useTranslations("site.status");
  if (state === "idle") return null;
  const icons = { saving: Loader2, saved: Check, error: CloudOff } as const;
  const Icon = icons[state];
  return (
    <output className="inline-flex items-center gap-2 rounded-full bg-primary/10 px-4 py-2 text-sm font-black text-primary">
      <Icon className={state === "saving" ? "size-4 animate-spin" : "size-4"} aria-hidden="true" />
      {t(state)}
    </output>
  );
}

/** Éditeur du site : panneaux à gauche, aperçu en direct à droite, sauvegarde automatique. */
export function SiteEditor({ website, logos }: Readonly<{ website: Website; logos: Logo[] }>) {
  const t = useTranslations("site");
  const queryClient = useQueryClient();
  const onError = useApiErrorToast();
  const { pid, can } = useProject();
  const canEdit = can("content.edit");
  const [tab, setTab] = useState("content");
  const [open, setOpen] = useState<SiteSectionType | null>("hero");
  const [content, setContent] = useState(website.content);
  const [saveState, setSaveState] = useState<SaveState>("idle");
  const latest = useRef(content);
  const pending = useRef(false);

  const { data: brand, isLoading: brandLoading } = useQuery({
    queryKey: qk.websiteBrand(website.id, website.displayedLogoId),
    queryFn: () => api.websites.brand(website.id),
    enabled: Boolean(website.displayedLogoId),
    staleTime: 5 * 60_000,
  });

  const setWebsite = useCallback((updated: Website) => queryClient.setQueryData(qk.website(pid), updated), [pid, queryClient]);

  /** Enregistre tout de suite les modifications en attente (avant publication, au départ de la page). */
  const flush = useCallback(async () => {
    if (!pending.current) return;
    pending.current = false;
    setSaveState("saving");
    try {
      const updated = await api.websites.update(website.id, { content: latest.current });
      setWebsite(updated);
      setSaveState(pending.current ? "saving" : "saved");
    } catch (error) {
      pending.current = true;
      setSaveState("error");
      throw error;
    }
  }, [setWebsite, website.id]);

  useEffect(() => {
    if (!pending.current) return;
    setSaveState("saving");
    const timer = setTimeout(() => {
      flush().catch((error: unknown) => toast.error(errorMessage(error)));
    }, AUTOSAVE_MS);
    return () => clearTimeout(timer);
  }, [content, flush]);

  // Départ de la page avant la fin du délai : la dernière version part quand même.
  useEffect(
    () => () => {
      if (pending.current) api.websites.update(website.id, { content: latest.current }).catch(() => undefined);
    },
    [website.id],
  );

  const change = (next: SiteContent) => {
    latest.current = next;
    pending.current = true;
    setContent(next);
  };

  const publish = useMutation({
    mutationFn: async () => {
      await flush();
      return api.websites.publish(website.id);
    },
    onSuccess: (updated) => {
      setWebsite(updated);
      queryClient.invalidateQueries({ queryKey: qk.project(pid) });
      toast.success(t("publish.published"));
    },
    onError,
  });

  const changeLogo = useMutation({
    mutationFn: (logoId: string | null) => api.websites.update(website.id, { logoId }),
    onSuccess: (updated) => {
      setWebsite(updated);
      toast.success(t("style.logoSaved"));
    },
    onError,
  });

  const mediaActions: MediaActions = {
    media: website.media,
    upload: async (dataUrl, alt) => {
      try {
        await api.websites.addMedia(website.id, { dataUrl, alt: alt.trim().replace(/\s+/g, " ").slice(0, 160).trimEnd() });
        await queryClient.invalidateQueries({ queryKey: qk.website(pid) });
        toast.success(t("images.uploaded"));
      } catch (error) {
        onError(error);
      }
    },
    remove: (mediaId) => {
      api.websites
        .removeMedia(website.id, mediaId)
        .then((updated) => {
          setWebsite(updated);
          change(withoutMedia(latest.current, mediaId));
          toast.success(t("images.mediaDeleted"));
        })
        .catch(onError);
    },
  };

  const openDemo = () => {
    if (!brand) return;
    const page = new Blob([buildSiteHtml(website, latest.current, brand, false)], { type: "text/html" });
    window.open(URL.createObjectURL(page), "_blank", "noopener");
  };

  const panelProps = { brand, mediaActions, disabled: !canEdit };

  const visibleSections = content.sections.filter((section) => section.visible).length;
  const tabs = [
    { value: "content", icon: LayoutTemplate },
    { value: "style", icon: Palette },
    { value: "publish", icon: Rocket },
    ...(canEdit ? [{ value: "messages", icon: Mail }] : []),
  ] as const;

  return (
    <div>
      <header className="marka-rise mb-8 flex flex-wrap items-end justify-between gap-5">
        <div className="min-w-0">
          <p className="inline-flex items-center gap-2 rounded-full bg-primary/10 px-4 py-2 text-sm font-black text-primary">
            <Globe className="size-4" aria-hidden="true" />
            {t("heroBadge")}
          </p>
          <h1 className="mt-4 max-w-3xl text-4xl font-black tracking-tight sm:text-5xl">{t("heroTitle")}</h1>
          <p className="mt-3 max-w-2xl text-lg text-muted-foreground">{t("description")}</p>
          <p className="mt-4 flex flex-wrap items-center gap-2 text-sm font-black">
            <span className="rounded-full bg-primary/10 px-3 py-1.5 text-primary">{t("sectionsCount", { count: visibleSections })}</span>
            <span className="inline-flex items-center gap-1.5 rounded-full border bg-white px-3 py-1.5">
              <Eye className="size-4 text-primary" aria-hidden="true" />
              {t("publish.views", { count: website.views })}
            </span>
            <span className="rounded-full border bg-white px-3 py-1.5">/site/{website.slug}</span>
            {website.unreadMessages > 0 && (
              <span className="rounded-full bg-amber-400/20 px-3 py-1.5 text-amber-700 dark:text-amber-300">
                {t("unreadCount", { count: website.unreadMessages })}
              </span>
            )}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <SaveIndicator state={saveState} />
          <SiteStatus website={website} />
          {canEdit && (!website.published || website.dirty) && (
            <Button
              type="button"
              disabled={publish.isPending}
              onClick={() => publish.mutate()}
              className="marka-living-shadow h-14 rounded-full px-7 text-base font-black"
            >
              {publish.isPending ? <Loader2 className="size-5 animate-spin" /> : <Rocket className="size-5" />}
              {website.published ? t("publish.republish") : t("publish.publish")}
            </Button>
          )}
        </div>
      </header>
      {!canEdit && (
        <p className="marka-rise mb-5 rounded-[1.5rem] border bg-white px-5 py-4 text-base font-bold text-muted-foreground">{t("readOnly")}</p>
      )}

      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,26rem)_minmax(0,1fr)]">
        <Tabs value={tab} onValueChange={(value) => setTab(String(value))} className="min-w-0">
          <TabsList className={`grid h-auto w-full grid-cols-2 gap-3 bg-transparent p-0 ${canEdit ? "sm:grid-cols-4" : "sm:grid-cols-3"}`}>
            {tabs.map(({ value, icon: Icon }, index) => (
              <TabsTrigger
                key={value}
                value={value}
                className="marka-rise marka-living-shadow min-h-28 flex-col items-start justify-start gap-2 rounded-[1.5rem] border bg-white px-4 py-4 text-left whitespace-normal data-active:border-primary data-active:bg-primary/5"
                style={{ animationDelay: `${index * 60}ms` }}
              >
                <span className="flex size-11 items-center justify-center rounded-2xl bg-primary/10 text-primary">
                  <Icon className="size-5" aria-hidden="true" />
                </span>
                <span className="flex items-center gap-2 text-base font-black text-foreground">
                  {t(`tabs.${value}`)}
                  {value === "messages" && website.unreadMessages > 0 && (
                    <Badge className="h-6 min-w-6 rounded-full bg-amber-400 px-2 text-xs font-black text-amber-950">{website.unreadMessages}</Badge>
                  )}
                </span>
                <span className="text-sm font-semibold leading-snug text-muted-foreground">{t(`tabHints.${value}`)}</span>
              </TabsTrigger>
            ))}
          </TabsList>
          <TabsContent value="content" className="mt-4">
            <SiteContentPanel content={content} onChange={change} open={open} onOpen={setOpen} {...panelProps} />
          </TabsContent>
          <TabsContent value="style" className="mt-4">
            <SiteStylePanel
              content={content}
              onChange={change}
              website={website}
              logos={logos}
              onLogoChange={(logoId) => changeLogo.mutate(logoId)}
              disabled={!canEdit}
            />
          </TabsContent>
          <TabsContent value="publish" className="mt-4">
            <SitePublishPanel
              website={website}
              onWebsite={setWebsite}
              onDeleted={() => queryClient.setQueryData(qk.website(pid), null)}
              openDemo={openDemo}
              publish={() => publish.mutate()}
              publishing={publish.isPending}
              canEdit={canEdit}
              canDelete={can("project.delete")}
              canDownload={can("export.download")}
            />
          </TabsContent>
          {canEdit && (
            <TabsContent value="messages" className="mt-4">
              <SiteMessagesPanel website={website} />
            </TabsContent>
          )}
        </Tabs>
        <div className="marka-rise lg:sticky lg:top-4" style={{ animationDelay: "120ms" }}>
          <SitePreview website={website} content={content} brand={brand} loading={brandLoading} focus={tab === "content" ? open : null} />
        </div>
      </div>
    </div>
  );
}
