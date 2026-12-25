// Bibliothèque interne de polices (toutes sous licence OFL ; familles historiques par
// next/font/local, lot 2026-12-24 par les paquets npm @fontsource, aucun binaire nouveau).
// Le rendu utilise la variable CSS de chaque police ; l'export la résout en nom réel.

export type FontCategory = "sans" | "serif" | "display" | "condensed" | "script" | "mono";

export interface LibraryFontDef {
  id: string;
  name: string;
  cssVar: string;
  category: FontCategory;
  license: "OFL";
  weights: number[];
  /** Largeur moyenne d'un caractère, en em, pour estimer la taille du texte. */
  widthFactor: number;
  /** Hauteurs au-dessus et au-dessous de la ligne de base, en em (mêmes valeurs que l'API). */
  ascent: number;
  descent: number;
}

export const FONTS: LibraryFontDef[] = [
  { id: "montserrat", name: "Montserrat", cssVar: "--font-montserrat", category: "sans", license: "OFL", weights: [400, 600, 700, 800], widthFactor: 0.66, ascent: 0.968, descent: 0.251 },
  { id: "poppins", name: "Poppins", cssVar: "--font-poppins", category: "sans", license: "OFL", weights: [400, 600, 700, 800], widthFactor: 0.64, ascent: 1.05, descent: 0.35 },
  { id: "space-grotesk", name: "Space Grotesk", cssVar: "--font-space-grotesk", category: "sans", license: "OFL", weights: [400, 600, 700], widthFactor: 0.6, ascent: 0.984, descent: 0.292 },
  { id: "nunito", name: "Nunito", cssVar: "--font-nunito", category: "sans", license: "OFL", weights: [400, 700, 800], widthFactor: 0.58, ascent: 1.011, descent: 0.353 },
  { id: "raleway", name: "Raleway", cssVar: "--font-raleway", category: "sans", license: "OFL", weights: [400, 600, 700, 800], widthFactor: 0.62, ascent: 0.94, descent: 0.234 },
  { id: "oswald", name: "Oswald", cssVar: "--font-oswald", category: "display", license: "OFL", weights: [400, 600, 700], widthFactor: 0.46, ascent: 1.193, descent: 0.289 },
  { id: "bebas-neue", name: "Bebas Neue", cssVar: "--font-bebas-neue", category: "display", license: "OFL", weights: [400], widthFactor: 0.42, ascent: 0.9, descent: 0.3 },
  { id: "playfair", name: "Playfair Display", cssVar: "--font-playfair", category: "serif", license: "OFL", weights: [400, 600, 700, 800], widthFactor: 0.6, ascent: 1.082, descent: 0.251 },
  { id: "lora", name: "Lora", cssVar: "--font-lora", category: "serif", license: "OFL", weights: [400, 600, 700], widthFactor: 0.58, ascent: 1.006, descent: 0.274 },
  { id: "merriweather", name: "Merriweather", cssVar: "--font-merriweather", category: "serif", license: "OFL", weights: [400, 700, 900], widthFactor: 0.66, ascent: 0.984, descent: 0.273 },
  { id: "great-vibes", name: "Great Vibes", cssVar: "--font-great-vibes", category: "script", license: "OFL", weights: [400], widthFactor: 0.46, ascent: 0.851, descent: 0.401 },
  { id: "dancing-script", name: "Dancing Script", cssVar: "--font-dancing-script", category: "script", license: "OFL", weights: [400, 700], widthFactor: 0.48, ascent: 0.92, descent: 0.28 },
  { id: "allura", name: "Allura", cssVar: "--font-allura", category: "script", license: "OFL", weights: [400], widthFactor: 0.42, ascent: 0.8, descent: 0.45 },
  { id: "satisfy", name: "Satisfy", cssVar: "--font-satisfy", category: "script", license: "OFL", weights: [400], widthFactor: 0.5, ascent: 0.935, descent: 0.489 },
  { id: "sacramento", name: "Sacramento", cssVar: "--font-sacramento", category: "script", license: "OFL", weights: [400], widthFactor: 0.4, ascent: 0.93, descent: 0.529 },
  // Studio de création : bibliothèque élargie
  { id: "inter", name: "Inter", cssVar: "--font-inter", category: "sans", license: "OFL", weights: [400, 600, 700, 800], widthFactor: 0.6, ascent: 0.969, descent: 0.241 },
  { id: "dm-sans", name: "DM Sans", cssVar: "--font-dm-sans", category: "sans", license: "OFL", weights: [400, 700], widthFactor: 0.61, ascent: 0.992, descent: 0.31 },
  { id: "work-sans", name: "Work Sans", cssVar: "--font-work-sans", category: "sans", license: "OFL", weights: [400, 600, 700, 800], widthFactor: 0.61, ascent: 0.93, descent: 0.243 },
  { id: "rubik", name: "Rubik", cssVar: "--font-rubik", category: "sans", license: "OFL", weights: [400, 600, 700, 800], widthFactor: 0.61, ascent: 0.935, descent: 0.25 },
  { id: "manrope", name: "Manrope", cssVar: "--font-manrope", category: "sans", license: "OFL", weights: [400, 600, 700, 800], widthFactor: 0.6, ascent: 1.066, descent: 0.3 },
  { id: "outfit", name: "Outfit", cssVar: "--font-outfit", category: "sans", license: "OFL", weights: [400, 600, 700, 800], widthFactor: 0.56, ascent: 1, descent: 0.26 },
  { id: "plus-jakarta-sans", name: "Plus Jakarta Sans", cssVar: "--font-plus-jakarta-sans", category: "sans", license: "OFL", weights: [400, 600, 700, 800], widthFactor: 0.6, ascent: 1.038, descent: 0.222 },
  { id: "archivo", name: "Archivo", cssVar: "--font-archivo", category: "sans", license: "OFL", weights: [400, 600, 700, 800], widthFactor: 0.59, ascent: 0.878, descent: 0.21 },
  { id: "josefin-sans", name: "Josefin Sans", cssVar: "--font-josefin-sans", category: "sans", license: "OFL", weights: [400, 600, 700], widthFactor: 0.6, ascent: 0.75, descent: 0.25 },
  { id: "quicksand", name: "Quicksand", cssVar: "--font-quicksand", category: "sans", license: "OFL", weights: [400, 600, 700], widthFactor: 0.6, ascent: 1, descent: 0.25 },
  { id: "comfortaa", name: "Comfortaa", cssVar: "--font-comfortaa", category: "sans", license: "OFL", weights: [400, 700], widthFactor: 0.65, ascent: 0.881, descent: 0.234 },
  { id: "ubuntu", name: "Ubuntu", cssVar: "--font-ubuntu", category: "sans", license: "OFL", weights: [400, 700], widthFactor: 0.59, ascent: 0.932, descent: 0.189 },
  { id: "barlow-condensed", name: "Barlow Condensed", cssVar: "--font-barlow-condensed", category: "condensed", license: "OFL", weights: [400, 600, 700], widthFactor: 0.44, ascent: 1, descent: 0.2 },
  { id: "anton", name: "Anton", cssVar: "--font-anton", category: "display", license: "OFL", weights: [400], widthFactor: 0.49, ascent: 1.176, descent: 0.329 },
  { id: "archivo-black", name: "Archivo Black", cssVar: "--font-archivo-black", category: "display", license: "OFL", weights: [400], widthFactor: 0.68, ascent: 0.878, descent: 0.21 },
  { id: "righteous", name: "Righteous", cssVar: "--font-righteous", category: "display", license: "OFL", weights: [400], widthFactor: 0.58, ascent: 0.985, descent: 0.257 },
  { id: "abril-fatface", name: "Abril Fatface", cssVar: "--font-abril-fatface", category: "display", license: "OFL", weights: [400], widthFactor: 0.58, ascent: 1.058, descent: 0.291 },
  { id: "syne", name: "Syne", cssVar: "--font-syne", category: "display", license: "OFL", weights: [400, 600, 700, 800], widthFactor: 0.68, ascent: 0.925, descent: 0.275 },
  { id: "unbounded", name: "Unbounded", cssVar: "--font-unbounded", category: "display", license: "OFL", weights: [400, 600, 700, 800], widthFactor: 0.78, ascent: 0.995, descent: 0.245 },
  { id: "bricolage-grotesque", name: "Bricolage Grotesque", cssVar: "--font-bricolage-grotesque", category: "display", license: "OFL", weights: [400, 600, 700, 800], widthFactor: 0.6, ascent: 0.93, descent: 0.27 },
  { id: "teko", name: "Teko", cssVar: "--font-teko", category: "condensed", license: "OFL", weights: [400, 600, 700], widthFactor: 0.48, ascent: 0.958, descent: 0.475 },
  { id: "alfa-slab-one", name: "Alfa Slab One", cssVar: "--font-alfa-slab-one", category: "display", license: "OFL", weights: [400], widthFactor: 0.66, ascent: 1.036, descent: 0.333 },
  { id: "lobster", name: "Lobster", cssVar: "--font-lobster", category: "display", license: "OFL", weights: [400], widthFactor: 0.48, ascent: 1, descent: 0.25 },
  { id: "dm-serif-display", name: "DM Serif Display", cssVar: "--font-dm-serif-display", category: "serif", license: "OFL", weights: [400], widthFactor: 0.55, ascent: 1.036, descent: 0.335 },
  { id: "fraunces", name: "Fraunces", cssVar: "--font-fraunces", category: "serif", license: "OFL", weights: [400, 600, 700, 800], widthFactor: 0.62, ascent: 0.978, descent: 0.255 },
  { id: "cormorant-garamond", name: "Cormorant Garamond", cssVar: "--font-cormorant-garamond", category: "serif", license: "OFL", weights: [400, 600, 700], widthFactor: 0.5, ascent: 0.924, descent: 0.287 },
  { id: "libre-baskerville", name: "Libre Baskerville", cssVar: "--font-libre-baskerville", category: "serif", license: "OFL", weights: [400, 700], widthFactor: 0.66, ascent: 0.97, descent: 0.27 },
  { id: "roboto-slab", name: "Roboto Slab", cssVar: "--font-roboto-slab", category: "serif", license: "OFL", weights: [400, 600, 700, 800], widthFactor: 0.59, ascent: 1.048, descent: 0.271 },
  { id: "pacifico", name: "Pacifico", cssVar: "--font-pacifico", category: "script", license: "OFL", weights: [400], widthFactor: 0.54, ascent: 1.303, descent: 0.453 },
  { id: "caveat", name: "Caveat", cssVar: "--font-caveat", category: "script", license: "OFL", weights: [400, 700], widthFactor: 0.42, ascent: 0.96, descent: 0.3 },
  { id: "permanent-marker", name: "Permanent Marker", cssVar: "--font-permanent-marker", category: "script", license: "OFL", weights: [400], widthFactor: 0.62, ascent: 1.109, descent: 0.317 },
  { id: "kaushan-script", name: "Kaushan Script", cssVar: "--font-kaushan-script", category: "script", license: "OFL", weights: [400], widthFactor: 0.49, ascent: 1.084, descent: 0.367 },
  // Lot polices 2026-12-24 : 36 familles libres de plus
  { id: "figtree", name: "Figtree", cssVar: "--font-figtree", category: "sans", license: "OFL", weights: [400, 600, 700, 800], widthFactor: 0.58, ascent: 0.95, descent: 0.25 },
  { id: "public-sans", name: "Public Sans", cssVar: "--font-public-sans", category: "sans", license: "OFL", weights: [400, 600, 700, 800], widthFactor: 0.58, ascent: 0.95, descent: 0.225 },
  { id: "karla", name: "Karla", cssVar: "--font-karla", category: "sans", license: "OFL", weights: [400, 600, 700, 800], widthFactor: 0.57, ascent: 0.917, descent: 0.252 },
  { id: "mulish", name: "Mulish", cssVar: "--font-mulish", category: "sans", license: "OFL", weights: [400, 600, 700, 800], widthFactor: 0.57, ascent: 1.005, descent: 0.25 },
  { id: "lexend", name: "Lexend", cssVar: "--font-lexend", category: "sans", license: "OFL", weights: [400, 600, 700, 800], widthFactor: 0.62, ascent: 1, descent: 0.25 },
  { id: "sora", name: "Sora", cssVar: "--font-sora", category: "sans", license: "OFL", weights: [400, 600, 700, 800], widthFactor: 0.62, ascent: 0.97, descent: 0.29 },
  { id: "urbanist", name: "Urbanist", cssVar: "--font-urbanist", category: "sans", license: "OFL", weights: [400, 600, 700, 800], widthFactor: 0.57, ascent: 0.95, descent: 0.25 },
  { id: "lato", name: "Lato", cssVar: "--font-lato", category: "sans", license: "OFL", weights: [400, 700, 900], widthFactor: 0.57, ascent: 0.987, descent: 0.213 },
  { id: "open-sans", name: "Open Sans", cssVar: "--font-open-sans", category: "sans", license: "OFL", weights: [400, 600, 700, 800], widthFactor: 0.59, ascent: 1.069, descent: 0.293 },
  { id: "source-sans-3", name: "Source Sans 3", cssVar: "--font-source-sans-3", category: "sans", license: "OFL", weights: [400, 600, 700, 800], widthFactor: 0.55, ascent: 1.024, descent: 0.4 },
  { id: "eb-garamond", name: "EB Garamond", cssVar: "--font-eb-garamond", category: "serif", license: "OFL", weights: [400, 600, 700, 800], widthFactor: 0.52, ascent: 1.007, descent: 0.298 },
  { id: "crimson-pro", name: "Crimson Pro", cssVar: "--font-crimson-pro", category: "serif", license: "OFL", weights: [400, 600, 700, 800], widthFactor: 0.53, ascent: 0.896, descent: 0.215 },
  { id: "spectral", name: "Spectral", cssVar: "--font-spectral", category: "serif", license: "OFL", weights: [400, 600, 700, 800], widthFactor: 0.56, ascent: 1.059, descent: 0.463 },
  { id: "zilla-slab", name: "Zilla Slab", cssVar: "--font-zilla-slab", category: "serif", license: "OFL", weights: [400, 600, 700], widthFactor: 0.57, ascent: 0.944, descent: 0.256 },
  { id: "bitter", name: "Bitter", cssVar: "--font-bitter", category: "serif", license: "OFL", weights: [400, 600, 700, 800], widthFactor: 0.59, ascent: 0.935, descent: 0.265 },
  { id: "arvo", name: "Arvo", cssVar: "--font-arvo", category: "serif", license: "OFL", weights: [400, 700], widthFactor: 0.62, ascent: 0.961, descent: 0.247 },
  { id: "fredoka", name: "Fredoka", cssVar: "--font-fredoka", category: "display", license: "OFL", weights: [400, 600, 700], widthFactor: 0.6, ascent: 0.974, descent: 0.236 },
  { id: "baloo-2", name: "Baloo 2", cssVar: "--font-baloo-2", category: "display", license: "OFL", weights: [400, 600, 700, 800], widthFactor: 0.58, ascent: 1.078, descent: 0.524 },
  { id: "bungee", name: "Bungee", cssVar: "--font-bungee", category: "display", license: "OFL", weights: [400], widthFactor: 0.68, ascent: 1.02, descent: 0.3 },
  { id: "titan-one", name: "Titan One", cssVar: "--font-titan-one", category: "display", license: "OFL", weights: [400], widthFactor: 0.62, ascent: 0.97, descent: 0.175 },
  { id: "luckiest-guy", name: "Luckiest Guy", cssVar: "--font-luckiest-guy", category: "display", license: "OFL", weights: [400], widthFactor: 0.6, ascent: 0.703, descent: 0.297 },
  { id: "russo-one", name: "Russo One", cssVar: "--font-russo-one", category: "display", license: "OFL", weights: [400], widthFactor: 0.64, ascent: 0.926, descent: 0.279 },
  { id: "fjalla-one", name: "Fjalla One", cssVar: "--font-fjalla-one", category: "display", license: "OFL", weights: [400], widthFactor: 0.5, ascent: 1.009, descent: 0.248 },
  { id: "changa", name: "Changa", cssVar: "--font-changa", category: "display", license: "OFL", weights: [400, 600, 700, 800], widthFactor: 0.55, ascent: 1.227, descent: 0.613 },
  { id: "saira-condensed", name: "Saira Condensed", cssVar: "--font-saira-condensed", category: "condensed", license: "OFL", weights: [400, 600, 700, 800], widthFactor: 0.44, ascent: 1.135, descent: 0.439 },
  { id: "roboto-condensed", name: "Roboto Condensed", cssVar: "--font-roboto-condensed", category: "condensed", license: "OFL", weights: [400, 600, 700, 800], widthFactor: 0.5, ascent: 0.928, descent: 0.244 },
  { id: "archivo-narrow", name: "Archivo Narrow", cssVar: "--font-archivo-narrow", category: "condensed", license: "OFL", weights: [400, 600, 700], widthFactor: 0.5, ascent: 1.035, descent: 0.312 },
  { id: "asap-condensed", name: "Asap Condensed", cssVar: "--font-asap-condensed", category: "condensed", license: "OFL", weights: [400, 600, 700], widthFactor: 0.48, ascent: 0.934, descent: 0.212 },
  { id: "parisienne", name: "Parisienne", cssVar: "--font-parisienne", category: "script", license: "OFL", weights: [400], widthFactor: 0.48, ascent: 0.916, descent: 0.447 },
  { id: "alex-brush", name: "Alex Brush", cssVar: "--font-alex-brush", category: "script", license: "OFL", weights: [400], widthFactor: 0.46, ascent: 0.825, descent: 0.425 },
  { id: "yellowtail", name: "Yellowtail", cssVar: "--font-yellowtail", category: "script", license: "OFL", weights: [400], widthFactor: 0.5, ascent: 0.972, descent: 0.301 },
  { id: "kalam", name: "Kalam", cssVar: "--font-kalam", category: "script", license: "OFL", weights: [400, 700], widthFactor: 0.55, ascent: 1.063, descent: 0.531 },
  { id: "shadows-into-light", name: "Shadows Into Light", cssVar: "--font-shadows-into-light", category: "script", license: "OFL", weights: [400], widthFactor: 0.42, ascent: 1.175, descent: 0.432 },
  { id: "amatic-sc", name: "Amatic SC", cssVar: "--font-amatic-sc", category: "script", license: "OFL", weights: [400, 700], widthFactor: 0.4, ascent: 1.016, descent: 0.245 },
  { id: "jetbrains-mono", name: "JetBrains Mono", cssVar: "--font-jetbrains-mono", category: "mono", license: "OFL", weights: [400, 600, 700, 800], widthFactor: 0.6, ascent: 1.02, descent: 0.3 },
  { id: "space-mono", name: "Space Mono", cssVar: "--font-space-mono", category: "mono", license: "OFL", weights: [400, 700], widthFactor: 0.6, ascent: 1.12, descent: 0.361 },
  { id: "ibm-plex-mono", name: "IBM Plex Mono", cssVar: "--font-ibm-plex-mono", category: "mono", license: "OFL", weights: [400, 600, 700], widthFactor: 0.6, ascent: 1.025, descent: 0.275 },
];

export const LOGO_FONTS = FONTS.filter((font) => font.category !== "script");
export const SCRIPT_FONTS = FONTS.filter((font) => font.category === "script");

export function getFont(id: string): LibraryFontDef {
  return FONTS.find((font) => font.id === id) ?? FONTS[0]!;
}

/** Valeur font-family utilisable dans un attribut style d'un SVG inséré dans la page. */
export function cssFontFamily(id: string) {
  if (id.startsWith("custom:")) {
    return `'MarkaPerso-${id.slice(7).replace(/[^\w-]/g, "")}', sans-serif`;
  }
  const font = getFont(id);
  const fallback = font.category === "serif" ? "serif" : font.category === "script" ? "cursive" : font.category === "mono" ? "monospace" : "sans-serif";
  return `var(${font.cssVar}), '${font.name}', ${fallback}`;
}

/** Plus proche graisse disponible. */
export function closestWeight(id: string, weight: number) {
  if (id.startsWith("custom:")) return 400;
  const { weights } = getFont(id);
  return weights.reduce((best, w) => (Math.abs(w - weight) < Math.abs(best - weight) ? w : best), weights[0]!);
}

export function estimateTextWidth(text: string, fontId: string, fontSize: number, letterSpacingEm = 0) {
  const font = getFont(fontId);
  return text.length * fontSize * (font.widthFactor + letterSpacingEm);
}
