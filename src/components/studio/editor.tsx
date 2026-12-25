"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslations } from "next-intl";
import { ArrowLeft, Check, CloudOff, Copy, Download, Eye, FolderOpen, History, Keyboard, Languages, LayoutGrid, Link2, Loader2, LockOpen, MessageSquare, MessageSquarePlus, Play, Redo2, Search, Share2, SlidersHorizontal, Sparkles, Undo2, Wand2 } from "lucide-react";
import { useSearchParams } from "next/navigation";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Skeleton } from "@/components/ui/skeleton";
import { PlatformLogo } from "@/components/brand/platform-logo";
import { Link, useRouter } from "@/i18n/navigation";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { useApiErrorToast } from "@/hooks/use-api-error";
import { api } from "@/lib/api";
import { can } from "@/lib/permissions";
import { qk } from "@/lib/query-keys";
import { svgToPngDataUrl } from "@/lib/render/export";
import { renderLogoSvg } from "@/lib/render/logo";
import type { IconNode } from "@/lib/render/icons";
import { buildBrand, type BrandLogos } from "@/lib/studio/brand";
import { documentFonts } from "@/lib/studio/doc";
import { imageFiles, prepareImage } from "@/lib/studio/images";
import { renderPage } from "@/lib/studio/render";
import { registerCustomFonts } from "@/lib/studio/custom-fonts";
import { mergeDocs } from "@/lib/studio/merge";
import type { DesignDoc } from "@/lib/studio/types";
import { ApiError } from "@/lib/api/errors";
import { ensureFonts } from "@/lib/studio/text";
import { useWorkspace } from "@/hooks/use-workspace";
import { useStudio } from "@/stores/studio";
import { StudioCanvas } from "./canvas";
import { useDesignThreads } from "./comments";
import { StudioContext, type StudioContextValue } from "./context";
import { ExportDialog } from "./export-dialog";
import { Inspector } from "./inspector";
import { PageStrip } from "./page-strip";
import { PresenceAvatars, useStudioPresence } from "./presence";
import { PresentationMode } from "./presentation";
import { placeImages } from "./placement";
import { ResizeDialog } from "./resize-dialog";
import { SidePanel, type PanelId } from "./side-panel";
import { useStudioShortcuts } from "./use-shortcuts";
import { VariationsDialog } from "./variations-dialog";
import { FindReplaceDialog, PagesGridDialog, ShareDialog, TranslateDialog, VersionsDialog } from "./wave2-dialogs";
import { mapPage } from "@/lib/studio/doc";

// Éditeur plein écran du Studio : chargement de la création et de l'identité du projet,
// sauvegarde automatique (document et aperçu), import de photos (bouton, dépôt, collage).

const SAVE_DELAY_MS = 1500;
const THUMBNAIL_SIZE = 400;
/** Bibliothèque d'icônes (≈ 430 Ko) : lecture bornée, forme vérifiée avant usage. */
const MAX_ICONS_BYTES = 2 * 1024 * 1024;

async function readIconsLibrary(response: Response): Promise<Record<string, IconNode>> {
  const declared = Number(response.headers.get("content-length") ?? 0);
  if ((Number.isFinite(declared) && declared > MAX_ICONS_BYTES) || !response.body) {
    await response.body?.cancel().catch(() => undefined);
    throw new Error("icons trop lourds");
  }
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > MAX_ICONS_BYTES) {
      await reader.cancel().catch(() => undefined);
      throw new Error("icons trop lourds");
    }
    chunks.push(value);
  }
  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  const data: unknown = JSON.parse(new TextDecoder().decode(bytes));
  const icons =
    data && typeof data === "object" ? (data as { icons?: unknown }).icons : null;
  if (!icons || typeof icons !== "object" || Array.isArray(icons)) {
    throw new Error("icons illisibles");
  }
  return icons as Record<string, IconNode>;
}

type SaveState = "saved" | "pending" | "saving" | "error";

/** Logos du projet : déclinaisons du serveur (texte vectorisé), sinon rendues dans le navigateur. */
export function useBrandLogos(lid: string | undefined) {
  const logo = useQuery({ queryKey: qk.logo(lid ?? ""), queryFn: () => api.logos.get(lid!), enabled: Boolean(lid) });
  const variants = useQuery({ queryKey: qk.logoVariants(lid ?? ""), queryFn: () => api.logos.variants(lid!, { transparent: true }), enabled: Boolean(lid), staleTime: 5 * 60_000, retry: false });
  return useMemo<BrandLogos>(() => {
    const list = variants.data?.variants;
    if (list?.length) return Object.fromEntries(list.filter((v) => ["color", "white", "black", "icon", "horizontal", "vertical"].includes(v.id)).map((v) => [v.id, v.svg]));
    const version = logo.data?.current;
    if (!version) return {};
    if (version.svg) return { color: version.svg };
    const render = (variant: "color" | "white" | "black", layout?: "icon") => renderLogoSvg(version.spec, { variant, layout, withBackground: false }).svg;
    return { color: render("color"), white: render("white"), black: render("black"), ...(version.spec.iconId ? { icon: render("color", "icon") } : {}) };
  }, [variants.data, logo.data]);
}

export function StudioEditor({ sdid }: Readonly<{ sdid: string }>) {
  const t = useTranslations("studio");
  const backLabel = t("editor.back");
  const propertiesLabel = t("editor.properties");
  const presentLabel = t("presentation.present");
  const onError = useApiErrorToast();
  const queryClient = useQueryClient();
  const router = useRouter();
  const { workspaces } = useWorkspace();
  const design = useQuery({ queryKey: qk.studioDesign(sdid), queryFn: () => api.studio.get(sdid), staleTime: Infinity, refetchOnWindowFocus: false });
  const pid = design.data?.projectId;
  const project = useQuery({ queryKey: qk.project(pid ?? ""), queryFn: () => api.projects.get(pid!), enabled: Boolean(pid) });
  const logos = useQuery({ queryKey: qk.logos(pid ?? ""), queryFn: () => api.logos.list(pid!), enabled: Boolean(pid) });
  const slogans = useQuery({ queryKey: qk.slogans(pid ?? ""), queryFn: () => api.slogans.list(pid!), enabled: Boolean(pid) && api.isAvailable("slogans") });
  const mainLogo = logos.data?.find((l) => l.isFavorite) ?? logos.data?.[0];
  const brandLogos = useBrandLogos(mainLogo?.id);
  const [icons, setIcons] = useState<Record<string, IconNode> | null>(null);

  const meta = useStudio((s) => s.meta);
  const doc = useStudio((s) => s.doc);
  const revision = useStudio((s) => s.revision);
  const canUndo = useStudio((s) => s.past.length > 0);
  const commentMode = useStudio((s) => s.commentMode);
  const selectionCount = useStudio((s) => s.selection.length);
  const pageIndex = useStudio((s) => s.pageIndex);
  const currentPage = doc?.pages[pageIndex];
  const canRedo = useStudio((s) => s.future.length > 0);

  // Petits écrans : le panneau d'outils s'ouvre en surimpression, fermé au départ.
  const [panel, setPanel] = useState<PanelId | null>(() => {
    if (typeof window !== "undefined" && new URLSearchParams(window.location.search).get("panneau") === "ia") return "generate";
    return typeof window !== "undefined" && window.innerWidth < 768 ? null : "templates";
  });
  const [propertiesOpen, setPropertiesOpen] = useState(false);
  const [dialog, setDialog] = useState<"export" | "resize" | "variations" | "help" | "versions" | "find" | "translate" | "pages" | "share" | null>(null);
  /** Diapositive de départ du mode présentation (null : fermé). */
  const [presenting, setPresenting] = useState<number | null>(null);
  const [saveState, setSaveState] = useState<SaveState>("saved");
  const [nameDraft, setNameDraft] = useState<string | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const frameTarget = useRef<string | null>(null);
  const savedRevision = useRef(0);
  const sessionRef = useRef<string | null>(null);
  /**
   * Dernière version synchronisée avec le serveur : base de la fusion à
   * trois voies quand un autre membre enregistre pendant nos modifications.
   */
  const baseRef = useRef<{ doc: DesignDoc; name: string; updatedAt: string } | null>(null);
  const mergingRef = useRef(false);
  /** Nom du membre qui vient d'enregistrer pendant nos modifications non sauvées. */
  const [remoteUpdate, setRemoteUpdate] = useState<string | null>(null);
  const brandNameRef = useRef<string | undefined>(undefined);
  const saving = useRef<Promise<void> | null>(null);

  const role = workspaces.find((w) => w.id === project.data?.workspaceId)?.role;
  const canEdit = can("content.edit", role);

  // Chargement de la création dans l'éditeur.
  useEffect(() => {
    if (!design.data) return;
    const d = design.data;
    useStudio.getState().load({ id: d.id, projectId: d.projectId, name: d.name, format: d.format }, d.doc);
    savedRevision.current = 0;
    baseRef.current = { doc: d.doc, name: d.name, updatedAt: d.updatedAt };
    void ensureFonts(documentFonts(d.doc));
  }, [design.data]);

  // Bibliothèque d'icônes complète (≈ 90 Ko compressés), chargée après l'affichage.
  useEffect(() => {
    let alive = true;
    fetch("/studio/icons.json", { signal: AbortSignal.timeout(30_000) })
      .then((r) => {
        if (!r.ok) throw new Error(`icons ${r.status}`);
        return readIconsLibrary(r);
      })
      .then((icons) => alive && setIcons(icons))
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, []);

  const projectData = project.data;
  const sloganText = slogans.data?.find((s) => s.isChosen)?.text ?? null;
  const spec = mainLogo?.current.spec ?? projectData?.previewSpec ?? null;
  const brand = useMemo(
    () =>
      projectData
        ? buildBrand({ name: projectData.chosenName?.value ?? projectData.title, slogan: sloganText, sector: projectData.brief?.sector ?? null, spec, logos: brandLogos })
        : null,
    [projectData, sloganText, spec, brandLogos],
  );

  useEffect(() => {
    brandNameRef.current = brand?.name;
  }, [brand?.name]);

  // Polices importées du document : enregistrées pour le canevas dès
  // l'ouverture et à chaque import, sinon le texte retomberait en sans-serif.
  const docFonts = doc?.fonts;
  useEffect(() => {
    void registerCustomFonts(docFonts);
  }, [docFonts]);

  // ─── Sauvegarde automatique ───

  /**
   * Fusion à trois voies avec la version distante (co-édition simultanée) :
   * base synchronisée, nos modifications, version de l'autre membre.
   * Appliquée comme une étape d'historique annulable, puis enregistrée
   * par la sauvegarde en cours. Retourne false si la fusion est impossible.
   */
  const mergeRemote = useCallback(
    async (remoteName?: string): Promise<boolean> => {
      const state = useStudio.getState();
      const base = baseRef.current;
      if (!state.meta || !state.doc || !base || mergingRef.current) return false;
      mergingRef.current = true;
      try {
        const fresh = await api.studio.get(state.meta.id);
        const local = useStudio.getState();
        if (!local.doc || !local.meta) return false;
        const merged = mergeDocs(base.doc, local.doc, fresh.doc);
        const mergedName = local.meta.name !== base.name ? local.meta.name : fresh.name;
        local.change(() => merged.doc);
        if (mergedName !== local.meta.name) useStudio.getState().rename(mergedName);
        baseRef.current = { doc: fresh.doc, name: fresh.name, updatedAt: fresh.updatedAt };
        setRemoteUpdate(null);
        void ensureFonts(documentFonts(merged.doc));
        void registerCustomFonts(merged.doc.fonts);
        toast.success(t("presence.merged", { name: remoteName ?? t("presence.aMember"), count: merged.adopted }));
        if (merged.conflicts > 0) toast.warning(t("presence.mergedConflicts", { count: merged.conflicts }));
        return true;
      } catch {
        return false;
      } finally {
        mergingRef.current = false;
      }
    },
    [t],
  );

  const save = useCallback(async () => {
    if (!canEdit) return;
    // En cas de sauvegarde simultanée d'un autre membre, le serveur répond
    // 409 : on fusionne les deux versions et on réenregistre, borné à
    // quelques tours pour ne jamais boucler.
    for (let attempt = 0; attempt < 5; attempt += 1) {
      const state = useStudio.getState();
      if (!state.doc || !state.meta) return;
      const target = state.revision;
      if (target === savedRevision.current) return;
      const sentDoc = state.doc;
      const sentName = state.meta.name;
      setSaveState("saving");
      try {
        const thumbnail = await svgToPngDataUrl(renderPage(sentDoc, 0, { projectName: brandNameRef.current }), { size: THUMBNAIL_SIZE }).catch(() => undefined);
        const summary = await api.studio.save(state.meta.id, {
          name: sentName,
          doc: sentDoc,
          thumbnail,
          sessionId: sessionRef.current ?? undefined,
          baseUpdatedAt: baseRef.current?.updatedAt || undefined,
        });
        savedRevision.current = target;
        baseRef.current = { doc: sentDoc, name: sentName, updatedAt: summary.updatedAt || baseRef.current?.updatedAt || "" };
        setSaveState(useStudio.getState().revision === target ? "saved" : "pending");
        queryClient.invalidateQueries({ queryKey: qk.studio(state.meta.projectId) });
        return;
      } catch (error) {
        if (error instanceof ApiError && error.status === 409 && (await mergeRemote())) continue;
        setSaveState("error");
        onError(error);
        return;
      }
    }
    setSaveState("error");
  }, [canEdit, mergeRemote, onError, queryClient]);

  const flush = useCallback(async () => {
    if (saving.current) await saving.current;
    saving.current = save();
    await saving.current;
    saving.current = null;
  }, [save]);

  // ─── Collaboration temps réel : présence, curseurs, sauvegardes des autres ───
  const reloadRemote = useCallback(async () => {
    const state = useStudio.getState();
    if (!state.meta) return;
    const page = state.pageIndex;
    try {
      const fresh = await api.studio.get(state.meta.id);
      useStudio.getState().load({ id: fresh.id, projectId: fresh.projectId, name: fresh.name, format: fresh.format }, fresh.doc);
      savedRevision.current = 0;
      baseRef.current = { doc: fresh.doc, name: fresh.name, updatedAt: fresh.updatedAt };
      setSaveState("saved");
      setRemoteUpdate(null);
      const pages = useStudio.getState().doc?.pages.length ?? 1;
      if (page > 0) useStudio.getState().setPage(Math.min(page, pages - 1));
      void ensureFonts(documentFonts(fresh.doc));
    } catch (error) {
      onError(error);
    }
  }, [onError]);

  const presence = useStudioPresence(sdid, pageIndex, selectionCount, (name) => {
    // Rien de non enregistré chez nous : on suit la version des autres en direct.
    // Sinon co-édition : fusion automatique des deux versions, sauf pendant
    // l'édition d'un texte où l'on propose la fusion sans interrompre.
    const state = useStudio.getState();
    if (state.revision === savedRevision.current) {
      toast.success(t("presence.updatedBy", { name }));
      void reloadRemote();
    } else if (state.editingId) {
      setRemoteUpdate(name);
    } else {
      void mergeRemote(name).then((merged) => {
        if (!merged) setRemoteUpdate(name);
      });
    }
  });
  useEffect(() => {
    sessionRef.current = presence.sessionId;
  }, [presence.sessionId]);

  useEffect(() => {
    if (!revision || revision === savedRevision.current || !canEdit) return;
    setSaveState("pending");
    const timer = setTimeout(() => void flush(), SAVE_DELAY_MS);
    return () => clearTimeout(timer);
  }, [revision, flush, canEdit]);

  // Quitter la page avec des modifications non enregistrées.
  useEffect(() => {
    const onBeforeUnload = (event: BeforeUnloadEvent) => {
      if (useStudio.getState().revision !== savedRevision.current) event.preventDefault();
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, []);

  // ─── Photos ───

  const importImages = useCallback(
    async (files: File[], at?: { x: number; y: number }, frameId?: string | null) => {
      if (!files.length) return;
      const toastId = toast.loading(t("uploads.processing", { count: files.length }));
      try {
        const prepared = await Promise.all(files.slice(0, 12).map((file) => prepareImage(file, { preserveAnimation: true })));
        placeImages(prepared, at, frameId);
        toast.success(t("uploads.added", { count: prepared.length }), { id: toastId });
      } catch {
        toast.error(t("uploads.failed"), { id: toastId });
      }
    },
    [t],
  );

  useEffect(() => {
    const onPaste = (event: ClipboardEvent) => {
      const target = event.target;
      if (target instanceof HTMLElement && /^(INPUT|TEXTAREA)$/.test(target.tagName)) return;
      const files = event.clipboardData ? imageFiles(event.clipboardData.items) : [];
      if (!files.length) return;
      event.preventDefault();
      void importImages(files);
    };
    window.addEventListener("paste", onPaste);
    return () => window.removeEventListener("paste", onPaste);
  }, [importImages]);

  const pickImages = useCallback((frameId?: string | null) => {
    frameTarget.current = frameId ?? null;
    fileInput.current?.click();
  }, []);

  const handlers = useMemo(() => ({ onExport: () => setDialog("export"), onHelp: () => setDialog("help"), onPresent: () => setPresenting(useStudio.getState().pageIndex), onFind: () => setDialog("find") }), []);
  useStudioShortcuts(handlers);

  const context = useMemo<StudioContextValue>(
    () => ({
      projectId: pid ?? "",
      brand,
      canEdit,
      icons,
      pickImages,
      flush,
      openPanel: (next) => setPanel(next),
      openDialog: (next) => setDialog(next),
      present: () => setPresenting(useStudio.getState().pageIndex),
    }),
    [pid, brand, canEdit, icons, pickImages, flush],
  );

  if (design.error) {
    return (
      <div className="flex min-h-svh flex-col items-center justify-center gap-4 p-6 text-center">
        <p className="text-lg font-semibold">{t("editor.notFound")}</p>
        <Button render={<Link href="/app" />} nativeButton={false}>
          {backLabel}
        </Button>
      </div>
    );
  }

  if (!doc || !meta || meta.id !== sdid) {
    return (
      <div className="flex h-svh flex-col">
        <div className="flex h-14 items-center gap-3 border-b px-4">
          <Skeleton className="h-6 w-40" />
        </div>
        <output className="flex flex-1 items-center justify-center bg-muted" aria-label={t("editor.loading")}>
          <Loader2 className="size-6 animate-spin text-muted-foreground" />
        </output>
      </div>
    );
  }

  const duplicateDesign = async () => {
    try {
      await flush();
      const copy = await api.studio.duplicate(meta.id);
      queryClient.invalidateQueries({ queryKey: qk.studio(meta.projectId) });
      toast.success(t("editor.duplicated"));
      router.push(`/studio/${copy.id}`);
    } catch (error) {
      onError(error);
    }
  };

  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href);
      toast.success(t("editor.linkCopied"));
    } catch {
      toast.error(t("editor.linkFailed"));
    }
  };

  const commitName = () => {
    const trimmed = (nameDraft ?? "").trim().replace(/\s+/g, " ").slice(0, 120).trimEnd();
    setNameDraft(null);
    if (trimmed && trimmed !== meta.name) useStudio.getState().rename(trimmed);
  };

  return (
    <StudioContext.Provider value={context}>
      <div className="flex h-svh flex-col overflow-hidden bg-background">
        <header className="flex h-14 shrink-0 items-center gap-2 border-b px-3">
          <Button variant="ghost" size="icon" render={<Link href={`/app/projets/${meta.projectId}/studio`} />} nativeButton={false} aria-label={backLabel} title={backLabel}>
            <ArrowLeft />
          </Button>
          <Link href="/app" className="hidden shrink-0 sm:block" aria-label={t("editor.home")}>
            <PlatformLogo withText={false} />
          </Link>
          <div className="mx-1 hidden h-6 w-px bg-border sm:block" />
          <input
            value={nameDraft ?? meta.name}
            onChange={(e) => setNameDraft(e.target.value)}
            onBlur={commitName}
            onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()}
            disabled={!canEdit}
            className="h-8 w-40 min-w-0 rounded-md border border-transparent bg-transparent px-2 text-sm font-semibold outline-none hover:border-input focus:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 sm:w-64"
            aria-label={t("editor.name")}
          />
          <SaveIndicator state={canEdit ? saveState : "saved"} readOnly={!canEdit} />
          <DropdownMenu>
            <DropdownMenuTrigger render={<Button variant="ghost" size="sm" className="max-sm:hidden" />}>
              {t("editor.file")}
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start">
              <DropdownMenuItem onClick={() => void duplicateDesign()} disabled={!canEdit}>
                <Copy />
                {t("editor.duplicate")}
              </DropdownMenuItem>
              <DropdownMenuItem onClick={() => setDialog("export")}>
                <Download />
                {t("editor.export")}
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem onClick={() => setDialog("versions")}>
                <History />
                {t("wave2.file.versions")}
              </DropdownMenuItem>
              <DropdownMenuItem onClick={() => setDialog("find")}>
                <Search />
                {t("wave2.file.find")} (Ctrl+F)
              </DropdownMenuItem>
              <DropdownMenuItem onClick={() => setDialog("translate")} disabled={!canEdit}>
                <Languages />
                {t("wave2.file.translate")}
              </DropdownMenuItem>
              <DropdownMenuItem onClick={() => setDialog("pages")}>
                <LayoutGrid />
                {t("wave2.file.pages")}
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem onClick={() => setPresenting(useStudio.getState().pageIndex)}>
                <Play />
                {presentLabel}
              </DropdownMenuItem>
              <DropdownMenuItem onClick={() => setDialog("resize")} disabled={!canEdit}>
                <Wand2 />
                {t("editor.resize")}
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem onClick={() => setPanel("projects")}>
                <FolderOpen />
                {t("panels.projects")}
              </DropdownMenuItem>
              <DropdownMenuItem onClick={() => setPanel("comments")}>
                <MessageSquare />
                {t("editor.reviews")}
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
          <div className="ml-auto flex items-center gap-2">
            <PresenceAvatars peers={presence.peers} />
            <Button variant="ghost" size="icon" onClick={() => useStudio.getState().undo()} disabled={!canUndo} aria-label={t("editor.undo")} title={`${t("editor.undo")} (Ctrl+Z)`}>
              <Undo2 />
            </Button>
            <Button variant="ghost" size="icon" onClick={() => useStudio.getState().redo()} disabled={!canRedo} aria-label={t("editor.redo")} title={`${t("editor.redo")} (${t("shortcuts.keys.redo")})`}>
              <Redo2 />
            </Button>
            <Button variant="ghost" size="icon" className="hidden md:inline-flex" onClick={() => setDialog("help")} aria-label={t("editor.shortcuts")} title={`${t("editor.shortcuts")} (?)`}>
              <Keyboard />
            </Button>
            <Button
              variant={commentMode ? "default" : "ghost"}
              size="icon"
              onClick={() => useStudio.getState().setCommentMode(!commentMode)}
              aria-pressed={commentMode}
              aria-label={t("editor.comment")}
              title={`${t("editor.comment")} (C)`}
            >
              <MessageSquarePlus />
            </Button>
            <div className="mx-1 h-6 w-px bg-border" />
            <Button variant="outline" onClick={() => setDialog("variations")} disabled={!canEdit} className="hidden sm:inline-flex">
              <Sparkles />
              {t("editor.variations")}
            </Button>
            <Button variant="outline" onClick={() => setDialog("resize")} disabled={!canEdit} className="hidden sm:inline-flex">
              <Wand2 />
              {t("editor.resize")}
            </Button>
            {canEdit && (
              <Button variant="outline" size="icon" className="lg:hidden" onClick={() => setPropertiesOpen(true)} aria-label={propertiesLabel} title={propertiesLabel}>
                <SlidersHorizontal />
              </Button>
            )}
            <Button variant="outline" onClick={() => setPresenting(useStudio.getState().pageIndex)} aria-label={presentLabel} title={`${presentLabel} (Ctrl+Entrée)`}>
              <Play />
              <span className="max-md:hidden">{presentLabel}</span>
            </Button>
            <DropdownMenu>
              <DropdownMenuTrigger render={<Button variant="outline" aria-label={t("editor.share")} />}>
                <Share2 />
                <span className="max-md:hidden">{t("editor.share")}</span>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <DropdownMenuItem onClick={() => setDialog("share")}>
                  <Share2 />
                  {t("wave2.file.shareWhatsappQr")}
                </DropdownMenuItem>
                <DropdownMenuItem onClick={() => void copyLink()}>
                  <Link2 />
                  {t("editor.copyLink")}
                </DropdownMenuItem>
                <p className="max-w-56 px-2 py-1.5 text-[11px] leading-relaxed text-muted-foreground">{t("editor.shareNote")}</p>
                <DropdownMenuSeparator />
                <DropdownMenuItem onClick={() => setPanel("comments")}>
                  <MessageSquare />
                  {t("editor.reviews")}
                </DropdownMenuItem>
                <DropdownMenuItem onClick={() => setPresenting(useStudio.getState().pageIndex)}>
                  <Play />
                  {presentLabel}
                </DropdownMenuItem>
                <DropdownMenuItem onClick={() => setDialog("export")}>
                  <Download />
                  {t("editor.export")}
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
            <Button onClick={() => setDialog("export")} aria-label={t("editor.export")}>
              <Download />
              <span className="max-sm:hidden">{t("editor.export")}</span>
            </Button>
          </div>
        </header>

        <div className="flex min-h-0 flex-1">
          {canEdit ? <SidePanel panel={panel} onPanel={setPanel} /> : <SidePanel panel={panel} onPanel={setPanel} only={["comments"]} />}
          <main className="flex min-w-0 flex-1 flex-col">
            {(currentPage?.locked || currentPage?.hidden) && (
              <div className="flex flex-wrap items-center gap-2 border-b border-amber-300 bg-amber-50 px-3 py-1.5 text-xs text-amber-900 dark:border-amber-900 dark:bg-amber-950/50 dark:text-amber-200" role="status">
                <span className="font-medium">{currentPage.locked ? t("wave2.pageLocked") : t("wave2.pageHidden")}</span>
                {currentPage.locked && canEdit && (
                  <Button
                    variant="outline"
                    size="xs"
                    onClick={() => useStudio.getState().change((d) => mapPage(d, pageIndex, (page) => ({ ...page, locked: false })))}
                  >
                    <LockOpen /> {t("wave2.pagesGrid.unlock")}
                  </Button>
                )}
                {currentPage.hidden && canEdit && (
                  <Button
                    variant="outline"
                    size="xs"
                    onClick={() => useStudio.getState().change((d) => mapPage(d, pageIndex, (page) => ({ ...page, hidden: false })))}
                  >
                    <Eye /> {t("wave2.pagesGrid.show")}
                  </Button>
                )}
              </div>
            )}
            {remoteUpdate && (
              <div className="flex flex-wrap items-center gap-3 border-b border-emerald-300 bg-emerald-50 px-4 py-2 dark:border-emerald-900 dark:bg-emerald-950/50" role="status">
                <p className="min-w-0 flex-1 text-base font-semibold">{t("presence.conflict", { name: remoteUpdate })}</p>
                <Button
                  className="h-14 px-5 text-base font-bold"
                  onClick={() => {
                    const name = remoteUpdate;
                    void mergeRemote(name).then((merged) => {
                      if (merged) void flush();
                    });
                  }}
                >
                  {t("presence.merge")}
                </Button>
                <Button variant="outline" className="h-14 px-5 text-base font-bold" onClick={() => { if (window.confirm(t("presence.reloadConfirm"))) void reloadRemote(); }}>
                  {t("presence.reload")}
                </Button>
                <Button
                  variant="outline"
                  className="h-14 px-5 text-base font-bold"
                  onClick={() => {
                    // Garder la nôtre en connaissance de cause : la base avance
                    // sur leur version, la sauvegarde écrase alors volontairement.
                    const state = useStudio.getState();
                    if (!state.meta) return;
                    void api.studio
                      .get(state.meta.id)
                      .then((fresh) => {
                        baseRef.current = { doc: fresh.doc, name: fresh.name, updatedAt: fresh.updatedAt };
                        setRemoteUpdate(null);
                        void flush();
                      })
                      .catch(onError);
                  }}
                >
                  {t("presence.keepMine")}
                </Button>
              </div>
            )}
            <StudioCanvas onDropFiles={(files, at, frame) => void importImages(files, at, frame)} onRequestImage={(frameId) => pickImages(frameId)} peers={presence.peers} onCursor={presence.reportCursor} />
            <PageStrip />
          </main>
          {canEdit && (
            <aside className="hidden w-[288px] shrink-0 border-l bg-background lg:block" aria-label={propertiesLabel}>
              <Inspector />
            </aside>
          )}
        </div>

        <input
          ref={fileInput}
          type="file"
          aria-label={t("uploads.import")}
          accept="image/png,image/jpeg,image/webp,image/gif,image/avif"
          multiple
          hidden
          onChange={(event) => {
            const files = event.target.files ? imageFiles(event.target.files) : [];
            event.target.value = "";
            void importImages(files, undefined, frameTarget.current);
            frameTarget.current = null;
          }}
        />
        <ExportDialog open={dialog === "export"} onOpenChange={(open) => setDialog(open ? "export" : null)} />
        <ResizeDialog open={dialog === "resize"} onOpenChange={(open) => setDialog(open ? "resize" : null)} />
        <VariationsDialog open={dialog === "variations"} onOpenChange={(open) => setDialog(open ? "variations" : null)} />
        <VersionsDialog open={dialog === "versions"} onOpenChange={(open) => setDialog(open ? "versions" : null)} />
        <FindReplaceDialog open={dialog === "find"} onOpenChange={(open) => setDialog(open ? "find" : null)} />
        <TranslateDialog open={dialog === "translate"} onOpenChange={(open) => setDialog(open ? "translate" : null)} />
        <PagesGridDialog open={dialog === "pages"} onOpenChange={(open) => setDialog(open ? "pages" : null)} />
        <ShareDialog open={dialog === "share"} onOpenChange={(open) => setDialog(open ? "share" : null)} />
        <OpenLinkedThread />
        <OpenPresentation onOpen={() => setPresenting(0)} />
        {presenting !== null && <PresentationMode doc={doc} start={presenting} projectName={brand?.name} onClose={() => setPresenting(null)} />}
        <ShortcutsDialog open={dialog === "help"} onOpenChange={(open) => setDialog(open ? "help" : null)} />
        {canEdit && (
          <Sheet open={propertiesOpen} onOpenChange={setPropertiesOpen}>
            <SheetContent side="right" className="w-[300px] gap-0 p-0 lg:hidden">
              <SheetHeader className="border-b">
                <SheetTitle>{propertiesLabel}</SheetTitle>
              </SheetHeader>
              <div className="min-h-0 flex-1">
                <Inspector />
              </div>
            </SheetContent>
          </Sheet>
        )}
      </div>
    </StudioContext.Provider>
  );
}

/** Lien « ?presenter=1 » (liste des créations) : présentation ouverte dès le chargement. */
function OpenPresentation({ onOpen }: Readonly<{ onOpen(): void }>) {
  const params = useSearchParams();
  const done = useRef(false);
  const wanted = params.get("presenter") === "1";
  useEffect(() => {
    if (done.current || !wanted) return;
    done.current = true;
    onOpen();
  }, [wanted, onOpen]);
  return null;
}

/** Lien de notification « ?commentaire=… » : ouvre le fil sur sa page. */
function OpenLinkedThread() {
  const params = useSearchParams();
  const wanted = params.get("commentaire");
  const { threads } = useDesignThreads();
  const done = useRef(false);
  useEffect(() => {
    if (done.current || !wanted) return;
    const thread = threads.find((th) => th.root.id === wanted || th.replies.some((r) => r.id === wanted));
    if (!thread) return;
    done.current = true;
    const state = useStudio.getState();
    const index = state.doc?.pages.findIndex((p) => p.id === thread.root.anchor?.pageId) ?? -1;
    if (index >= 0) state.setPage(index);
    state.openThread(thread.root.id);
  }, [wanted, threads]);
  return null;
}

function SaveIndicator({ state, readOnly }: Readonly<{ state: SaveState; readOnly: boolean }>) {
  const t = useTranslations("studio.editor");
  if (readOnly) return <span className="rounded-full bg-muted px-2 py-0.5 text-[11px] text-muted-foreground">{t("readOnly")}</span>;
  const content = {
    saved: { icon: <Check className="size-3.5" />, label: t("saved") },
    pending: { icon: <span className="size-1.5 rounded-full bg-amber-500" />, label: t("pending") },
    saving: { icon: <Loader2 className="size-3.5 animate-spin" />, label: t("saving") },
    error: { icon: <CloudOff className="size-3.5 text-destructive" />, label: t("saveError") },
  }[state];
  return (
    <output className="hidden items-center gap-1.5 text-xs text-muted-foreground md:flex" aria-live="polite">
      {content.icon}
      {content.label}
    </output>
  );
}

const SHORTCUTS = [
  "undo",
  "redo",
  "clipboard",
  "duplicate",
  "selectAll",
  "delete",
  "nudge",
  "nudgeMore",
  "order",
  "lock",
  "hide",
  "edit",
  "deselect",
  "altDrag",
  "shiftDrag",
  "pan",
  "zoom",
  "fit",
  "zoomSelection",
  "export",
  "present",
  "comment",
  "pages",
] as const;

function ShortcutsDialog({ open, onOpenChange }: Readonly<{ open: boolean; onOpenChange(open: boolean): void }>) {
  const t = useTranslations("studio.shortcuts");
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{t("title")}</DialogTitle>
        </DialogHeader>
        <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 text-xs">
          {SHORTCUTS.map((id) => (
            <div key={id} className="contents">
              <dt>
                <kbd className="rounded border bg-muted px-1.5 py-0.5 font-mono text-[11px]">{t(`keys.${id}`)}</kbd>
              </dt>
              <dd className="text-muted-foreground">{t(`actions.${id}`)}</dd>
            </div>
          ))}
        </dl>
      </DialogContent>
    </Dialog>
  );
}
