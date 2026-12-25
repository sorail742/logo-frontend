import type { DesignDoc, ImageElement, MockupKind, MockupView } from "./types";

// Maquettes façon Canva (Smartmockups), incluses sans mur payant : l'image
// de l'utilisateur est posée dans un cadre dessiné par Marka (téléphone,
// ordinateur, t-shirt, mug, affiche, carte). Aucune photo de produit tierce,
// aucune marque copiée : des formes propres, vert et ambre, fonds clairs.
// Même géométrie côté serveur (render/design.ts) pour les exports.

export const MOCKUP_KINDS: MockupKind[] = ["phone", "laptop", "tshirt", "mug", "poster", "card", "cap", "tote", "sign", "bottle", "hoodie", "apron", "box", "bag"];

/** Rapport largeur / hauteur conseillé de l'élément pour chaque maquette. */
export const MOCKUP_ASPECT: Record<MockupKind, number> = {
  phone: 0.5,
  laptop: 1.6,
  tshirt: 1,
  mug: 1.15,
  poster: 0.75,
  card: 1.75,
  cap: 1.5,
  tote: 0.95,
  sign: 2.2,
  bottle: 0.42,
  hoodie: 1,
  apron: 0.8,
  box: 1.2,
  bag: 0.8,
  photo: 1.33,
};

/** Couleur de départ du cadre ou du support, par maquette. */
export const MOCKUP_DEFAULT_COLOR: Record<MockupKind, string> = {
  phone: "#17352b",
  laptop: "#17352b",
  tshirt: "#ffffff",
  mug: "#ffffff",
  poster: "#0b3d2e",
  card: "#ffffff",
  cap: "#0b3d2e",
  tote: "#fdf6e9",
  sign: "#0b3d2e",
  bottle: "#ffffff",
  hoodie: "#0b3d2e",
  apron: "#fdf6e9",
  box: "#fdf6e9",
  bag: "#ffffff",
  photo: "#ffffff",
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
    case "cap":
      return { x: w * 0.32, y: h * 0.3, width: w * 0.36, height: h * 0.32, radius: w * 0.02 };
    case "tote":
      return { x: w * 0.25, y: h * 0.4, width: w * 0.5, height: h * 0.4, radius: w * 0.015 };
    case "sign":
      return { x: w * 0.06, y: h * 0.1, width: w * 0.88, height: h * 0.56, radius: w * 0.01 };
    case "bottle":
      return { x: w * 0.25, y: h * 0.4, width: w * 0.5, height: h * 0.34, radius: w * 0.03 };
    case "hoodie":
      return { x: w * 0.32, y: h * 0.34, width: w * 0.36, height: h * 0.3, radius: w * 0.02 };
    case "apron":
      return { x: w * 0.3, y: h * 0.36, width: w * 0.4, height: h * 0.34, radius: w * 0.02 };
    case "box":
      return { x: w * 0.18, y: h * 0.38, width: w * 0.48, height: h * 0.38, radius: w * 0.01 };
    case "bag":
      return { x: w * 0.26, y: h * 0.4, width: w * 0.48, height: h * 0.36, radius: w * 0.015 };
    case "photo":
      // La surface réelle est le quadrilatère des coins, pas ce rectangle.
      return { x: w * 0.28, y: h * 0.28, width: w * 0.44, height: h * 0.44, radius: 0 };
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
    case "cap":
      return {
        behind:
          `<ellipse cx="${n(w * 0.5)}" cy="${n(h * 0.93)}" rx="${n(w * 0.42)}" ry="${n(h * 0.04)}" fill="rgba(10,30,22,0.12)"/>` +
          `<path d="M ${n(w * 0.1)} ${n(h * 0.72)} Q ${n(w * 0.12)} ${n(h * 0.14)} ${n(w * 0.5)} ${n(h * 0.1)} Q ${n(w * 0.88)} ${n(h * 0.14)} ${n(w * 0.9)} ${n(h * 0.72)} Z" fill="${color}" ${outline}/>` +
          `<ellipse cx="${n(w * 0.5)}" cy="${n(h * 0.78)}" rx="${n(w * 0.48)}" ry="${n(h * 0.13)}" fill="${color}" ${outline}/>`,
        front:
          `<ellipse cx="${n(w * 0.5)}" cy="${n(h * 0.78)}" rx="${n(w * 0.48)}" ry="${n(h * 0.13)}" fill="rgba(10,30,22,0.14)"/>` +
          `<path d="M ${n(w * 0.5)} ${n(h * 0.11)} Q ${n(w * 0.3)} ${n(h * 0.4)} ${n(w * 0.28)} ${n(h * 0.72)} M ${n(w * 0.5)} ${n(h * 0.11)} Q ${n(w * 0.7)} ${n(h * 0.4)} ${n(w * 0.72)} ${n(h * 0.72)}" fill="none" stroke="rgba(10,30,22,0.18)" stroke-width="${n(Math.max(1.5, w * 0.006))}"/>` +
          `<circle cx="${n(w * 0.5)}" cy="${n(h * 0.11)}" r="${n(Math.max(3, w * 0.022))}" fill="#f59e0b"/>`,
      };
    case "tote":
      return {
        behind:
          `<path d="M ${n(w * 0.32)} ${n(h * 0.26)} Q ${n(w * 0.32)} ${n(h * 0.02)} ${n(w * 0.5)} ${n(h * 0.02)} Q ${n(w * 0.68)} ${n(h * 0.02)} ${n(w * 0.68)} ${n(h * 0.26)}" fill="none" stroke="${color}" stroke-width="${n(w * 0.045)}"/>` +
          `<rect x="${n(w * 0.12)}" y="${n(h * 0.22)}" width="${n(w * 0.76)}" height="${n(h * 0.74)}" rx="${n(w * 0.03)}" fill="${color}" ${outline}/>`,
        front:
          `<rect x="${n(w * 0.285)}" y="${n(h * 0.22)}" width="${n(w * 0.07)}" height="${n(h * 0.11)}" fill="rgba(10,30,22,0.14)"/>` +
          `<rect x="${n(w * 0.645)}" y="${n(h * 0.22)}" width="${n(w * 0.07)}" height="${n(h * 0.11)}" fill="rgba(10,30,22,0.14)"/>` +
          `<rect x="${n(w * 0.16)}" y="${n(h * 0.26)}" width="${n(w * 0.68)}" height="${n(h * 0.66)}" rx="${n(w * 0.02)}" fill="none" stroke="rgba(10,30,22,0.12)" stroke-width="1.5" stroke-dasharray="6 5"/>`,
      };
    case "sign":
      return {
        behind:
          `<rect x="${n(w * 0.16)}" y="${n(h * 0.72)}" width="${n(w * 0.035)}" height="${n(h * 0.28)}" fill="#17352b"/>` +
          `<rect x="${n(w * 0.805)}" y="${n(h * 0.72)}" width="${n(w * 0.035)}" height="${n(h * 0.28)}" fill="#17352b"/>` +
          `<rect width="${n(w)}" height="${n(h * 0.76)}" rx="${n(w * 0.02)}" fill="${color}" ${outline}/>`,
        front:
          `<rect x="${n(w * 0.025)}" y="${n(h * 0.05)}" width="${n(w * 0.95)}" height="${n(h * 0.66)}" rx="${n(w * 0.015)}" fill="none" stroke="rgba(255,255,255,0.35)" stroke-width="2"/>` +
          `<circle cx="${n(w * 0.045)}" cy="${n(h * 0.09)}" r="${n(Math.max(2.5, w * 0.008))}" fill="#f59e0b"/>` +
          `<circle cx="${n(w * 0.955)}" cy="${n(h * 0.09)}" r="${n(Math.max(2.5, w * 0.008))}" fill="#f59e0b"/>` +
          `<circle cx="${n(w * 0.045)}" cy="${n(h * 0.67)}" r="${n(Math.max(2.5, w * 0.008))}" fill="#f59e0b"/>` +
          `<circle cx="${n(w * 0.955)}" cy="${n(h * 0.67)}" r="${n(Math.max(2.5, w * 0.008))}" fill="#f59e0b"/>`,
      };
    case "bottle":
      return {
        behind:
          `<ellipse cx="${n(w * 0.5)}" cy="${n(h * 0.975)}" rx="${n(w * 0.34)}" ry="${n(h * 0.02)}" fill="rgba(10,30,22,0.12)"/>` +
          `<rect x="${n(w * 0.38)}" y="${n(h * 0.015)}" width="${n(w * 0.24)}" height="${n(h * 0.075)}" rx="${n(w * 0.04)}" fill="#17352b"/>` +
          `<path d="M ${n(w * 0.4)} ${n(h * 0.09)} L ${n(w * 0.6)} ${n(h * 0.09)} Q ${n(w * 0.84)} ${n(h * 0.16)} ${n(w * 0.84)} ${n(h * 0.3)} L ${n(w * 0.84)} ${n(h * 0.9)} Q ${n(w * 0.84)} ${n(h * 0.97)} ${n(w * 0.72)} ${n(h * 0.97)} L ${n(w * 0.28)} ${n(h * 0.97)} Q ${n(w * 0.16)} ${n(h * 0.97)} ${n(w * 0.16)} ${n(h * 0.9)} L ${n(w * 0.16)} ${n(h * 0.3)} Q ${n(w * 0.16)} ${n(h * 0.16)} ${n(w * 0.4)} ${n(h * 0.09)} Z" fill="${color}" ${outline}/>`,
        front:
          `<rect x="${n(w * 0.22)}" y="${n(h * 0.2)}" width="${n(w * 0.07)}" height="${n(h * 0.68)}" rx="${n(w * 0.035)}" fill="rgba(255,255,255,0.4)"/>` +
          `<rect x="${n(w * 0.38)}" y="${n(h * 0.04)}" width="${n(w * 0.24)}" height="${n(h * 0.012)}" fill="#f59e0b"/>`,
      };
    case "hoodie": {
      const p = (x: number, y: number) => `${n(x * w)} ${n(y * h)}`;
      return {
        behind:
          `<ellipse cx="${n(w * 0.5)}" cy="${n(h * 0.985)}" rx="${n(w * 0.4)}" ry="${n(h * 0.022)}" fill="rgba(10,30,22,0.14)"/>` +
          `<path d="M ${p(0.34, 0.14)} L ${p(0.16, 0.2)} L ${p(0.05, 0.62)} L ${p(0.17, 0.66)} L ${p(0.22, 0.5)} L ${p(0.22, 0.97)} L ${p(0.78, 0.97)} L ${p(0.78, 0.5)} L ${p(0.83, 0.66)} L ${p(0.95, 0.62)} L ${p(0.84, 0.2)} L ${p(0.66, 0.14)} Q ${p(0.5, 0.24)} ${p(0.34, 0.14)} Z" fill="${color}" ${outline}/>` +
          `<path d="M ${p(0.34, 0.14)} Q ${p(0.36, 0.02)} ${p(0.5, 0.02)} Q ${p(0.64, 0.02)} ${p(0.66, 0.14)} Q ${p(0.5, 0.24)} ${p(0.34, 0.14)} Z" fill="${color}" ${outline}/>` +
          `<path d="M ${p(0.4, 0.13)} Q ${p(0.5, 0.2)} ${p(0.6, 0.13)} Q ${p(0.58, 0.07)} ${p(0.5, 0.07)} Q ${p(0.42, 0.07)} ${p(0.4, 0.13)} Z" fill="rgba(10,30,22,0.2)"/>`,
        front:
          `<path d="M ${p(0.45, 0.2)} L ${p(0.44, 0.31)} M ${p(0.55, 0.2)} L ${p(0.56, 0.31)}" stroke="rgba(10,30,22,0.35)" stroke-width="${n(Math.max(2, w * 0.01))}" stroke-linecap="round"/>` +
          `<circle cx="${n(w * 0.44)}" cy="${n(h * 0.32)}" r="${n(Math.max(2.5, w * 0.012))}" fill="#f59e0b"/>` +
          `<circle cx="${n(w * 0.56)}" cy="${n(h * 0.32)}" r="${n(Math.max(2.5, w * 0.012))}" fill="#f59e0b"/>` +
          `<path d="M ${p(0.3, 0.72)} L ${p(0.7, 0.72)} L ${p(0.76, 0.9)} L ${p(0.24, 0.9)} Z" fill="rgba(10,30,22,0.08)" stroke="rgba(10,30,22,0.16)" stroke-width="1.5"/>` +
          `<path d="M ${p(0.24, 0.92)} L ${p(0.76, 0.92)}" stroke="rgba(10,30,22,0.14)" stroke-width="${n(Math.max(2, w * 0.012))}"/>` +
          `<path d="M ${p(0.26, 0.3)} Q ${p(0.24, 0.6)} ${p(0.26, 0.95)} M ${p(0.74, 0.3)} Q ${p(0.76, 0.6)} ${p(0.74, 0.95)}" fill="none" stroke="rgba(10,30,22,0.08)" stroke-width="${n(Math.max(2, w * 0.014))}"/>`,
      };
    }
    case "apron": {
      const p = (x: number, y: number) => `${n(x * w)} ${n(y * h)}`;
      return {
        behind:
          `<ellipse cx="${n(w * 0.5)}" cy="${n(h * 0.985)}" rx="${n(w * 0.38)}" ry="${n(h * 0.022)}" fill="rgba(10,30,22,0.14)"/>` +
          `<path d="M ${p(0.38, 0.16)} Q ${p(0.5, 0.0)} ${p(0.62, 0.16)}" fill="none" stroke="${color}" stroke-width="${n(w * 0.035)}"/>` +
          `<path d="M ${p(0.1, 0.34)} Q ${p(0.02, 0.44)} ${p(0.08, 0.52)} M ${p(0.9, 0.34)} Q ${p(0.98, 0.44)} ${p(0.92, 0.52)}" fill="none" stroke="${color}" stroke-width="${n(w * 0.03)}"/>` +
          `<path d="M ${p(0.34, 0.14)} L ${p(0.66, 0.14)} L ${p(0.72, 0.32)} L ${p(0.88, 0.4)} L ${p(0.84, 0.97)} L ${p(0.16, 0.97)} L ${p(0.12, 0.4)} L ${p(0.28, 0.32)} Z" fill="${color}" ${outline}/>`,
        front:
          `<path d="M ${p(0.14, 0.42)} L ${p(0.86, 0.42)}" stroke="rgba(10,30,22,0.16)" stroke-width="${n(Math.max(2, w * 0.014))}"/>` +
          `<rect x="${n(w * 0.36)}" y="${n(h * 0.76)}" width="${n(w * 0.28)}" height="${n(h * 0.15)}" rx="${n(w * 0.02)}" fill="rgba(10,30,22,0.08)" stroke="rgba(10,30,22,0.16)" stroke-width="1.5"/>` +
          `<path d="M ${p(0.5, 0.76)} L ${p(0.5, 0.91)}" stroke="rgba(10,30,22,0.14)" stroke-width="1.5"/>` +
          `<rect x="${n(w * 0.2)}" y="${n(h * 0.46)}" width="${n(w * 0.035)}" height="${n(h * 0.46)}" rx="${n(w * 0.017)}" fill="rgba(255,255,255,0.35)"/>` +
          `<path d="M ${p(0.18, 0.93)} L ${p(0.82, 0.93)}" stroke="rgba(10,30,22,0.12)" stroke-width="1.5" stroke-dasharray="6 5"/>`,
      };
    }
    case "box": {
      const p = (x: number, y: number) => `${n(x * w)} ${n(y * h)}`;
      return {
        behind:
          `<ellipse cx="${n(w * 0.52)}" cy="${n(h * 0.965)}" rx="${n(w * 0.44)}" ry="${n(h * 0.035)}" fill="rgba(10,30,22,0.16)"/>` +
          `<polygon points="${p(0.08, 0.28)} ${p(0.26, 0.1)} ${p(0.92, 0.1)} ${p(0.74, 0.28)}" fill="${color}" ${outline}/>` +
          `<polygon points="${p(0.74, 0.28)} ${p(0.92, 0.1)} ${p(0.92, 0.76)} ${p(0.74, 0.94)}" fill="${color}" ${outline}/>` +
          `<polygon points="${p(0.74, 0.28)} ${p(0.92, 0.1)} ${p(0.92, 0.76)} ${p(0.74, 0.94)}" fill="rgba(10,30,22,0.2)"/>` +
          `<rect x="${n(w * 0.08)}" y="${n(h * 0.28)}" width="${n(w * 0.66)}" height="${n(h * 0.66)}" fill="${color}" ${outline}/>`,
        front:
          `<polygon points="${p(0.44, 0.1)} ${p(0.56, 0.1)} ${p(0.47, 0.28)} ${p(0.35, 0.28)}" fill="rgba(245,158,11,0.55)"/>` +
          `<path d="M ${p(0.41, 0.28)} L ${p(0.41, 0.94)}" stroke="rgba(10,30,22,0.14)" stroke-width="1.5"/>` +
          `<path d="M ${p(0.08, 0.28)} L ${p(0.74, 0.28)} M ${p(0.74, 0.28)} L ${p(0.92, 0.1)}" stroke="rgba(10,30,22,0.2)" stroke-width="2"/>` +
          `<rect x="${n(w * 0.12)}" y="${n(h * 0.32)}" width="${n(w * 0.03)}" height="${n(h * 0.56)}" rx="${n(w * 0.015)}" fill="rgba(255,255,255,0.35)"/>`,
      };
    }
    case "bag": {
      const p = (x: number, y: number) => `${n(x * w)} ${n(y * h)}`;
      return {
        behind:
          `<ellipse cx="${n(w * 0.5)}" cy="${n(h * 0.975)}" rx="${n(w * 0.38)}" ry="${n(h * 0.025)}" fill="rgba(10,30,22,0.15)"/>` +
          `<path d="M ${p(0.36, 0.2)} Q ${p(0.38, 0.02)} ${p(0.5, 0.02)} Q ${p(0.62, 0.02)} ${p(0.64, 0.2)}" fill="none" stroke="#17352b" stroke-width="${n(w * 0.028)}"/>` +
          `<polygon points="${p(0.16, 0.18)} ${p(0.84, 0.18)} ${p(0.88, 0.96)} ${p(0.12, 0.96)}" fill="${color}" ${outline}/>` +
          `<polygon points="${p(0.72, 0.18)} ${p(0.84, 0.18)} ${p(0.88, 0.96)} ${p(0.76, 0.96)}" fill="rgba(10,30,22,0.13)"/>`,
        front:
          `<polygon points="${p(0.16, 0.18)} ${p(0.84, 0.18)} ${p(0.85, 0.3)} ${p(0.15, 0.3)}" fill="rgba(10,30,22,0.1)"/>` +
          `<path d="M ${p(0.15, 0.3)} L ${p(0.85, 0.3)}" stroke="rgba(10,30,22,0.18)" stroke-width="2"/>` +
          `<circle cx="${n(w * 0.36)}" cy="${n(h * 0.24)}" r="${n(Math.max(3, w * 0.018))}" fill="#f59e0b"/>` +
          `<circle cx="${n(w * 0.64)}" cy="${n(h * 0.24)}" r="${n(Math.max(3, w * 0.018))}" fill="#f59e0b"/>` +
          `<path d="M ${p(0.24, 0.34)} Q ${p(0.22, 0.65)} ${p(0.24, 0.92)}" fill="none" stroke="rgba(255,255,255,0.45)" stroke-width="${n(Math.max(2, w * 0.02))}"/>` +
          `<path d="M ${p(0.14, 0.9)} L ${p(0.86, 0.9)}" stroke="rgba(10,30,22,0.12)" stroke-width="1.5"/>`,
      };
    }
    case "photo":
      // Aucun cadre dessiné : la vraie photo de l'utilisateur fait le support.
      return { behind: "", front: "" };
  }
}

/** Angles de vue proposés, inclus sans mur payant. */
export const MOCKUP_VIEWS: MockupView[] = ["flat", "left", "right", "top"];

/**
 * Perspective de la maquette : transformation affine centrée qui tourne le
 * support (compression et cisaillement bornés pour rester dans la boîte de
 * l'élément, quel que soit son rapport) plus ombre au sol décalée à
 * l'opposé. Même géométrie côté serveur pour les exports.
 */
export function mockupView(view: MockupView | undefined, w: number, h: number): { transform: string | null; under: string } {
  if (!view || view === "flat") return { transform: null, under: "" };
  const skewY = Math.min(0.08, (0.07 * h) / w);
  const skewX = Math.min(0.08, (0.07 * w) / h);
  const matrix =
    view === "left"
      ? `matrix(0.84 ${n(skewY)} 0 0.94 0 0)`
      : view === "right"
        ? `matrix(0.84 ${n(-skewY)} 0 0.94 0 0)`
        : `matrix(0.94 0 ${n(skewX)} 0.84 0 0)`;
  const shadowX = view === "left" ? w * 0.54 : view === "right" ? w * 0.46 : w * 0.5;
  const under = `<ellipse cx="${n(shadowX)}" cy="${n(h * 0.985)}" rx="${n(w * 0.4)}" ry="${n(Math.max(3, h * 0.028))}" fill="rgba(10,30,22,0.18)"/>`;
  return { transform: `translate(${n(w / 2)} ${n(h / 2)}) ${matrix} translate(${n(-w / 2)} ${n(-h / 2)})`, under };
}

/** Coins de départ de la surface d'impression sur la photo, au centre. */
export const PHOTO_MOCKUP_DEFAULT_CORNERS: [[number, number], [number, number], [number, number], [number, number]] = [
  [0.28, 0.28],
  [0.72, 0.28],
  [0.72, 0.72],
  [0.28, 0.72],
];

export interface PhotoWarpCell {
  /** Polygone de découpe de la cellule, en px d'élément. */
  points: string;
  /** Transformation affine de la cellule source vers la photo. */
  matrix: string;
}

/**
 * Déformation de l'image dans le quadrilatère des quatre coins : grille
 * bilinéaire 6 par 6, chaque cellule affine et découpée à son polygone, ce
 * qui suit la perspective d'une enseigne, d'un t-shirt ou d'une vitrine
 * photographiés de biais. La source vit dans un rectangle de 1000 px de
 * large dont le rapport suit celui du quadrilatère, pour que cover et
 * contain gardent leur sens. Même géométrie côté serveur.
 */
export function photoMockupWarp(
  corners: [[number, number], [number, number], [number, number], [number, number]],
  w: number,
  h: number,
): { sourceWidth: number; sourceHeight: number; cells: PhotoWarpCell[] } {
  const px = corners.map(([x, y]) => [x * w, y * h] as [number, number]);
  const dist = (a: [number, number], b: [number, number]) => Math.hypot(b[0] - a[0], b[1] - a[1]);
  const quadWidth = Math.max(1, (dist(px[0]!, px[1]!) + dist(px[3]!, px[2]!)) / 2);
  const quadHeight = Math.max(1, (dist(px[0]!, px[3]!) + dist(px[1]!, px[2]!)) / 2);
  const sourceWidth = 1000;
  const sourceHeight = Math.round(Math.min(4000, Math.max(100, (1000 * quadHeight) / quadWidth)));
  const at = (u: number, v: number): [number, number] => {
    const top: [number, number] = [px[0]![0] + (px[1]![0] - px[0]![0]) * u, px[0]![1] + (px[1]![1] - px[0]![1]) * u];
    const bottom: [number, number] = [px[3]![0] + (px[2]![0] - px[3]![0]) * u, px[3]![1] + (px[2]![1] - px[3]![1]) * u];
    return [top[0] + (bottom[0] - top[0]) * v, top[1] + (bottom[1] - top[1]) * v];
  };
  const steps = 6;
  const cells: PhotoWarpCell[] = [];
  for (let row = 0; row < steps; row++) {
    for (let col = 0; col < steps; col++) {
      const u0 = col / steps;
      const u1 = (col + 1) / steps;
      const v0 = row / steps;
      const v1 = (row + 1) / steps;
      const a = at(u0, v0);
      const b = at(u1, v0);
      const c = at(u1, v1);
      const d = at(u0, v1);
      const sw = sourceWidth / steps;
      const sh = sourceHeight / steps;
      // Affine qui envoie les coins de la cellule source sur a, b et d.
      const m00 = (b[0] - a[0]) / sw;
      const m10 = (b[1] - a[1]) / sw;
      const m01 = (d[0] - a[0]) / sh;
      const m11 = (d[1] - a[1]) / sh;
      const m = [m00, m10, m01, m11, a[0] - m00 * col * sw - m01 * row * sh, a[1] - m10 * col * sw - m11 * row * sh];
      cells.push({
        points: [a, b, c, d].map(([x, y]) => `${n(x)},${n(y)}`).join(" "),
        matrix: `matrix(${m.map((value) => Math.round(value * 10000) / 10000).join(" ")})`,
      });
    }
  }
  return { sourceWidth, sourceHeight, cells };
}

/** Toutes les maquettes du document, avec leur page (0 = première). */
export function mockupsInDoc(doc: DesignDoc): { el: ImageElement; pageIndex: number }[] {
  return doc.pages.flatMap((page, pageIndex) =>
    page.elements
      .filter((el): el is ImageElement => el.type === "image" && !!el.mockup)
      .map((el) => ({ el, pageIndex })),
  );
}
