"use client";

import { useMemo, useState } from "react";
import { useTranslations } from "next-intl";
import { Copy, Loader2, ScanText, Type } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { createText } from "@/lib/studio/doc";
import { detectImageText, ocrSupported, placeOcrBlocks, type OcrBlock } from "@/lib/studio/ocr";
import type { ImageElement } from "@/lib/studio/types";
import { useStudio } from "@/stores/studio";

// Extraction de texte d'une image (OCR) : la reconnaissance est celle du
// navigateur de l'utilisateur quand il la propose, dite en clair ici. Les
// blocs lus sont montrés avant pose, puis posés comme textes ordinaires à
// leur place sur l'image, en une seule étape d'historique annulable. Si le
// navigateur ne propose pas la lecture, c'est dit honnêtement et rien
// n'est inventé à la place.

const MAX_IMAGE_LIST = 12;
const MAX_ELEMENTS_PER_PAGE = 300;

export function OcrSection() {
  const t = useTranslations("studio.apps.ocr");
  const doc = useStudio((s) => s.doc);
  const pageIndex = useStudio((s) => s.pageIndex);
  const selection = useStudio((s) => s.selection);
  const [imageId, setImageId] = useState<string>("");
  const [result, setResult] = useState<{ imageId: string; pageIndex: number; blocks: OcrBlock[] } | null>(null);
  const [busy, setBusy] = useState(false);
  const supported = useMemo(() => ocrSupported(), []);

  const page = doc?.pages[pageIndex];
  const images = useMemo(
    () => (page?.elements.filter((el): el is ImageElement => el.type === "image" && !el.hidden) ?? []).slice(0, MAX_IMAGE_LIST),
    [page],
  );
  const selected = images.find((el) => el.id === imageId) ?? images.find((el) => selection.includes(el.id)) ?? images[0];

  const blocks = result && result.imageId === selected?.id && result.pageIndex === pageIndex ? result.blocks : null;

  const read = async () => {
    if (!selected || busy) return;
    setBusy(true);
    setResult(null);
    try {
      const found = await detectImageText(selected.src, selected.naturalWidth, selected.naturalHeight);
      setResult({ imageId: selected.id, pageIndex, blocks: found });
      if (!found.length) toast.info(t("noneFound"));
    } catch {
      toast.error(t("failed"));
    } finally {
      setBusy(false);
    }
  };

  const place = () => {
    if (!selected || !blocks?.length || !page) return;
    const placements = placeOcrBlocks(blocks, selected);
    if (!placements.length) {
      toast.error(t("outsideVisible"));
      return;
    }
    if (page.elements.length + placements.length > MAX_ELEMENTS_PER_PAGE) {
      toast.error(t("pageFull"));
      return;
    }
    const texts = placements.map((placement) =>
      createText({
        text: placement.text,
        x: placement.x,
        y: placement.y,
        width: placement.width,
        height: placement.height,
        fontSize: placement.fontSize,
        rotation: placement.rotation,
        name: t("elementName"),
      }),
    );
    useStudio.getState().add(texts);
    toast.success(t("placed", { count: texts.length }));
    setResult(null);
  };

  const copy = async () => {
    if (!blocks?.length) return;
    try {
      await navigator.clipboard.writeText(blocks.map((block) => block.text).join("\n"));
      toast.success(t("copied"));
    } catch {
      toast.error(t("copyFailed"));
    }
  };

  return (
    <section className="grid gap-2 rounded-xl border bg-background p-3">
      <h3 className="flex items-center gap-1.5 text-xs font-semibold">
        <ScanText className="size-4 text-emerald-700 dark:text-emerald-400" aria-hidden="true" />
        {t("title")}
      </h3>
      <p className="text-[11px] leading-relaxed text-muted-foreground">{t("help")}</p>
      {!supported ? (
        <p className="rounded-lg bg-muted px-3 py-2 text-[11px] leading-relaxed text-muted-foreground">{t("unsupported")}</p>
      ) : !images.length ? (
        <p className="rounded-lg bg-muted px-3 py-2 text-[11px] leading-relaxed text-muted-foreground">{t("noImage")}</p>
      ) : (
        <>
          <div className="grid grid-cols-4 gap-2" role="listbox" aria-label={t("chooseImage")}>
            {images.map((image) => (
              <button
                key={image.id}
                type="button"
                role="option"
                aria-selected={selected?.id === image.id}
                onClick={() => setImageId(image.id)}
                className={`min-h-14 overflow-hidden rounded-lg border-2 transition focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none ${
                  selected?.id === image.id ? "border-emerald-600" : "border-transparent hover:border-muted-foreground/40"
                }`}
              >
                {/* Vignette de l'image du document, déjà intégrée ou publique. */}
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={image.src} alt={image.alt ?? ""} className="h-14 w-full object-cover" loading="lazy" />
              </button>
            ))}
          </div>
          <Button onClick={() => void read()} disabled={busy || !selected} className="min-h-14 text-base">
            {busy ? <Loader2 className="size-5 animate-spin" aria-hidden="true" /> : <ScanText className="size-5" aria-hidden="true" />}
            {busy ? t("reading") : t("read")}
          </Button>
          {blocks && blocks.length > 0 && (
            <>
              <p className="text-[11px] font-medium">{t("found", { count: blocks.length })}</p>
              <ul className="grid max-h-40 gap-1 overflow-y-auto rounded-lg bg-muted p-2">
                {blocks.map((block, index) => (
                  <li key={index} className="truncate text-xs" title={block.text}>
                    {block.text}
                  </li>
                ))}
              </ul>
              <Button onClick={place} className="min-h-14 text-base">
                <Type className="size-5" aria-hidden="true" />
                {t("place")}
              </Button>
              <Button onClick={() => void copy()} variant="outline" className="min-h-14 text-base">
                <Copy className="size-5" aria-hidden="true" />
                {t("copy")}
              </Button>
              <p className="text-[11px] leading-relaxed text-muted-foreground">{t("reviewHelp")}</p>
            </>
          )}
        </>
      )}
    </section>
  );
}
