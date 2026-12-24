import type { IconNode } from "@/lib/render/icons";
import type { PhotoAdjust, PhotoCrop, PhotoGlow, PhotoOutline } from "@/lib/render/photo";

// Document du Studio de création : pages, éléments positionnés en px dans le repère de la page
// (origine en haut à gauche, rotation autour du centre). Même contrat que l'API (render/design.ts),
// qui valide le document et en produit le PDF d'impression et le SVG vectorisé.

export interface GradientStop {
  /** Position de 0 à 1. */
  offset: number;
  color: string;
}

export type Paint =
  | { type: "none" }
  | { type: "solid"; color: string }
  /** Angle en degrés : 0 = de gauche à droite, 90 = de haut en bas. */
  | { type: "linear"; angle: number; stops: GradientStop[] }
  | { type: "radial"; stops: GradientStop[] };

export interface Stroke {
  color: string;
  width: number;
  dash?: "solid" | "dashed" | "dotted";
}

export interface Shadow {
  x: number;
  y: number;
  blur: number;
  color: string;
  opacity: number;
}

/** Modes de fusion des calques (mix-blend-mode CSS, rendus aussi par l'API). */
export const BLEND_MODES = [
  "normal",
  "multiply",
  "screen",
  "overlay",
  "darken",
  "lighten",
  "color-dodge",
  "color-burn",
  "hard-light",
  "soft-light",
  "difference",
  "exclusion",
  "hue",
  "saturation",
  "color",
  "luminosity",
] as const;
export type BlendMode = (typeof BLEND_MODES)[number];

/** Rôle sémantique d'un élément : redimensionnement magique, application de la marque, contrôles. */
export type ElementRole = "background" | "title" | "subtitle" | "body" | "logo" | "cta" | "photo" | "decor" | "info";

/** Animation d'entrée d'un élément, jouée en présentation (CSS, reduced-motion respecté). */
export type ElementAnimationKind = "fade" | "rise" | "zoom" | "spin" | "pulse" | "float";
export const ELEMENT_ANIMATION_KINDS: ElementAnimationKind[] = ["fade", "rise", "zoom", "spin", "pulse", "float"];
export interface ElementAnimation {
  kind: ElementAnimationKind;
  durationMs?: number;
}

interface ElementBase {
  id: string;
  name?: string;
  role?: ElementRole;
  x: number;
  y: number;
  width: number;
  height: number;
  /** Degrés, sens horaire, autour du centre. */
  rotation: number;
  opacity: number;
  flipX?: boolean;
  flipY?: boolean;
  locked?: boolean;
  hidden?: boolean;
  /** Groupe d'éléments liés (sélection/déplacement ensemble). */
  groupId?: string;
  animation?: ElementAnimation;
  /** Lien de l'élément (http, https ou wa.me), validé à la saisie. */
  link?: string;
  shadow?: Shadow | null;
  blend?: BlendMode;
}

/** Effet de texte façon Canva, inclus : écho, néon ou levé, rendu canevas et serveur. */
export type TextEffectKind = "echo" | "neon" | "lift";
export interface TextEffect {
  kind: TextEffectKind;
  color: string;
  /** Décalage des copies, en px de document. */
  offset: number;
  /** Flou des copies (néon surtout), en px. */
  blur: number;
  /** Intensité des copies, de 0 à 1. */
  opacity: number;
}

/** Marqueurs de liste façon Canva, préfixés à chaque ligne au rendu. */
export type ListMarker = "bullet" | "dash" | "check" | "star" | "heart" | "arrow" | "number";
export const LIST_MARKERS: ListMarker[] = ["bullet", "dash", "check", "star", "heart", "arrow", "number"];
export function listMarkerGlyph(marker: ListMarker, index: number) {
  return { bullet: "•", dash: "–", check: "✓", star: "★", heart: "♥", arrow: "→", number: `${index + 1}.` }[marker];
}

export interface TextElement extends ElementBase {
  type: "text";
  text: string;
  fontId: string;
  fontWeight: number;
  fontSize: number;
  /** En em. */
  letterSpacing: number;
  /** Multiple du corps. */
  lineHeight: number;
  align: "left" | "center" | "right";
  uppercase: boolean;
  fill: Paint;
  stroke?: Stroke | null;
  /** Courbure de -100 à 100 (texte en arc, une seule ligne) ; 0 = droit. */
  curve?: number;
  /** Surlignage derrière le texte. */
  highlight?: { color: string; padding: number; radius: number } | null;
  /** Effet écho / néon / levé (null ou absent = aucun). */
  effect?: TextEffect | null;
  /** Marqueur de liste appliqué à chaque ligne au rendu. */
  listMarker?: ListMarker | null;
  /** Ancrage vertical du texte dans sa boîte. */
  verticalAlign?: "top" | "middle" | "bottom";
  /** Lignes calculées par l'éditeur : le serveur les reprend telles quelles. */
  lines?: string[];
}

export type ShapeKind = "rect" | "ellipse" | "triangle" | "polygon" | "star" | "line" | "arrow" | "blob" | "arch";

export interface ShapeElement extends ElementBase {
  type: "shape";
  shape: ShapeKind;
  fill: Paint;
  stroke?: Stroke | null;
  /** Rayon des coins (rect). */
  radius?: number;
  /** Côtés (polygon) ou branches (star). */
  sides?: number;
  /** Rayon intérieur relatif d'une étoile (0,2 à 0,9). */
  innerRatio?: number;
  /** Graine d'une forme organique (blob). */
  seed?: number;
}

export interface IconElement extends ElementBase {
  type: "icon";
  iconId: string;
  /** Tracés de l'icône (lucide, 24 × 24) : le document se suffit à lui-même. */
  node: IconNode;
  color: string;
  strokeWidth: number;
}

export interface ImageFilters {
  brightness: number;
  contrast: number;
  saturation: number;
  blur: number;
}

export interface ImageElement extends ElementBase {
  type: "image";
  /** Texte alternatif (accessibilité), 300 caractères maximum. */
  alt?: string;
  /** data URL PNG ou JPEG (réduite à l'import). */
  src: string;
  naturalWidth: number;
  naturalHeight: number;
  fit: "cover" | "contain";
  /** Point de cadrage en recouvrement, de 0 à 1. */
  focusX?: number;
  focusY?: number;
  mask: "none" | "circle" | "rounded" | "arch" | "blob";
  radius?: number;
  /** Anciens filtres simples (documents existants) ; remplacés par `adjust` à la première retouche. */
  filters?: ImageFilters;
  /** Réglages de retouche non destructifs (src/lib/render/photo.ts). */
  adjust?: PhotoAdjust;
  /** Recadrage dans l'image d'origine, en proportions. */
  crop?: PhotoCrop | null;
  /** Redressement, en degrés (-45 à 45). */
  straighten?: number;
  /** Masque de détourage : PNG en niveaux de gris (blanc = visible) aligné sur l'image entière. */
  cutout?: string | null;
  /** Contour « autocollant » autour de la forme visible. */
  outline?: PhotoOutline | null;
  glow?: PhotoGlow | null;
}

/** SVG prêt à l'emploi : logo du projet, cachet, illustration (balisage nettoyé). */
export interface SvgElement extends ElementBase {
  type: "svg";
  svg: string;
  source: "logo" | "stamp" | "graphic" | "drawing";
}

export type DesignElement = TextElement | ShapeElement | IconElement | ImageElement | SvgElement;
export type ElementType = DesignElement["type"];

export interface DesignPage {
  id: string;
  name?: string;
  /** Notes du présentateur pour cette page (jamais rendues dans l'export). */
  notes?: string;
  /** Page masquée : exclue de la présentation et de l'export navigateur par défaut. */
  hidden?: boolean;
  /** Page verrouillée : ses éléments ne sont pas modifiables tant qu'elle l'est. */
  locked?: boolean;
  background: Paint;
  elements: DesignElement[];
}

export interface PrintSpec {
  widthMm: number;
  heightMm: number;
  bleedMm: number;
}

export interface DesignDoc {
  version: 1;
  /** Étiquette d'historique (panneau Historique), posée par le store. */
  label?: string;
  /** Horodatage d'historique en ms, posé par le store. */
  at?: number;
  width: number;
  height: number;
  /** Format imprimé : dimensions réelles et fond perdu (PDF d'impression). */
  print?: PrintSpec | null;
  pages: DesignPage[];
}

export interface StudioDesign {
  id: string;
  projectId: string;
  name: string;
  format: string;
  width: number;
  height: number;
  doc: DesignDoc;
  thumbnail: string | null;
  isFavorite?: boolean;
  deletedAt?: string | null;
  createdAt: string;
  updatedAt: string;
}

/** Liste : sans le document. */
export type StudioDesignSummary = Omit<StudioDesign, "doc">;

/**
 * Lien d'élément accepté : http, https ou « wa.me/… » collé sans schéma
 * (normalisé en https), 2048 caractères au plus, jamais d'identifiants
 * dans l'URL — exactement la règle du serveur, sinon la sauvegarde du
 * document entier échoue alors que l'inspecteur avait accepté le lien.
 * Retourne la forme canonique (schéma et hôte en minuscules).
 */
export function validElementLink(value: string): string | null {
  const trimmed = value.trim();
  if (!trimmed || trimmed.length > 2048) return null;
  const candidate = /^wa\.me\//i.test(trimmed) ? `https://${trimmed}` : trimmed;
  try {
    const url = new URL(candidate);
    if (url.protocol !== "https:" && url.protocol !== "http:") return null;
    if (!url.hostname || url.username || url.password) return null;
    return url.href;
  } catch {
    return null;
  }
}
