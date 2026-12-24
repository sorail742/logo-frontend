import type { DesignDoc, ImageElement, MockupKind } from "./types";

// Maquettes façon Canva (Smartmockups), incluses sans mur payant : l'image
// de l'utilisateur est posée dans un cadre dessiné par Marka (téléphone,
// ordinateur, t-shirt, mug, affiche, carte). Aucune photo de produit tierce,
// aucune marque copiée : des formes propres, vert et ambre, fonds clairs.
// Même géométrie côté serveur (render/design.ts) pour les exports.

export const MOCKUP_KINDS: MockupKind[] = ["phone", "laptop", "tshirt", "mug", "poster", "card"];

/** Rapport largeur / hauteur conseillé de l'élément pour chaque maquette. */
export const MOCKUP_ASPECT: Record<MockupKind, number> = {
  phone: 0.5,
  laptop: 1.6,
  tshirt: 1,
  mug: 1.15,
  poster: 0.75,
  card: 1.75,
};

/** Couleur de départ du cadre ou du support, par maquette. */
export const MOCKUP_DEFAULT_COLOR: Record<MockupKind, string> = {
  phone: "#17352b",
  laptop: "#17352b",
  tshirt: "#ffffff",
  mug: "#ffffff",
  poster: "#0b3d2e",
  card: "#ffffff",
};

/** Palette propre des supports : blanc, crème, verts Marka, ambre rare. */
export const MOCKUP_COLORS = ["#ffffff", "#fdf6e9", "#dbe7df", "#0b3d2e", "#f59e0b", "#1f2937"];

const n = (value: number) => Math.round(value * 100) / 100;

export interface MockupInner {
  x: number;
  y: number;
  width: number;
  height: number;
  radius: number;
}

/** Zone où l'image est posée (écran ou surface d'impression), en px d'élément. */
export function mockupInner(kind: MockupKind, w: number, h: number): MockupInner {
  switch (kind) {
    case "phone":
      return { x: w * 0.07, y: h * 0.035, width: w * 0.86, height: h * 0.93, radius: w * 0.09 };
    case "laptop":
      return { x: w * 0.115, y: h * 0.05, width: w * 0.77, height: h * 0.72, radius: w * 0.012 };
    case "tshirt":
      return { x: w * 0.3, y: h * 0.3, width: w * 0.4, height: h * 0.42, radius: w * 0.02 };
    case "mug":
      return { x: w * 0.17, y: h * 0.26, width: w * 0.44, height: h * 0.5, radius: w * 0.03 };
    case "poster":
      return { x: w * 0.1, y: h * 0.075, width: w * 0.8, height: h * 0.85, radius: 0 };
    case "card":
      return { x: w * 0.06, y: h * 0.09, width: w * 0.88, height: h * 0.82, radius: w * 0.02 };
  }
}

const outline = `stroke="rgba(10,30,22,0.16)" stroke-width="1.5"`;

/**
 * Cadre dessiné autour de l'image : `behind` sous l'image (corps du produit),
 * `front` par-dessus (encoche, col, reflet). Coordonnées locales 0..w, 0..h.
 */
export function mockupFrame(kind: MockupKind, w: number, h: number, color: string): { behind: string; front: string } {
  switch (kind) {
    case "phone":
      return {
        behind: `<rect width="${n(w)}" height="${n(h)}" rx="${n(w * 0.14)}" fill="${color}" ${outline}/>`,
        front:
          `<rect x="${n(w * 0.36)}" y="${n(h * 0.012)}" width="${n(w * 0.28)}" height="${n(h * 0.016)}" rx="${n(h * 0.008)}" fill="${color}"/>` +
          `<rect x="${n(w * 0.995)}" y="${n(h * 0.2)}" width="${n(w * 0.012)}" height="${n(h * 0.09)}" rx="${n(w * 0.006)}" fill="${color}"/>`,
      };
    case "laptop":
      return {
        behind:
          `<rect x="${n(w * 0.08)}" y="0" width="${n(w * 0.84)}" height="${n(h * 0.84)}" rx="${n(w * 0.03)}" fill="${color}" ${outline}/>` +
          `<path d="M ${n(w * 0.02)} ${n(h)} L ${n(w * 0.1)} ${n(h * 0.84)} L ${n(w * 0.9)} ${n(h * 0.84)} L ${n(w * 0.98)} ${n(h)} Z" fill="${color}" ${outline}/>`,
        front:
          `<circle cx="${n(w / 2)}" cy="${n(h * 0.025)}" r="${n(Math.max(2, w * 0.006))}" fill="#f59e0b"/>` +
          `<rect x="${n(w * 0.42)}" y="${n(h * 0.865)}" width="${n(w * 0.16)}" height="${n(h * 0.03)}" rx="${n(h * 0.015)}" fill="rgba(255,255,255,0.35)"/>`,
      };
    case "tshirt": {
      const p = (x: number, y: number) => `${n(x * w)} ${n(y * h)}`;
      return {
        behind:
          `<path d="M ${p(0.38, 0.02)} L ${p(0.18, 0.06)} L ${p(0.02, 0.22)} L ${p(0.16, 0.34)} L ${p(0.2, 0.31)} ` +
          `L ${p(0.2, 0.98)} L ${p(0.8, 0.98)} L ${p(0.8, 0.31)} L ${p(0.84, 0.34)} L ${p(0.98, 0.22)} L ${p(0.82, 0.06)} ` +
          `L ${p(0.62, 0.02)} Q ${p(0.5, 0.13)} ${p(0.38, 0.02)} Z" fill="${color}" ${outline}/>`,
        front:
          `<path d="M ${p(0.38, 0.02)} Q ${p(0.5, 0.13)} ${p(0.62, 0.02)}" fill="none" stroke="rgba(10,30,22,0.18)" stroke-width="${n(Math.max(2, w * 0.012))}"/>` +
          `<path d="M ${p(0.2, 0.93)} L ${p(0.8, 0.93)}" stroke="rgba(10,30,22,0.1)" stroke-width="${n(Math.max(1.5, w * 0.008))}"/>`,
      };
    }
    case "mug":
      return {
        behind:
          `<ellipse cx="${n(w * 0.4)}" cy="${n(h * 0.94)}" rx="${n(w * 0.36)}" ry="${n(h * 0.045)}" fill="rgba(10,30,22,0.12)"/>` +
          `<path d="M ${n(w * 0.7)} ${n(h * 0.3)} C ${n(w * 1.02)} ${n(h * 0.3)} ${n(w * 1.02)} ${n(h * 0.68)} ${n(w * 0.7)} ${n(h * 0.68)}" fill="none" stroke="${color}" stroke-width="${n(w * 0.075)}"/>` +
          `<rect x="${n(w * 0.08)}" y="${n(h * 0.12)}" width="${n(w * 0.62)}" height="${n(h * 0.78)}" rx="${n(w * 0.05)}" fill="${color}" ${outline}/>` +
          `<ellipse cx="${n(w * 0.39)}" cy="${n(h * 0.12)}" rx="${n(w * 0.31)}" ry="${n(h * 0.035)}" fill="rgba(10,30,22,0.14)"/>`,
        front: `<rect x="${n(w * 0.12)}" y="${n(h * 0.18)}" width="${n(w * 0.035)}" height="${n(h * 0.66)}" rx="${n(w * 0.017)}" fill="rgba(255,255,255,0.45)"/>`,
      };
    case "poster":
      return {
        behind:
          `<rect width="${n(w)}" height="${n(h)}" fill="${color}" ${outline}/>` +
          `<rect x="${n(w * 0.05)}" y="${n(h * 0.037)}" width="${n(w * 0.9)}" height="${n(h * 0.926)}" fill="#fffdf7"/>`,
        front: `<polygon points="${n(w * 0.1)},${n(h * 0.925)} ${n(w * 0.55)},${n(h * 0.075)} ${n(w * 0.75)},${n(h * 0.075)} ${n(w * 0.3)},${n(h * 0.925)}" fill="rgba(255,255,255,0.1)"/>`,
      };
    case "card":
      return {
        behind: `<rect width="${n(w)}" height="${n(h)}" rx="${n(w * 0.045)}" fill="${color}" ${outline}/>`,
        front: `<rect x="${n(w * 0.02)}" y="${n(h * 0.035)}" width="${n(w * 0.96)}" height="${n(h * 0.93)}" rx="${n(w * 0.035)}" fill="none" stroke="rgba(10,30,22,0.1)" stroke-width="1.5"/>`,
      };
  }
}

/** Toutes les maquettes du document, avec leur page (0 = première). */
export function mockupsInDoc(doc: DesignDoc): { el: ImageElement; pageIndex: number }[] {
  return doc.pages.flatMap((page, pageIndex) =>
    page.elements
      .filter((el): el is ImageElement => el.type === "image" && !!el.mockup)
      .map((el) => ({ el, pageIndex })),
  );
}
