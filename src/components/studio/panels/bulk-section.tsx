"use client";

import { useMemo, useState } from "react";
import { useTranslations } from "next-intl";
import { ImageIcon, Layers, Link2, Loader2, Upload } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { clonePage } from "@/lib/studio/doc";
import {
  applyBulkRow,
  bulkImageUrl,
  bulkLinkUrl,
  bulkNameMarker,
  bulkPlaceholders,
  MAX_DOCUMENT_PAGES,
  parseBulkTable,
} from "@/lib/studio/bulk";
import { prepareImage, type PreparedImage } from "@/lib/studio/images";
import type { DesignElement } from "@/lib/studio/types";
import { useStudio } from "@/stores/studio";

// Création en masse : la page courante sert de modèle. Ses textes portent des
// marqueurs {{colonne}} ; une colonne peut aussi être connectée à l'image
// d'un élément (adresse publique téléchargée puis intégrée au document,
// bornée comme un import) et au lien cliquable d'un élément (validé comme
// tout lien du document). Le tableau collé ou importé (CSV, TSV,
// point-virgule) produit une page par ligne, insérée après le modèle, en
// une seule étape d'historique annulable. Borné par les 30 pages du document.

const MAX_CONNECT_LIST = 12;
const MAX_IMAGE_DOWNLOAD_BYTES = 25 * 1024 * 1024;

async function downloadImage(url: string): Promise<PreparedImage> {
  const response = await fetch(url, {
    credentials: "omit",
    referrerPolicy: "no-referrer",
    signal: AbortSignal.timeout(15_000),
  });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  const declared = Number(response.headers.get("content-length") ?? 0);
  if (declared > MAX_IMAGE_DOWNLOAD_BYTES) throw new Error("Image trop lourde");
  const blob = await response.blob();
  if (blob.type && !blob.type.startsWith("image/")) throw new Error("Pas une image");
  return prepareImage(blob, { preserveAnimation: true });
}

export function BulkSection() {
  const t = useTranslations("studio.apps.bulk");
  const doc = useStudio((s) => s.doc);
  const pageIndex = useStudio((s) => s.pageIndex);
  const selection = useStudio((s) => s.selection);
  const [input, setInput] = useState("");
  const [imageCols, setImageCols] = useState<Record<string, string>>({});
  const [linkCols, setLinkCols] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);

  const page = doc?.pages[pageIndex] ?? null;
  const placeholders = useMemo(() => {
    if (!page) return [];
    const names: string[] = [];
    for (const el of page.elements) {
      if (el.type !== "text") continue;
      for (const name of bulkPlaceholders(el.text)) if (!names.includes(name)) names.push(name);
    }
    return names;
  }, [page]);

  const parsed = useMemo(() => (input.trim() ? parseBulkTable(input) : null), [input]);
  const columns = parsed?.table?.columns ?? [];

  // Connexion effective : choix explicite, sinon marqueur porté par le nom
  // de l'élément ({{photo}}) si la colonne existe dans le tableau.
  const effective = (choices: Record<string, string>, el: DesignElement) => {
    const chosen = choices[el.id];
    if (chosen !== undefined) return columns.includes(chosen) ? chosen : "";
    const marker = bulkNameMarker(el.name);
    return marker && columns.includes(marker) ? marker : "";
  };

  const imageElements = useMemo(
    () => (page?.elements.filter((el) => el.type === "image") ?? []).slice(0, MAX_CONNECT_LIST),
    [page],
  );
  const linkElements = useMemo(
    () =>
      (page?.elements.filter(
        (el) => el.link || selection.includes(el.id) || (el.type !== "image" && bulkNameMarker(el.name)),
      ) ?? []).slice(0, MAX_CONNECT_LIST),
    [page, selection],
  );
  const connectCapped =
    (page?.elements.filter((el) => el.type === "image").length ?? 0) > MAX_CONNECT_LIST ||
    linkElements.length >= MAX_CONNECT_LIST;

  const imageMap = new Map(imageElements.map((el) => [el.id, effective(imageCols, el)]));
  const linkMap = new Map(linkElements.map((el) => [el.id, effective(linkCols, el)]));
  const hasConnection = [...imageMap.values(), ...linkMap.values()].some(Boolean);

  const room = doc ? Math.max(0, MAX_DOCUMENT_PAGES - doc.pages.length) : 0;
  const rowCount = parsed?.table?.rows.length ?? 0;
  const generateCount = Math.min(rowCount, room);
  const missing = parsed?.table ? placeholders.filter((name) => !parsed.table!.columns.includes(name)) : [];
  const canGenerate = Boolean(
    doc && page && parsed?.table && (placeholders.length > 0 || hasConnection) && generateCount > 0 && !busy,
  );

  const onFile = async (file: File | undefined) => {
    if (!file) return;
    if (file.size > 1_000_000) {
      toast.error(t("errors.inputTooLong"));
      return;
    }
    setInput(await file.text());
  };

  const generate = async () => {
    if (!canGenerate || !doc || !page || !parsed?.table) return;
    setBusy(true);
    try {
      const rows = parsed.table.rows.slice(0, generateCount);
      // Images des lignes : adresses validées, téléchargées une fois chacune
      // (4 en parallèle), intégrées au document comme un import ordinaire.
      // Échec ou adresse invalide : l'image du modèle reste, comptée et dite.
      let imageFailures = 0;
      let linkFailures = 0;
      const wanted = new Set<string>();
      for (const row of rows) {
        for (const el of imageElements) {
          const column = imageMap.get(el.id);
          if (!column) continue;
          const value = row[column] ?? "";
          if (!value.trim()) continue;
          const url = bulkImageUrl(value);
          if (url) wanted.add(url);
          else imageFailures++;
        }
      }
      const downloaded = new Map<string, PreparedImage | null>();
      const queue = [...wanted];
      await Promise.all(
        Array.from({ length: Math.min(4, queue.length) }, async () => {
          for (;;) {
            const url = queue.shift();
            if (!url) return;
            try {
              downloaded.set(url, await downloadImage(url));
            } catch {
              downloaded.set(url, null);
            }
          }
        }),
      );

      const pages = rows.map((row) => {
        const next = clonePage(page);
        next.elements = next.elements.map((el) => {
          let out: DesignElement = el;
          if (out.type === "text") out = { ...out, text: applyBulkRow(out.text, row), lines: undefined };
          const imageColumn = out.type === "image" ? imageMap.get(out.id) : undefined;
          if (out.type === "image" && imageColumn) {
            const value = row[imageColumn] ?? "";
            const url = value.trim() ? bulkImageUrl(value) : null;
            const prepared = url ? downloaded.get(url) : null;
            if (prepared) {
              out = {
                ...out,
                src: prepared.src,
                naturalWidth: prepared.naturalWidth,
                naturalHeight: prepared.naturalHeight,
                crop: null,
                cutout: null,
                name: bulkNameMarker(out.name) ? undefined : out.name,
              };
            } else if (url) imageFailures++;
          }
          const linkColumn = linkMap.get(out.id);
          if (linkColumn) {
            const value = row[linkColumn] ?? "";
            if (!value.trim()) {
              out = { ...out, link: undefined };
            } else {
              const link = bulkLinkUrl(value);
              if (link) out = { ...out, link, name: bulkNameMarker(out.name) ? undefined : out.name };
              else {
                // Jamais le lien d'une autre ligne ni un lien inventé.
                out = { ...out, link: undefined };
                linkFailures++;
              }
            }
          }
          return out;
        });
        return next;
      });

      const current = useStudio.getState().doc;
      const insertCount = current ? Math.min(pages.length, Math.max(0, MAX_DOCUMENT_PAGES - current.pages.length)) : 0;
      if (!insertCount) return;
      const toInsert = pages.slice(0, insertCount);
      useStudio.getState().change((docNow) => ({
        ...docNow,
        pages: [...docNow.pages.slice(0, pageIndex + 1), ...toInsert, ...docNow.pages.slice(pageIndex + 1)],
      }));
      useStudio.getState().setPage(pageIndex + 1);
      toast.success(t("done", { count: toInsert.length }));
      if (imageFailures > 0 || linkFailures > 0) {
        toast.warning(t("failures", { images: imageFailures, links: linkFailures }));
      }
    } finally {
      setBusy(false);
    }
  };

  const columnSelect = (
    value: string,
    onChange: (column: string) => void,
    label: string,
  ) => (
    <select
      value={value}
      onChange={(e) => onChange(e.target.value)}
      aria-label={label}
      className="min-h-14 w-full min-w-0 rounded-lg border bg-background px-2 text-sm focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
    >
      <option value="">{t("connectNone")}</option>
      {columns.map((column) => (
        <option key={column} value={column}>
          {column}
        </option>
      ))}
    </select>
  );

  const elementLabel = (el: DesignElement, index: number) => {
    if (el.name && !bulkNameMarker(el.name)) return el.name.slice(0, 32);
    if (el.type === "text") return el.text.split("\n")[0]!.slice(0, 32) || t("connectElement", { index: index + 1 });
    return t("connectElement", { index: index + 1 });
  };

  return (
    <section className="grid gap-2 rounded-xl border bg-background p-3">
      <h3 className="flex items-center gap-1.5 text-sm font-bold">
        <Layers className="size-4 text-primary" aria-hidden="true" />
        {t("title")}
      </h3>
      <p className="text-xs leading-relaxed text-muted-foreground">{t("help")}</p>
      {placeholders.length > 0 ? (
        <p className="text-xs leading-relaxed">
          <span className="font-medium">{t("markers")}</span>{" "}
          {placeholders.map((name) => (
            <span key={name} className="mr-1 inline-block rounded-full bg-emerald-50 px-2 py-0.5 font-mono text-[11px] text-emerald-900 dark:bg-emerald-950 dark:text-emerald-100">
              {`{{${name}}}`}
            </span>
          ))}
        </p>
      ) : (
        <p className="rounded-lg bg-amber-50 px-2.5 py-2 text-xs leading-relaxed text-amber-900 dark:bg-amber-950/40 dark:text-amber-100">{t("noMarker")}</p>
      )}
      <label className="grid gap-1 text-xs">
        <span className="text-muted-foreground">{t("dataLabel")}</span>
        <textarea
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder={t("placeholder")}
          rows={5}
          spellCheck={false}
          className="w-full min-w-0 rounded-lg border bg-background px-2.5 py-2 font-mono text-xs leading-relaxed focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
        />
      </label>
      <label className="flex min-h-14 cursor-pointer items-center gap-2 rounded-lg border px-3 text-sm transition hover:bg-muted">
        <Upload className="size-4 text-primary" aria-hidden="true" />
        {t("importFile")}
        <input
          type="file"
          accept=".csv,.tsv,.txt,text/csv,text/tab-separated-values,text/plain"
          className="sr-only"
          onChange={(e) => void onFile(e.target.files?.[0])}
        />
      </label>
      {parsed?.error && <p className="text-xs leading-relaxed text-destructive">{t(`errors.${parsed.error}`)}</p>}
      {parsed?.table && (
        <p className="text-xs leading-relaxed text-muted-foreground">
          {t("summary", { rows: rowCount, columns: parsed.table.columns.join(", ") })}
          {missing.length > 0 && <> {t("missing", { names: missing.join(", ") })}</>}
          {rowCount > room && <> {t("capped", { room })}</>}
        </p>
      )}
      {parsed?.table && (imageElements.length > 0 || linkElements.length > 0) && (
        <div className="grid gap-2 rounded-lg bg-emerald-50/70 p-2.5 dark:bg-emerald-950/30">
          <p className="text-xs leading-relaxed">
            <span className="font-bold">{t("connectTitle")}</span>{" "}
            <span className="text-muted-foreground">{t("connectHelp")}</span>
          </p>
          {imageElements.map((el, index) => (
            <label key={el.id} className="grid grid-cols-[3rem_minmax(0,1fr)] items-center gap-2">
              <span className="relative block size-12 overflow-hidden rounded-lg border bg-background">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={el.src} alt="" className="size-full object-cover" />
                <ImageIcon className="absolute right-0.5 bottom-0.5 size-3.5 rounded bg-background/85 p-0.5 text-primary" aria-hidden="true" />
              </span>
              {columnSelect(imageMap.get(el.id) ?? "", (column) => setImageCols((prev) => ({ ...prev, [el.id]: column })), t("connectImage", { index: index + 1 }))}
            </label>
          ))}
          {linkElements.map((el, index) => (
            <label key={el.id} className="grid grid-cols-[3rem_minmax(0,1fr)] items-center gap-2">
              <span className="flex size-12 flex-col items-center justify-center gap-0.5 overflow-hidden rounded-lg border bg-background px-1 text-center">
                <Link2 className="size-4 shrink-0 text-primary" aria-hidden="true" />
                <span className="w-full truncate text-[9px] leading-tight text-muted-foreground">{elementLabel(el, index)}</span>
              </span>
              {columnSelect(linkMap.get(el.id) ?? "", (column) => setLinkCols((prev) => ({ ...prev, [el.id]: column })), t("connectLink", { label: elementLabel(el, index) }))}
            </label>
          ))}
          {linkElements.length === 0 && <p className="text-xs leading-relaxed text-muted-foreground">{t("connectHint")}</p>}
          {connectCapped && <p className="text-xs leading-relaxed text-muted-foreground">{t("connectCapped", { count: MAX_CONNECT_LIST })}</p>}
        </div>
      )}
      <Button onClick={() => void generate()} disabled={!canGenerate} className="min-h-14 text-base">
        {busy && <Loader2 className="size-5 animate-spin motion-reduce:animate-none" aria-hidden="true" />}
        {busy ? t("generating") : t("generate", { count: generateCount })}
      </Button>
    </section>
  );
}
