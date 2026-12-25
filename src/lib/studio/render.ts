import { cssFontFamily, getFont } from "@/lib/render/fonts";
import { adjustFilter, effectsFilter, photoPlacement, vignetteGradient } from "@/lib/render/photo";
import { escapeXml } from "@/lib/render/svg";
import { connectorArrowHead, connectorGeometry } from "./connector";
import { substituteDynamicText, type DynamicTextContext } from "./dynamic";
import { expandActive, expandBlurRadius, expandCoverImage, expandInner, expandMirrorTiles, expandVeilOpacity } from "./expand";
import { mockupFrame, mockupInner, mockupView, photoMockupWarp } from "./mockup";
import { CUSTOM_FONT_ASCENT, CUSTOM_FONT_DESCENT, customFontFamily, isCustomFontId } from "./custom-fonts";
import { isLoopingAnimation, listMarkerGlyph, validElementLink } from "./types";
import { animationFrame } from "./gif";
import { captionLayout, pageCaption } from "./video";
import { widgetLayout } from "./widget";
import type {
  DesignDoc,
  DesignElement,
  DesignPage,
  ImageElement,
  Paint,
  Shadow,
  ShapeElement,
  Stroke,
  SvgElement,
  TextElement,
  VideoElement,
  WidgetElement,
} from "./types";

// Rendu SVG d'une page du Studio. Le canevas de l'éditeur, les exports PNG/JPG du navigateur et
// le rendu serveur (texte en tracés, PDF) partagent ces règles : chaque élément est dessiné dans
// son repère local (0, 0, largeur, hauteur), puis placé par une transformation autour de son centre.

const n = (value: number) => Math.round(value * 100) / 100;

export interface RenderOptions {
  /** Éléments à ne pas dessiner (texte en cours d'édition). */
  skip?: ReadonlySet<string>;
  /** Nom du projet pour le texte dynamique {{projet}}. */
  projectName?: string;
  /** Date du rendu pour {{date}} (défaut : aujourd'hui). */
  date?: Date;
  /** Joue les animations d'éléments (présentation, jamais à l'export). */
  animate?: boolean;
  /** Canevas : ne jouer que les boucles (autocollants animés), pas les entrées. */
  animateLoopOnly?: boolean;
  /** Lit les clips vidéo en vrai (présentation) ; sinon leur affiche est rendue. */
  liveVideo?: boolean;
  /** Instant d'animation figé en ms (export GIF) : entrées et boucles jouées à cet instant. */
  frameTimeMs?: number;
  /** Incruste le sous-titre vidéo de la page (présentation et GIF, jamais l'image fixe). */
  captions?: boolean;
}

// ─── Peintures, contours, ombres ───

function stops(paint: Extract<Paint, { stops: unknown }>) {
  return paint.stops.map((stop) => `<stop offset="${n(stop.offset)}" stop-color="${stop.color}"/>`).join("");
}

/** Valeur d'un attribut fill/stroke ; les dégradés sont ajoutés aux définitions. */
export function paintValue(paint: Paint, id: string, defs: string[]) {
  switch (paint.type) {
    case "none":
      return "none";
    case "solid":
      return paint.color;
    case "linear": {
      const rad = (paint.angle * Math.PI) / 180;
      const dx = Math.cos(rad) / 2;
      const dy = Math.sin(rad) / 2;
      defs.push(`<linearGradient id="${id}" x1="${n(0.5 - dx)}" y1="${n(0.5 - dy)}" x2="${n(0.5 + dx)}" y2="${n(0.5 + dy)}">${stops(paint)}</linearGradient>`);
      return `url(#${id})`;
    }
    case "radial":
      defs.push(`<radialGradient id="${id}" cx="0.5" cy="0.5" r="0.5">${stops(paint)}</radialGradient>`);
      return `url(#${id})`;
    case "pattern": {
      const body = paint.shapes.map((shape) => {
        const fill = shape.color ? `fill="${shape.color}"` : `fill="none"`;
        const stroke = shape.strokeColor && (shape.strokeWidth ?? 0) > 0
          ? ` stroke="${shape.strokeColor}" stroke-width="${n(shape.strokeWidth!)}" stroke-linejoin="round"` : "";
        const opacity = shape.opacity !== undefined && shape.opacity < 1 ? ` opacity="${n(shape.opacity)}"` : "";
        if (shape.kind === "ellipse")
          return `<ellipse cx="${n(shape.x + shape.width / 2)}" cy="${n(shape.y + shape.height / 2)}" rx="${n(shape.width / 2)}" ry="${n(shape.height / 2)}" ${fill}${stroke}${opacity}/>`;
        if (shape.holes?.length || shape.evenOdd) {
          const outer = shape.kind === "polygon" && shape.points?.length
            ? shape.points.map(([px, py]): [number, number] => [shape.x + px, shape.y + py])
            : [[shape.x, shape.y], [shape.x + shape.width, shape.y], [shape.x + shape.width, shape.y + shape.height], [shape.x, shape.y + shape.height]] as [number, number][];
          const sub = (pts: [number, number][]) => `M${pts.map(([px, py]) => `${n(px)} ${n(py)}`).join("L")}Z`;
          const d = [sub(outer), ...(shape.holes ?? []).map((hole) => sub(hole.map(([px, py]): [number, number] => [shape.x + px, shape.y + py])))].join("");
          return `<path d="${d}" fill-rule="evenodd" ${fill}${stroke}${opacity}/>`;
        }
        if (shape.kind === "polygon" && shape.points?.length)
          return `<polygon points="${shape.points.map(([px, py]) => `${n(shape.x + px)},${n(shape.y + py)}`).join(" ")}" ${fill}${stroke}${opacity}/>`;
        return `<rect x="${n(shape.x)}" y="${n(shape.y)}" width="${n(shape.width)}" height="${n(shape.height)}" ${fill}${stroke}${opacity}/>`;
      }).join("");
      const transform = paint.rotation || paint.flip || paint.skew ? ` patternTransform="rotate(${n(paint.rotation ?? 0)})${paint.skew ? ` matrix(1 0 ${n(paint.skew)} 1 0 0)` : ""}${paint.flip ? " scale(1 -1)" : ""}"` : "";
      defs.push(`<pattern id="${id}" width="${n(paint.tileWidth)}" height="${n(paint.tileHeight)}" patternUnits="userSpaceOnUse"${transform}>${body}</pattern>`);
      return `url(#${id})`;
    }
  }
}

function strokeAttrs(stroke: Stroke | null | undefined, extraWidth = 1) {
  if (!stroke || stroke.width <= 0) return "";
  const width = stroke.width * extraWidth;
  const dash =
    stroke.dash === "dashed" ? ` stroke-dasharray="${n(width * 3)} ${n(width * 2)}"` : stroke.dash === "dotted" ? ` stroke-dasharray="0 ${n(width * 2)}" stroke-linecap="round"` : "";
  return ` stroke="${stroke.color}" stroke-width="${n(width)}" stroke-linejoin="round"${dash}`;
}

function shadowFilter(id: string, shadow: Shadow) {
  return `<filter id="${id}" x="-50%" y="-50%" width="200%" height="200%" color-interpolation-filters="sRGB"><feDropShadow dx="${n(shadow.x)}" dy="${n(shadow.y)}" stdDeviation="${n(shadow.blur / 2)}" flood-color="${shadow.color}" flood-opacity="${n(shadow.opacity)}"/></filter>`;
}

// ─── Formes ───

/** Générateur pseudo-aléatoire déterministe (formes organiques). */
function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Forme organique fermée, lissée (Catmull-Rom), inscrite dans la boîte. */
export function blobPath(width: number, height: number, seed = 1) {
  const random = mulberry32(seed);
  const count = 7;
  const points = Array.from({ length: count }, (_, i) => {
    const angle = (i / count) * Math.PI * 2;
    const radius = 0.72 + random() * 0.28;
    return [Math.cos(angle) * radius, Math.sin(angle) * radius] as const;
  });
  const xs = points.map((p) => p[0]);
  const ys = points.map((p) => p[1]);
  const [minX, maxX, minY, maxY] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  const fit = points.map(([x, y]) => [((x - minX) / (maxX - minX)) * width, ((y - minY) / (maxY - minY)) * height] as const);
  let d = `M${n(fit[0]![0])} ${n(fit[0]![1])}`;
  for (let i = 0; i < count; i++) {
    const p0 = fit[(i - 1 + count) % count]!;
    const p1 = fit[i]!;
    const p2 = fit[(i + 1) % count]!;
    const p3 = fit[(i + 2) % count]!;
    const c1 = [p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6];
    const c2 = [p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6];
    d += `C${n(c1[0]!)} ${n(c1[1]!)} ${n(c2[0]!)} ${n(c2[1]!)} ${n(p2[0])} ${n(p2[1])}`;
  }
  return `${d}Z`;
}

function regularPoints(width: number, height: number, count: number, inner?: number) {
  const total = inner === undefined ? count : count * 2;
  return Array.from({ length: total }, (_, i) => {
    const angle = (i / total) * Math.PI * 2 - Math.PI / 2;
    const r = inner !== undefined && i % 2 === 1 ? inner : 1;
    return `${n(width / 2 + (Math.cos(angle) * r * width) / 2)},${n(height / 2 + (Math.sin(angle) * r * height) / 2)}`;
  }).join(" ");
}

/** Arche : rectangle surmonté d'un demi-cercle (fenêtres, cadres photo). */
export function archPath(width: number, height: number) {
  const r = Math.min(width / 2, height);
  return `M0 ${n(height)}V${n(r)}A${n(width / 2)} ${n(r)} 0 0 1 ${n(width)} ${n(r)}V${n(height)}Z`;
}


/** Volumes 3D façon Canva, inclus : ombrage dérivé de la couleur de remplissage, même géométrie serveur. */
export const VOLUME_SHAPES = ["cube", "sphere", "cylinder", "cone", "pyramid", "torus"] as const;

function shade(hex: string, toward: string, amount: number) {
  const parse = (c: string) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16));
  const a = /^#[0-9a-f]{6}$/i.test(hex) ? parse(hex) : [15, 118, 110];
  const b = parse(toward);
  return `#${a.map((v, i) => Math.round(v + (b[i]! - v) * amount).toString(16).padStart(2, "0")).join("")}`;
}

function renderVolume(el: ShapeElement, pid: string, defs: string[]) {
  const { width: w, height: h } = el;
  const base = el.fill.type === "solid" ? el.fill.color : el.fill.type === "none" ? "#0f766e" : el.fill.type === "pattern" ? (el.fill.shapes.find((s) => s.color)?.color ?? "#0f766e") : (el.fill.stops[0]?.color ?? "#0f766e");
  const light = shade(base, "#ffffff", 0.38);
  const pale = shade(base, "#ffffff", 0.68);
  const dark = shade(base, "#000000", 0.34);
  const deep = shade(base, "#000000", 0.55);
  const stroke = strokeAttrs(el.stroke);
  const gid = `${pid}-3d`;
  switch (el.shape) {
    case "cube": {
      const dx = w * 0.24, dy = h * 0.24;
      return `<polygon points="0,${n(dy)} ${n(dx)},0 ${n(w)},0 ${n(w - dx)},${n(dy)}" fill="${light}"${stroke}/><polygon points="${n(w - dx)},${n(dy)} ${n(w)},0 ${n(w)},${n(h - dy)} ${n(w - dx)},${n(h)}" fill="${dark}"${stroke}/><rect y="${n(dy)}" width="${n(w - dx)}" height="${n(h - dy)}" fill="${base}"${stroke}/>`;
    }
    case "sphere": {
      defs.push(`<radialGradient id="${gid}" cx="0.34" cy="0.28" r="0.85"><stop offset="0" stop-color="${pale}"/><stop offset="0.42" stop-color="${light}"/><stop offset="0.78" stop-color="${base}"/><stop offset="1" stop-color="${deep}"/></radialGradient>`);
      return `<ellipse cx="${n(w / 2)}" cy="${n(h / 2)}" rx="${n(w / 2)}" ry="${n(h / 2)}" fill="url(#${gid})"${stroke}/><ellipse cx="${n(w * 0.34)}" cy="${n(h * 0.26)}" rx="${n(w * 0.13)}" ry="${n(h * 0.08)}" fill="#ffffff" fill-opacity="0.55" transform="rotate(-24 ${n(w * 0.34)} ${n(h * 0.26)})"/>`;
    }
    case "cylinder": {
      const ry = h * 0.13;
      defs.push(`<linearGradient id="${gid}" x1="0" x2="1"><stop offset="0" stop-color="${deep}"/><stop offset="0.28" stop-color="${base}"/><stop offset="0.52" stop-color="${light}"/><stop offset="0.8" stop-color="${base}"/><stop offset="1" stop-color="${dark}"/></linearGradient>`);
      return `<path d="M0 ${n(ry)}V${n(h - ry)}A${n(w / 2)} ${n(ry)} 0 0 0 ${n(w)} ${n(h - ry)}V${n(ry)}Z" fill="url(#${gid})"${stroke}/><ellipse cx="${n(w / 2)}" cy="${n(ry)}" rx="${n(w / 2)}" ry="${n(ry)}" fill="${light}"${stroke}/><ellipse cx="${n(w / 2)}" cy="${n(ry)}" rx="${n(w * 0.34)}" ry="${n(ry * 0.62)}" fill="${pale}"/>`;
    }
    case "cone": {
      const ry = h * 0.13;
      defs.push(`<linearGradient id="${gid}" x1="0" x2="1"><stop offset="0" stop-color="${dark}"/><stop offset="0.45" stop-color="${light}"/><stop offset="0.72" stop-color="${base}"/><stop offset="1" stop-color="${deep}"/></linearGradient>`);
      return `<ellipse cx="${n(w / 2)}" cy="${n(h - ry)}" rx="${n(w / 2)}" ry="${n(ry)}" fill="${dark}"${stroke}/><path d="M${n(w / 2)} 0L${n(w)} ${n(h - ry)}A${n(w / 2)} ${n(ry)} 0 0 1 0 ${n(h - ry)}Z" fill="url(#${gid})"${stroke}/>`;
    }
    case "pyramid": {
      const apex = w * 0.56;
      return `<polygon points="${n(apex)},0 ${n(w)},${n(h)} ${n(w * 0.42)},${n(h)}" fill="${dark}"${stroke}/><polygon points="${n(apex)},0 ${n(w * 0.42)},${n(h)} 0,${n(h)}" fill="${light}"${stroke}/><polygon points="0,${n(h)} ${n(w * 0.42)},${n(h)} ${n(w)},${n(h)}" fill="${base}"/>`;
    }
    case "torus": {
      defs.push(`<linearGradient id="${gid}" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${pale}"/><stop offset="0.35" stop-color="${base}"/><stop offset="0.72" stop-color="${dark}"/><stop offset="1" stop-color="${light}"/></linearGradient>`);
      const outer = `M0 ${n(h / 2)}A${n(w / 2)} ${n(h / 2)} 0 1 0 ${n(w)} ${n(h / 2)}A${n(w / 2)} ${n(h / 2)} 0 1 0 0 ${n(h / 2)}Z`;
      const inner = `M${n(w * 0.3)} ${n(h / 2)}A${n(w * 0.2)} ${n(h * 0.2)} 0 1 1 ${n(w * 0.7)} ${n(h / 2)}A${n(w * 0.2)} ${n(h * 0.2)} 0 1 1 ${n(w * 0.3)} ${n(h / 2)}Z`;
      return `<path d="${outer} ${inner}" fill-rule="evenodd" fill="url(#${gid})"${stroke}/><path d="M${n(w * 0.16)} ${n(h * 0.3)}A${n(w * 0.42)} ${n(h * 0.42)} 0 0 1 ${n(w * 0.52)} ${n(h * 0.1)}" fill="none" stroke="#ffffff" stroke-opacity="0.5" stroke-width="${n(Math.min(w, h) * 0.045)}" stroke-linecap="round"/>`;
    }
    default:
      return "";
  }
}

function renderShape(el: ShapeElement, pid: string, defs: string[]) {
  if ((VOLUME_SHAPES as readonly string[]).includes(el.shape)) return renderVolume(el, pid, defs);
  const { width: w, height: h } = el;
  const fill = paintValue(el.fill, `${pid}-f`, defs);
  const stroke = strokeAttrs(el.stroke);
  const paint = `fill="${fill}"${stroke}`;
  // Tracé composé importé : contour et contre-formes en un seul chemin
  // pair-impair, le trou laisse voir ce qui est dessous (canevas et exports).
  if (el.holes?.length && !el.open && (el.shape === "rect" || (el.shape === "polygon" && el.points?.length))) {
    const r = el.shape === "rect" ? Math.min(el.radius ?? 0, w / 2, h / 2) : 0;
    const outer = el.shape === "rect"
      ? (r > 0
        ? `M${n(r)} 0H${n(w - r)}A${n(r)} ${n(r)} 0 0 1 ${n(w)} ${n(r)}V${n(h - r)}A${n(r)} ${n(r)} 0 0 1 ${n(w - r)} ${n(h)}H${n(r)}A${n(r)} ${n(r)} 0 0 1 0 ${n(h - r)}V${n(r)}A${n(r)} ${n(r)} 0 0 1 ${n(r)} 0Z`
        : `M0 0H${n(w)}V${n(h)}H0Z`)
      : `M${el.points!.map(([px, py]) => `${n(px * w)} ${n(py * h)}`).join("L")}Z`;
    const holes = el.holes.map((hole) => `M${hole.map(([px, py]) => `${n(px * w)} ${n(py * h)}`).join("L")}Z`).join("");
    return `<path d="${outer}${holes}" fill-rule="evenodd" ${paint}/>`;
  }
  switch (el.shape) {
    case "rect": {
      const r = Math.min(el.radius ?? 0, w / 2, h / 2);
      return `<rect width="${n(w)}" height="${n(h)}"${r > 0 ? ` rx="${n(r)}"` : ""} ${paint}/>`;
    }
    case "ellipse":
      return `<ellipse cx="${n(w / 2)}" cy="${n(h / 2)}" rx="${n(w / 2)}" ry="${n(h / 2)}" ${paint}/>`;
    case "triangle":
      return `<polygon points="${n(w / 2)},0 ${n(w)},${n(h)} 0,${n(h)}" ${paint}/>`;
    case "polygon": {
      // Tracé libre importé (PDF) : sommets en fraction de la boîte, donc
      // redimensionnable comme toute forme. Ouvert = trait sans fermeture,
      // le remplissage éventuel reste celui du tracé d'origine.
      if (el.points && el.points.length >= 2) {
        const pts = el.points.map(([px, py]) => `${n(px * w)},${n(py * h)}`).join(" ");
        return el.open
          ? `<polyline points="${pts}" ${paint}/>`
          : `<polygon points="${pts}"${el.evenOdd ? ` fill-rule="evenodd"` : ""} ${paint}/>`;
      }
      return `<polygon points="${regularPoints(w, h, Math.max(3, el.sides ?? 6))}" ${paint}/>`;
    }
    case "star":
      return `<polygon points="${regularPoints(w, h, Math.max(3, el.sides ?? 5), el.innerRatio ?? 0.5)}" ${paint}/>`;
    case "blob":
      return `<path d="${blobPath(w, h, el.seed)}" ${paint}/>`;
    case "arch":
      return `<path d="${archPath(w, h)}" ${paint}/>`;
    case "connector": {
      // Repli sans éléments reliés connus (vignette isolée, cible supprimée) :
      // diagonale de la boîte stockée. Le vrai trait attaché est dessiné en
      // coordonnées de page par renderElement.
      const color = el.stroke?.color ?? (el.fill.type === "solid" ? el.fill.color : "#111827");
      const width = el.stroke?.width ?? 5;
      const dash = strokeAttrs({ color, width, dash: el.stroke?.dash ?? "solid" });
      return `<line x1="0" y1="${n(h)}" x2="${n(w)}" y2="0"${dash} stroke-linecap="round"/>`;
    }
    case "line":
    case "arrow": {
      // Trait horizontal au milieu de la boîte, à la couleur du contour (ou du remplissage).
      const color = el.stroke?.color ?? (el.fill.type === "solid" ? el.fill.color : "#111827");
      const width = el.stroke?.width ?? Math.max(2, h / 4);
      const dash = strokeAttrs({ color, width, dash: el.stroke?.dash ?? "solid" });
      const head = el.shape === "arrow" ? Math.min(w / 3, width * 4) : 0;
      const line = `<line x1="0" y1="${n(h / 2)}" x2="${n(w - head * 0.8)}" y2="${n(h / 2)}"${dash} stroke-linecap="round"/>`;
      if (!head) return line;
      return `${line}<polygon points="${n(w - head)},${n(h / 2 - head / 2)} ${n(w)},${n(h / 2)} ${n(w - head)},${n(h / 2 + head / 2)}" fill="${color}"/>`;
    }
    default:
      return "";
  }
}

// ─── Texte ───

/** Texte affiché (majuscules appliquées) et lignes : celles de l'éditeur, sinon les retours. */
export function displayText(el: Pick<TextElement, "text" | "uppercase">) {
  return el.uppercase ? el.text.toLocaleUpperCase("fr") : el.text;
}

export function textLines(el: TextElement, ctx: DynamicTextContext = {}) {
  return el.lines?.length
    ? el.lines.map((line) => substituteDynamicText(line, ctx))
    : substituteDynamicText(displayText(el), ctx).split("\n");
}

/** Hauteur d'une ligne et position de la ligne de base dans cette hauteur. */
export function lineMetrics(el: Pick<TextElement, "fontId" | "fontSize" | "lineHeight">) {
  const font = isCustomFontId(el.fontId) ? { ascent: CUSTOM_FONT_ASCENT, descent: CUSTOM_FONT_DESCENT } : getFont(el.fontId);
  const box = el.fontSize * el.lineHeight;
  const baseline = (box - (font.ascent + font.descent) * el.fontSize) / 2 + font.ascent * el.fontSize;
  return { box, baseline };
}

/** Géométrie d'un texte en arc : rayon, flèche et ordonnée des extrémités. */
export function curveGeometry(el: TextElement) {
  const bend = Math.max(-100, Math.min(100, el.curve ?? 0)) / 100;
  const theta = Math.max(0.0001, Math.abs(bend) * Math.PI);
  const radius = el.width / (2 * Math.sin(theta / 2));
  const sagitta = radius * (1 - Math.cos(theta / 2));
  return { bend, theta, radius, sagitta };
}

function renderText(el: TextElement, pid: string, defs: string[], ctx: DynamicTextContext = {}) {
  const size = el.fontSize;
  const spacing = el.letterSpacing * size;
  const fill = paintValue(el.fill, `${pid}-f`, defs);
  // Police par variable CSS (style) : résolue en nom réel et intégrée à l'export.
  const stroke = el.stroke && el.stroke.width > 0 ? `${strokeAttrs(el.stroke, 2)} paint-order="stroke"` : "";
  const attrsFor = (paint: string) =>
    `style="font-family:${cssFontFamily(el.fontId)}" font-size="${n(size)}" font-weight="${el.fontWeight}"${spacing ? ` letter-spacing="${n(spacing)}"` : ""} fill="${paint}"${stroke} xml:space="preserve"`;
  const { box, baseline } = lineMetrics(el);
  const parts: string[] = [];

  if (el.highlight) {
    const pad = el.highlight.padding;
    parts.push(`<rect x="${n(-pad)}" y="${n(-pad)}" width="${n(el.width + pad * 2)}" height="${n(el.height + pad * 2)}" rx="${n(el.highlight.radius)}" fill="${el.highlight.color}"/>`);
  }

  const lines = textLines(el, ctx).map((line, i) =>
    el.listMarker && line.trim() ? `${listMarkerGlyph(el.listMarker, i)}  ${line}` : line,
  );
  // Ancrage vertical : le bloc de lignes se cale en haut, au centre ou en bas de la boîte.
  const contentHeight = el.curve ? box + curveGeometry(el).sagitta : lines.length * box;
  const slack = Math.max(0, el.height - contentHeight);
  const dy = el.verticalAlign === "middle" ? slack / 2 : el.verticalAlign === "bottom" ? slack : 0;

  const body = (paint: string) => {
    if (el.curve) {
      const { bend, radius, sagitta } = curveGeometry(el);
      const line = lines.join(" ");
      const y = bend > 0 ? baseline + sagitta : baseline;
      const sweep = bend > 0 ? 1 : 0;
      return `<path id="${pid}-arc" d="M0 ${n(y)}A${n(radius)} ${n(radius)} 0 0 ${sweep} ${n(el.width)} ${n(y)}" fill="none"/><text ${attrsFor(paint)} text-anchor="middle"><textPath href="#${pid}-arc" startOffset="50%">${escapeXml(line)}</textPath></text>`;
    }
    // L'espacement des lettres s'ajoute aussi après le dernier caractère : compensé pour centrer.
    const x = el.align === "center" ? el.width / 2 + spacing / 2 : el.align === "right" ? el.width + spacing : 0;
    const anchor = el.align === "center" ? "middle" : el.align === "right" ? "end" : "start";
    const tspans = lines
      .map((line, i) => `<tspan x="${n(x)}" y="${n(i * box + baseline)}">${escapeXml(line) || " "}</tspan>`)
      .join("");
    return `<text ${attrsFor(paint)} text-anchor="${anchor}">${tspans}</text>`;
  };

  // Effets écho / néon / levé / splice / glitch / 3D : copies colorées
  // derrière le texte principal, mêmes règles que le rendu serveur
  // (design.ts) pour un export identique. Splice et glitch découpent le
  // texte principal en tranches horizontales décalées (clipPath), la 3D
  // extrude des couches pleines en diagonale.
  const fx = el.effect;
  let slices: { dx: number; y: number; height: number }[] | null = null;
  if (fx && fx.opacity > 0) {
    type Layer = { dx: number; dy: number; opacity: number; blur: number; color: string };
    const layers: Layer[] =
      fx.kind === "echo"
        ? [3, 2, 1].map((step) => ({ dx: fx.offset * step, dy: fx.offset * step, opacity: fx.opacity * (0.35 + step * 0.2), blur: fx.blur, color: fx.color }))
        : fx.kind === "neon"
          ? [
              { dx: 0, dy: 0, opacity: fx.opacity, blur: Math.max(fx.blur, size * 0.12), color: fx.color },
              { dx: 0, dy: 0, opacity: fx.opacity * 0.8, blur: Math.max(fx.blur / 2, size * 0.05), color: fx.color },
            ]
          : fx.kind === "splice"
            ? [{ dx: 0, dy: 0, opacity: fx.opacity, blur: fx.blur, color: fx.color }]
            : fx.kind === "glitch"
              ? [
                  { dx: -fx.offset, dy: 0, opacity: fx.opacity * 0.85, blur: fx.blur, color: fx.color },
                  { dx: fx.offset, dy: 0, opacity: fx.opacity * 0.85, blur: fx.blur, color: fx.color.toLowerCase() === "#f59e0b" ? "#059669" : "#f59e0b" },
                ]
              : fx.kind === "depth"
                ? Array.from({ length: 14 }, (_, i) => 14 - i).map((step) => ({
                    dx: (fx.offset * step) / 14,
                    dy: (fx.offset * 0.72 * step) / 14,
                    opacity: fx.opacity,
                    blur: 0,
                    color: fx.color,
                  }))
                : [{ dx: 0, dy: fx.offset, opacity: fx.opacity, blur: fx.blur, color: fx.color }];
    layers.forEach((layer, i) => {
      let filter = "";
      if (layer.blur > 0) {
        defs.push(`<filter id="${pid}-fx${i}" x="-60%" y="-60%" width="220%" height="220%"><feGaussianBlur stdDeviation="${n(layer.blur / 2)}"/></filter>`);
        filter = ` filter="url(#${pid}-fx${i})"`;
      }
      parts.push(`<g transform="translate(${n(layer.dx)} ${n(layer.dy)})" opacity="${n(Math.min(1, layer.opacity))}"${filter}>${body(layer.color)}</g>`);
    });
    if (fx.kind === "splice") {
      const cut = contentHeight * 0.52;
      slices = [
        { dx: -fx.offset * 0.55, y: -size * 0.2, height: cut + size * 0.2 },
        { dx: fx.offset * 0.55, y: cut, height: contentHeight - cut + size * 0.3 },
      ];
    } else if (fx.kind === "glitch") {
      const band = contentHeight / 6;
      slices = [0, 0.8, -0.6, 0.4, -0.9, 0].map((shift, i) => ({
        dx: fx.offset * shift,
        y: i * band - (i === 0 ? size * 0.2 : 0),
        height: band + (i === 0 ? size * 0.2 : 0) + (i === 5 ? size * 0.3 : 0),
      }));
    }
  }
  if (slices) {
    slices.forEach((slice, i) => {
      defs.push(
        `<clipPath id="${pid}-slice${i}"><rect x="${n(-el.width)}" y="${n(slice.y)}" width="${n(el.width * 3)}" height="${n(slice.height)}"/></clipPath>`,
      );
      parts.push(`<g clip-path="url(#${pid}-slice${i})" transform="translate(${n(slice.dx)} 0)">${body(fill)}</g>`);
    });
  } else {
    parts.push(body(fill));
  }
  const inner = parts.join("");
  return dy ? `<g transform="translate(0 ${n(dy)})">${inner}</g>` : inner;
}

// ─── Images et SVG ───

export function imageMaskShape(el: ImageElement) {
  const { width: w, height: h } = el;
  switch (el.mask) {
    case "circle":
      return `<ellipse cx="${n(w / 2)}" cy="${n(h / 2)}" rx="${n(w / 2)}" ry="${n(h / 2)}"/>`;
    case "rounded": {
      const r = el.radius ?? Math.min(w, h) * 0.12;
      return `<rect width="${n(w)}" height="${n(h)}" rx="${n(r)}"/>`;
    }
    case "arch":
      return `<path d="${archPath(w, h)}"/>`;
    case "blob":
      return `<path d="${blobPath(w, h, 7)}"/>`;
    default:
      return `<rect width="${n(w)}" height="${n(h)}"/>`;
  }
}

/** Image entière dans le repère de l'élément (recadrage compris, avant redressement). */
export function imagePlacement(el: ImageElement) {
  return photoPlacement(el).image;
}

function imageFilter(id: string, el: ImageElement) {
  const f = el.filters;
  if (!f) return null;
  const neutral = f.brightness === 1 && f.contrast === 1 && f.saturation === 1 && !f.blur;
  if (neutral) return null;
  const slope = f.brightness * f.contrast;
  const intercept = 0.5 - 0.5 * f.contrast;
  const channel = (c: string) => `<feFunc${c} type="linear" slope="${n(slope)}" intercept="${n(intercept)}"/>`;
  return `<filter id="${id}" x="0" y="0" width="100%" height="100%" color-interpolation-filters="sRGB"><feColorMatrix type="saturate" values="${n(f.saturation)}"/><feComponentTransfer>${channel("R")}${channel("G")}${channel("B")}</feComponentTransfer>${f.blur ? `<feGaussianBlur stdDeviation="${n(f.blur)}"/>` : ""}</filter>`;
}

function renderImage(el: ImageElement, pid: string, defs: string[]): string {
  // Maquette : l'image remplit la zone d'impression ou l'écran du cadre
  // dessiné (le masque et le recadrage sont mis de côté tant qu'elle est
  // posée, les réglages de retouche restent appliqués).
  if (el.mockup?.kind === "photo" && el.mockup.photo) {
    // Maquette sur la vraie photo du produit : la photo remplit l'élément,
    // l'image est déformée dans le quadrilatère des quatre coins réglables.
    const photo = el.mockup.photo;
    const warp = photoMockupWarp(photo.corners, el.width, el.height);
    const filter = el.adjust
      ? adjustFilter(`${pid}-img`, el.adjust, Math.max(el.width, el.height))
      : imageFilter(`${pid}-img`, el);
    if (filter) defs.push(filter);
    const focus = (value: number | undefined) => (value === undefined || (value > 0.34 && value < 0.67) ? "Mid" : value <= 0.34 ? "Min" : "Max");
    const par = `x${focus(el.focusX)}Y${focus(el.focusY)} ${el.fit === "cover" ? "slice" : "meet"}`;
    const alt = el.alt?.trim() ? ` role="img" aria-label="${escapeXml(el.alt.trim().slice(0, 300))}"` : "";
    const cells = warp.cells
      .map((cell, index) => {
        defs.push(`<clipPath id="${pid}-warp-${index}"><polygon points="${cell.points}"/></clipPath>`);
        return `<g clip-path="url(#${pid}-warp-${index})"><image href="${escapeXml(el.src)}" width="${warp.sourceWidth}" height="${warp.sourceHeight}" preserveAspectRatio="${par}" transform="${cell.matrix}"${filter ? ` filter="url(#${pid}-img)"` : ""}/></g>`;
      })
      .join("");
    return `<image href="${escapeXml(photo.src)}" width="${n(el.width)}" height="${n(el.height)}" preserveAspectRatio="xMidYMid slice"${alt}/><g opacity="${n(photo.opacity)}">${cells}</g>`;
  }
  if (el.mockup) {
    const inner = mockupInner(el.mockup.kind, el.width, el.height);
    const frame = mockupFrame(el.mockup.kind, el.width, el.height, el.mockup.color);
    defs.push(
      `<clipPath id="${pid}-clip"><rect x="${n(inner.x)}" y="${n(inner.y)}" width="${n(inner.width)}" height="${n(inner.height)}" rx="${n(inner.radius)}"/></clipPath>`,
    );
    const filter = el.adjust
      ? adjustFilter(`${pid}-img`, el.adjust, Math.max(inner.width, inner.height))
      : imageFilter(`${pid}-img`, el);
    if (filter) defs.push(filter);
    const focus = (value: number | undefined) => (value === undefined || (value > 0.34 && value < 0.67) ? "Mid" : value <= 0.34 ? "Min" : "Max");
    const par = `x${focus(el.focusX)}Y${focus(el.focusY)} ${el.fit === "cover" ? "slice" : "meet"}`;
    const alt = el.alt?.trim() ? ` role="img" aria-label="${escapeXml(el.alt.trim().slice(0, 300))}"` : "";
    const image = `<image href="${escapeXml(el.src)}" x="${n(inner.x)}" y="${n(inner.y)}" width="${n(inner.width)}" height="${n(inner.height)}" preserveAspectRatio="${par}"${filter ? ` filter="url(#${pid}-img)"` : ""}${alt}/>`;
    const body = `${frame.behind}<g clip-path="url(#${pid}-clip)"><rect x="${n(inner.x)}" y="${n(inner.y)}" width="${n(inner.width)}" height="${n(inner.height)}" fill="#fffdf7"/>${image}</g>${frame.front}`;
    const view = mockupView(el.mockup.view, el.width, el.height);
    return view.transform ? `${view.under}<g transform="${view.transform}">${body}</g>` : body;
  }
  // Cadre étendu façon Magic Expand, inclus : la photo reste entière et
  // nette au centre, le fond ajouté est prolongé depuis la photo elle même,
  // en flou doux ou en miroir, sous un léger voile crème. Rien de généré.
  if (expandActive(el)) {
    const inner = expandInner(el);
    defs.push(`<clipPath id="${pid}-clip">${imageMaskShape(el)}</clipPath>`);
    const bgFilter = el.adjust
      ? adjustFilter(`${pid}-bg-img`, el.adjust, Math.max(el.width, el.height))
      : imageFilter(`${pid}-bg-img`, el);
    if (bgFilter) defs.push(bgFilter);
    const bgFilterAttr = bgFilter ? ` filter="url(#${pid}-bg-img)"` : "";
    let background: string;
    if (el.expand!.mode === "mirror") {
      background = expandMirrorTiles(el, inner)
        .map((tile, index) => {
          defs.push(
            `<clipPath id="${pid}-tile-${index}"><rect x="${n(tile.region.x)}" y="${n(tile.region.y)}" width="${n(tile.region.width)}" height="${n(tile.region.height)}"/></clipPath>`,
          );
          return `<g clip-path="url(#${pid}-tile-${index})"><image href="${escapeXml(el.src)}" x="${n(tile.image.x)}" y="${n(tile.image.y)}" width="${n(tile.image.width)}" height="${n(tile.image.height)}" preserveAspectRatio="none"${bgFilterAttr}/></g>`;
        })
        .join("");
    } else {
      const cover = expandCoverImage(el, { x: 0, y: 0, width: el.width, height: el.height }, 1.25);
      const radius = expandBlurRadius(el);
      defs.push(
        `<filter id="${pid}-bg-blur" x="-20%" y="-20%" width="140%" height="140%" color-interpolation-filters="sRGB"><feGaussianBlur stdDeviation="${n(radius)}"/></filter>`,
      );
      background = `<g filter="url(#${pid}-bg-blur)"><image href="${escapeXml(el.src)}" x="${n(cover.x)}" y="${n(cover.y)}" width="${n(cover.width)}" height="${n(cover.height)}" preserveAspectRatio="none"${bgFilterAttr}/></g>`;
    }
    const veil = `<rect width="${n(el.width)}" height="${n(el.height)}" fill="#fffdf7" fill-opacity="${n(expandVeilOpacity(el))}"/>`;
    const foreground = renderImage(
      { ...el, expand: null, width: inner.width, height: inner.height, mask: "none", fit: "cover", focusX: 0.5, focusY: 0.5 },
      `${pid}-fg`,
      defs,
    );
    return `<g clip-path="url(#${pid}-clip)"><rect width="${n(el.width)}" height="${n(el.height)}" fill="#fffdf7"/>${background}${veil}<g transform="translate(${n(inner.x)} ${n(inner.y)})">${foreground}</g></g>`;
  }
  const place = photoPlacement(el);
  const { image, region } = place;
  defs.push(`<clipPath id="${pid}-clip">${imageMaskShape(el)}</clipPath>`);
  // Réglages de retouche ; à défaut, les anciens filtres simples (documents existants).
  const filter = el.adjust ? adjustFilter(`${pid}-img`, el.adjust, Math.max(region.width, region.height)) : imageFilter(`${pid}-img`, el);
  if (filter) defs.push(filter);
  const box = `x="${n(image.x)}" y="${n(image.y)}" width="${n(image.width)}" height="${n(image.height)}"`;
  const filterAttr = filter ? ` filter="url(#${pid}-img)"` : "";
  const alt = el.alt?.trim() ? ` role="img" aria-label="${escapeXml(el.alt.trim().slice(0, 300))}"` : "";
  let body = `<image href="${escapeXml(el.src)}" ${box} preserveAspectRatio="none"${filterAttr}${alt}/>`;
  const vignette = el.adjust?.vignette ?? 0;
  if (vignette) {
    defs.push(vignetteGradient(`${pid}-vig`, vignette, region));
    body += `<rect x="${n(region.x)}" y="${n(region.y)}" width="${n(region.width)}" height="${n(region.height)}" fill="url(#${pid}-vig)"/>`;
  }
  if (el.cutout) {
    defs.push(`<mask id="${pid}-cut" maskUnits="userSpaceOnUse" ${box}><image href="${escapeXml(el.cutout)}" ${box} preserveAspectRatio="none"/></mask>`);
    body = `<g mask="url(#${pid}-cut)">${body}</g>`;
  }
  if (el.crop) {
    defs.push(`<clipPath id="${pid}-crop"><rect x="${n(region.x)}" y="${n(region.y)}" width="${n(region.width)}" height="${n(region.height)}"/></clipPath>`);
    body = `<g clip-path="url(#${pid}-crop)">${body}</g>`;
  }
  if (place.transform) body = `<g transform="${place.transform}">${body}</g>`;
  const framed = `<g clip-path="url(#${pid}-clip)">${body}</g>`;
  const effects = effectsFilter(`${pid}-fx`, el.outline, el.glow, el);
  if (!effects) return framed;
  defs.push(effects);
  return `<g filter="url(#${pid}-fx)">${framed}</g>`;
}

/**
 * Clip vidéo : en présentation, le vrai clip lu dans un foreignObject (ordre
 * des calques conservé, texte par-dessus possible) ; partout ailleurs son
 * affiche capturée à l'import, pastille de lecture comprise, pour que les
 * exports image et PDF montrent honnêtement un clip.
 */
function renderVideo(el: VideoElement, pid: string, defs: string[], live: boolean) {
  const radius = Math.min(el.radius ?? 0, el.width / 2, el.height / 2);
  if (live) {
    const fit = el.fit === "cover" ? "cover" : "contain";
    return (
      `<foreignObject x="0" y="0" width="${n(el.width)}" height="${n(el.height)}">` +
      `<video xmlns="http://www.w3.org/1999/xhtml" data-video-id="${escapeXml(el.id)}" src="${escapeXml(el.src)}"` +
      `${el.poster ? ` poster="${escapeXml(el.poster)}"` : ""} autoplay playsinline preload="auto"` +
      ` style="width:100%;height:100%;object-fit:${fit};border-radius:${n(radius)}px;display:block;background:#052e22"></video>` +
      `</foreignObject>`
    );
  }
  defs.push(`<clipPath id="${pid}-clip"><rect x="0" y="0" width="${n(el.width)}" height="${n(el.height)}" rx="${n(radius)}"/></clipPath>`);
  const par = el.fit === "cover" ? "xMidYMid slice" : "xMidYMid meet";
  const frame = el.poster
    ? `<image href="${escapeXml(el.poster)}" x="0" y="0" width="${n(el.width)}" height="${n(el.height)}" preserveAspectRatio="${par}"/>`
    : `<rect x="0" y="0" width="${n(el.width)}" height="${n(el.height)}" fill="#052e22"/>`;
  const badge = Math.min(el.width, el.height) * 0.16;
  const cx = el.width / 2;
  const cy = el.height / 2;
  const play =
    `<circle cx="${n(cx)}" cy="${n(cy)}" r="${n(badge)}" fill="#ffffff" fill-opacity="0.88"/>` +
    `<path d="M ${n(cx - badge * 0.32)} ${n(cy - badge * 0.45)} L ${n(cx + badge * 0.52)} ${n(cy)} L ${n(cx - badge * 0.32)} ${n(cy + badge * 0.45)} Z" fill="#0f766e"/>`;
  return `<g clip-path="url(#${pid}-clip)">${frame}${play}</g>`;
}

/** Dimensions et contenu d'un SVG (sans la racine ni le titre). */
export function svgParts(svg: string) {
  const root = svg.match(/<svg\b[^>]*>/)?.[0] ?? "";
  const viewBox = root.match(/viewBox="\s*([-\d.]+)[\s,]+([-\d.]+)[\s,]+([\d.]+)[\s,]+([\d.]+)\s*"/);
  const width = Number(root.match(/\bwidth="([\d.]+)/)?.[1] ?? 100);
  const height = Number(root.match(/\bheight="([\d.]+)/)?.[1] ?? 100);
  const box = viewBox ? viewBox.slice(1, 5).map(Number) : [0, 0, width, height];
  const inner = svg
    .replace(/^[\s\S]*?<svg\b[^>]*>/, "")
    .replace(/<\/svg>\s*$/, "")
    .replace(/<title>[\s\S]*?<\/title>/g, "");
  return { minX: box[0]!, minY: box[1]!, width: box[2]!, height: box[3]!, inner };
}

/** Préfixe les identifiants internes d'un SVG pour éviter les collisions entre éléments. */
export function prefixIds(markup: string, prefix: string) {
  return markup
    .replace(/\bid="([^"]+)"/g, (_m, id: string) => `id="${prefix}-${id}"`)
    .replace(/url\(#([^)]+)\)/g, (_m, id: string) => `url(#${prefix}-${id})`)
    .replace(/(href)="#([^"]+)"/g, (_m, attr: string, id: string) => `${attr}="#${prefix}-${id}"`);
}

function renderSvg(el: SvgElement, pid: string) {
  const parts = svgParts(el.svg);
  const scale = Math.min(el.width / parts.width, el.height / parts.height);
  const ox = (el.width - parts.width * scale) / 2 - parts.minX * scale;
  const oy = (el.height - parts.height * scale) / 2 - parts.minY * scale;
  return `<g transform="translate(${n(ox)} ${n(oy)}) scale(${n(scale * 10000) / 10000})">${prefixIds(parts.inner, pid)}</g>`;
}

function renderIcon(el: Extract<DesignElement, { type: "icon" }>) {
  const nodes = el.node
    .map(([tag, attrs]) => {
      const attributes = Object.entries(attrs)
        .filter(([key]) => key !== "key")
        .map(([key, value]) => `${key}="${escapeXml(value === "currentColor" ? el.color : value)}"`)
        .join(" ");
      return `<${tag} ${attributes}/>`;
    })
    .join("");
  return `<g transform="scale(${n(el.width / 24)} ${n(el.height / 24)})" fill="none" stroke="${el.color}" stroke-width="${n(el.strokeWidth)}" stroke-linecap="round" stroke-linejoin="round">${nodes}</g>`;
}

// ─── Éléments et pages ───

/** Transformation qui place le repère local d'un élément dans la page. */
/**
 * Application interactive au rendu statique : carte blanche propre, titre vert
 * profond, réponses en pastilles bordées ou prix du calculateur. La version
 * jouable vit en présentation ; l'export montre honnêtement le même contenu.
 */
function renderWidget(el: WidgetElement) {
  const l = widgetLayout(el);
  const font = `style="font-family:${cssFontFamily("montserrat")}"`;
  const title = l.titleLines
    .map(
      (line, i) =>
        `<text x="${n(l.pad)}" y="${n(l.pad + l.titleSize * (0.92 + i * 1.22))}" ${font} font-size="${n(l.titleSize)}" font-weight="800" fill="#052e22">${escapeXml(line)}</text>`,
    )
    .join("");
  const rows = l.rows
    .map((row, i) => {
      const y = l.rowsY + i * l.rowHeight;
      const h = Math.max(24, l.rowHeight - Math.min(14, l.rowHeight * 0.18));
      if (el.kind === "calculator") {
        const size = i === 0 ? l.rowSize * 1.5 : l.rowSize;
        return `<text x="${n(l.pad)}" y="${n(y + size)}" ${font} font-size="${n(size)}" font-weight="${i === 0 ? 800 : 600}" fill="${i === 0 ? el.accent : "#475569"}">${escapeXml(row)}</text>`;
      }
      const letter = String.fromCharCode(65 + i);
      const badge = Math.min(h * 0.62, l.rowSize * 1.7);
      return (
        `<rect x="${n(l.pad)}" y="${n(y)}" width="${n(el.width - l.pad * 2)}" height="${n(h)}" rx="${n(h / 2)}" fill="#ffffff" stroke="#d7e5dd" stroke-width="${n(Math.max(1.5, l.rowSize * 0.06))}"/>` +
        `<circle cx="${n(l.pad + badge / 2 + 8)}" cy="${n(y + h / 2)}" r="${n(badge / 2)}" fill="${el.accent}"/>` +
        `<text x="${n(l.pad + badge / 2 + 8)}" y="${n(y + h / 2 + l.rowSize * 0.36)}" text-anchor="middle" ${font} font-size="${n(l.rowSize * 0.95)}" font-weight="800" fill="#ffffff">${letter}</text>` +
        `<text x="${n(l.pad + badge + 24)}" y="${n(y + h / 2 + l.rowSize * 0.36)}" ${font} font-size="${n(l.rowSize)}" font-weight="600" fill="#111827">${escapeXml(row)}</text>`
      );
    })
    .join("");
  return (
    `<rect width="${n(el.width)}" height="${n(el.height)}" rx="${n(l.radius)}" fill="#fffdf7" stroke="#d7e5dd" stroke-width="${n(Math.max(1.5, l.rowSize * 0.07))}"/>` +
    `<rect width="${n(el.width)}" height="${n(Math.max(8, l.pad * 0.32))}" rx="${n(Math.max(4, l.pad * 0.16))}" fill="${el.accent}"/>` +
    title +
    rows
  );
}

export function elementTransform(el: DesignElement) {
  const cx = el.x + el.width / 2;
  const cy = el.y + el.height / 2;
  const rotate = el.rotation ? ` rotate(${n(el.rotation)})` : "";
  const flip = el.flipX || el.flipY ? ` scale(${el.flipX ? -1 : 1} ${el.flipY ? -1 : 1})` : "";
  return `translate(${n(cx)} ${n(cy)})${rotate}${flip} translate(${n(-el.width / 2)} ${n(-el.height / 2)})`;
}

/** Identifiant SVG sûr dérivé de l'identifiant d'un élément. */
export function svgId(id: string) {
  return `s${id.replace(/[^\w-]/g, "")}`;
}

export function renderElement(el: DesignElement, ctx: DynamicTextContext & { animate?: boolean; animateLoopOnly?: boolean; liveVideo?: boolean; frameTimeMs?: number; pageElements?: readonly DesignElement[] } = {}) {
  if (el.hidden) return "";
  const pid = svgId(el.id);
  const defs: string[] = [];
  // Connecteur attaché : trait recalculé en coordonnées de page depuis les
  // éléments reliés, sans transformation de boîte.
  const connector = el.type === "shape" && el.shape === "connector" ? connectorGeometry(el, ctx.pageElements) : null;
  let body: string;
  switch (el.type) {
    case "text":
      body = renderText(el, pid, defs, ctx);
      break;
    case "shape": {
      if (connector) {
        const color = el.stroke?.color ?? (el.fill.type === "solid" ? el.fill.color : "#111827");
        const width = el.stroke?.width ?? 5;
        const dash = strokeAttrs({ color, width, dash: el.stroke?.dash ?? "solid" });
        const headSize = Math.max(14, width * 3.5);
        const heads = [
          el.connector?.startArrow
            ? `<polygon points="${connectorArrowHead(connector.start, connector.startAngle + Math.PI, headSize)}" fill="${color}"/>`
            : "",
          el.connector?.endArrow === false
            ? ""
            : `<polygon points="${connectorArrowHead(connector.end, connector.endAngle, headSize)}" fill="${color}"/>`,
        ].join("");
        body = `<path d="${connector.path}" fill="none"${dash} stroke-linecap="round" stroke-linejoin="round"/>${heads}`;
      } else {
        body = renderShape(el, pid, defs);
      }
      break;
    }
    case "icon":
      body = renderIcon(el);
      break;
    case "image":
      body = renderImage(el, pid, defs);
      break;
    case "video":
      body = renderVideo(el, pid, defs, !!ctx.liveVideo);
      break;
    case "svg":
      body = renderSvg(el, pid);
      break;
    case "widget":
      body = renderWidget(el);
      break;
  }
  // Ombre appliquée hors de la rotation : sa direction reste celle de la page.
  const outer: string[] = [];
  if (el.shadow && el.shadow.opacity > 0) {
    defs.push(shadowFilter(`${pid}-sh`, el.shadow));
    outer.push(`filter="url(#${pid}-sh)"`);
  }
  if (el.opacity < 1) outer.push(`opacity="${n(el.opacity)}"`);
  const styles: string[] = [];
  if (el.blend && el.blend !== "normal") styles.push(`mix-blend-mode:${el.blend}`);
  if (ctx.animate && el.animation && (!ctx.animateLoopOnly || isLoopingAnimation(el.animation.kind))) {
    const duration = Math.min(10000, Math.max(100, el.animation.durationMs ?? 900));
    const loop = isLoopingAnimation(el.animation.kind);
    outer.push(`class="marka-anim marka-anim-${el.animation.kind}"`);
    styles.push(`animation-duration:${duration}ms${loop ? ";animation-iteration-count:infinite;animation-direction:alternate" : ""}`);
  }
  if (styles.length) outer.push(`style="${styles.join(";")}"`);
  // Découpes importées du PDF : chemins en fraction de la boîte, appliqués
  // en intersection (groupes imbriqués), au canevas comme aux exports.
  let clipped = body;
  (connector ? [] : (el.clips ?? [])).slice(0, 4).forEach((clip, index) => {
    const d = clip.paths.slice(0, 8).map((path) =>
      path.slice(0, 240).map(([fx, fy], i) => `${i ? "L" : "M"}${n(fx * el.width)} ${n(fy * el.height)}`).join("") + "Z",
    ).join("");
    if (!d) return;
    defs.push(`<clipPath id="${pid}-clip${index}"><path d="${d}"${clip.evenOdd ? ' clip-rule="evenodd"' : ""}/></clipPath>`);
    clipped = `<g clip-path="url(#${pid}-clip${index})">${clipped}</g>`;
  });
  const defsMarkup = defs.length ? `<defs>${defs.join("")}</defs>` : "";
  let group = connector
    ? `<g${outer.length ? ` ${outer.join(" ")}` : ""}>${defsMarkup}${clipped}</g>`
    : `<g${outer.length ? ` ${outer.join(" ")}` : ""}>${defsMarkup}<g transform="${elementTransform(el)}">${clipped}</g></g>`;
  // Export GIF : l'animation est figée à l'instant demandé, autour du centre
  // de l'élément comme les keyframes CSS (transform-box: fill-box).
  if (ctx.frameTimeMs !== undefined && el.animation) {
    const frame = animationFrame(el.animation, ctx.frameTimeMs, el.width, el.height);
    const cx = n(el.x + el.width / 2);
    const cy = n(el.y + el.height / 2);
    const transform = frame.transform ? ` transform="translate(${cx} ${cy}) ${frame.transform} translate(${-cx} ${-cy})"` : "";
    const opacity = frame.opacity < 1 ? ` opacity="${n(frame.opacity)}"` : "";
    if (transform || opacity) group = `<g${transform}${opacity}>${group}</g>`;
  }
  const link = el.link ? validElementLink(el.link) : null;
  return link ? `<a href="${escapeXml(link)}" target="_blank" rel="noopener noreferrer">${group}</a>` : group;
}

export function renderBackground(page: DesignPage, doc: Pick<DesignDoc, "width" | "height">, bleed = 0) {
  const defs: string[] = [];
  const fill = paintValue(page.background, `bg-${svgId(page.id)}`, defs);
  if (fill === "none") return "";
  return `${defs.length ? `<defs>${defs.join("")}</defs>` : ""}<rect x="${n(-bleed)}" y="${n(-bleed)}" width="${n(doc.width + bleed * 2)}" height="${n(doc.height + bleed * 2)}" fill="${fill}"/>`;
}

export interface PageRenderOptions extends RenderOptions {
  /** Fond perdu en px de document autour de la page (export d'impression). */
  bleed?: number;
  /** Taille de sortie (attributs width/height) ; par défaut, celle du document. */
  outputWidth?: number;
}

/** Page complète en SVG autonome (polices par variable CSS : à intégrer pour un fichier isolé). */
export function renderPage(doc: DesignDoc, pageIndex: number, options: PageRenderOptions = {}) {
  const page = doc.pages[pageIndex] ?? doc.pages[0]!;
  const bleed = options.bleed ?? 0;
  const width = doc.width + bleed * 2;
  const height = doc.height + bleed * 2;
  const outW = options.outputWidth ?? width;
  const outH = (outW * height) / width;
  const elements = page.elements
    .filter((el) => !options.skip?.has(el.id))
    .map((el) =>
      renderElement(el, {
        page: pageIndex + 1,
        pages: doc.pages.length,
        projectName: options.projectName,
        date: options.date,
        animate: options.animate,
        animateLoopOnly: options.animateLoopOnly,
        liveVideo: options.liveVideo,
        frameTimeMs: options.frameTimeMs,
        pageElements: page.elements,
      }),
    )
    .join("");
  // Polices importées utilisées sur la page : intégrées au SVG pour que
  // l'export navigateur et la présentation les rendent sans installation.
  const usedFonts = (doc.fonts ?? []).filter((font) =>
    page.elements.some((el) => el.type === "text" && el.fontId === `custom:${font.id}`),
  );
  const fontStyle = usedFonts.length
    ? `<defs><style>${usedFonts
        .map((font) => `@font-face{font-family:'${customFontFamily(`custom:${font.id}`)}';src:url(${font.src}) format('${font.format === "ttf" ? "truetype" : font.format === "otf" ? "opentype" : font.format}');}`)
        .join("")}</style></defs>`
    : "";
  const caption = options.captions ? pageCaption(page) : null;
  let captionSvg = "";
  if (caption) {
    const box = captionLayout(caption, doc.width, doc.height);
    const texts = box.lines
      .map(
        (line, i) =>
          `<text x="${n(doc.width / 2)}" y="${n(box.y + box.padY + box.fontSize * 0.85 + i * box.lineHeight)}" text-anchor="middle" style="font-family:${cssFontFamily("montserrat")}" font-size="${n(box.fontSize)}" font-weight="700" fill="${box.color}">${escapeXml(line)}</text>`,
      )
      .join("");
    captionSvg = `<g data-caption="${caption.style}"><rect x="${n(box.x)}" y="${n(box.y)}" width="${n(box.width)}" height="${n(box.height)}" rx="${n(box.radius)}" fill="${box.fill}" fill-opacity="${box.fillOpacity}"/>${texts}</g>`;
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${n(-bleed)} ${n(-bleed)} ${n(width)} ${n(height)}" width="${n(outW)}" height="${n(outH)}">${fontStyle}${renderBackground(page, doc, bleed)}${elements}${captionSvg}</svg>`;
}
