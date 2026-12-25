import type { ImageElement, PhotoExpand } from "./types";

// Étendre le cadre façon Magic Expand de Canva, inclus sans mur payant, en
// version honnête locale : la photo d'origine reste entière et nette au
// centre du nouveau format, et le fond ajouté est prolongé depuis la photo
// elle même, en flou doux ou en miroir. Aucune image générée, aucun contenu
// inventé : ce qui n'existait pas dans la photo n'est pas fabriqué.
// Même géométrie côté serveur (render/design.ts) pour les exports.

export interface ExpandRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** Formats proposés pour le cadre étendu, rapports largeur sur hauteur. */
export const EXPAND_FORMATS: { id: string; ratio: number }[] = [
  { id: "square", ratio: 1 },
  { id: "portrait", ratio: 4 / 5 },
  { id: "story", ratio: 9 / 16 },
  { id: "landscape", ratio: 16 / 9 },
  { id: "wide", ratio: 3 / 2 },
];

export const DEFAULT_EXPAND: PhotoExpand = { mode: "blur", amount: 0.6 };

/** Rapport de la zone source visible (recadrage compris). */
export function expandSourceAspect(el: ImageElement): number {
  const crop = el.crop ?? { x: 0, y: 0, width: 1, height: 1 };
  const cw = Math.max(1e-6, crop.width) * Math.max(1, el.naturalWidth);
  const ch = Math.max(1e-6, crop.height) * Math.max(1, el.naturalHeight);
  return cw / ch;
}

/**
 * Zone où la photo d'origine reste entière, centrée dans l'élément étendu.
 * Quand elle couvre déjà tout l'élément, il n'y a rien à prolonger.
 */
export function expandInner(el: ImageElement): ExpandRect {
  const aspect = expandSourceAspect(el);
  const width = Math.min(el.width, el.height * aspect);
  const height = width / aspect;
  return { x: (el.width - width) / 2, y: (el.height - height) / 2, width, height };
}

/** Vrai quand le cadre dépasse la photo et que le fond doit être prolongé. */
export function expandActive(el: ImageElement): boolean {
  if (!el.expand || el.mockup) return false;
  const inner = expandInner(el);
  return inner.width < el.width - 0.5 || inner.height < el.height - 0.5;
}

/**
 * Image entière posée pour que sa zone recadrée couvre `region` (recouvrement,
 * centrée), avec un léger débord pour masquer les bords du flou.
 */
export function expandCoverImage(el: ImageElement, region: ExpandRect, overscan = 1): ExpandRect {
  const crop = el.crop ?? { x: 0, y: 0, width: 1, height: 1 };
  const cw = Math.max(1e-6, crop.width) * Math.max(1, el.naturalWidth);
  const ch = Math.max(1e-6, crop.height) * Math.max(1, el.naturalHeight);
  const scale = Math.max(region.width / cw, region.height / ch) * overscan;
  const regionX = region.x + (region.width - cw * scale) / 2;
  const regionY = region.y + (region.height - ch * scale) / 2;
  return {
    x: regionX - crop.x * el.naturalWidth * scale,
    y: regionY - crop.y * el.naturalHeight * scale,
    width: el.naturalWidth * scale,
    height: el.naturalHeight * scale,
  };
}

export interface ExpandTile {
  /** Zone recadrée de la tuile, à découper. */
  region: ExpandRect;
  /** Image entière de la tuile, retournée en miroir quand il le faut. */
  image: ExpandRect;
}

/**
 * Tuiles miroir autour de la photo centrale : chaque voisine est le reflet de
 * la photo, comme un kaléidoscope doux, découpée à sa zone. Huit voisines au
 * plus, le cadre de l'élément découpe le reste.
 */
export function expandMirrorTiles(el: ImageElement, inner: ExpandRect): ExpandTile[] {
  const base = expandCoverImage(el, inner);
  const tiles: ExpandTile[] = [];
  for (const dy of [-1, 0, 1]) {
    for (const dx of [-1, 0, 1]) {
      if (dx === 0 && dy === 0) continue;
      const region = { x: inner.x + dx * inner.width, y: inner.y + dy * inner.height, width: inner.width, height: inner.height };
      if (region.x + region.width <= 0 || region.y + region.height <= 0 || region.x >= el.width || region.y >= el.height) continue;
      const shifted = { x: base.x + dx * inner.width, y: base.y + dy * inner.height, width: base.width, height: base.height };
      const image = {
        x: dx === 0 ? shifted.x : 2 * region.x + region.width - shifted.x - shifted.width,
        y: dy === 0 ? shifted.y : 2 * region.y + region.height - shifted.y - shifted.height,
        width: shifted.width,
        height: shifted.height,
      };
      tiles.push({ region, image });
    }
  }
  return tiles;
}

/** Rayon du flou du fond, en px du document, borné par la douceur choisie. */
export function expandBlurRadius(el: ImageElement): number {
  const amount = Math.min(1, Math.max(0, el.expand?.amount ?? 0));
  return amount * Math.min(el.width, el.height) * 0.09;
}

/** Voile crème sur le fond prolongé, pour garder des fonds propres et calmes. */
export function expandVeilOpacity(el: ImageElement): number {
  const amount = Math.min(1, Math.max(0, el.expand?.amount ?? 0));
  return el.expand?.mode === "mirror" ? amount * 0.4 : 0.1 + amount * 0.25;
}

/**
 * Cadre aux nouvelles proportions, surface conservée et centre conservé :
 * la photo garde sa place sur la page, seul le format autour change.
 */
export function expandFrame(el: ImageElement, ratio: number): { x: number; y: number; width: number; height: number } {
  const area = Math.max(1, el.width * el.height);
  const width = Math.sqrt(area * ratio);
  const height = width / ratio;
  return { x: el.x + (el.width - width) / 2, y: el.y + (el.height - height) / 2, width, height };
}
