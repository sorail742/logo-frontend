"use client";

import { useEffect, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { Clapperboard, Download, Eye, FileImage, FileText, FileType2, Film, Loader2, type LucideIcon } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Switch } from "@/components/ui/switch";
import { SliderField } from "./fields";
import { waitForJob } from "@/hooks/use-job";
import { useApiErrorToast } from "@/hooks/use-api-error";
import { api } from "@/lib/api";
import { slugify } from "@/lib/format";
import { downloadBlob, resolveFontVars, svgToPngBlob, svgToStandalone } from "@/lib/render/export";
import { buildZip, type ZipEntry } from "@/lib/render/zip";
import { audioExtension } from "@/lib/studio/audio";
import { animatedGifsInDoc } from "@/lib/studio/images";
import { GIF_PAGE_SECONDS, blendTransition, encodeGif, hasPageAnimation, planGif, transitionProgress, type RgbaFrame } from "@/lib/studio/gif";
import { morphPage } from "@/lib/studio/morph";
import { captionsSrt, pageCaption, pageDuration, videoExtension, videosInDoc } from "@/lib/studio/video";
import { pageVoice, voiceScript } from "@/lib/studio/voice";
import { VIDEO_EXPORT_SIDES, pickVideoMime, planVideoExport, recordVideoExport } from "@/lib/studio/video-export";
import { documentFonts } from "@/lib/studio/doc";
import { renderPage } from "@/lib/studio/render";
import { ensureFonts } from "@/lib/studio/text";
import type { DesignDoc } from "@/lib/studio/types";
import { useStudio } from "@/stores/studio";
import { cn } from "@/lib/utils";
import { useStudioContext } from "./context";

// Export : PNG et JPG produits dans le navigateur (toutes résolutions), PDF d'impression
// (taille réelle, fond perdu, traits de coupe) et SVG au texte vectorisé produits par le serveur.

type Format = "png" | "jpg" | "pdf" | "svg" | "gif" | "video";

const FORMATS: { id: Format; icon: LucideIcon }[] = [
  { id: "png", icon: FileImage },
  { id: "jpg", icon: FileImage },
  { id: "pdf", icon: FileText },
  { id: "svg", icon: FileType2 },
  { id: "gif", icon: Clapperboard },
  { id: "video", icon: Film },
];

function openDownload(url: string) {
  const link = document.createElement("a");
  link.href = url;
  link.rel = "noopener";
  document.body.appendChild(link);
  link.click();
  link.remove();
}

function notesText(doc: DesignDoc, pages: number[]) {
  return pages
    .map((i) => `--- ${doc.pages[i]?.name ?? i + 1} ---\n${doc.pages[i]?.notes?.trim() ?? ""}`)
    .join("\n\n");
}

/** Pistes audio des pages exportées, jointes au ZIP avec leur manifeste. */
async function audioEntries(doc: DesignDoc, pages: number[], base: string): Promise<ZipEntry[]> {
  const pageIds = new Set(pages.map((i) => doc.pages[i]?.id));
  const tracks = (doc.audio ?? []).filter((track) => !track.pageId || pageIds.has(track.pageId));
  const entries: ZipEntry[] = [];
  const manifest: string[] = [];
  for (const [i, track] of tracks.entries()) {
    const file = `${base}-audio-${i + 1}.${audioExtension(track)}`;
    entries.push({ path: `audio/${file}`, data: await (await fetch(track.src)).blob() });
    const page = track.pageId ? doc.pages.findIndex((pg) => pg.id === track.pageId) + 1 : 0;
    manifest.push(
      `${file} : ${track.name} (${track.kind}${page ? `, page ${page}` : ", toute la création"}, volume ${Math.round(track.volume * 100)} %${track.muted ? ", muet" : ""}${track.loop ? ", boucle" : ""}, ${(track.startSec ?? 0).toFixed(1)} s à ${(track.endSec ?? track.durationSec).toFixed(1)} s)`,
    );
  }
  if (manifest.length) entries.push({ path: `${base}-audio.txt`, data: `${manifest.join("\n")}\n` });
  return entries;
}

/** Clips vidéo des pages exportées, joints au ZIP avec leur manifeste et la timeline. */
async function videoEntries(doc: DesignDoc, pages: number[], base: string): Promise<ZipEntry[]> {
  const wanted = new Set(pages);
  const clips = videosInDoc(doc).filter(({ el, pageIndex }) => wanted.has(pageIndex) && !el.hidden);
  const srt = captionsSrt(doc, pages);
  const script = voiceScript(doc, pages);
  if (!clips.length && !srt && !script) return [];
  const entries: ZipEntry[] = [];
  const manifest: string[] = [
    `Timeline : ${pages.map((i) => `page ${i + 1} ${pageDuration(doc.pages[i]!).toFixed(1)} s${doc.pages[i]!.transition ? `, transition ${doc.pages[i]!.transition!.kind} ${doc.pages[i]!.transition!.durationSec.toFixed(1)} s` : ""}${pageCaption(doc.pages[i]!) ? `, sous-titre « ${pageCaption(doc.pages[i]!)!.text} »` : ""}${pageVoice(doc.pages[i]!) ? `, voix de synthèse « ${pageVoice(doc.pages[i]!)!.text} »` : ""}`).join(", ")}`,
  ];
  for (const [i, { el, pageIndex }] of clips.entries()) {
    const file = `${base}-video-${i + 1}.${videoExtension(el)}`;
    entries.push({ path: `video/${file}`, data: await (await fetch(el.src)).blob() });
    manifest.push(
      `${file} : ${el.name ?? "Clip"} (page ${pageIndex + 1}, volume ${Math.round(el.volume * 100)} %${el.muted ? ", muet" : ""}${el.loop ? ", boucle" : ""}, ${(el.startSec ?? 0).toFixed(1)} s à ${(el.endSec ?? el.durationSec).toFixed(1)} s)`,
    );
  }
  entries.push({ path: `${base}-video.txt`, data: `${manifest.join("\n")}\n` });
  if (srt) entries.push({ path: `${base}-sous-titres.srt`, data: srt });
  if (script) entries.push({ path: `${base}-voix-synthese.txt`, data: script });
  return entries;
}

/** GIF animés des pages exportées, joints tels quels à un export fixe avec leur manifeste. */
async function gifEntries(doc: DesignDoc, pages: number[], base: string): Promise<ZipEntry[]> {
  const gifs = animatedGifsInDoc(doc, pages);
  if (!gifs.length) return [];
  const entries: ZipEntry[] = [];
  const manifest: string[] = [];
  for (const [i, { el, pageIndex }] of gifs.entries()) {
    const file = `${base}-gif-${i + 1}.gif`;
    entries.push({ path: `gif/${file}`, data: await (await fetch(el.src)).blob() });
    manifest.push(
      `${file} : ${el.name ?? el.alt ?? "GIF animé"} (page ${pageIndex + 1}, ${el.naturalWidth} × ${el.naturalHeight} px, animé tel quel ; l'image exportée montre sa première image)`,
    );
  }
  entries.push({ path: `${base}-gif.txt`, data: `${manifest.join("\n")}\n` });
  return entries;
}


/**
 * GIF animé de la page composée : chaque page choisie joue ses animations
 * d'éléments image par image (10 par seconde, total borné), encodé en vrai
 * GIF89a en boucle. Les GIF importés montrent leur première image dedans.
 */
async function buildAnimatedGif(
  doc: DesignDoc,
  pages: number[],
  maxSide: number,
  secondsPerPage: number,
  projectName?: string,
): Promise<Blob> {
  const plan = planGif(pages.length, secondsPerPage);
  const scale = Math.min(1, maxSide / Math.max(doc.width, doc.height));
  const width = Math.max(2, Math.round(doc.width * scale));
  const height = Math.max(2, Math.round(doc.height * scale));
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d", { willReadFrequently: true })!;
  const frames: RgbaFrame[] = [];
  let fontDefs = "";
  for (const [at, index] of pages.entries()) {
    const previous = at > 0 ? frames[frames.length - 1] : undefined;
    const transition = doc.pages[index]?.transition ?? null;
    for (let step = 0; step < plan.framesPerPage; step++) {
      const tMs = (step / plan.framesPerPage) * secondsPerPage * 1000;
      // Morph : la page intermédiaire appariée est rendue pour de vrai,
      // pas un fondu entre deux images figées.
      const morphing =
        previous && transition?.kind === "morph" && at > 0
          ? { ...doc, pages: doc.pages.map((p, i) => (i === index ? morphPage(doc.pages[pages[at - 1]!]!, p, transitionProgress(transition, tMs, secondsPerPage)) : p)) }
          : doc;
      const svg = renderPage(morphing, index, { projectName, frameTimeMs: tMs, outputWidth: width, captions: true });
      let standalone: string;
      if (!fontDefs) {
        standalone = await svgToStandalone(svg);
        fontDefs = standalone.match(/<defs><style>[\s\S]*?<\/style><\/defs>/)?.[0] ?? "";
      } else {
        standalone = resolveFontVars(svg).replace(/(<svg[^>]*>)/, `$1${fontDefs}`);
      }
      const url = URL.createObjectURL(new Blob([standalone], { type: "image/svg+xml" }));
      try {
        const img = new Image();
        img.decoding = "async";
        await new Promise<void>((resolve, reject) => {
          img.onload = () => resolve();
          img.onerror = () => reject(new Error("SVG illisible"));
          img.src = url;
        });
        ctx.clearRect(0, 0, width, height);
        ctx.drawImage(img, 0, 0, width, height);
        const frame: RgbaFrame = { data: ctx.getImageData(0, 0, width, height).data, width, height };
        frames.push(
          previous && transition && transition.kind !== "morph"
            ? blendTransition(previous, frame, transition.kind, transitionProgress(transition, tMs, secondsPerPage))
            : frame,
        );
      } finally {
        URL.revokeObjectURL(url);
      }
    }
  }
  const bytes = encodeGif(frames, plan.delayCs);
  return new Blob([bytes.buffer as ArrayBuffer], { type: "image/gif" });
}

/** Page sans son fond (PNG transparent). */
function withoutBackground(doc: DesignDoc): DesignDoc {
  return { ...doc, pages: doc.pages.map((p) => ({ ...p, background: { type: "none" } })) };
}

export function ExportDialog({ open, onOpenChange }: { open: boolean; onOpenChange(open: boolean): void }) {
  const t = useTranslations("studio.export");
  const onError = useApiErrorToast();
  const { flush, brand } = useStudioContext();
  const doc = useStudio((s) => s.doc);
  const meta = useStudio((s) => s.meta);
  const pageIndex = useStudio((s) => s.pageIndex);
  const [format, setFormat] = useState<Format>("png");
  const [scope, setScope] = useState<"all" | "current">("all");
  const [scale, setScale] = useState(2);
  const [transparent, setTransparent] = useState(false);
  const [quality, setQuality] = useState(90);
  const [cropMarks, setCropMarks] = useState(true);
  const [includeNotes, setIncludeNotes] = useState(false);
  const [separateFiles, setSeparateFiles] = useState(false);
  const [selectedPages, setSelectedPages] = useState<number[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [gifSide, setGifSide] = useState(720);
  const [gifSeconds, setGifSeconds] = useState<number>(2);
  const [gifPreview, setGifPreview] = useState<{ url: string; size: number } | null>(null);
  const gifBlob = useRef<Blob | null>(null);
  const [videoSide, setVideoSide] = useState<number>(720);
  const [videoPreview, setVideoPreview] = useState<{ url: string; size: number; extension: string } | null>(null);
  const [videoProgress, setVideoProgress] = useState<number | null>(null);
  const videoBlob = useRef<{ blob: Blob; extension: string } | null>(null);
  useEffect(() => () => { if (videoPreview) URL.revokeObjectURL(videoPreview.url); }, [videoPreview]);
  const clearVideoPreview = () => { videoBlob.current = null; setVideoPreview(null); setVideoProgress(null); };
  const clearPreviews = () => { clearGifPreview(); clearVideoPreview(); };
  useEffect(() => () => { if (gifPreview) URL.revokeObjectURL(gifPreview.url); }, [gifPreview]);
  const clearGifPreview = () => { gifBlob.current = null; setGifPreview(null); };
  if (!doc || !meta) return null;

  const server = api.isAvailable("studioExport");
  const visiblePages = doc.pages.map((page, i) => (page.hidden ? -1 : i)).filter((i) => i >= 0);
  const pages = (selectedPages ?? (scope === "current" || doc.pages.length === 1 ? [pageIndex] : visiblePages)).filter((i) => i >= 0 && i < doc.pages.length);
  const base = slugify(meta.name) || "creation";
  const gifCount = animatedGifsInDoc(doc, pages).length;
  const animated = hasPageAnimation(doc, pages) || pages.some((i, at) => at > 0 && doc.pages[i]?.transition);
  const gifPlan = planGif(pages.length, gifSeconds);
  const videoPlan = planVideoExport(doc, pages, videoSide);
  const videoMime = pickVideoMime();
  const clipCount = videosInDoc(doc).filter(({ el, pageIndex }) => pages.includes(pageIndex) && !el.hidden).length;
  const pixels = (s: number) => `${Math.round(doc.width * s)} × ${Math.round(doc.height * s)} px`;

  const deliver = async (files: ZipEntry[], kind: string) => {
    if (separateFiles || files.length === 1) {
      for (const file of files) {
        downloadBlob(file.data instanceof Blob ? file.data : new Blob([file.data as string], { type: file.path.endsWith(".svg") ? "image/svg+xml" : "text/plain;charset=utf-8" }), file.path);
      }
    } else {
      downloadBlob(await buildZip(files), `${base}-${kind}.zip`);
    }
  };

  const run = async () => {
    if (!pages.length) return;
    setBusy(true);
    try {
      if (format === "video") {
        if (videoBlob.current) {
          downloadBlob(videoBlob.current.blob, `${base}.${videoBlob.current.extension}`);
          toast.success(t("done"));
          onOpenChange(false);
          return;
        }
        if (!videoMime) throw new Error(t("videoUnsupported"));
        if (videoPlan.tooLong) throw new Error(t("videoTooLong", { seconds: Math.round(videoPlan.totalSeconds) }));
        await flush();
        if (server) {
          const plan = await api.studio.videoPlan(meta.id, pages, videoSide);
          if (plan.tooLong) throw new Error(t("videoTooLong", { seconds: Math.round(plan.totalSeconds) }));
        }
        await ensureFonts(documentFonts(doc));
        setVideoProgress(0);
        const result = await recordVideoExport(doc, pages, {
          maxSide: videoSide,
          projectName: brand?.name,
          onProgress: (ratio) => setVideoProgress(ratio),
        });
        videoBlob.current = result;
        setVideoPreview({ url: URL.createObjectURL(result.blob), size: result.blob.size, extension: result.extension });
        setVideoProgress(null);
        return;
      }
      if (format === "gif") {
        if (gifBlob.current) {
          downloadBlob(gifBlob.current, `${base}.gif`);
          toast.success(t("done"));
          onOpenChange(false);
          return;
        }
        await ensureFonts(documentFonts(doc));
        const blob = await buildAnimatedGif(doc, pages, gifSide, gifSeconds, brand?.name);
        gifBlob.current = blob;
        setGifPreview({ url: URL.createObjectURL(blob), size: blob.size });
        return;
      }
      if (format === "png" || format === "jpg") {
        await ensureFonts(documentFonts(doc));
        const source = format === "png" && transparent ? withoutBackground(doc) : doc;
        const type = format === "png" ? "image/png" : "image/jpeg";
        const files: ZipEntry[] = [];
        for (const index of pages) {
          const svg = renderPage(source, index, { projectName: brand?.name });
          const blob = await svgToPngBlob(svg, { size: Math.round(Math.max(doc.width, doc.height) * scale), type, quality: quality / 100, background: format === "png" && transparent ? null : undefined });
          files.push({ path: `${base}${pages.length > 1 ? `-${index + 1}` : ""}.${format}`, data: blob });
        }
        if (includeNotes) files.push({ path: `${base}-notes.txt`, data: notesText(doc, pages) });
        files.push(...(await audioEntries(doc, pages, base)));
        files.push(...(await videoEntries(doc, pages, base)));
        files.push(...(await gifEntries(doc, pages, base)));
        await deliver(files, format);
      } else if (format === "svg" && !server) {
        await ensureFonts(documentFonts(doc));
        const files: ZipEntry[] = [];
        for (const index of pages) files.push({ path: `${base}${pages.length > 1 ? `-${index + 1}` : ""}.svg`, data: await svgToStandalone(renderPage(doc, index, { projectName: brand?.name })) });
        if (includeNotes) files.push({ path: `${base}-notes.txt`, data: notesText(doc, pages) });
        files.push(...(await audioEntries(doc, pages, base)));
        files.push(...(await videoEntries(doc, pages, base)));
        await deliver(files, "svg");
      } else {
        await flush();
        const { jobId } = await api.studio.requestExport(meta.id, { format: format === "pdf" ? "pdf" : "svg", pages, cropMarks: format === "pdf" && Boolean(doc.print) && cropMarks, includeNotes, quality }, crypto.randomUUID());
        const job = await waitForJob(jobId);
        if (job.status !== "SUCCEEDED" || !job.result?.downloadUrl) throw new Error(job.error ?? t("failed"));
        openDownload(job.result.downloadUrl);
      }
      toast.success(t("done"));
      onOpenChange(false);
    } catch (error) {
      onError(error);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{t("title")}</DialogTitle>
          <DialogDescription>{doc.print ? t("printDescription", { width: doc.print.widthMm, height: doc.print.heightMm }) : t("description", { size: pixels(1) })}</DialogDescription>
        </DialogHeader>
        <div className="grid grid-cols-3 gap-2 sm:grid-cols-6" role="radiogroup" aria-label={t("format")}>
          {FORMATS.map(({ id, icon: Icon }) => {
            const disabled = id === "pdf" && !server;
            return (
              <button
                key={id}
                type="button"
                role="radio"
                aria-checked={format === id}
                disabled={disabled}
                onClick={() => { setFormat(id); clearPreviews(); }}
                className={cn("grid min-h-14 place-items-center gap-1 rounded-xl border p-3 text-xs font-semibold uppercase transition disabled:opacity-40", format === id ? "border-primary bg-primary/5 text-primary" : "hover:bg-muted")}
                title={disabled ? t("serverOnly") : undefined}
              >
                <Icon className="size-5" aria-hidden="true" />
                {id}
              </button>
            );
          })}
        </div>
        <p className="text-xs leading-relaxed text-muted-foreground">{t(`help.${format}`, { print: doc.print ? "yes" : "no" })}</p>
        {gifCount > 0 && format !== "gif" && format !== "video" && (
          <p className="rounded-xl bg-[#fff7e8] px-3 py-2 text-xs font-medium leading-relaxed text-emerald-950">
            {t(format === "svg" ? "gif.embedded" : format === "pdf" ? "gif.pdf" : "gif.fixed")}
          </p>
        )}

        {doc.pages.length > 1 && (
          <div className="grid grid-cols-2 gap-1 rounded-lg bg-muted p-0.5 text-xs" role="radiogroup" aria-label={t("pages")}>
            {(["all", "current"] as const).map((s) => (
              <button
                key={s}
                type="button"
                role="radio"
                aria-checked={scope === s}
                onClick={() => {
                  setScope(s);
                  setSelectedPages(s === "all" ? visiblePages : [pageIndex]); clearPreviews();
                }}
                className={cn("rounded-md py-1.5 transition", scope === s ? "bg-background font-medium shadow-sm" : "text-muted-foreground")}
              >
                {s === "all" ? t("allPages", { count: visiblePages.length }) : t("currentPage", { number: pageIndex + 1 })}
              </button>
            ))}
          </div>
        )}

        {doc.pages.length > 1 && (
          <fieldset className="grid gap-1.5">
            <legend className="mb-1 text-xs font-semibold">{t("selectPages")}</legend>
            <div className="flex flex-wrap gap-1.5">
              {doc.pages.map((page, i) => {
                const checked = pages.includes(i);
                return (
                  <label key={page.id} className={cn("flex cursor-pointer items-center gap-1.5 rounded-lg border px-2 py-1.5 text-xs transition", checked ? "border-primary bg-primary/5 font-medium text-primary" : "text-muted-foreground hover:bg-muted")}>
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={(e) => { setSelectedPages(e.target.checked ? [...pages, i].sort((a, b) => a - b) : pages.filter((value) => value !== i)); clearPreviews(); }}
                      className="accent-emerald-700"
                    />
                    {page.name || t("pageNumber", { number: i + 1 })}
                    {page.hidden && <span className="rounded bg-amber-100 px-1 text-[10px] text-amber-800 dark:bg-amber-950 dark:text-amber-300">{t("hiddenPage")}</span>}
                  </label>
                );
              })}
            </div>
            {!pages.length && <p className="text-[11px] text-destructive">{t("noPageSelected")}</p>}
          </fieldset>
        )}
        {format !== "gif" && format !== "video" && (
        <div className="grid gap-2">
          <label className="flex items-center justify-between text-xs">
            {t("includeNotes")}
            <Switch checked={includeNotes} onCheckedChange={setIncludeNotes} />
          </label>
          {(format === "png" || format === "jpg" || format === "svg") && pages.length > 1 && (
            <label className="flex items-center justify-between text-xs">
              {t("separateFiles")}
              <Switch checked={separateFiles} onCheckedChange={setSeparateFiles} />
            </label>
          )}
        </div>
        )}

        {(format === "png" || format === "jpg") && (
          <div className="grid gap-3">
            <div className="grid grid-cols-4 gap-1.5">
              {[0.5, 1, 2, 3].map((s) => (
                <button key={s} type="button" onClick={() => setScale(s)} aria-pressed={scale === s} className={cn("rounded-lg border px-2 py-1.5 text-xs transition", scale === s ? "border-primary bg-primary/5 font-medium text-primary" : "hover:bg-muted")}>
                  ×{s}
                  <span className="block text-[10px] text-muted-foreground">{pixels(s)}</span>
                </button>
              ))}
            </div>
            {format === "png" && (
              <label className="flex items-center justify-between text-xs">
                {t("transparent")}
                <Switch checked={transparent} onCheckedChange={setTransparent} />
              </label>
            )}
            {format === "jpg" && <SliderField label={t("quality")} value={quality} min={40} max={100} format={(v) => `${v} %`} onChange={setQuality} />}
          </div>
        )}
        {format === "pdf" && doc.print && (
          <label className="flex items-center justify-between text-xs">
            {t("cropMarks")}
            <Switch checked={cropMarks} onCheckedChange={setCropMarks} />
          </label>
        )}

        {format === "gif" && (
          <div className="grid gap-3">
            {!animated && pages.length === 1 && (
              <p className="rounded-xl bg-[#fff7e8] px-3 py-2 text-xs font-medium leading-relaxed text-emerald-950">{t("gifStill")}</p>
            )}
            {gifCount > 0 && (
              <p className="rounded-xl bg-[#fff7e8] px-3 py-2 text-xs font-medium leading-relaxed text-emerald-950">{t("gifImported")}</p>
            )}
            <div className="grid gap-1.5">
              <span className="text-xs font-semibold">{t("gifDuration")}</span>
              <div className="grid grid-cols-3 gap-1.5">
                {GIF_PAGE_SECONDS.map((seconds) => (
                  <button key={seconds} type="button" onClick={() => { setGifSeconds(seconds); clearGifPreview(); }} aria-pressed={gifSeconds === seconds} className={cn("rounded-lg border px-2 py-1.5 text-xs transition", gifSeconds === seconds ? "border-primary bg-primary/5 font-medium text-primary" : "hover:bg-muted")}>
                    {t("gifSecondsPerPage", { seconds })}
                  </button>
                ))}
              </div>
            </div>
            <div className="grid gap-1.5">
              <span className="text-xs font-semibold">{t("gifSize")}</span>
              <div className="grid grid-cols-2 gap-1.5">
                {[480, 720].map((side) => (
                  <button key={side} type="button" onClick={() => { setGifSide(side); clearGifPreview(); }} aria-pressed={gifSide === side} className={cn("rounded-lg border px-2 py-1.5 text-xs transition", gifSide === side ? "border-primary bg-primary/5 font-medium text-primary" : "hover:bg-muted")}>
                    {side} px
                    <span className="block text-[10px] text-muted-foreground">{t(side === 480 ? "gifLight" : "gifSharp")}</span>
                  </button>
                ))}
              </div>
            </div>
            <p className="text-xs leading-relaxed text-muted-foreground">
              {t("gifSummary", { frames: gifPlan.totalFrames, pages: pages.length })}
            </p>
            {gifPreview && (
              <figure className="grid justify-items-center gap-1.5 rounded-xl border bg-[#fffdf8] p-3">
                {/* Aperçu du vrai fichier GIF généré, en boucle. */}
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={gifPreview.url} alt={t("gifPreviewAlt")} className="max-h-56 w-auto rounded-lg shadow-sm" />
                <figcaption className="text-xs font-medium text-muted-foreground">
                  {t("gifPreviewSize", { size: Math.max(1, Math.round(gifPreview.size / 1024)) })}
                </figcaption>
              </figure>
            )}
          </div>
        )}

        {format === "video" && (
          <div className="grid gap-3">
            {!videoMime && (
              <p className="rounded-xl bg-[#fff7e8] px-3 py-2 text-sm font-medium leading-relaxed text-emerald-950">{t("videoUnsupported")}</p>
            )}
            {(clipCount > 0 || gifCount > 0) && (
              <p className="rounded-xl bg-[#fff7e8] px-3 py-2 text-sm font-medium leading-relaxed text-emerald-950">{t("videoFirstFrame")}</p>
            )}
            {videoPlan.tooLong && (
              <p className="rounded-xl bg-[#fff7e8] px-3 py-2 text-sm font-medium leading-relaxed text-emerald-950">
                {t("videoTooLong", { seconds: Math.round(videoPlan.totalSeconds) })}
              </p>
            )}
            <div className="grid gap-1.5">
              <span className="text-sm font-semibold">{t("gifSize")}</span>
              <div className="grid grid-cols-2 gap-1.5">
                {VIDEO_EXPORT_SIDES.map((side) => (
                  <button key={side} type="button" onClick={() => { setVideoSide(side); clearVideoPreview(); }} aria-pressed={videoSide === side} className={cn("min-h-14 rounded-lg border px-2 py-1.5 text-sm transition", videoSide === side ? "border-primary bg-primary/5 font-medium text-primary" : "hover:bg-muted")}>
                    {side} px
                    <span className="block text-xs text-muted-foreground">{t(side === 720 ? "gifLight" : "videoSharp")}</span>
                  </button>
                ))}
              </div>
            </div>
            <p className="text-sm leading-relaxed text-muted-foreground">
              {t("videoSummary", {
                seconds: Math.round(videoPlan.totalSeconds),
                pages: pages.length,
                tracks: videoPlan.audioTracks,
                extension: (videoMime?.extension ?? "webm").toUpperCase(),
                width: videoPlan.width,
                height: videoPlan.height,
              })}
            </p>
            {videoProgress !== null && (
              <div className="grid gap-1.5" role="status">
                <div className="h-3 overflow-hidden rounded-full bg-emerald-950/10">
                  <div className="h-full rounded-full bg-emerald-700 transition-[width]" style={{ width: `${Math.round(videoProgress * 100)}%` }} />
                </div>
                <p className="text-sm font-medium text-emerald-950">{t("videoRecording", { percent: Math.round(videoProgress * 100) })}</p>
              </div>
            )}
            {videoPreview && (
              <figure className="grid justify-items-center gap-1.5 rounded-xl border bg-[#fffdf8] p-3">
                <video src={videoPreview.url} controls playsInline className="max-h-64 w-auto rounded-lg shadow-sm" aria-label={t("videoPreviewAlt")} />
                <figcaption className="text-sm font-medium text-muted-foreground">
                  {t("videoPreviewSize", { size: Math.max(1, Math.round(videoPreview.size / 1024)), extension: videoPreview.extension.toUpperCase() })}
                </figcaption>
              </figure>
            )}
          </div>
        )}

        <DialogFooter>
          <Button onClick={run} disabled={busy || !pages.length || (format === "video" && (!videoMime || videoPlan.tooLong) && !videoPreview)} size="lg" className="h-14 px-7 text-base font-black">
            {busy ? <Loader2 className="animate-spin" /> : (format === "gif" && !gifPreview) || (format === "video" && !videoPreview) ? <Eye /> : <Download />}
            {busy ? t("working") : (format === "gif" && !gifPreview) || (format === "video" && !videoPreview) ? t("gifCreatePreview") : t("download")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

