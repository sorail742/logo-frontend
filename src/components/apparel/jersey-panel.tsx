"use client";

import { useMemo, useState } from "react";
import { useTranslations } from "next-intl";
import {
  AlertTriangle,
  ChevronLeft,
  ChevronRight,
  FileDown,
  FlipHorizontal2,
  ImageDown,
  Loader2,
  Plus,
  Shirt,
  Trash2,
} from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { useProject } from "@/hooks/use-project";
import { api } from "@/lib/api";
import {
  JERSEY_STYLES,
  layoutJerseySheet,
  renderJerseySheetSvg,
  renderJerseyStylePreview,
  type JerseyInput,
  type JerseyPlayer,
  type JerseySheetSize,
  type JerseyStyleId,
} from "@/lib/apparel/jersey";
import { buildJerseyPdf } from "@/lib/apparel/jersey-pdf";
import { downloadBlob, svgToPngBlob } from "@/lib/render/export";
import { buildZip } from "@/lib/render/zip";
import { cn } from "@/lib/utils";

// Maillots : noms et numéros sur papier blanc seulement, miroir presse par défaut,
// tailles réelles en cm, planches A4/A3 exportées en PDF et PNG 300 dpi.

const SWATCHES = ["#ffffff", "#111111", "#0b3d91", "#c1121f", "#0f6b5c", "#f59e0b", "#facc15", "#7c2d12"];
const HEIGHTS_CM = [15, 20, 25, 30];

function ColorField({
  label,
  value,
  onChange,
}: Readonly<{ label: string; value: string; onChange(color: string): void }>) {
  return (
    <div className="grid min-w-0 gap-2">
      <span className="text-muted-foreground text-xs font-semibold tracking-wide uppercase">{label}</span>
      <div className="flex flex-wrap items-center gap-1.5">
        {SWATCHES.map((color) => (
          <button
            key={color}
            type="button"
            aria-pressed={value === color}
            aria-label={`${label} ${color}`}
            title={color}
            onClick={() => onChange(color)}
            className={cn(
              "size-9 shrink-0 rounded-full border shadow-xs transition hover:scale-110 active:scale-95",
              value === color && "ring-primary ring-offset-background ring-2 ring-offset-2",
            )}
            style={{ background: color }}
          />
        ))}
        <label className="relative size-9 shrink-0 cursor-pointer overflow-hidden rounded-full border shadow-xs" title={value}>
          <span className="absolute inset-0" style={{ background: `conic-gradient(#f00,#ff0,#0f0,#0ff,#00f,#f0f,#f00)` }} />
          <input
            type="color"
            value={value}
            onChange={(e) => onChange(e.target.value)}
            className="absolute inset-0 cursor-pointer opacity-0"
            aria-label={label}
          />
        </label>
        <span className="text-muted-foreground font-mono text-xs uppercase">{value}</span>
      </div>
    </div>
  );
}

export function JerseyPanel() {
  const t = useTranslations("apparel.jersey");
  const { pid, can } = useProject();
  const canEdit = can("content.edit");
  const [players, setPlayers] = useState<JerseyPlayer[]>([
    { name: "KEITA", number: "10" },
    { name: "DIALLO", number: "7" },
    { name: "BARRY", number: "9" },
  ]);
  const [styleId, setStyleId] = useState<JerseyStyleId>("contour-double-bloc");
  const [fillColor, setFillColor] = useState("#ffffff");
  const [outlineColor, setOutlineColor] = useState("#0b3d91");
  const [numberHeightCm, setNumberHeightCm] = useState(20);
  const [sheet, setSheet] = useState<JerseySheetSize>("A3");
  const [mirror, setMirror] = useState(true);
  const [nameArc, setNameArc] = useState(true);
  const [page, setPage] = useState(0);
  const [exporting, setExporting] = useState<"pdf" | "png" | null>(null);

  const validPlayers = useMemo(
    () =>
      players
        .map((p) => ({ name: p.name.trim().toUpperCase().slice(0, 24), number: p.number.trim() }))
        .filter((p) => /^[0-9]{1,3}$/.test(p.number))
        .slice(0, 60),
    [players],
  );
  const input: JerseyInput = {
    players: validPlayers,
    styleId,
    fillColor,
    outlineColor,
    numberHeightCm,
    sheet,
    mirror,
    nameArc,
  };
  const layout = useMemo(() => layoutJerseySheet(input), [input.players, styleId, fillColor, outlineColor, numberHeightCm, sheet, mirror, nameArc]); // eslint-disable-line react-hooks/exhaustive-deps
  const pageIndex = Math.min(page, layout.pages.length - 1);
  const previewSvg = useMemo(
    () => renderJerseySheetSvg(layout, input, pageIndex, { guides: true, idPrefix: "jersey-preview" }),
    [layout, pageIndex, styleId, fillColor, outlineColor, mirror, nameArc], // eslint-disable-line react-hooks/exhaustive-deps
  );

  const updatePlayer = (index: number, patch: Partial<JerseyPlayer>) =>
    setPlayers((rows) => rows.map((row, i) => (i === index ? { ...row, ...patch } : row)));

  /** Validation serveur (même mise en page) avant export ; en échec, la planche locale reste. */
  const validate = async () => {
    if (!canEdit) return layout;
    try {
      return await api.apparel.jerseySheet(pid, input);
    } catch {
      toast.warning(t("validateFailed"));
      return layout;
    }
  };

  const exportSheet = async (kind: "pdf" | "png") => {
    if (!validPlayers.length) {
      toast.error(t("emptyPlayers"));
      return;
    }
    setExporting(kind);
    try {
      const checked = await validate();
      const dpiSize = Math.round((checked.sheetHeightMm / 25.4) * 300);
      const base = `maillots-${sheet.toLowerCase()}${mirror ? "-miroir" : ""}`;
      if (kind === "pdf") {
        const pages = [];
        for (let i = 0; i < checked.pages.length; i++) {
          const svg = renderJerseySheetSvg(checked, input, i, { idPrefix: `jersey-pdf-${i}` });
          const blob = await svgToPngBlob(svg, { size: dpiSize, type: "image/jpeg", quality: 0.95, background: "#ffffff" });
          pages.push({
            jpeg: new Uint8Array(await blob.arrayBuffer()),
            widthPx: Math.round((checked.sheetWidthMm / checked.sheetHeightMm) * dpiSize),
            heightPx: dpiSize,
          });
        }
        downloadBlob(buildJerseyPdf(pages, checked.sheetWidthMm, checked.sheetHeightMm), `${base}.pdf`);
      } else {
        const files = [];
        for (let i = 0; i < checked.pages.length; i++) {
          const svg = renderJerseySheetSvg(checked, input, i, { idPrefix: `jersey-png-${i}` });
          const blob = await svgToPngBlob(svg, { size: dpiSize, background: "#ffffff" });
          files.push({ path: `${base}-page-${i + 1}.png`, data: blob });
        }
        if (files.length === 1) downloadBlob(files[0]!.data, files[0]!.path);
        else downloadBlob(await buildZip(files), `${base}.zip`);
      }
      toast.success(t("exported"));
    } catch {
      toast.error(t("exportFailed"));
    } finally {
      setExporting(null);
    }
  };

  return (
    <section className="mb-8 grid min-w-0 gap-4" aria-label={t("title")}>
      <div className="flex min-w-0 flex-wrap items-center gap-2">
        <Shirt className="text-primary size-6 shrink-0" aria-hidden="true" />
        <h2 className="min-w-0 text-xl font-extrabold tracking-tight break-words">{t("title")}</h2>
        <Badge variant={mirror ? "default" : "secondary"} className="ml-auto shrink-0">
          <FlipHorizontal2 aria-hidden="true" />
          {mirror ? t("mirrorBadge") : t("mirrorOffBadge")}
        </Badge>
      </div>
      <p className="text-muted-foreground -mt-2 max-w-3xl text-sm">{t("description")}</p>

      <div className="grid min-w-0 gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,420px)]">
        <div className="grid min-w-0 content-start gap-5">
          {/* Catalogue de styles */}
          <fieldset className="grid min-w-0 gap-2">
            <legend className="text-muted-foreground mb-1 text-xs font-semibold tracking-wide uppercase">
              {t("style")}
            </legend>
            <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
              {JERSEY_STYLES.map((style) => (
                <button
                  key={style.id}
                  type="button"
                  aria-pressed={styleId === style.id}
                  onClick={() => setStyleId(style.id)}
                  className={cn(
                    "grid min-w-0 gap-1 overflow-hidden rounded-xl border bg-white p-1.5 text-center transition hover:-translate-y-0.5",
                    styleId === style.id ? "border-primary ring-primary/40 ring-2" : "hover:border-primary/50",
                  )}
                >
                  <span
                    className="block aspect-[4/3] w-full min-w-0 [&>svg]:h-full [&>svg]:w-full"
                    dangerouslySetInnerHTML={{ __html: renderJerseyStylePreview(style.id, fillColor, outlineColor) }}
                  />
                  <span className="text-[11px] leading-tight font-semibold break-words text-neutral-800">
                    {t(`styles.${style.id}`)}
                  </span>
                </button>
              ))}
            </div>
          </fieldset>

          <div className="grid min-w-0 gap-4 sm:grid-cols-2">
            <ColorField label={t("fill")} value={fillColor} onChange={setFillColor} />
            <ColorField label={t("outline")} value={outlineColor} onChange={setOutlineColor} />
          </div>

          {/* Équipe */}
          <div className="grid min-w-0 gap-2">
            <span className="text-muted-foreground text-xs font-semibold tracking-wide uppercase">{t("players")}</span>
            <div className="grid min-w-0 gap-2">
              {players.map((player, index) => (
                <div key={index} className="flex min-w-0 items-center gap-2">
                  <Input
                    value={player.name}
                    onChange={(e) => updatePlayer(index, { name: e.target.value.toUpperCase() })}
                    placeholder={t("playerName")}
                    aria-label={t("playerName")}
                    maxLength={24}
                    className="min-w-0 flex-1 uppercase"
                  />
                  <Input
                    value={player.number}
                    onChange={(e) => updatePlayer(index, { number: e.target.value.replace(/[^0-9]/g, "").slice(0, 3) })}
                    placeholder="10"
                    aria-label={t("playerNumber")}
                    inputMode="numeric"
                    className="w-20 shrink-0 text-center font-bold"
                  />
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    className="shrink-0"
                    aria-label={t("removePlayer")}
                    disabled={players.length <= 1}
                    onClick={() => setPlayers((rows) => rows.filter((_, i) => i !== index))}
                  >
                    <Trash2 />
                  </Button>
                </div>
              ))}
            </div>
            <Button
              type="button"
              variant="outline"
              className="justify-self-start"
              disabled={players.length >= 60}
              onClick={() => setPlayers((rows) => [...rows, { name: "", number: String(rows.length + 1) }])}
            >
              <Plus /> {t("addPlayer")}
            </Button>
          </div>

          {/* Réglages planche */}
          <div className="grid min-w-0 gap-4 sm:grid-cols-2">
            <fieldset className="grid min-w-0 gap-2">
              <legend className="text-muted-foreground mb-1 text-xs font-semibold tracking-wide uppercase">
                {t("height")}
              </legend>
              <div className="flex flex-wrap gap-1.5">
                {HEIGHTS_CM.map((cm) => (
                  <button
                    key={cm}
                    type="button"
                    aria-pressed={numberHeightCm === cm}
                    onClick={() => setNumberHeightCm(cm)}
                    className={cn(
                      "min-h-11 rounded-full border px-4 text-sm font-bold transition",
                      numberHeightCm === cm ? "bg-primary text-primary-foreground border-primary" : "hover:bg-muted",
                    )}
                  >
                    {t("heightUnit", { cm })}
                  </button>
                ))}
              </div>
            </fieldset>
            <fieldset className="grid min-w-0 gap-2">
              <legend className="text-muted-foreground mb-1 text-xs font-semibold tracking-wide uppercase">
                {t("sheet")}
              </legend>
              <div className="flex flex-wrap gap-1.5">
                {(["A4", "A3"] as JerseySheetSize[]).map((size) => (
                  <button
                    key={size}
                    type="button"
                    aria-pressed={sheet === size}
                    onClick={() => setSheet(size)}
                    className={cn(
                      "min-h-11 rounded-full border px-5 text-sm font-bold transition",
                      sheet === size ? "bg-primary text-primary-foreground border-primary" : "hover:bg-muted",
                    )}
                  >
                    {size}
                  </button>
                ))}
              </div>
            </fieldset>
          </div>

          <div className="grid min-w-0 gap-3">
            <label className="flex min-w-0 cursor-pointer items-center gap-3 text-sm font-semibold">
              <Switch checked={mirror} onCheckedChange={setMirror} aria-label={t("mirrorToggle")} />
              <span className="min-w-0 break-words">{t("mirrorToggle")}</span>
            </label>
            <p className="text-muted-foreground text-sm">{t("mirrorHint")}</p>
            <label className="flex min-w-0 cursor-pointer items-center gap-3 text-sm font-semibold">
              <Switch checked={nameArc} onCheckedChange={setNameArc} aria-label={t("nameArc")} />
              <span className="min-w-0 break-words">{t("nameArc")}</span>
            </label>
          </div>
        </div>

        {/* Aperçu papier blanc seulement */}
        <div className="grid min-w-0 content-start gap-3">
          <span className="text-muted-foreground text-xs font-semibold tracking-wide uppercase">{t("preview")}</span>
          <div className="relative min-w-0 overflow-hidden rounded-2xl border bg-white shadow-xs">
            <div
              className="[&>svg]:block [&>svg]:h-auto [&>svg]:w-full"
              dangerouslySetInnerHTML={{ __html: previewSvg }}
            />
            {mirror && (
              <span className="absolute top-2 left-2 rounded-full bg-neutral-900/85 px-2.5 py-1 text-[11px] font-bold text-white">
                {t("mirrorBadge")}
              </span>
            )}
          </div>
          <div className="flex min-w-0 flex-wrap items-center gap-2">
            <span className="text-muted-foreground min-w-0 text-sm break-words">
              {t("summary", { players: layout.totals.players, pages: layout.totals.pages, sheet, cm: numberHeightCm })}
            </span>
            {layout.pages.length > 1 && (
              <span className="ml-auto flex shrink-0 items-center gap-1">
                <Button type="button" variant="outline" size="icon-sm" aria-label={t("prevPage")} disabled={pageIndex <= 0} onClick={() => setPage(pageIndex - 1)}>
                  <ChevronLeft />
                </Button>
                <span className="text-sm font-semibold">{t("page", { page: pageIndex + 1, pages: layout.pages.length })}</span>
                <Button type="button" variant="outline" size="icon-sm" aria-label={t("nextPage")} disabled={pageIndex >= layout.pages.length - 1} onClick={() => setPage(pageIndex + 1)}>
                  <ChevronRight />
                </Button>
              </span>
            )}
          </div>
          {layout.warnings.length > 0 && (
            <ul className="grid min-w-0 gap-1.5">
              {layout.warnings.map((warning, i) => (
                <li key={i} className="flex min-w-0 items-start gap-2 rounded-xl bg-amber-50 px-3 py-2 text-sm text-amber-900 dark:bg-amber-950 dark:text-amber-100">
                  <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
                  <span className="min-w-0 break-words">{warning.message}</span>
                </li>
              ))}
            </ul>
          )}
          <div className="grid min-w-0 gap-2">
            <Button size="lg" className="h-14 w-full min-w-0 text-base font-bold whitespace-normal" disabled={exporting !== null || !validPlayers.length} onClick={() => void exportSheet("pdf")}>
              {exporting === "pdf" ? <Loader2 className="animate-spin" /> : <FileDown />}
              {exporting === "pdf" ? t("exporting") : t("exportPdf")}
            </Button>
            <Button size="lg" variant="outline" className="h-14 w-full min-w-0 text-base font-bold whitespace-normal" disabled={exporting !== null || !validPlayers.length} onClick={() => void exportSheet("png")}>
              {exporting === "png" ? <Loader2 className="animate-spin" /> : <ImageDown />}
              {exporting === "png" ? t("exporting") : t("exportPng")}
            </Button>
          </div>
          <p className="text-muted-foreground text-xs">{t("printHint", { sheet })}</p>
        </div>
      </div>
    </section>
  );
}
