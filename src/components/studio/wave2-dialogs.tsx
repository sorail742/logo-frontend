"use client";

import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useLocale, useTranslations } from "next-intl";
import { ArrowDown, ArrowUp, ChevronLeft, ChevronRight, Copy, Eye, EyeOff, Globe, History, Languages, Loader2, Lock, LockOpen, MessageCircle, Replace, Rocket, RotateCcw, Search, WifiOff } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { useApiErrorToast } from "@/hooks/use-api-error";
import { useRouter } from "@/i18n/navigation";
import { api } from "@/lib/api";
import { slugify } from "@/lib/format";
import { qk } from "@/lib/query-keys";
import { downloadBlob, svgToPngBlob } from "@/lib/render/export";
import { qrSvg } from "@/lib/render/qr";
import { documentFonts, mapPage } from "@/lib/studio/doc";
import { renderPage } from "@/lib/studio/render";
import { ensureFonts, relayout } from "@/lib/studio/text";
import { findOccurrences, replaceAllOccurrences, replaceOccurrence } from "@/lib/studio/wave2";
import { useStudio } from "@/stores/studio";
import { cn } from "@/lib/utils";
import { useStudioContext } from "./context";
import { PageThumb } from "./panels/templates-panel";

// Dialogues de la 2e vague : versions, chercher/remplacer, traduction,
// grille des pages, partage WhatsApp + QR.

type DialogProps = { open: boolean; onOpenChange(open: boolean): void };

// ─── Historique des versions ───

export function VersionsDialog({ open, onOpenChange }: DialogProps) {
  const t = useTranslations("studio.wave2.versions");
  const onError = useApiErrorToast();
  const queryClient = useQueryClient();
  const router = useRouter();
  const { flush } = useStudioContext();
  const meta = useStudio((s) => s.meta);
  const [confirmId, setConfirmId] = useState<string | null>(null);
  const versions = useQuery({
    queryKey: qk.studioVersions(meta?.id ?? ""),
    queryFn: () => api.studio.versions(meta!.id),
    enabled: open && Boolean(meta),
  });

  const restore = useMutation({
    mutationFn: async (vid: string) => {
      await flush();
      return api.studio.restoreVersion(meta!.id, vid);
    },
    onSuccess: (design) => {
      useStudio.getState().load({ id: design.id, projectId: design.projectId, name: design.name, format: design.format }, design.doc);
      queryClient.invalidateQueries({ queryKey: qk.studioDesign(design.id) });
      queryClient.invalidateQueries({ queryKey: qk.studio(design.projectId) });
      queryClient.invalidateQueries({ queryKey: qk.studioVersions(design.id) });
      toast.success(t("restored"));
      setConfirmId(null);
      onOpenChange(false);
    },
    onError,
  });
  const duplicate = useMutation({
    mutationFn: async (vid: string) => {
      await flush();
      return api.studio.duplicateVersion(meta!.id, vid);
    },
    onSuccess: (copy) => {
      queryClient.invalidateQueries({ queryKey: qk.studio(copy.projectId) });
      toast.success(t("duplicated"));
      onOpenChange(false);
      router.push(`/studio/${copy.id}`);
    },
    onError,
  });

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <History className="size-5 text-primary" aria-hidden="true" />
            {t("title")}
          </DialogTitle>
          <DialogDescription>{t("description")}</DialogDescription>
        </DialogHeader>
        {versions.isPending ? (
          <p className="flex items-center gap-2 py-6 text-sm text-muted-foreground">
            <Loader2 className="size-4 animate-spin" /> {t("loading")}
          </p>
        ) : versions.isError ? (
          <p className="rounded-lg border border-dashed p-4 text-sm text-muted-foreground">{t("error")}</p>
        ) : !versions.data?.length ? (
          <p className="rounded-lg border border-dashed p-4 text-sm text-muted-foreground">{t("empty")}</p>
        ) : (
          <ul className="grid max-h-[55svh] gap-2 overflow-y-auto pr-1">
            {versions.data.map((version, index) => (
              <li key={version.id} className="rounded-xl border p-3">
                <div className="flex flex-wrap items-center gap-2">
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium">
                      {version.name}
                      {index === 0 && <span className="ml-2 rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-medium text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300">{t("latest")}</span>}
                    </p>
                    <p className="text-xs text-muted-foreground">
                      {new Date(version.createdAt).toLocaleString()} · {t("pages", { count: version.pageCount })}
                    </p>
                  </div>
                  <Button variant="outline" size="sm" disabled={duplicate.isPending || restore.isPending} onClick={() => duplicate.mutate(version.id)}>
                    <Copy /> {t("duplicate")}
                  </Button>
                  <Button size="sm" disabled={restore.isPending} onClick={() => setConfirmId(version.id)}>
                    <RotateCcw /> {t("restore")}
                  </Button>
                </div>
                {confirmId === version.id && (
                  <div className="mt-3 grid gap-2 rounded-lg bg-amber-50 p-3 dark:bg-amber-950/40">
                    <p className="text-xs leading-relaxed">{t("confirmBody")}</p>
                    <div className="flex justify-end gap-2">
                      <Button variant="outline" size="sm" onClick={() => setConfirmId(null)}>
                        {t("cancel")}
                      </Button>
                      <Button size="sm" disabled={restore.isPending} onClick={() => restore.mutate(version.id)}>
                        {restore.isPending && <Loader2 className="animate-spin" />}
                        {t("confirmRestore")}
                      </Button>
                    </div>
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
      </DialogContent>
    </Dialog>
  );
}

// ─── Chercher / remplacer ───

export function FindReplaceDialog({ open, onOpenChange }: DialogProps) {
  const t = useTranslations("studio.wave2.find");
  const doc = useStudio((s) => s.doc);
  const [query, setQuery] = useState("");
  const [replacement, setReplacement] = useState("");
  const [caseSensitive, setCaseSensitive] = useState(false);
  const [cursor, setCursor] = useState(0);
  const occurrences = useMemo(() => (doc ? findOccurrences(doc, query, caseSensitive) : []), [doc, query, caseSensitive]);
  const current = occurrences.length ? Math.min(cursor, occurrences.length - 1) : 0;

  const go = (index: number) => {
    if (!occurrences.length) return;
    const wrapped = ((index % occurrences.length) + occurrences.length) % occurrences.length;
    setCursor(wrapped);
    const hit = occurrences[wrapped]!;
    const state = useStudio.getState();
    if (state.pageIndex !== hit.pageIndex) state.setPage(hit.pageIndex);
    state.select([hit.elementId]);
  };

  const replaceOne = () => {
    const hit = occurrences[current];
    if (!hit || !doc) return;
    if (doc.pages[hit.pageIndex]?.locked) {
      toast.error(t("lockedPage"));
      return;
    }
    useStudio.getState().change((d) => replaceOccurrence(d, hit, query, replacement, caseSensitive));
    toast.success(t("replacedOne"));
  };
  const replaceAll = () => {
    if (!doc) return;
    const result = replaceAllOccurrences(doc, query, replacement, caseSensitive);
    if (!result.count) {
      toast.error(t("noneReplaced"));
      return;
    }
    useStudio.getState().change(() => result.doc);
    setCursor(0);
    toast.success(t("replacedAll", { count: result.count }));
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Search className="size-5 text-primary" aria-hidden="true" />
            {t("title")}
          </DialogTitle>
          <DialogDescription>{t("description")}</DialogDescription>
        </DialogHeader>
        <div className="grid gap-3">
          <label className="grid gap-1.5 text-xs font-semibold">
            {t("search")}
            <Input
              autoFocus
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setCursor(0);
              }}
              onKeyDown={(e) => e.key === "Enter" && go(current + 1)}
              placeholder={t("searchPlaceholder")}
            />
          </label>
          <label className="grid gap-1.5 text-xs font-semibold">
            {t("replaceWith")}
            <Input value={replacement} onChange={(e) => setReplacement(e.target.value)} placeholder={t("replacePlaceholder")} />
          </label>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <label className="flex items-center gap-2 text-xs">
              <Switch checked={caseSensitive} onCheckedChange={setCaseSensitive} aria-label={t("caseSensitive")} />
              {t("caseSensitive")}
            </label>
            <p className="text-xs font-medium tabular-nums" aria-live="polite">
              {query ? t("count", { current: occurrences.length ? current + 1 : 0, total: occurrences.length }) : t("typeToSearch")}
            </p>
          </div>
          {occurrences[current] && (
            <p className="rounded-lg bg-muted/70 px-3 py-2 text-xs leading-relaxed">
              <span className="font-semibold">{t("page", { number: occurrences[current].pageIndex + 1 })}</span> · …{occurrences[current].excerpt}…
            </p>
          )}
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" size="sm" disabled={!occurrences.length} onClick={() => go(current - 1)}>
              <ArrowUp /> {t("previous")}
            </Button>
            <Button variant="outline" size="sm" disabled={!occurrences.length} onClick={() => go(current + 1)}>
              <ArrowDown /> {t("next")}
            </Button>
            <Button variant="outline" size="sm" disabled={!occurrences.length} onClick={replaceOne}>
              <Replace /> {t("replaceOne")}
            </Button>
            <Button size="sm" className="ml-auto" disabled={!occurrences.length} onClick={replaceAll}>
              {t("replaceAll")}
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

// ─── Traduire le design ───

export function TranslateDialog({ open, onOpenChange }: DialogProps) {
  const t = useTranslations("studio.wave2.translate");
  const locale = useLocale();
  const onError = useApiErrorToast();
  const { projectId } = useStudioContext();
  const doc = useStudio((s) => s.doc);
  const [target, setTarget] = useState<"fr" | "en">(locale === "en" ? "fr" : "en");
  const [result, setResult] = useState<{ before: { id: string; pageIndex: number; text: string }[]; after: string[]; provider: string; demo: boolean } | null>(null);

  const collect = () =>
    (doc?.pages.flatMap((page, pageIndex) =>
      page.elements.filter((el) => el.type === "text" && el.text.trim()).map((el) => ({ id: el.id, pageIndex, text: (el as { text: string }).text })),
    ) ?? []).slice(0, 200);

  const run = useMutation({
    mutationFn: async () => {
      const before = collect();
      if (!before.length) throw new Error(t("noText"));
      if (before.some((item) => item.text.trim().length > 500)) throw new Error(t("textTooLong"));
      // Le serveur accepte 80 textes par appel : envoi par lots, ordre
      // conservé, badge honnête si un lot retombe sur le repli local.
      const after: string[] = [];
      let provider = "local";
      let demo = false;
      for (let i = 0; i < before.length; i += 80) {
        const batch = before.slice(i, i + 80);
        const translated = await api.studio.translate(projectId, { texts: batch.map((item) => item.text), target });
        after.push(...translated.texts);
        provider = translated.provider;
        demo = demo || translated.demo;
      }
      return { before, after, provider: demo ? "local" : provider, demo };
    },
    onSuccess: setResult,
    onError,
  });

  const apply = () => {
    if (!result) return;
    const byId = new Map(result.before.map((item, i) => [item.id, result.after[i] ?? item.text]));
    useStudio.getState().change((d) => ({
      ...d,
      pages: d.pages.map((page) =>
        page.locked
          ? page
          : { ...page, elements: page.elements.map((el) => (el.type === "text" && byId.has(el.id) ? relayout({ ...el, text: byId.get(el.id)! }) : el)) },
      ),
    }));
    toast.success(t("applied"));
    setResult(null);
    onOpenChange(false);
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next) setResult(null);
        onOpenChange(next);
      }}
    >
      <DialogContent className="sm:max-w-xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Languages className="size-5 text-primary" aria-hidden="true" />
            {t("title")}
          </DialogTitle>
          <DialogDescription>{t("description")}</DialogDescription>
        </DialogHeader>
        <div className="grid gap-3">
          <div className="grid grid-cols-2 gap-1 rounded-lg bg-muted p-0.5 text-xs" role="radiogroup" aria-label={t("target")}>
            {(["fr", "en"] as const).map((value) => (
              <button
                key={value}
                type="button"
                role="radio"
                aria-checked={target === value}
                onClick={() => {
                  setTarget(value);
                  setResult(null);
                }}
                className={cn("rounded-md py-2 font-medium transition", target === value ? "bg-background shadow-sm" : "text-muted-foreground")}
              >
                {t(value === "fr" ? "toFrench" : "toEnglish")}
              </button>
            ))}
          </div>
          {!result ? (
            <Button onClick={() => run.mutate()} disabled={run.isPending || !doc}>
              {run.isPending ? <Loader2 className="animate-spin" /> : <Languages />}
              {run.isPending ? t("working") : t("preview")}
            </Button>
          ) : (
            <>
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs font-semibold">{t("previewTitle", { count: result.before.length })}</p>
                <span
                  className={
                    result.demo
                      ? "rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-medium text-amber-800 dark:bg-amber-950 dark:text-amber-300"
                      : "rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-medium text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300"
                  }
                >
                  {result.demo ? t("fallbackBadge") : t("aiBadge", { provider: result.provider })}
                </span>
              </div>
              <ul className="grid max-h-[45svh] gap-2 overflow-y-auto pr-1">
                {result.before.map((item, i) => (
                  <li key={item.id} className="grid gap-1 rounded-lg border p-2.5 text-xs sm:grid-cols-2">
                    <p className="leading-relaxed whitespace-pre-wrap text-muted-foreground">
                      <span className="mb-0.5 block font-semibold text-foreground">{t("before")} · {t("page", { number: item.pageIndex + 1 })}</span>
                      {item.text}
                    </p>
                    <p className="leading-relaxed whitespace-pre-wrap">
                      <span className="mb-0.5 block font-semibold">{t("after")}</span>
                      {result.after[i]}
                    </p>
                  </li>
                ))}
              </ul>
              <p className="text-[11px] leading-relaxed text-muted-foreground">{t("undoHint")}</p>
            </>
          )}
        </div>
        {result && (
          <DialogFooter>
            <Button variant="outline" onClick={() => setResult(null)}>
              {t("back")}
            </Button>
            <Button onClick={apply}>{t("apply")}</Button>
          </DialogFooter>
        )}
      </DialogContent>
    </Dialog>
  );
}

// ─── Vue grille des pages ───

export function PagesGridDialog({ open, onOpenChange }: DialogProps) {
  const t = useTranslations("studio.wave2.pagesGrid");
  const tp = useTranslations("studio.pages");
  const doc = useStudio((s) => s.doc);
  const pageIndex = useStudio((s) => s.pageIndex);
  const [dragIndex, setDragIndex] = useState<number | null>(null);
  if (!doc) return null;
  const state = useStudio.getState();
  const patch = (index: number, values: { name?: string; hidden?: boolean; locked?: boolean }, merge?: string) =>
    state.change((d) => mapPage(d, index, (page) => ({ ...page, ...values })), merge ? { merge } : "push");

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90svh] overflow-y-auto sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle>{t("title")}</DialogTitle>
          <DialogDescription>{t("description")}</DialogDescription>
        </DialogHeader>
        <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          {doc.pages.map((page, index) => (
            <li
              key={page.id}
              onDragStart={() => setDragIndex(index)}
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => {
                e.preventDefault();
                if (dragIndex !== null && dragIndex !== index) state.movePage(dragIndex, index);
                setDragIndex(null);
              }}
              onDragEnd={() => setDragIndex(null)}
              className={cn("grid gap-2 rounded-xl border p-2", index === pageIndex && "border-primary ring-1 ring-primary", page.hidden && "opacity-60")}
            >
              <button
                type="button"
                draggable
                onClick={() => {
                  state.setPage(index);
                  onOpenChange(false);
                }}
                className="relative block overflow-hidden rounded-lg border bg-white text-left focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
                aria-label={tp("page", { number: index + 1 })}
              >
                <PageThumb doc={doc} page={page} width={220} />
                <span className="absolute bottom-1 left-1 rounded bg-black/55 px-1.5 py-0.5 text-[10px] font-medium text-white">{index + 1}</span>
                {page.hidden && (
                  <span className="absolute top-1 left-1 flex items-center gap-1 rounded bg-amber-500 px-1.5 py-0.5 text-[10px] font-medium text-white">
                    <EyeOff className="size-3" /> {t("hidden")}
                  </span>
                )}
                {page.locked && (
                  <span className="absolute top-1 right-1 flex items-center gap-1 rounded bg-neutral-900/80 px-1.5 py-0.5 text-[10px] font-medium text-white">
                    <Lock className="size-3" /> {t("locked")}
                  </span>
                )}
              </button>
              <Input
                value={page.name ?? ""}
                onChange={(e) => patch(index, { name: e.target.value || undefined }, `grid-page-name-${index}`)}
                placeholder={tp("page", { number: index + 1 })}
                aria-label={t("pageTitle", { number: index + 1 })}
                className="h-8 text-xs"
              />
              <div className="flex items-center gap-1">
                <Button variant="ghost" size="icon-sm" disabled={index === 0} onClick={() => state.movePage(index, index - 1)} aria-label={tp("moveLeft")} title={tp("moveLeft")}>
                  <ChevronLeft />
                </Button>
                <Button variant="ghost" size="icon-sm" disabled={index === doc.pages.length - 1} onClick={() => state.movePage(index, index + 1)} aria-label={tp("moveRight")} title={tp("moveRight")}>
                  <ChevronRight />
                </Button>
                <Button
                  variant={page.hidden ? "default" : "ghost"}
                  size="icon-sm"
                  onClick={() => patch(index, { hidden: !page.hidden })}
                  aria-pressed={Boolean(page.hidden)}
                  aria-label={page.hidden ? t("show") : t("hide")}
                  title={page.hidden ? t("show") : t("hide")}
                >
                  {page.hidden ? <EyeOff /> : <Eye />}
                </Button>
                <Button
                  variant={page.locked ? "default" : "ghost"}
                  size="icon-sm"
                  onClick={() => patch(index, { locked: !page.locked })}
                  aria-pressed={Boolean(page.locked)}
                  aria-label={page.locked ? t("unlock") : t("lock")}
                  title={page.locked ? t("unlock") : t("lock")}
                >
                  {page.locked ? <Lock /> : <LockOpen />}
                </Button>
              </div>
            </li>
          ))}
        </ul>
      </DialogContent>
    </Dialog>
  );
}

// ─── Partager : WhatsApp + QR ───

export function ShareDialog({ open, onOpenChange }: DialogProps) {
  const t = useTranslations("studio.wave2.share");
  const te = useTranslations("studio.editor");
  const locale = useLocale();
  const onError = useApiErrorToast();
  const queryClient = useQueryClient();
  const { brand, flush } = useStudioContext();
  const doc = useStudio((s) => s.doc);
  const meta = useStudio((s) => s.meta);
  const pageIndex = useStudio((s) => s.pageIndex);
  const [busy, setBusy] = useState(false);
  const [webPassword, setWebPassword] = useState("");
  const [webDomain, setWebDomain] = useState("");
  const link = typeof window !== "undefined" ? window.location.href : "";
  const qr = useMemo(() => {
    if (!open || !link) return "";
    try {
      return qrSvg(link, { color: "#065f46" });
    } catch {
      return "";
    }
  }, [open, link]);
  const website = useQuery({
    queryKey: qk.studioWebsite(meta?.id ?? ""),
    queryFn: () => api.studio.webStatus(meta!.id),
    enabled: open && Boolean(meta),
  });
  const publishWeb = useMutation({
    mutationFn: async () => {
      await flush();
      return api.studio.publishWeb(meta!.id);
    },
    onSuccess: (state) => {
      queryClient.setQueryData(qk.studioWebsite(meta!.id), state);
      toast.success(t("webDone"));
    },
    onError,
  });
  const unpublishWeb = useMutation({
    mutationFn: () => api.studio.unpublishWeb(meta!.id),
    onSuccess: (state) => {
      queryClient.setQueryData(qk.studioWebsite(meta!.id), state);
      toast.success(t("webOff"));
    },
    onError,
  });
  const saveWebPassword = useMutation({
    mutationFn: (password: string | null) => api.studio.setWebPassword(meta!.id, password),
    onSuccess: (state, password) => {
      queryClient.setQueryData(qk.studioWebsite(meta!.id), state);
      setWebPassword("");
      toast.success(password === null ? t("webPasswordOff") : t("webPasswordDone"));
    },
    onError,
  });
  const saveWebDomain = useMutation({
    mutationFn: (domain: string | null) => api.studio.setWebDomain(meta!.id, domain),
    onSuccess: (state, domain) => {
      queryClient.setQueryData(qk.studioWebsite(meta!.id), state);
      setWebDomain("");
      toast.success(domain === null ? t("webDomainOff") : t("webDomainDone"));
    },
    onError,
  });
  const verifyWebDomain = useMutation({
    mutationFn: () => api.studio.verifyWebDomain(meta!.id),
    onSuccess: (state) => {
      queryClient.setQueryData(qk.studioWebsite(meta!.id), state);
      toast.success(t("webDomainVerifiedDone"));
    },
    onError,
  });
  if (!doc || !meta) return null;
  const web = website.data;
  const webUrl = web?.slug && typeof window !== "undefined" ? `${window.location.origin}${locale === "fr" ? "" : `/${locale}`}/creation/${web.slug}` : "";

  const sendWhatsApp = async () => {
    setBusy(true);
    try {
      await ensureFonts(documentFonts(doc));
      const svg = renderPage(doc, pageIndex, { projectName: brand?.name });
      const blob = await svgToPngBlob(svg, { size: Math.max(doc.width, doc.height), type: "image/jpeg", quality: 0.92 });
      downloadBlob(blob, `${slugify(meta.name) || "creation"}-page-${pageIndex + 1}.jpg`);
      const text = t("whatsappText", { name: meta.name });
      window.open(`https://wa.me/?text=${encodeURIComponent(text)}`, "_blank", "noopener,noreferrer");
      toast.success(t("whatsappReady"));
    } catch {
      toast.error(t("whatsappFailed"));
    } finally {
      setBusy(false);
    }
  };

  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(link);
      toast.success(te("linkCopied"));
    } catch {
      toast.error(te("linkFailed"));
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{te("share")}</DialogTitle>
          <DialogDescription>{te("shareNote")}</DialogDescription>
        </DialogHeader>
        <div className="grid gap-4">
          <div className="grid gap-3 rounded-xl border bg-white p-4 dark:bg-transparent">
            <p className="flex items-center gap-2 text-base font-black"><Globe className="size-5 text-emerald-700" aria-hidden="true" />{t("webTitle")}</p>
            <p className="text-sm leading-relaxed text-muted-foreground">{t("webHelp")}</p>
            {web?.published && webUrl ? (
              <>
                <p className="flex flex-wrap items-center gap-2 text-sm font-semibold">
                  <span className="rounded-full bg-emerald-100 px-3 py-1 text-emerald-900 dark:bg-emerald-950 dark:text-emerald-200">{t("webPublished")}</span>
                  <span className="text-muted-foreground">{t("webViews", { count: web.views })}</span>
                </p>
                <p className="break-all rounded-lg bg-[#fbfaf6] px-3 py-2 text-sm font-medium dark:bg-white/5">{webUrl}</p>
                {web.dirty && <p className="text-sm font-medium text-amber-700 dark:text-amber-400">{t("webDirty")}</p>}
                <div className="grid gap-2 sm:grid-cols-2">
                  <Button className="h-14 text-base font-bold" onClick={() => window.open(webUrl, "_blank", "noopener,noreferrer")}>{t("webOpen")}</Button>
                  <Button variant="outline" className="h-14 text-base font-bold" onClick={() => void navigator.clipboard.writeText(webUrl).then(() => toast.success(te("linkCopied")), () => toast.error(te("linkFailed")))}>{t("webCopy")}</Button>
                  <Button variant="outline" className="h-14 text-base font-bold" onClick={() => window.open(`https://wa.me/?text=${encodeURIComponent(t("webWhatsappText", { name: meta.name, url: webUrl }))}`, "_blank", "noopener,noreferrer")}><MessageCircle />{t("webWhatsapp")}</Button>
                  {web.dirty ? (
                    <Button className="h-14 bg-amber-500 text-base font-bold text-amber-950 hover:bg-amber-400" disabled={publishWeb.isPending} onClick={() => publishWeb.mutate()}>{publishWeb.isPending ? <Loader2 className="animate-spin" /> : <Rocket />}{t("webRepublish")}</Button>
                  ) : (
                    <Button variant="ghost" className="h-14 text-base font-bold" disabled={unpublishWeb.isPending} onClick={() => unpublishWeb.mutate()}>{unpublishWeb.isPending ? <Loader2 className="animate-spin" /> : <WifiOff />}{t("webUnpublish")}</Button>
                  )}
                </div>
                {web.dirty && (
                  <Button variant="ghost" className="h-14 text-base font-bold" disabled={unpublishWeb.isPending} onClick={() => unpublishWeb.mutate()}><WifiOff />{t("webUnpublish")}</Button>
                )}
                <div className="grid gap-2 border-t pt-3">
                  <p className="flex items-center gap-2 text-base font-black"><Lock className="size-5 text-emerald-700" aria-hidden="true" />{t("webPasswordTitle")}</p>
                  <p className="text-sm leading-relaxed text-muted-foreground">{t("webPasswordHelp")}</p>
                  {web.passwordProtected && (
                    <p><span className="rounded-full bg-amber-100 px-3 py-1 text-sm font-semibold text-amber-900 dark:bg-amber-950 dark:text-amber-200">{t("webPasswordOn")}</span></p>
                  )}
                  <Input
                    type="password"
                    autoComplete="new-password"
                    maxLength={72}
                    value={webPassword}
                    onChange={(event) => setWebPassword(event.target.value)}
                    placeholder={t("webPasswordPlaceholder")}
                    aria-label={t("webPasswordTitle")}
                    className="h-14 text-base"
                  />
                  <Button className="h-14 text-base font-bold" disabled={saveWebPassword.isPending || webPassword.length < 4} onClick={() => saveWebPassword.mutate(webPassword)}>
                    {saveWebPassword.isPending ? <Loader2 className="animate-spin" /> : <Lock />}
                    {web.passwordProtected ? t("webPasswordChange") : t("webPasswordSet")}
                  </Button>
                  {web.passwordProtected && (
                    <Button variant="ghost" className="h-14 text-base font-bold" disabled={saveWebPassword.isPending} onClick={() => saveWebPassword.mutate(null)}>
                      <LockOpen />{t("webPasswordRemove")}
                    </Button>
                  )}
                </div>
                <div className="grid gap-2 border-t pt-3">
                  <p className="flex items-center gap-2 text-base font-black"><Globe className="size-5 text-emerald-700" aria-hidden="true" />{t("webDomainTitle")}</p>
                  <p className="text-sm leading-relaxed text-muted-foreground">{t("webDomainHelp")}</p>
                  {web.domain && (
                    <p className="flex flex-wrap items-center gap-2">
                      <span className={web.domainVerified ? "rounded-full bg-emerald-100 px-3 py-1 text-sm font-semibold text-emerald-900 dark:bg-emerald-950 dark:text-emerald-200" : "rounded-full bg-amber-100 px-3 py-1 text-sm font-semibold text-amber-900 dark:bg-amber-950 dark:text-amber-200"}>
                        {web.domainVerified ? t("webDomainVerified") : t("webDomainAttached")}
                      </span>
                      <span className="break-all text-sm font-bold">{web.domain}</span>
                    </p>
                  )}
                  {web.domain && !web.domainVerified && web.domainTxtHost && web.domainTxtValue && (
                    <div className="grid gap-2 rounded-lg bg-[#fbfaf6] p-3 dark:bg-white/5">
                      <p className="text-sm leading-relaxed text-muted-foreground">{t("webDomainTxtHelp")}</p>
                      {([[t("webDomainTxtName"), web.domainTxtHost], [t("webDomainTxtValue"), web.domainTxtValue]] as const).map(([label, value]) => (
                        <div key={label} className="grid gap-1">
                          <span className="text-xs font-bold uppercase tracking-wide text-muted-foreground">{label}</span>
                          <div className="flex min-w-0 items-stretch gap-2">
                            <code className="min-w-0 flex-1 break-all rounded-md bg-white px-3 py-2 text-sm dark:bg-black/30">{value}</code>
                            <Button variant="outline" className="h-14 shrink-0 text-base font-bold" onClick={() => void navigator.clipboard.writeText(value).then(() => toast.success(te("linkCopied")), () => toast.error(te("linkFailed")))}>{t("webDomainCopy")}</Button>
                          </div>
                        </div>
                      ))}
                      <Button className="h-14 text-base font-bold" disabled={verifyWebDomain.isPending} onClick={() => verifyWebDomain.mutate()}>
                        {verifyWebDomain.isPending ? <Loader2 className="animate-spin" /> : <Globe />}{t("webDomainVerify")}
                      </Button>
                    </div>
                  )}
                  {web.domainVerified && web.domain && (
                    <Button className="h-14 text-base font-bold" onClick={() => window.open(`https://${web.domain}`, "_blank", "noopener,noreferrer")}>{t("webDomainOpen")}</Button>
                  )}
                  <Input
                    type="text"
                    inputMode="url"
                    autoComplete="off"
                    maxLength={253}
                    value={webDomain}
                    onChange={(event) => setWebDomain(event.target.value)}
                    placeholder={t("webDomainPlaceholder")}
                    aria-label={t("webDomainTitle")}
                    className="h-14 text-base"
                  />
                  <Button className="h-14 text-base font-bold" disabled={saveWebDomain.isPending || webDomain.trim().length < 4} onClick={() => saveWebDomain.mutate(webDomain.trim())}>
                    {saveWebDomain.isPending ? <Loader2 className="animate-spin" /> : <Globe />}
                    {web.domain ? t("webDomainChange") : t("webDomainAttach")}
                  </Button>
                  {web.domain && (
                    <Button variant="ghost" className="h-14 text-base font-bold" disabled={saveWebDomain.isPending} onClick={() => saveWebDomain.mutate(null)}>
                      <WifiOff />{t("webDomainRemove")}
                    </Button>
                  )}
                </div>
              </>
            ) : (
              <Button className="h-14 text-base font-bold" disabled={publishWeb.isPending || website.isPending} onClick={() => publishWeb.mutate()}>
                {publishWeb.isPending ? <Loader2 className="animate-spin" /> : <Rocket />}
                {t("webPublish")}
              </Button>
            )}
          </div>
          <div className="grid gap-2 rounded-xl border bg-white p-4 dark:bg-transparent">
            <Button onClick={() => void sendWhatsApp()} disabled={busy} className="bg-emerald-700 text-white hover:bg-emerald-800">
              {busy ? <Loader2 className="animate-spin" /> : <MessageCircle />}
              {t("whatsapp")}
            </Button>
            <p className="text-[11px] leading-relaxed text-muted-foreground">{t("whatsappHelp")}</p>
          </div>
          <div className="flex items-center gap-4">
            {qr && <div className="size-32 shrink-0 rounded-xl border bg-white p-2 [&>svg]:size-full" dangerouslySetInnerHTML={{ __html: qr }} aria-label={t("qrLabel")} role="img" />}
            <div className="grid gap-2">
              <p className="text-sm font-semibold">{t("qrTitle")}</p>
              <p className="text-xs leading-relaxed text-muted-foreground">{t("qrHelp")}</p>
              <Button variant="outline" size="sm" onClick={() => void copyLink()}>
                {te("copyLink")}
              </Button>
            </div>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
