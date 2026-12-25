"use client";

import { useMemo, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { Box, FileText, ImageUp, LoaderCircle, ScanText } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { importPdf, PdfImportError } from "@/lib/studio/pdf";
import { importObj, MAX_OBJ_BYTES, ObjImportError, type ObjView } from "@/lib/studio/obj3d";
import { LIBRARY_3D_IDS, renderLibrary3d, type Library3dId } from "@/lib/studio/library3d";
import { createSvg, createText } from "@/lib/studio/doc";
import { detectImageText, ocrSupported, placeOcrBlocks, scannedPageOcrPlan } from "@/lib/studio/ocr";
import type { ImageElement } from "@/lib/studio/types";
import { useStudio } from "@/stores/studio";
import { useStudioContext } from "../context";
import { addCentered, pageUnit, placeImages } from "../placement";

// Importer : photos (bouton, glisser-déposer, coller), PDF éditable façon
// Canva (chaque page devient une page Marka aux textes modifiables, inclus
// sans mur payant) et photos déjà utilisées dans la création.

const MAX_PAGES = 30;
const MAX_ELEMENTS_PER_PAGE = 300;

export function UploadsPanel() {
  const t = useTranslations("studio.uploads");
  const { pickImages } = useStudioContext();
  const doc = useStudio((s) => s.doc);
  const pdfInput = useRef<HTMLInputElement>(null);
  const objInput = useRef<HTMLInputElement>(null);
  const [objView, setObjView] = useState<ObjView>("threeQuarter");
  const [objBusy, setObjBusy] = useState(false);
  const [busy, setBusy] = useState(false);
  const [ocrScanned, setOcrScanned] = useState(true);
  const [ocrProgress, setOcrProgress] = useState<{ page: number; total: number } | null>(null);
  const ocrAvailable = useMemo(() => ocrSupported(), []);
  const [dragging, setDragging] = useState(false);
  const used = useMemo(() => {
    const seen = new Map<string, ImageElement>();
    for (const page of doc?.pages ?? []) for (const el of page.elements) if (el.type === "image" && !seen.has(el.src)) seen.set(el.src, el);
    return [...seen.values()];
  }, [doc]);
  const imported = useMemo(
    () =>
      (doc?.pages ?? [])
        .map((page, index) => ({ page, index }))
        .filter(({ page }) => page.source?.kind === "pdf"),
    [doc],
  );

  const importFile = async (file: File | undefined) => {
    if (!file || busy) return;
    const state = useStudio.getState();
    if (!state.doc) return;
    setBusy(true);
    try {
      const result = await importPdf(file, state.doc.width, state.doc.height, MAX_PAGES - state.doc.pages.length);
      // Pages scannées (image sans aucun texte du PDF) : lecture du texte
      // par le navigateur, sur l'appareil, si l'utilisateur la laisse active.
      // Les textes lus sont posés modifiables à leur place sur le scan, en
      // même temps que l'import, donc annulables avec lui en une étape.
      let ocrTexts = 0;
      let ocrFailed = 0;
      let ocrSkipped = 0;
      let ocrTargets = 0;
      if (ocrScanned && ocrAvailable) {
        const plan = scannedPageOcrPlan(result.pages);
        ocrTargets = plan.targets.length;
        ocrSkipped = plan.skippedPages;
        for (const [index, target] of plan.targets.entries()) {
          const page = result.pages[target.pageIndex];
          const image = page?.elements.find(
            (el): el is ImageElement => el.type === "image" && el.id === target.imageId,
          );
          if (!page || !image) continue;
          setOcrProgress({ page: index + 1, total: plan.targets.length });
          try {
            const blocks = await detectImageText(image.src, image.naturalWidth, image.naturalHeight);
            const room = Math.max(0, MAX_ELEMENTS_PER_PAGE - page.elements.length);
            const placements = placeOcrBlocks(blocks, image).slice(0, room);
            for (const placement of placements) {
              page.elements.push(
                createText({
                  text: placement.text,
                  x: placement.x,
                  y: placement.y,
                  width: placement.width,
                  height: placement.height,
                  fontSize: placement.fontSize,
                  rotation: placement.rotation,
                  name: t("pdf.ocrElementName"),
                }),
              );
            }
            ocrTexts += placements.length;
          } catch {
            ocrFailed += 1;
          }
        }
        setOcrProgress(null);
      }
      const at = state.pageIndex + 1;
      state.change((current) => ({
        ...current,
        pages: [...current.pages.slice(0, at), ...result.pages, ...current.pages.slice(at)],
      }));
      state.setPage(at);
      toast.success(
        t("pdf.done", {
          pages: result.pages.length,
          texts: result.texts,
          images: result.images,
          shapes: result.shapes,
        }),
      );
      if (ocrTexts > 0) toast.success(t("pdf.ocrDone", { count: ocrTexts }));
      else if (ocrTargets > 0 && ocrFailed < ocrTargets) toast.info(t("pdf.ocrNone"));
      if (ocrFailed > 0) toast.info(t("pdf.ocrFailed", { count: ocrFailed }));
      if (ocrSkipped > 0) toast.info(t("pdf.ocrSkipped", { count: ocrSkipped }));
      if (result.skippedPages > 0) toast.info(t("pdf.skippedPages", { count: result.skippedPages }));
      if (result.skipped > 0) toast.info(t("pdf.skipped", { count: result.skipped }));
    } catch (error) {
      toast.error(t(`pdf.${error instanceof PdfImportError ? error.code : "unreadable"}`));
    } finally {
      setOcrProgress(null);
      setBusy(false);
    }
  };

  const importObjFile = async (file: File | undefined) => {
    if (!file || objBusy) return;
    if (!/\.obj$/i.test(file.name)) { toast.error(t("obj.notObj")); return; }
    if (file.size > MAX_OBJ_BYTES) { toast.error(t("obj.tooLarge")); return; }
    setObjBusy(true);
    try {
      const result = importObj(await file.text(), objView);
      const unit = pageUnit();
      const scale = Math.min(1, (unit * 0.62) / Math.max(result.width, result.height));
      addCentered([createSvg(result.svg, "model3d", {
        width: Math.round(result.width * scale),
        height: Math.round(result.height * scale),
        name: file.name.replace(/\.obj$/i, "").slice(0, 80) || t("obj.title"),
        role: "decor",
      })]);
      toast.success(t("obj.done", { triangles: result.triangles, vertices: result.vertices }));
    } catch (error) {
      toast.error(t(`obj.${error instanceof ObjImportError ? error.code : "unreadable"}`));
    } finally {
      setObjBusy(false);
    }
  };

  const libraryPreviews = useMemo(
    () =>
      LIBRARY_3D_IDS.map((id) => ({
        id,
        src: `data:image/svg+xml;charset=utf-8,${encodeURIComponent(renderLibrary3d(id, objView, 200).svg)}`,
      })),
    [objView],
  );

  const addLibrary3d = (id: Library3dId) => {
    const result = renderLibrary3d(id, objView);
    const unit = pageUnit();
    const scale = Math.min(1, (unit * 0.5) / Math.max(result.width, result.height));
    addCentered([createSvg(result.svg, "library3d", {
      width: Math.round(result.width * scale),
      height: Math.round(result.height * scale),
      name: t(`library3d.items.${id}`),
      role: "decor",
    })]);
    toast.success(t("library3d.done", { name: t(`library3d.items.${id}`) }));
  };

  return (
    <div className="grid gap-4">
      <button
        type="button"
        onClick={() => pickImages(null)}
        className="grid place-items-center gap-2 rounded-xl border-2 border-dashed px-4 py-8 text-center transition hover:border-primary hover:bg-muted"
      >
        <ImageUp className="size-7 text-primary" aria-hidden="true" />
        <span className="text-sm font-medium">{t("import")}</span>
        <span className="text-[11px] leading-relaxed text-muted-foreground">{t("help")}</span>
      </button>
      <Button variant="outline" size="sm" onClick={() => pickImages(null)}>
        {t("browse")}
      </Button>

      <section
        className={`grid gap-3 rounded-2xl border bg-[#fffdf8] p-4 shadow-sm transition ${dragging ? "border-primary ring-2 ring-primary/30" : ""}`}
        onDragOver={(event) => {
          event.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(event) => {
          event.preventDefault();
          setDragging(false);
          void importFile(event.dataTransfer.files[0]);
        }}
      >
        <div className="flex items-start gap-3">
          <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-primary/10 text-primary">
            <FileText className="size-6" aria-hidden="true" />
          </span>
          <div className="grid gap-1">
            <h3 className="text-base font-semibold">{t("pdf.title")}</h3>
            <p className="text-xs leading-relaxed text-muted-foreground">{t("pdf.help")}</p>
          </div>
        </div>
        <input
          ref={pdfInput}
          type="file"
          accept="application/pdf,.pdf"
          className="sr-only"
          aria-label={t("pdf.browse")}
          onChange={(event) => {
            void importFile(event.target.files?.[0]);
            event.target.value = "";
          }}
        />
        {ocrAvailable ? (
          <label className="flex min-h-14 cursor-pointer items-center gap-3 rounded-xl border bg-background px-4 py-2 transition hover:border-primary">
            <input
              type="checkbox"
              checked={ocrScanned}
              onChange={(event) => setOcrScanned(event.target.checked)}
              className="size-5 shrink-0 accent-emerald-700"
            />
            <ScanText className="size-5 shrink-0 text-primary" aria-hidden="true" />
            <span className="grid gap-0.5">
              <span className="text-sm font-semibold">{t("pdf.ocr")}</span>
              <span className="text-[11px] leading-relaxed text-muted-foreground">{t("pdf.ocrHelp")}</span>
            </span>
          </label>
        ) : (
          <p className="rounded-xl border bg-background px-4 py-3 text-[11px] leading-relaxed text-muted-foreground">
            {t("pdf.ocrUnsupported")}
          </p>
        )}
        <button
          type="button"
          disabled={busy}
          onClick={() => pdfInput.current?.click()}
          className="flex h-14 items-center justify-center gap-2 rounded-xl bg-primary px-5 text-base font-semibold text-primary-foreground shadow-sm transition hover:brightness-110 disabled:opacity-60"
        >
          {busy ? <LoaderCircle className="size-5 animate-spin" aria-hidden="true" /> : <FileText className="size-5" aria-hidden="true" />}
          {ocrProgress ? t("pdf.ocrBusy", ocrProgress) : busy ? t("pdf.busy") : t("pdf.browse")}
        </button>
        <p className="text-[11px] leading-relaxed text-muted-foreground">{t("pdf.limits")}</p>
        {imported.length > 0 && (
          <div className="grid gap-1.5">
            <h4 className="text-xs font-semibold">{t("pdf.imported")}</h4>
            {imported.map(({ page, index }) => (
              <button
                key={page.id}
                type="button"
                onClick={() => useStudio.getState().setPage(index)}
                className="flex min-h-11 items-center gap-2 rounded-lg border bg-background px-3 text-left text-xs font-medium transition hover:border-primary"
              >
                <FileText className="size-4 shrink-0 text-primary" aria-hidden="true" />
                <span className="truncate">{t("pdf.pageOf", { name: page.source!.name, page: page.source!.page })}</span>
              </button>
            ))}
          </div>
        )}
      </section>

      <section className="grid gap-3 rounded-2xl border bg-[#fffdf8] p-4 shadow-sm">
        <div className="flex items-start gap-3">
          <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-primary/10 text-primary">
            <Box className="size-6" aria-hidden="true" />
          </span>
          <div className="grid gap-1">
            <h3 className="text-base font-semibold">{t("obj.title")}</h3>
            <p className="text-xs leading-relaxed text-muted-foreground">{t("obj.help")}</p>
          </div>
        </div>
        <div className="grid grid-cols-3 gap-1.5" role="group" aria-label={t("obj.view")}>
          {(["front", "threeQuarter", "top"] as ObjView[]).map((view) => (
            <button
              key={view}
              type="button"
              aria-pressed={objView === view}
              onClick={() => setObjView(view)}
              className={`min-h-11 rounded-lg border px-2 text-xs font-semibold transition ${objView === view ? "border-primary bg-primary text-primary-foreground" : "bg-background hover:border-primary"}`}
            >
              {t(`obj.views.${view}`)}
            </button>
          ))}
        </div>
        <input
          ref={objInput}
          type="file"
          accept=".obj,model/obj"
          className="sr-only"
          aria-label={t("obj.browse")}
          onChange={(event) => {
            void importObjFile(event.target.files?.[0]);
            event.target.value = "";
          }}
        />
        <button
          type="button"
          disabled={objBusy}
          onClick={() => objInput.current?.click()}
          className="flex h-14 items-center justify-center gap-2 rounded-xl bg-primary px-5 text-base font-semibold text-primary-foreground shadow-sm transition hover:brightness-110 disabled:opacity-60"
        >
          {objBusy ? <LoaderCircle className="size-5 animate-spin" aria-hidden="true" /> : <Box className="size-5" aria-hidden="true" />}
          {objBusy ? t("obj.busy") : t("obj.browse")}
        </button>
        <p className="text-[11px] leading-relaxed text-muted-foreground">{t("obj.limits")}</p>
      </section>


      <section className="grid gap-3 rounded-2xl border bg-[#fffdf8] p-4 shadow-sm">
        <div className="grid gap-1">
          <h3 className="text-base font-semibold">{t("library3d.title")}</h3>
          <p className="text-xs leading-relaxed text-muted-foreground">{t("library3d.help")}</p>
        </div>
        <div className="grid grid-cols-4 gap-1.5">
          {libraryPreviews.map(({ id, src }) => (
            <button
              key={id}
              type="button"
              onClick={() => addLibrary3d(id)}
              aria-label={t("library3d.add", { name: t(`library3d.items.${id}`) })}
              className="grid min-h-14 gap-1 rounded-xl border bg-background p-1.5 transition hover:border-primary hover:shadow-sm"
            >
              {/* eslint-disable-next-line @next/next/no-img-element -- SVG généré sur l'appareil */}
              <img src={src} alt="" className="aspect-square w-full object-contain" />
              <span className="truncate text-center text-[11px] font-semibold">{t(`library3d.items.${id}`)}</span>
            </button>
          ))}
        </div>
      </section>

      {used.length > 0 && (
        <section className="grid gap-2">
          <h3 className="text-xs font-semibold">{t("used")}</h3>
          <div className="grid grid-cols-3 gap-1.5">
            {used.map((img) => (
              <button
                key={img.id}
                type="button"
                onClick={() => placeImages([{ src: img.src, naturalWidth: img.naturalWidth, naturalHeight: img.naturalHeight }])}
                className="aspect-square overflow-hidden rounded-lg border bg-muted transition hover:border-primary"
                title={t("reuse")}
                aria-label={t("reuse")}
              >
                {/* eslint-disable-next-line @next/next/no-img-element -- data URL locale */}
                <img src={img.src} alt="" className="size-full object-cover" />
              </button>
            ))}
          </div>
        </section>
      )}
      <p className="text-[11px] leading-relaxed text-muted-foreground">{t("rights")}</p>
    </div>
  );
}
