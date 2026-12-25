"use client";

import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import { useTranslations } from "next-intl";
import { BarChart3, Eraser, PenLine, Spline, StickyNote, Table2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { mix } from "@/lib/render/color";
import { createConnector, createShape, createSvg, createText, solid } from "@/lib/studio/doc";
import { ensureFonts, relayout } from "@/lib/studio/text";
import { CONNECTOR_ROUTES, type ConnectorRoute, type DesignElement, type TextElement } from "@/lib/studio/types";
import { useStudio } from "@/stores/studio";
import { useStudioContext } from "../context";
import { addCentered, pageUnit, useInkColors } from "../placement";

// Outils : dessin libre et signature (ardoise → élément SVG éditable),
// note adhésive, tableau et graphique en barres aux couleurs de la marque.
// Tout est posé au centre, sélectionné, et exportable comme le reste.

interface Stroke {
  color: string;
  width: number;
  points: { x: number; y: number }[];
}

const PAD_W = 264;
const PAD_H = 176;

function DrawingPad({
  strokes,
  setStrokes,
  color,
  width,
  label,
}: {
  strokes: Stroke[];
  setStrokes(next: Stroke[]): void;
  color: string;
  width: number;
  label: string;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const drawing = useRef<Stroke | null>(null);

  useEffect(() => {
    const el = canvas.current;
    const ctx = el?.getContext("2d");
    if (!el || !ctx) return;
    ctx.clearRect(0, 0, PAD_W, PAD_H);
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    for (const stroke of strokes) {
      ctx.strokeStyle = stroke.color;
      ctx.lineWidth = stroke.width;
      ctx.beginPath();
      stroke.points.forEach((point, i) => (i === 0 ? ctx.moveTo(point.x, point.y) : ctx.lineTo(point.x, point.y)));
      if (stroke.points.length === 1) ctx.lineTo(stroke.points[0]!.x + 0.1, stroke.points[0]!.y + 0.1);
      ctx.stroke();
    }
  }, [strokes]);

  const point = (event: ReactPointerEvent<HTMLCanvasElement>) => {
    const rect = event.currentTarget.getBoundingClientRect();
    return {
      x: ((event.clientX - rect.left) / rect.width) * PAD_W,
      y: ((event.clientY - rect.top) / rect.height) * PAD_H,
    };
  };

  return (
    <canvas
      ref={canvas}
      width={PAD_W}
      height={PAD_H}
      role="img"
      aria-label={label}
      className="w-full touch-none rounded-lg border bg-[repeating-linear-gradient(0deg,transparent,transparent_21px,var(--border)_22px)] shadow-inner"
      style={{ aspectRatio: `${PAD_W} / ${PAD_H}` }}
      onPointerDown={(event) => {
        event.currentTarget.setPointerCapture(event.pointerId);
        drawing.current = { color, width, points: [point(event)] };
        setStrokes([...strokes, drawing.current]);
      }}
      onPointerMove={(event) => {
        if (!drawing.current) return;
        drawing.current = { ...drawing.current, points: [...drawing.current.points, point(event)] };
        setStrokes([...strokes.slice(0, -1), drawing.current]);
      }}
      onPointerUp={() => {
        drawing.current = null;
      }}
      onPointerCancel={() => {
        drawing.current = null;
      }}
    />
  );
}

/** Traits de l'ardoise → élément SVG (path nettoyé côté serveur à la sauvegarde). */
function drawingElement(strokes: Stroke[], name: string, targetWidth: number): DesignElement | null {
  const points = strokes.flatMap((stroke) => stroke.points);
  if (!points.length) return null;
  const minX = Math.min(...points.map((p) => p.x));
  const minY = Math.min(...points.map((p) => p.y));
  const maxX = Math.max(...points.map((p) => p.x));
  const maxY = Math.max(...points.map((p) => p.y));
  const pad = 8;
  const boxW = Math.max(16, maxX - minX + pad * 2);
  const boxH = Math.max(16, maxY - minY + pad * 2);
  const paths = strokes
    .map((stroke) => {
      const d = stroke.points
        .map((p, i) => `${i === 0 ? "M" : "L"}${(p.x - minX + pad).toFixed(1)} ${(p.y - minY + pad).toFixed(1)}`)
        .join(" ");
      return `<path d="${d}" fill="none" stroke="${stroke.color}" stroke-width="${stroke.width}" stroke-linecap="round" stroke-linejoin="round"/>`;
    })
    .join("");
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${boxW.toFixed(1)} ${boxH.toFixed(1)}" width="${boxW.toFixed(1)}" height="${boxH.toFixed(1)}">${paths}</svg>`;
  const width = Math.min(targetWidth, useStudio.getState().doc!.width * 0.8);
  return createSvg(svg, "drawing", { name, width, height: (width * boxH) / boxW, role: "decor" });
}

export function ToolsPanel() {
  const t = useTranslations("studio.tools");
  const { brand } = useStudioContext();
  const { accent, secondary, ink } = useInkColors(brand);
  const [strokes, setStrokes] = useState<Stroke[]>([]);
  const [color, setColor] = useState<string | null>(null);
  const [penWidth, setPenWidth] = useState(4);
  const [rows, setRows] = useState(3);
  const [cols, setCols] = useState(3);
  const [chartData, setChartData] = useState("");
  const [route, setRoute] = useState<ConnectorRoute>("elbow");
  const selection = useStudio((s) => s.selection);
  const pageElements = useStudio((s) => s.doc?.pages[s.pageIndex]?.elements);
  const picked = (pageElements ?? []).filter((el) => selection.includes(el.id));
  const connectable =
    picked.length === 2 && picked.every((el) => !(el.type === "shape" && el.shape === "connector")) ? picked : null;
  const pen = color ?? accent;
  const palette = [...new Set([accent, secondary, ink, "#111827", "#dc2626", "#2563eb"])];

  const heading = brand?.heading ?? { fontId: "montserrat", fontWeight: 800 };
  const body = brand?.body ?? { fontId: "inter", fontWeight: 400 };

  const makeText = async (content: string, patch: Partial<TextElement>) => {
    await ensureFonts([heading, body]);
    return relayout(
      createText({
        text: content,
        fontId: body.fontId,
        fontWeight: body.fontWeight,
        fontSize: pageUnit() * 0.032,
        fill: solid(ink),
        width: pageUnit() * 0.4,
        ...patch,
      }),
    );
  };

  const addDrawing = (kind: "drawing" | "signature") => {
    const el = drawingElement(strokes, t(kind === "signature" ? "signatureName" : "drawingName"), pageUnit() * (kind === "signature" ? 0.42 : 0.6));
    if (!el) {
      toast.error(t("drawFirst"));
      return;
    }
    addCentered([el]);
    toast.success(t(kind === "signature" ? "signatureAdded" : "drawingAdded"));
  };

  const addSticky = async () => {
    const unit = pageUnit();
    const size = unit * 0.34;
    const note = createShape("rect", {
      width: size,
      height: size,
      radius: unit * 0.012,
      fill: solid(mix(secondary, "#ffffff", 0.55)),
      rotation: -2,
      shadow: { x: 0, y: unit * 0.008, blur: unit * 0.02, color: "#111827", opacity: 0.18 },
      role: "info",
      name: t("stickyName"),
    });
    const text = await makeText(t("stickySample"), {
      width: size * 0.84,
      fontSize: unit * 0.034,
      align: "left",
      role: "info",
    });
    addCentered([
      { ...note, x: 0, y: 0 },
      { ...text, x: size * 0.08, y: size * 0.1, rotation: -2 },
    ]);
  };

  const addTable = async () => {
    const unit = pageUnit();
    const safeRows = Math.min(10, Math.max(1, rows));
    const safeCols = Math.min(6, Math.max(1, cols));
    const width = Math.min(unit * 0.72, useStudio.getState().doc!.width * 0.84);
    const cellW = width / safeCols;
    const cellH = unit * 0.075;
    const elements: DesignElement[] = [];
    for (let r = 0; r < safeRows; r++) {
      for (let c = 0; c < safeCols; c++) {
        const header = r === 0;
        elements.push(
          createShape("rect", {
            x: c * cellW,
            y: r * cellH,
            width: cellW,
            height: cellH,
            fill: solid(header ? accent : r % 2 ? mix(accent, "#ffffff", 0.92) : "#ffffff"),
            stroke: { color: mix(accent, "#ffffff", 0.55), width: Math.max(1, unit * 0.0016), dash: "solid" },
            role: "info",
          }),
        );
        const label = await makeText(header ? t("tableHeader", { number: c + 1 }) : "—", {
          width: cellW * 0.9,
          fontSize: unit * 0.028,
          fontWeight: header ? 700 : 400,
          align: "center",
          fill: solid(header ? "#ffffff" : ink),
          role: "info",
        });
        elements.push({ ...label, x: c * cellW + cellW * 0.05, y: r * cellH + (cellH - label.height) / 2 });
      }
    }
    addCentered(elements);
    toast.success(t("tableAdded"));
  };

  const addChart = async () => {
    const entries = chartData
      .split("\n")
      .map((line) => {
        const [label, raw] = line.split(/[:;]/);
        const value = Number((raw ?? "").trim().replace(",", "."));
        return label?.trim() && Number.isFinite(value) && value > 0 ? { label: label.trim(), value } : null;
      })
      .filter((entry): entry is { label: string; value: number } => Boolean(entry))
      .slice(0, 8);
    if (entries.length < 2) {
      toast.error(t("chartInvalid"));
      return;
    }
    const unit = pageUnit();
    const width = Math.min(unit * 0.72, useStudio.getState().doc!.width * 0.84);
    const chartH = unit * 0.42;
    const max = Math.max(...entries.map((entry) => entry.value));
    const slot = width / entries.length;
    const barW = slot * 0.58;
    const colors = [accent, secondary, mix(accent, secondary, 0.5)];
    const elements: DesignElement[] = [
      createShape("line", {
        x: 0,
        y: chartH,
        width,
        height: Math.max(4, unit * 0.006),
        stroke: { color: mix(ink, "#ffffff", 0.4), width: Math.max(2, unit * 0.003), dash: "solid" },
        role: "info",
      }),
    ];
    for (const [i, entry] of entries.entries()) {
      const barH = Math.max(unit * 0.02, (entry.value / max) * (chartH - unit * 0.09));
      const x = i * slot + (slot - barW) / 2;
      elements.push(
        createShape("rect", {
          x,
          y: chartH - barH,
          width: barW,
          height: barH,
          radius: Math.min(barW * 0.18, unit * 0.012),
          fill: solid(colors[i % colors.length]!),
          role: "info",
          name: entry.label,
        }),
      );
      const value = await makeText(String(entry.value), {
        width: slot,
        fontSize: unit * 0.03,
        fontWeight: 700,
        align: "center",
        role: "info",
      });
      elements.push({ ...value, x: i * slot, y: chartH - barH - value.height - unit * 0.012 });
      const label = await makeText(entry.label, {
        width: slot,
        fontSize: unit * 0.026,
        align: "center",
        role: "info",
      });
      elements.push({ ...label, x: i * slot, y: chartH + unit * 0.016 });
    }
    addCentered(elements);
    toast.success(t("chartAdded"));
  };

  const addConnector = () => {
    if (!connectable) {
      toast.error(t("connectorPickTwo"));
      return;
    }
    const [from, to] = connectable as [DesignElement, DesignElement];
    const exists = (pageElements ?? []).some(
      (el) =>
        el.type === "shape" &&
        el.connector &&
        ((el.connector.fromId === from.id && el.connector.toId === to.id) ||
          (el.connector.fromId === to.id && el.connector.toId === from.id)),
    );
    if (exists) {
      toast.error(t("connectorExists"));
      return;
    }
    useStudio.getState().add([createConnector(from, to, route, accent, t("connectorName"))]);
    toast.success(t("connectorAdded"));
  };

  return (
    <div className="grid gap-5">
      <section className="grid gap-2">
        <h3 className="flex items-center gap-1.5 text-xs font-semibold">
          <PenLine className="size-3.5 text-primary" aria-hidden="true" />
          {t("drawTitle")}
        </h3>
        <p className="text-[11px] leading-relaxed text-muted-foreground">{t("drawHelp")}</p>
        <DrawingPad strokes={strokes} setStrokes={setStrokes} color={pen} width={penWidth} label={t("padLabel")} />
        <div className="flex items-center gap-1.5">
          {palette.map((swatch) => (
            <button
              key={swatch}
              type="button"
              onClick={() => setColor(swatch)}
              aria-label={swatch}
              aria-pressed={pen === swatch}
              className="size-7 rounded-full border shadow-inner transition hover:scale-110"
              style={{ background: swatch, outline: pen === swatch ? "2px solid var(--ring)" : undefined, outlineOffset: 2 }}
            />
          ))}
          <input
            type="color"
            value={pen}
            onChange={(event) => setColor(event.target.value)}
            aria-label={t("penColor")}
            className="h-7 w-9 cursor-pointer rounded-md border bg-background p-0.5"
          />
        </div>
        <label className="flex items-center gap-2 text-[11px] text-muted-foreground">
          {t("penWidth")}
          <input
            type="range"
            min={1}
            max={14}
            value={penWidth}
            onChange={(event) => setPenWidth(Number(event.target.value))}
            className="flex-1 accent-[var(--primary)]"
            aria-label={t("penWidth")}
          />
          <span className="tabular-nums">{penWidth}</span>
        </label>
        <div className="flex flex-wrap gap-1.5">
          <Button size="sm" onClick={() => addDrawing("drawing")} disabled={!strokes.length}>
            {t("addDrawing")}
          </Button>
          <Button size="sm" variant="outline" onClick={() => addDrawing("signature")} disabled={!strokes.length}>
            {t("addSignature")}
          </Button>
          <Button size="sm" variant="ghost" onClick={() => setStrokes([])} disabled={!strokes.length}>
            <Eraser />
            {t("clear")}
          </Button>
        </div>
      </section>

      <section className="grid gap-2">
        <h3 className="flex items-center gap-1.5 text-xs font-semibold">
          <Spline className="size-3.5 text-primary" aria-hidden="true" />
          {t("connectorTitle")}
        </h3>
        <p className="text-[11px] leading-relaxed text-muted-foreground">{t("connectorHelp")}</p>
        <div className="grid grid-cols-3 gap-1.5" role="group" aria-label={t("connectorRoute")}>
          {CONNECTOR_ROUTES.map((value) => (
            <Button
              key={value}
              type="button"
              variant={route === value ? "default" : "outline"}
              aria-pressed={route === value}
              onClick={() => setRoute(value)}
              className="h-14 text-sm font-semibold"
            >
              {t(`connectorRoutes.${value}`)}
            </Button>
          ))}
        </div>
        <Button type="button" onClick={addConnector} disabled={!connectable} className="h-14 w-full text-base font-semibold">
          {t("connectorAdd")}
        </Button>
        {!connectable && <p className="text-[11px] leading-relaxed text-muted-foreground">{t("connectorPickTwo")}</p>}
      </section>

      <section className="grid gap-2">
        <h3 className="flex items-center gap-1.5 text-xs font-semibold">
          <StickyNote className="size-3.5 text-primary" aria-hidden="true" />
          {t("stickyTitle")}
        </h3>
        <Button variant="outline" onClick={() => void addSticky()}>
          {t("addSticky")}
        </Button>
      </section>

      <section className="grid gap-2">
        <h3 className="flex items-center gap-1.5 text-xs font-semibold">
          <Table2 className="size-3.5 text-primary" aria-hidden="true" />
          {t("tableTitle")}
        </h3>
        <div className="flex items-end gap-2">
          <label className="grid flex-1 gap-1 text-[11px] text-muted-foreground">
            {t("rows")}
            <Input type="number" min={1} max={10} value={rows} onChange={(e) => setRows(Number(e.target.value))} className="h-8 text-xs" />
          </label>
          <label className="grid flex-1 gap-1 text-[11px] text-muted-foreground">
            {t("cols")}
            <Input type="number" min={1} max={6} value={cols} onChange={(e) => setCols(Number(e.target.value))} className="h-8 text-xs" />
          </label>
          <Button size="sm" onClick={() => void addTable()}>
            {t("addTable")}
          </Button>
        </div>
      </section>

      <section className="grid gap-2">
        <h3 className="flex items-center gap-1.5 text-xs font-semibold">
          <BarChart3 className="size-3.5 text-primary" aria-hidden="true" />
          {t("chartTitle")}
        </h3>
        <p className="text-[11px] leading-relaxed text-muted-foreground">{t("chartHelp")}</p>
        <textarea
          value={chartData}
          onChange={(event) => setChartData(event.target.value)}
          placeholder={t("chartPlaceholder")}
          rows={4}
          aria-label={t("chartTitle")}
          className="w-full rounded-md border bg-background px-2.5 py-2 text-xs outline-none focus-visible:ring-2 focus-visible:ring-ring"
        />
        <Button size="sm" onClick={() => void addChart()}>
          {t("addChart")}
        </Button>
      </section>
    </div>
  );
}
