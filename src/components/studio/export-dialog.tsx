"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { Download, FileImage, FileText, FileType2, Loader2, type LucideIcon } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Switch } from "@/components/ui/switch";
import { SliderField } from "./fields";
import { waitForJob } from "@/hooks/use-job";
import { useApiErrorToast } from "@/hooks/use-api-error";
import { api } from "@/lib/api";
import { slugify } from "@/lib/format";
import { downloadBlob, svgToPngBlob, svgToStandalone } from "@/lib/render/export";
import { buildZip, type ZipEntry } from "@/lib/render/zip";
import { audioExtension } from "@/lib/studio/audio";
import { pageDuration, videoExtension, videosInDoc } from "@/lib/studio/video";
import { documentFonts } from "@/lib/studio/doc";
import { renderPage } from "@/lib/studio/render";
import { ensureFonts } from "@/lib/studio/text";
import type { DesignDoc } from "@/lib/studio/types";
import { useStudio } from "@/stores/studio";
import { cn } from "@/lib/utils";
import { useStudioContext } from "./context";

// Export : PNG et JPG produits dans le navigateur (toutes résolutions), PDF d'impression
// (taille réelle, fond perdu, traits de coupe) et SVG au texte vectorisé produits par le serveur.

type Format = "png" | "jpg" | "pdf" | "svg";

const FORMATS: { id: Format; icon: LucideIcon }[] = [
  { id: "png", icon: FileImage },
  { id: "jpg", icon: FileImage },
  { id: "pdf", icon: FileText },
  { id: "svg", icon: FileType2 },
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
  if (!clips.length) return [];
  const entries: ZipEntry[] = [];
  const manifest: string[] = [
    `Timeline : ${pages.map((i) => `page ${i + 1} ${pageDuration(doc.pages[i]!).toFixed(1)} s`).join(", ")}`,
  ];
  for (const [i, { el, pageIndex }] of clips.entries()) {
    const file = `${base}-video-${i + 1}.${videoExtension(el)}`;
    entries.push({ path: `video/${file}`, data: await (await fetch(el.src)).blob() });
    manifest.push(
      `${file} : ${el.name ?? "Clip"} (page ${pageIndex + 1}, volume ${Math.round(el.volume * 100)} %${el.muted ? ", muet" : ""}${el.loop ? ", boucle" : ""}, ${(el.startSec ?? 0).toFixed(1)} s à ${(el.endSec ?? el.durationSec).toFixed(1)} s)`,
    );
  }
  entries.push({ path: `${base}-video.txt`, data: `${manifest.join("\n")}\n` });
  return entries;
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
  if (!doc || !meta) return null;

  const server = api.isAvailable("studioExport");
  const visiblePages = doc.pages.map((page, i) => (page.hidden ? -1 : i)).filter((i) => i >= 0);
  const pages = (selectedPages ?? (scope === "current" || doc.pages.length === 1 ? [pageIndex] : visiblePages)).filter((i) => i >= 0 && i < doc.pages.length);
  const base = slugify(meta.name) || "creation";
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
        <div className="grid grid-cols-4 gap-2" role="radiogroup" aria-label={t("format")}>
          {FORMATS.map(({ id, icon: Icon }) => {
            const disabled = id === "pdf" && !server;
            return (
              <button
                key={id}
                type="button"
                role="radio"
                aria-checked={format === id}
                disabled={disabled}
                onClick={() => setFormat(id)}
                className={cn("grid place-items-center gap-1 rounded-xl border p-3 text-xs font-semibold uppercase transition disabled:opacity-40", format === id ? "border-primary bg-primary/5 text-primary" : "hover:bg-muted")}
                title={disabled ? t("serverOnly") : undefined}
              >
                <Icon className="size-5" aria-hidden="true" />
                {id}
              </button>
            );
          })}
        </div>
        <p className="text-xs leading-relaxed text-muted-foreground">{t(`help.${format}`, { print: doc.print ? "yes" : "no" })}</p>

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
                  setSelectedPages(s === "all" ? visiblePages : [pageIndex]);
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
                      onChange={(e) => setSelectedPages(e.target.checked ? [...pages, i].sort((a, b) => a - b) : pages.filter((value) => value !== i))}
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

        <DialogFooter>
          <Button onClick={run} disabled={busy || !pages.length} size="lg">
            {busy ? <Loader2 className="animate-spin" /> : <Download />}
            {busy ? t("working") : t("download")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

