"use client";

import { useMemo, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { FileText, ImageUp, LoaderCircle } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { importPdf, PdfImportError } from "@/lib/studio/pdf";
import type { ImageElement } from "@/lib/studio/types";
import { useStudio } from "@/stores/studio";
import { useStudioContext } from "../context";
import { placeImages } from "../placement";

// Importer : photos (bouton, glisser-déposer, coller), PDF éditable façon
// Canva (chaque page devient une page Marka aux textes modifiables, inclus
// sans mur payant) et photos déjà utilisées dans la création.

const MAX_PAGES = 30;

export function UploadsPanel() {
  const t = useTranslations("studio.uploads");
  const { pickImages } = useStudioContext();
  const doc = useStudio((s) => s.doc);
  const pdfInput = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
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
      if (result.skippedPages > 0) toast.info(t("pdf.skippedPages", { count: result.skippedPages }));
      if (result.skipped > 0) toast.info(t("pdf.skipped", { count: result.skipped }));
    } catch (error) {
      toast.error(t(`pdf.${error instanceof PdfImportError ? error.code : "unreadable"}`));
    } finally {
      setBusy(false);
    }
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
        <button
          type="button"
          disabled={busy}
          onClick={() => pdfInput.current?.click()}
          className="flex h-14 items-center justify-center gap-2 rounded-xl bg-primary px-5 text-base font-semibold text-primary-foreground shadow-sm transition hover:brightness-110 disabled:opacity-60"
        >
          {busy ? <LoaderCircle className="size-5 animate-spin" aria-hidden="true" /> : <FileText className="size-5" aria-hidden="true" />}
          {busy ? t("pdf.busy") : t("pdf.browse")}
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
