import { contrastRatio } from "@/lib/render/color";
import { paintColor } from "./color";
import { relayout } from "./text";
import { backdropColor } from "./smart";
import type { DesignDoc, DesignElement, DesignPage } from "./types";

// 2e vague Studio : helpers purs (chercher/remplacer, accessibilité, style,
// arrière-plan, animations) partagés par les dialogues et les panneaux.

export const ANIMATION_CSS = `
.marka-anim{transform-box:fill-box;transform-origin:center;animation-timing-function:ease-out;animation-fill-mode:both}
.marka-anim-fade{animation-name:marka-fade}
.marka-anim-rise{animation-name:marka-rise}
.marka-anim-zoom{animation-name:marka-zoom}
.marka-anim-spin{animation-name:marka-spin;animation-timing-function:ease-in-out}
.marka-anim-pulse{animation-name:marka-pulse;animation-timing-function:ease-in-out}
.marka-anim-float{animation-name:marka-float;animation-timing-function:ease-in-out}
.marka-anim-wiggle{animation-name:marka-wiggle;animation-timing-function:ease-in-out}
.marka-anim-bounce{animation-name:marka-bounce;animation-timing-function:ease-in-out}
@keyframes marka-fade{from{opacity:0}to{opacity:1}}
@keyframes marka-rise{from{opacity:0;transform:translateY(8%)}to{opacity:1;transform:translateY(0)}}
@keyframes marka-zoom{from{opacity:0;transform:scale(.82)}to{opacity:1;transform:scale(1)}}
@keyframes marka-spin{from{transform:rotate(-7deg)}to{transform:rotate(7deg)}}
@keyframes marka-pulse{from{transform:scale(1)}to{transform:scale(1.07)}}
@keyframes marka-float{from{transform:translateY(2.5%)}to{transform:translateY(-2.5%)}}
@keyframes marka-wiggle{from{transform:rotate(-5deg)}to{transform:rotate(5deg)}}
@keyframes marka-bounce{from{transform:translateY(3%) scale(.97)}to{transform:translateY(-4%) scale(1.03)}}
@media (prefers-reduced-motion:reduce){.marka-anim{animation:none!important}}
`;

// ─── Chercher / remplacer (toutes les pages) ───

export interface TextOccurrence {
  pageIndex: number;
  elementId: string;
  /** Rang de l'occurrence dans l'élément. */
  ordinal: number;
  excerpt: string;
}

const escapeRegExp = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

export function findOccurrences(doc: DesignDoc, query: string, caseSensitive: boolean): TextOccurrence[] {
  if (!query) return [];
  const pattern = new RegExp(escapeRegExp(query), caseSensitive ? "g" : "gi");
  const found: TextOccurrence[] = [];
  doc.pages.forEach((page, pageIndex) => {
    for (const el of page.elements) {
      if (el.type !== "text") continue;
      const matches = [...el.text.matchAll(pattern)];
      matches.forEach((match, ordinal) => {
        const at = match.index ?? 0;
        found.push({
          pageIndex,
          elementId: el.id,
          ordinal,
          excerpt: el.text.slice(Math.max(0, at - 24), at + query.length + 24).replace(/\s+/g, " "),
        });
      });
    }
  });
  return found;
}

/** Remplace une occurrence précise (par rang dans l'élément) ; page verrouillée ignorée. */
export function replaceOccurrence(doc: DesignDoc, occurrence: TextOccurrence, query: string, replacement: string, caseSensitive: boolean): DesignDoc {
  const page = doc.pages[occurrence.pageIndex];
  if (!page || page.locked || !query) return doc;
  const pattern = new RegExp(escapeRegExp(query), caseSensitive ? "g" : "gi");
  return {
    ...doc,
    pages: doc.pages.map((p, i) =>
      i !== occurrence.pageIndex
        ? p
        : {
            ...p,
            elements: p.elements.map((el) => {
              if (el.type !== "text" || el.id !== occurrence.elementId) return el;
              let seen = -1;
              const text = el.text.replace(pattern, (match) => (++seen === occurrence.ordinal ? replacement : match));
              return relayout({ ...el, text });
            }),
          },
    ),
  };
}

/** Remplace partout sauf pages verrouillées ; renvoie le document et le nombre remplacé. */
export function replaceAllOccurrences(doc: DesignDoc, query: string, replacement: string, caseSensitive: boolean): { doc: DesignDoc; count: number } {
  if (!query) return { doc, count: 0 };
  const pattern = new RegExp(escapeRegExp(query), caseSensitive ? "g" : "gi");
  let count = 0;
  const pages = doc.pages.map((page) => {
    if (page.locked) return page;
    return {
      ...page,
      elements: page.elements.map((el) => {
        if (el.type !== "text") return el;
        const matches = el.text.match(pattern);
        if (!matches) return el;
        count += matches.length;
        return relayout({ ...el, text: el.text.replace(pattern, replacement) });
      }),
    };
  });
  return { doc: count ? { ...doc, pages } : doc, count };
}

// ─── Accessibilité ───

export interface AccessibilityItem {
  id: string;
  kind: "contrast" | "tinyText" | "missingAlt";
  pageIndex: number;
  elementId: string;
  label: string;
  /** Ratio mesuré (contraste) ou corps en px (petit texte). */
  value: number;
  threshold: number;
  ok: boolean;
}

export function accessibilityAudit(doc: DesignDoc): AccessibilityItem[] {
  const items: AccessibilityItem[] = [];
  const minText = Math.max(10, Math.min(doc.width, doc.height) * 0.022);
  doc.pages.forEach((page, pageIndex) => {
    for (const el of page.elements) {
      if (el.hidden) continue;
      if (el.type === "text" && el.text.trim()) {
        if (el.fill.type === "solid" && !el.highlight) {
          const backdrop = backdropColor(page, el);
          if (backdrop) {
            const ratio = contrastRatio(el.fill.color, backdrop);
            const large = el.fontSize >= Math.min(doc.width, doc.height) * 0.045;
            const threshold = large ? 3 : 4.5;
            items.push({ id: `${el.id}-contrast`, kind: "contrast", pageIndex, elementId: el.id, label: el.text.split("\n")[0]!.slice(0, 40), value: Math.round(ratio * 100) / 100, threshold, ok: ratio >= threshold });
          }
        }
        items.push({ id: `${el.id}-size`, kind: "tinyText", pageIndex, elementId: el.id, label: el.text.split("\n")[0]!.slice(0, 40), value: Math.round(el.fontSize), threshold: Math.ceil(minText), ok: el.fontSize >= minText });
      }
      if (el.type === "image" && !el.alt?.trim()) {
        items.push({ id: `${el.id}-alt`, kind: "missingAlt", pageIndex, elementId: el.id, label: el.name ?? "", value: 0, threshold: 1, ok: false });
      }
    }
  });
  return items;
}

/** Ordre de lecture d'une page : de haut en bas, puis de gauche à droite. */
export function readingOrder(page: DesignPage): DesignElement[] {
  return page.elements
    .filter((el) => !el.hidden)
    .slice()
    .sort((a, b) => Math.round(a.y / 24) - Math.round(b.y / 24) || a.x - b.x);
}

// ─── Style et arrière-plan ───

/** Applique le style d'un élément à un autre du même type (contenu et place conservés). */
export function copyStyle(source: DesignElement, target: DesignElement): DesignElement {
  if (source.type !== target.type) return target;
  const common = {
    opacity: source.opacity,
    shadow: source.shadow ? structuredClone(source.shadow) : source.shadow,
    blend: source.blend,
    animation: source.animation ? { ...source.animation } : undefined,
  };
  switch (source.type) {
    case "text":
      return target.type === "text"
        ? relayout({ ...target, ...common, fontId: source.fontId, fontWeight: source.fontWeight, fontSize: source.fontSize, letterSpacing: source.letterSpacing, lineHeight: source.lineHeight, align: source.align, uppercase: source.uppercase, fill: structuredClone(source.fill), stroke: source.stroke ? { ...source.stroke } : source.stroke, curve: source.curve, highlight: source.highlight ? { ...source.highlight } : source.highlight, effect: source.effect ? { ...source.effect } : source.effect, listMarker: source.listMarker, verticalAlign: source.verticalAlign })
        : target;
    case "shape":
      return target.type === "shape" ? { ...target, ...common, fill: structuredClone(source.fill), stroke: source.stroke ? { ...source.stroke } : source.stroke, radius: source.radius } : target;
    case "icon":
      return target.type === "icon" ? { ...target, ...common, color: source.color, strokeWidth: source.strokeWidth } : target;
    case "image":
      return target.type === "image" ? { ...target, ...common, fit: source.fit, mask: source.mask, radius: source.radius, adjust: source.adjust ? structuredClone(source.adjust) : undefined, filters: source.filters ? { ...source.filters } : undefined } : target;
    case "video":
      return target.type === "video" ? { ...target, ...common, fit: source.fit, radius: source.radius, volume: source.volume, muted: source.muted, loop: source.loop } : target;
    case "svg":
      return { ...target, ...common };
    case "widget":
      return target.type === "widget" ? { ...target, ...common, accent: source.accent } : target;
  }
}

/** Forme ou image posée en fond plein page, au dernier plan. */
export function asBackground(doc: DesignDoc, pageIndex: number, elementId: string): DesignDoc {
  const page = doc.pages[pageIndex];
  const el = page?.elements.find((e) => e.id === elementId);
  if (!page || !el || (el.type !== "shape" && el.type !== "image" && el.type !== "video")) return doc;
  const background: DesignElement = { ...el, x: 0, y: 0, width: doc.width, height: doc.height, rotation: 0, role: "background", locked: false, hidden: false, ...(el.type === "image" ? { fit: "cover" as const, mask: "none" as const } : el.type === "video" ? { fit: "cover" as const, radius: 0 } : {}) };
  return {
    ...doc,
    pages: doc.pages.map((p, i) => (i === pageIndex ? { ...p, elements: [background, ...p.elements.filter((e) => e.id !== elementId)] } : p)),
  };
}

/** Couleur dominante d'une page (fond, sinon plus grande forme colorée). */
export function dominantColor(page: DesignPage): string | null {
  const background = paintColor(page.background);
  if (background && background.toLowerCase() !== "#ffffff") return background.toLowerCase();
  let best: { color: string; area: number } | null = null;
  for (const el of page.elements) {
    if (el.type !== "shape" && el.type !== "text") continue;
    const color = paintColor(el.fill);
    if (!color) continue;
    const area = el.width * el.height;
    if (!best || area > best.area) best = { color: color.toLowerCase(), area };
  }
  return best?.color ?? background?.toLowerCase() ?? null;
}
