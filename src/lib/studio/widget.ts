import type { WidgetElement } from "./types";

// Géométrie et textes d'une application interactive : mêmes règles au canevas,
// à l'export navigateur et au rendu serveur (src/render/design.ts côté API).

/** Prix en francs guinéens, groupé par milliers, jamais inventé. */
export function formatPrice(value: number) {
  return `${Math.round(value).toString().replace(/\B(?=(\d{3})+(?!\d))/g, " ")} GNF`;
}

/** Coupe un texte en lignes tenant dans la largeur, au mot près. */
export function wrapWidgetText(text: string, maxChars: number, maxLines: number) {
  const words = text.trim().split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let line = "";
  for (const word of words) {
    const candidate = line ? `${line} ${word}` : word;
    if (line && candidate.length > maxChars) {
      lines.push(line);
      line = word;
      if (lines.length === maxLines) break;
    } else {
      line = candidate;
    }
  }
  if (lines.length < maxLines && line) lines.push(line);
  return lines.map((l) => (l.length > maxChars ? `${l.slice(0, Math.max(1, maxChars - 1))}…` : l));
}

export interface WidgetLayout {
  pad: number;
  radius: number;
  titleSize: number;
  titleLines: string[];
  rowSize: number;
  rowHeight: number;
  rowsY: number;
  rows: string[];
}

/** Mise en page statique du widget dans sa boîte, titre et lignes comprises. */
export function widgetLayout(el: WidgetElement): WidgetLayout {
  const pad = Math.max(16, Math.min(el.width, el.height) * 0.055);
  const inner = Math.max(40, el.width - pad * 2);
  const titleSize = Math.max(15, Math.min(44, el.width * 0.052, el.height * 0.085));
  const titleLines = wrapWidgetText(el.title, Math.max(8, Math.floor(inner / (titleSize * 0.56))), 3);
  const rows =
    el.kind === "calculator"
      ? [formatPrice(el.unitPrice ?? 0), el.unitLabel?.trim() ? `par ${el.unitLabel.trim()}` : ""].filter(Boolean)
      : el.options;
  const rowSize = Math.max(13, Math.min(32, el.width * 0.04));
  const titleHeight = titleLines.length * titleSize * 1.22;
  const rowsY = pad + titleHeight + pad * 0.7;
  const available = Math.max(40, el.height - rowsY - pad);
  const rowHeight = Math.min(available / Math.max(1, rows.length), rowSize * 2.6);
  return {
    pad,
    radius: Math.min(36, Math.min(el.width, el.height) * 0.06),
    titleSize,
    titleLines,
    rowSize,
    rowHeight,
    rowsY,
    rows: rows.map((row) => wrapWidgetText(row, Math.max(8, Math.floor((inner - pad) / (rowSize * 0.56))), 1)[0] ?? ""),
  };
}
