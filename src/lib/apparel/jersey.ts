import { getFont } from "@/lib/render/fonts";

// Maillots : noms et numéros tracés exactement, sur papier blanc seulement (aucun maillot en
// fond dans l'aperçu d'impression), miroir par défaut pour la presse à chaud, tailles réelles
// en centimètres sur planches A4/A3. Mêmes constantes et même mise en page que l'API
// (jersey-sheet.ts côté back) qui valide la planche ; le front trace le SVG vectoriel net.
// Styles sportifs génériques inspirés des familles envoyées par Sory, aucune marque copiée.

export type JerseyStyleId =
  | "contour-double-bloc"
  | "contour-double-arrondi"
  | "bloc-angulaire"
  | "varsity"
  | "serif-elegant"
  | "italique-vitesse"
  | "neon-contour"
  | "degrade-flamme"
  | "metal-dore"
  | "halftone"
  | "lignes-geometriques"
  | "plein-classique";

type JerseyKind =
  | "double"
  | "single"
  | "plain"
  | "neon"
  | "flame"
  | "gold"
  | "halftone"
  | "lines"
  | "speed";

export interface JerseyStyle {
  id: JerseyStyleId;
  fontId: string;
  weight: number;
  kind: JerseyKind;
  /** Largeur d'un chiffre et hauteur de capitale, en em (mêmes valeurs que l'API). */
  digitFactor: number;
  capFactor: number;
  letterFactor: number;
  skew?: number;
  round?: boolean;
}

export const JERSEY_STYLES: JerseyStyle[] = [
  { id: "contour-double-bloc", fontId: "bebas-neue", weight: 400, kind: "double", digitFactor: 0.4, capFactor: 0.7, letterFactor: 0.49 },
  { id: "contour-double-arrondi", fontId: "baloo-2", weight: 800, kind: "double", digitFactor: 0.61, capFactor: 0.6, letterFactor: 0.71, round: true },
  { id: "bloc-angulaire", fontId: "russo-one", weight: 400, kind: "single", digitFactor: 0.67, capFactor: 0.7, letterFactor: 0.79 },
  { id: "varsity", fontId: "arvo", weight: 700, kind: "double", digitFactor: 0.63, capFactor: 0.74, letterFactor: 0.84 },
  { id: "serif-elegant", fontId: "cormorant-garamond", weight: 700, kind: "plain", digitFactor: 0.49, capFactor: 0.63, letterFactor: 0.74 },
  { id: "italique-vitesse", fontId: "changa", weight: 800, kind: "speed", digitFactor: 0.68, capFactor: 0.63, letterFactor: 0.69, skew: -12 },
  { id: "neon-contour", fontId: "barlow-condensed", weight: 700, kind: "neon", digitFactor: 0.48, capFactor: 0.7, letterFactor: 0.57 },
  { id: "degrade-flamme", fontId: "changa", weight: 800, kind: "flame", digitFactor: 0.68, capFactor: 0.63, letterFactor: 0.69 },
  { id: "metal-dore", fontId: "russo-one", weight: 400, kind: "gold", digitFactor: 0.67, capFactor: 0.7, letterFactor: 0.79 },
  { id: "halftone", fontId: "archivo-black", weight: 400, kind: "halftone", digitFactor: 0.67, capFactor: 0.69, letterFactor: 0.87 },
  { id: "lignes-geometriques", fontId: "teko", weight: 700, kind: "lines", digitFactor: 0.36, capFactor: 0.62, letterFactor: 0.45 },
  { id: "plein-classique", fontId: "anton", weight: 400, kind: "plain", digitFactor: 0.49, capFactor: 0.86, letterFactor: 0.57 },
];

export const jerseyStyle = (id: JerseyStyleId) =>
  JERSEY_STYLES.find((s) => s.id === id) ?? JERSEY_STYLES[0]!;

export const JERSEY_SHEETS = {
  A4: { widthMm: 210, heightMm: 297 },
  A3: { widthMm: 297, heightMm: 420 },
} as const;
export type JerseySheetSize = keyof typeof JERSEY_SHEETS;
export const JERSEY_MARGIN_MM = 10;
const GAP_X_MM = 10;
const GAP_Y_MM = 12;

export interface JerseyPlayer {
  name: string;
  number: string;
}

export interface JerseyInput {
  players: JerseyPlayer[];
  styleId: JerseyStyleId;
  fillColor: string;
  outlineColor: string;
  numberHeightCm: number;
  sheet: JerseySheetSize;
  mirror: boolean;
  nameArc: boolean;
}

export interface JerseyPlacement {
  index: number;
  name: string;
  number: string;
  xMm: number;
  yMm: number;
  widthMm: number;
  heightMm: number;
  numberHeightMm: number;
  nameHeightMm: number;
  scale: number;
}

export interface JerseyWarning {
  code: string;
  message: string;
  index?: number;
}

export interface JerseyLayout {
  sheet: JerseySheetSize;
  sheetWidthMm: number;
  sheetHeightMm: number;
  marginMm: number;
  mirror: boolean;
  nameArc: boolean;
  styleId: JerseyStyleId;
  pages: { placements: JerseyPlacement[] }[];
  warnings: JerseyWarning[];
  totals: { players: number; pages: number };
}

const round2 = (v: number) => Math.round(v * 100) / 100;
const esc = (v: string) =>
  v.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const hex = (v: string, fallback: string) => (/^#[0-9a-f]{6}$/i.test(v) ? v.toLowerCase() : fallback);

/** Mise en page locale identique à l'API : rangées centrées, jamais hors zone imprimable. */
export function layoutJerseySheet(input: JerseyInput): JerseyLayout {
  const style = jerseyStyle(input.styleId);
  const sheet = JERSEY_SHEETS[input.sheet];
  const printableW = sheet.widthMm - JERSEY_MARGIN_MM * 2;
  const printableH = sheet.heightMm - JERSEY_MARGIN_MM * 2;
  const warnings: JerseyWarning[] = [];
  const seen = new Map<string, number>();
  input.players.forEach((player, index) => {
    const first = seen.get(player.number);
    if (first !== undefined)
      warnings.push({ code: "DUPLICATE_NUMBER", index, message: `Numéro ${player.number} déjà utilisé (joueur ${first + 1}).` });
    else seen.set(player.number, index);
  });
  if (!input.mirror)
    warnings.push({ code: "MIRROR_OFF", message: "Miroir désactivé : à réserver à une impression directe, pas à la presse à chaud." });
  const light = (color: string) => {
    const v = parseInt(hex(color, "#000000").slice(1), 16);
    return (0.2126 * ((v >> 16) & 255) + 0.7152 * ((v >> 8) & 255) + 0.0722 * (v & 255)) / 255 > 0.92;
  };
  if (light(input.fillColor) && light(input.outlineColor))
    warnings.push({ code: "LIGHT_ON_WHITE", message: "Remplissage et contour presque blancs : invisibles sur le papier blanc." });

  type Block = JerseyPlacement & { page: number };
  const blocks: Block[] = [];
  let page = 0;
  let x = JERSEY_MARGIN_MM;
  let y = JERSEY_MARGIN_MM;
  let rowHeight = 0;

  input.players.forEach((player, index) => {
    const numberHeightMm = input.numberHeightCm * 10;
    const numberFontMm = numberHeightMm / style.capFactor;
    const outlinePadMm = numberHeightMm * 0.16;
    const numberWidthMm = player.number.length * style.digitFactor * numberFontMm + outlinePadMm;
    const nameHeightMm = Math.min(55, Math.max(16, numberHeightMm * 0.16));
    const nameFontMm = nameHeightMm / style.capFactor;
    const rawNameWidthMm = player.name ? player.name.length * style.letterFactor * nameFontMm + outlinePadMm * 0.5 : 0;
    if (rawNameWidthMm > printableW)
      warnings.push({ code: "NAME_SHRUNK", index, message: `Nom « ${player.name} » réduit pour tenir dans la largeur de la feuille.` });
    const widthMm = Math.max(numberWidthMm, Math.min(rawNameWidthMm, printableW));
    const heightMm =
      numberHeightMm +
      outlinePadMm +
      (player.name ? nameHeightMm + numberHeightMm * 0.05 + (input.nameArc ? nameHeightMm * 0.35 : 0) : 0);
    const scale = Math.min(1, printableW / widthMm, printableH / heightMm);
    if (scale < 1)
      warnings.push({
        code: "SCALED_TO_FIT",
        index,
        message: `Motif réduit à ${Math.round(scale * 100)} % pour tenir sur ${input.sheet} : numéro de ${round2((numberHeightMm * scale) / 10)} cm au lieu de ${input.numberHeightCm} cm. Choisissez A3 ou une hauteur plus petite.`,
      });
    const w = widthMm * scale;
    const h = heightMm * scale;
    if (x + w > sheet.widthMm - JERSEY_MARGIN_MM && x > JERSEY_MARGIN_MM) {
      x = JERSEY_MARGIN_MM;
      y += rowHeight + GAP_Y_MM;
      rowHeight = 0;
    }
    if (y + h > sheet.heightMm - JERSEY_MARGIN_MM && y > JERSEY_MARGIN_MM) {
      page += 1;
      x = JERSEY_MARGIN_MM;
      y = JERSEY_MARGIN_MM;
      rowHeight = 0;
    }
    blocks.push({
      index,
      name: player.name,
      number: player.number,
      page,
      xMm: round2(x),
      yMm: round2(y),
      widthMm: round2(w),
      heightMm: round2(h),
      numberHeightMm: round2(numberHeightMm * scale),
      nameHeightMm: round2(nameHeightMm * scale),
      scale: round2(scale),
    });
    x += w + GAP_X_MM;
    rowHeight = Math.max(rowHeight, h);
  });

  const rows = new Map<string, Block[]>();
  for (const block of blocks) {
    const key = `${block.page}:${block.yMm}`;
    rows.set(key, [...(rows.get(key) ?? []), block]);
  }
  for (const row of rows.values()) {
    const used = row.reduce((sum, b) => sum + b.widthMm, 0) + GAP_X_MM * (row.length - 1);
    const shift = (printableW - used) / 2;
    if (shift > 0) for (const block of row) block.xMm = round2(block.xMm + shift);
  }
  const pages: { placements: JerseyPlacement[] }[] = [];
  for (const { page: p, ...placement } of blocks) {
    pages[p] ??= { placements: [] };
    pages[p]!.placements.push(placement);
  }
  if (!pages.length) pages.push({ placements: [] });
  return {
    sheet: input.sheet,
    sheetWidthMm: sheet.widthMm,
    sheetHeightMm: sheet.heightMm,
    marginMm: JERSEY_MARGIN_MM,
    mirror: input.mirror,
    nameArc: input.nameArc,
    styleId: input.styleId,
    pages,
    warnings,
    totals: { players: input.players.length, pages: pages.length },
  };
}

// ─── Tracé SVG ───

function defs(style: JerseyStyle, fill: string, outline: string, id: string, fontMm: number) {
  const parts: string[] = [];
  if (style.kind === "flame")
    parts.push(
      `<linearGradient id="${id}-fill" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffe259"/><stop offset="0.45" stop-color="#ff7518"/><stop offset="1" stop-color="#c1121f"/></linearGradient>`,
    );
  if (style.kind === "gold")
    parts.push(
      `<linearGradient id="${id}-fill" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff3b0"/><stop offset="0.35" stop-color="#e9c46a"/><stop offset="0.55" stop-color="#b8860b"/><stop offset="0.75" stop-color="#f4d35e"/><stop offset="1" stop-color="#8a5a00"/></linearGradient>`,
    );
  if (style.kind === "halftone") {
    const s = Math.max(2, fontMm * 0.085);
    parts.push(
      `<pattern id="${id}-fill" width="${round2(s)}" height="${round2(s)}" patternUnits="userSpaceOnUse"><rect width="${round2(s)}" height="${round2(s)}" fill="#ffffff"/><circle cx="${round2(s / 2)}" cy="${round2(s / 2)}" r="${round2(s * 0.34)}" fill="${fill}"/></pattern>`,
    );
  }
  if (style.kind === "lines") {
    const s = Math.max(2, fontMm * 0.09);
    parts.push(
      `<pattern id="${id}-fill" width="${round2(s)}" height="${round2(s)}" patternUnits="userSpaceOnUse"><rect width="${round2(s)}" height="${round2(s * 0.55)}" fill="${fill}"/><rect y="${round2(s * 0.55)}" width="${round2(s)}" height="${round2(s * 0.45)}" fill="#ffffff"/></pattern>`,
    );
  }
  if (style.kind === "speed") {
    const s = Math.max(2.5, fontMm * 0.11);
    parts.push(
      `<pattern id="${id}-fill" width="${round2(s)}" height="${round2(s)}" patternUnits="userSpaceOnUse" patternTransform="rotate(24)"><rect width="${round2(s * 0.68)}" height="${round2(s)}" fill="${fill}"/><rect x="${round2(s * 0.68)}" width="${round2(s * 0.32)}" height="${round2(s)}" fill="#ffffff"/></pattern>`,
    );
  }
  if (style.kind === "neon")
    parts.push(
      `<filter id="${id}-glow" x="-30%" y="-30%" width="160%" height="160%"><feGaussianBlur stdDeviation="${round2(fontMm * 0.022)}" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter>`,
    );
  void outline;
  return parts.length ? `<defs>${parts.join("")}</defs>` : "";
}

/** Couches de texte d'un style : contour double, dégradé, motif, néon… Contours nets. */
function styledText(
  style: JerseyStyle,
  text: string,
  attrs: string,
  fontMm: number,
  fill: string,
  outline: string,
  id: string,
) {
  const join = style.round ? ` stroke-linejoin="round"` : ` stroke-linejoin="miter"`;
  const layer = (paint: string) => `<text ${attrs} ${paint}>${esc(text)}</text>`;
  switch (style.kind) {
    case "double":
      return [
        layer(`fill="${outline}" stroke="${outline}" stroke-width="${round2(fontMm * 0.11)}"${join} paint-order="stroke"`),
        layer(`fill="#ffffff" stroke="#ffffff" stroke-width="${round2(fontMm * 0.058)}"${join} paint-order="stroke"`),
        layer(`fill="${fill}"`),
      ].join("");
    case "single":
    case "speed":
      return [
        layer(`fill="${style.kind === "speed" ? `url(#${id}-fill)` : fill}" stroke="${outline}" stroke-width="${round2(fontMm * 0.06)}"${join} paint-order="stroke"`),
      ].join("");
    case "flame":
    case "gold":
    case "halftone":
    case "lines":
      return [
        layer(`fill="url(#${id}-fill)" stroke="${outline}" stroke-width="${round2(fontMm * 0.045)}"${join} paint-order="stroke"`),
      ].join("");
    case "neon":
      return [
        `<g filter="url(#${id}-glow)">${layer(`fill="none" stroke="${fill}" stroke-width="${round2(fontMm * 0.04)}" stroke-linejoin="round"`)}</g>`,
        layer(`fill="none" stroke="#ffffff" stroke-width="${round2(fontMm * 0.016)}" stroke-linejoin="round"`),
      ].join("");
    default:
      return [layer(`fill="${fill}" stroke="${outline}" stroke-width="${round2(fontMm * 0.018)}" paint-order="stroke"`)].join("");
  }
}

/** Un motif nom + numéro dans sa boîte (mm), nom en petites capitales droit ou en arc. */
export function renderJerseyPlayer(
  placement: JerseyPlacement,
  input: JerseyInput,
  idPrefix: string,
): string {
  const style = jerseyStyle(input.styleId);
  const font = getFont(style.fontId);
  const outline = hex(input.outlineColor, "#0b3d91");
  const rawFill = hex(input.fillColor, "#ffffff");
  const lightFill = (() => {
    const v = parseInt(rawFill.slice(1), 16);
    return (0.2126 * ((v >> 16) & 255) + 0.7152 * ((v >> 8) & 255) + 0.0722 * (v & 255)) / 255 > 0.92;
  })();
  const fill =
    lightFill && ["neon", "halftone", "lines", "speed"].includes(style.kind) ? outline : rawFill;
  const id = `${idPrefix}-${placement.index}`;
  const cx = placement.widthMm / 2;
  const numberFontMm = placement.numberHeightMm / style.capFactor;
  const nameZone = placement.name
    ? placement.nameHeightMm + placement.numberHeightMm * 0.05 + (input.nameArc ? placement.nameHeightMm * 0.35 : 0)
    : 0;
  const numberBaseline = nameZone + placement.numberHeightMm + placement.numberHeightMm * 0.045;
  const family = `font-family="var(${font.cssVar})" font-weight="${style.weight}"`;
  const skew = style.skew
    ? ` transform="translate(${round2(cx)} 0) skewX(${style.skew}) translate(${round2(-cx)} 0)"`
    : "";
  const number = `<g${skew}>${styledText(
    style,
    placement.number,
    `x="${round2(cx)}" y="${round2(numberBaseline)}" text-anchor="middle" font-size="${round2(numberFontMm)}" ${family}`,
    numberFontMm,
    fill,
    outline,
    id,
  )}</g>`;

  let name = "";
  if (placement.name) {
    const nameFontMm = (placement.nameHeightMm / style.capFactor) * (input.nameArc ? 0.92 : 1);
    // Nom réduit si sa largeur estimée dépasse la boîte : jamais coupé, jamais hors feuille.
    const estWidth = placement.name.length * style.letterFactor * nameFontMm;
    const fit = estWidth > placement.widthMm ? placement.widthMm / estWidth : 1;
    const size = nameFontMm * fit;
    const nameFill = style.kind === "flame" || style.kind === "gold" ? outline : fill;
    const attrs = `text-anchor="middle" font-size="${round2(size)}" letter-spacing="${round2(size * 0.1)}" ${family}`;
    if (input.nameArc) {
      const half = Math.min(placement.widthMm / 2, (estWidth * fit) / 2 + size * 0.4);
      const baseY = placement.nameHeightMm * 1.32;
      const sag = placement.nameHeightMm * 0.38;
      const pathId = `${id}-arc`;
      name = `<defs><path id="${pathId}" d="M ${round2(cx - half)} ${round2(baseY)} Q ${round2(cx)} ${round2(baseY - sag * 2)} ${round2(cx + half)} ${round2(baseY)}" fill="none"/></defs>${styledText(
        style.kind === "flame" || style.kind === "gold" ? style : { ...style, kind: "plain" as const },
        placement.name,
        attrs,
        size,
        nameFill,
        outline,
        id,
      ).replace(/<text /g, `<text `).replace(/(<text[^>]*>)([^<]*)(<\/text>)/g, `$1<textPath href="#${pathId}" startOffset="50%">$2</textPath>$3`)}`;
    } else {
      name = styledText(
        style.kind === "flame" || style.kind === "gold" ? style : { ...style, kind: "plain" as const },
        placement.name,
        `x="${round2(cx)}" y="${round2(placement.nameHeightMm)}" ${attrs}`,
        size,
        nameFill,
        outline,
        id,
      );
    }
  }
  return `${defs(style, fill, outline, id, numberFontMm)}<g transform="translate(${placement.xMm} ${placement.yMm})">${name}${number}</g>`;
}

/**
 * Une page de planche en SVG aux dimensions réelles (mm) : papier blanc seulement.
 * `guides` (aperçu écran) dessine la marge en pointillés ; l'export reste propre.
 */
export function renderJerseySheetSvg(
  layout: JerseyLayout,
  input: JerseyInput,
  pageIndex: number,
  options: { guides?: boolean; idPrefix?: string } = {},
): string {
  const page = layout.pages[pageIndex] ?? { placements: [] };
  const id = options.idPrefix ?? `jersey-p${pageIndex}`;
  const motifs = page.placements.map((p) => renderJerseyPlayer(p, input, id)).join("");
  const mirror = input.mirror
    ? ` transform="translate(${layout.sheetWidthMm} 0) scale(-1 1)"`
    : "";
  const guides = options.guides
    ? `<rect x="${JERSEY_MARGIN_MM}" y="${JERSEY_MARGIN_MM}" width="${layout.sheetWidthMm - JERSEY_MARGIN_MM * 2}" height="${layout.sheetHeightMm - JERSEY_MARGIN_MM * 2}" fill="none" stroke="#94a3b8" stroke-width="0.4" stroke-dasharray="3 2"/>`
    : "";
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${layout.sheetWidthMm} ${layout.sheetHeightMm}" width="${layout.sheetWidthMm}mm" height="${layout.sheetHeightMm}mm"><rect width="${layout.sheetWidthMm}" height="${layout.sheetHeightMm}" fill="#ffffff"/><g${mirror}>${motifs}</g>${guides}</svg>`;
}

/** Mini aperçu d'un style (tuile du catalogue) : numéro et nom d'exemple, fond blanc. */
export function renderJerseyStylePreview(styleId: JerseyStyleId, fill: string, outline: string): string {
  const input: JerseyInput = {
    players: [{ name: "KEITA", number: "10" }],
    styleId,
    fillColor: fill,
    outlineColor: outline,
    numberHeightCm: 10,
    sheet: "A4",
    mirror: false,
    nameArc: true,
  };
  const layout = layoutJerseySheet(input);
  const placement = { ...layout.pages[0]!.placements[0]!, xMm: 4, yMm: 3 };
  const w = placement.widthMm + 8;
  const h = placement.heightMm + 6;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${round2(w)} ${round2(h)}" width="100%" height="100%" preserveAspectRatio="xMidYMid meet"><rect width="${round2(w)}" height="${round2(h)}" fill="#ffffff"/>${renderJerseyPlayer(placement, input, `prev-${styleId}`)}</svg>`;
}
