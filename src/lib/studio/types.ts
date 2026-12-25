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

/** Forme d'une tuile de motif, en px de document dans la tuile. */
export interface PatternShape {
  kind: "rect" | "ellipse" | "polygon";
  x: number;
  y: number;
  width: number;
  height: number;
  /** Sommets relatifs à x/y (polygon seulement, 24 au plus). */
  points?: [number, number][];
  /** Contre-formes relatives à x/y (trou pair-impair importé, 8 au plus). */
  holes?: [number, number][][];
  /** Remplissage pair-impair du tracé (opérateur f* du PDF). */
  evenOdd?: boolean;
  /** Remplissage, absent ou null = aucun. */
  color?: string | null;
  opacity?: number;
  strokeColor?: string | null;
  strokeWidth?: number;
}

export type Paint =
  | { type: "none" }
  | { type: "solid"; color: string }
  /** Angle en degrés : 0 = de gauche à droite, 90 = de haut en bas. */
  | { type: "linear"; angle: number; stops: GradientStop[] }
  | { type: "radial"; stops: GradientStop[] }
  /** Motif tuilé façon Canva (import PDF éditable) : tuile répétée, bornée (256 formes et 4096 sommets au plus, même borne que le serveur), tuile de 0,1 à 1000 px par sens, rotation écran en degrés (-180 à 180, sens horaire), miroir vertical et inclinaison éventuels (skew, tangente bornée -20 à 20, axes presque parallèles d'un motif PDF importé compris). */
  | { type: "pattern"; tileWidth: number; tileHeight: number; shapes: PatternShape[]; rotation?: number; flip?: boolean; skew?: number };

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

/** Animation d'un élément : entrée en présentation, boucle pour les autocollants animés (CSS, reduced-motion respecté). */
export type ElementAnimationKind = "fade" | "rise" | "zoom" | "spin" | "pulse" | "float" | "wiggle" | "bounce";
export const ELEMENT_ANIMATION_KINDS: ElementAnimationKind[] = ["fade", "rise", "zoom", "spin", "pulse", "float", "wiggle", "bounce"];
/** Mouvements en boucle : visibles dans le canevas, la présentation et l'aperçu du panneau. */
export const LOOPING_ANIMATION_KINDS: ElementAnimationKind[] = ["spin", "pulse", "float", "wiggle", "bounce"];
export function isLoopingAnimation(kind: ElementAnimationKind) {
  return LOOPING_ANIMATION_KINDS.includes(kind);
}
export interface ElementAnimation {
  kind: ElementAnimationKind;
  durationMs?: number;
}

/** Découpe d'élément (import PDF éditable, opérateur W) : chemins en fraction de la boîte (coordonnées -2 à 3, le tracé peut dépasser l'élément), union des chemins, règle pair-impair si W*. Bornée des deux côtés : 4 découpes, 8 chemins, 240 sommets par chemin. */
export interface ElementClip {
  paths: [number, number][][];
  evenOdd?: boolean;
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
  /** Découpes successives (intersection), reprises de l'import PDF. */
  clips?: ElementClip[];
}

/** Effet de texte façon Canva, inclus : écho, néon, levé, splice, glitch ou 3D, rendu canevas et serveur. */
export type TextEffectKind = "echo" | "neon" | "lift" | "splice" | "glitch" | "depth";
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

export type ShapeKind = "rect" | "ellipse" | "triangle" | "polygon" | "star" | "line" | "arrow" | "connector" | "blob" | "arch" | "cube" | "sphere" | "cylinder" | "cone" | "pyramid" | "torus";

/** Tracé d'un connecteur attaché : droit, en coude orthogonal ou courbe. */
export type ConnectorRoute = "straight" | "elbow" | "curved";
export const CONNECTOR_ROUTES: ConnectorRoute[] = ["straight", "elbow", "curved"];

/**
 * Connecteur attaché façon tableau blanc Canva, inclus : relie deux éléments
 * de la même page et suit leurs déplacements au canevas comme aux exports.
 * Borné des deux côtés : identifiants de 64 caractères au plus.
 */
export interface ElementConnector {
  fromId: string;
  toId: string;
  route: ConnectorRoute;
  /** Pointe de flèche au départ (absent ou faux = aucune). */
  startArrow?: boolean;
  /** Pointe de flèche à l'arrivée (absent = oui, le sens de lecture). */
  endArrow?: boolean;
}

export interface ShapeElement extends ElementBase {
  type: "shape";
  shape: ShapeKind;
  fill: Paint;
  stroke?: Stroke | null;
  /** Rayon des coins (rect). */
  radius?: number;
  /** Côtés (polygon) ou branches (star). */
  sides?: number;
  /** Tracé libre (polygon importé) : sommets en fraction de la boîte, 0 à 1, 240 au plus. */
  points?: [number, number][];
  /** Tracé libre ouvert (trait sans fermeture), absent ou faux = fermé. */
  open?: boolean;
  /** Contre-formes du tracé composé (lettres creuses, anneaux importés du
   * PDF) : sommets en fraction de la boîte, 24 contre-formes au plus,
   * rendues en trou pair-impair sur le canevas et aux exports. */
  holes?: [number, number][][];
  /** Remplissage pair-impair (opérateur f* du PDF, tracé qui se recoupe). */
  evenOdd?: boolean;
  /** Rayon intérieur relatif d'une étoile (0,2 à 0,9). */
  innerRatio?: number;
  /** Graine d'une forme organique (blob). */
  seed?: number;
  /** Liaison du connecteur attaché (forme connector seulement). */
  connector?: ElementConnector;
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

/** Maquette façon Canva : l'image posée dans un cadre dessiné ou sur la vraie photo du produit de l'utilisateur, inclus sans mur payant. */
export type MockupKind = "phone" | "laptop" | "tshirt" | "mug" | "poster" | "card" | "cap" | "tote" | "sign" | "bottle" | "hoodie" | "apron" | "box" | "bag" | "photo";
/** Angle de vue de la maquette : de face, tournée à gauche ou à droite, en plongée. */
export type MockupView = "flat" | "left" | "right" | "top";
/**
 * Maquette sur photo réelle : la photo du produit de l'utilisateur (jamais
 * une photo tierce) et les quatre coins de la surface d'impression, en
 * fractions de l'élément, dans l'ordre haut gauche, haut droite, bas
 * droite, bas gauche. L'image est déformée dans ce quadrilatère au canevas
 * comme aux exports. Borné des deux côtés : coins de 0 à 1, opacité de
 * l'impression de 0,3 à 1, photo PNG ou JPEG intégrée.
 */
export interface MockupPhoto {
  src: string;
  corners: [[number, number], [number, number], [number, number], [number, number]];
  /** Force de l'impression sur la photo, de 0,3 à 1. */
  opacity: number;
}
export interface Mockup {
  kind: MockupKind;
  /** Couleur du cadre ou du support, au format #rrggbb. */
  color: string;
  /** Angle de vue en perspective, absent ou flat = de face. */
  view?: MockupView;
  /** Photo réelle du produit, présente seulement quand kind vaut photo. */
  photo?: MockupPhoto;
}

/**
 * Cadre étendu façon Magic Expand de Canva, inclus sans mur payant : la
 * photo reste entière au centre du nouveau format et le fond ajouté est
 * prolongé depuis la photo elle même, en flou doux ou en miroir, sans
 * aucune image générée. Douceur du fond de 0 à 1. Même contrat côté serveur.
 */
export interface PhotoExpand {
  mode: "blur" | "mirror";
  amount: number;
}

export interface ImageElement extends ElementBase {
  type: "image";
  /** Texte alternatif (accessibilité), 300 caractères maximum. */
  alt?: string;
  /** data URL PNG ou JPEG (réduite à l'import), ou GIF animé conservé tel quel (borné). */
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
  /** Maquette (téléphone, t-shirt…) : cadre dessiné autour de l'image, rendu canevas et serveur. */
  mockup?: Mockup | null;
  /** Cadre étendu : fond prolongé en flou ou en miroir, photo entière au centre. */
  expand?: PhotoExpand | null;
}

/** Clips vidéo du document, inclus sans mur payant (mêmes bornes que le serveur). */
export const MAX_VIDEO_CLIPS = 4;
export const MAX_VIDEO_BYTES = 6_000_000;

/** Fonds animés de la bibliothèque vidéo Marka, inclus (même liste que le serveur). */
export const LIBRARY_VIDEO_IDS = ["vagues", "confettis", "soleil", "rubans", "feuilles", "anneaux"] as const;
export type LibraryVideoId = (typeof LIBRARY_VIDEO_IDS)[number];

/**
 * Clip vidéo façon Canva : importé sur la page, lu dans le canevas et en
 * présentation, rogné début/fin, volume, silence et boucle réglables.
 * L'affiche capturée à l'import sert aux exports image et PDF, le fichier
 * vidéo voyage dans les exports ZIP.
 */
export interface VideoElement extends ElementBase {
  type: "video";
  /** data URL vidéo (MP4 ou WebM), bornée à 6 Mo. */
  src: string;
  /** Affiche JPEG capturée à l'import (exports image, PDF, vignettes). */
  poster?: string;
  naturalWidth: number;
  naturalHeight: number;
  durationSec: number;
  fit: "cover" | "contain";
  radius?: number;
  volume: number;
  muted?: boolean;
  loop?: boolean;
  startSec?: number;
  endSec?: number;
  /** Scène de la bibliothèque Marka quand le clip vient d'elle, absent si importé. */
  libraryId?: LibraryVideoId;
}

/** SVG prêt à l'emploi : logo du projet, cachet, illustration (balisage nettoyé). */
export interface SvgElement extends ElementBase {
  type: "svg";
  svg: string;
  source: "logo" | "stamp" | "graphic" | "drawing" | "model3d" | "library3d";
}

/** Applications interactives du document, incluses sans mur payant (mêmes bornes que le serveur). */
export const MAX_WIDGETS = 8;
export const MAX_WIDGET_TITLE = 120;
export const MAX_WIDGET_OPTION = 80;
export type WidgetKind = "quiz" | "poll" | "calculator";

/**
 * Application interactive façon Canva, incluse : quiz corrigé, sondage voté
 * ou calculateur de prix posés sur la page. Jouable en présentation, rendu
 * statique honnête au canevas et aux exports image, PDF et SVG.
 */
export interface WidgetElement extends ElementBase {
  type: "widget";
  kind: WidgetKind;
  /** Question du quiz ou du sondage, libellé du produit au calculateur. */
  title: string;
  /** Réponses du quiz ou du sondage, 2 à 4 ; vide au calculateur. */
  options: string[];
  /** Bonne réponse du quiz, dans les options. */
  correctIndex?: number;
  /** Prix unitaire réel du calculateur, en francs guinéens. */
  unitPrice?: number;
  /** Unité vendue : pièce, kilo, paquet… */
  unitLabel?: string;
  /** Couleur d'accent au format #rrggbb, vert Marka par défaut. */
  accent: string;
}

export type DesignElement = TextElement | ShapeElement | IconElement | ImageElement | VideoElement | SvgElement | WidgetElement;
export type ElementType = DesignElement["type"];

/** Provenance d'une page importée (PDF éditable), bornée des deux côtés. */
export interface PageSource {
  kind: "pdf";
  /** Nom du fichier d'origine, sans extension, 160 caractères maximum. */
  name: string;
  /** Numéro de page dans le fichier d'origine, à partir de 1. */
  page: number;
}

/** Transition d'entrée d'une page dans la timeline, incluse sans mur payant. */
export type PageTransitionKind = "fade" | "slide" | "zoom" | "wipe" | "morph";
export interface PageTransition {
  kind: PageTransitionKind;
  /** Durée en secondes, de 0,2 à 2 (même borne que le serveur). */
  durationSec: number;
}

/** Sous-titre vidéo d'une page, inclus sans mur payant (même borne que le serveur). */
export const MAX_CAPTION_CHARS = 240;
export type PageCaptionStyle = "band" | "light" | "amber";
export interface PageCaption {
  /** Texte réel écrit ou dicté par l'utilisateur, 240 caractères maximum. */
  text: string;
  style: PageCaptionStyle;
  size: "m" | "l";
  /** Origine du texte : tapé au clavier ou transcrit par dictée vocale. */
  source?: "manual" | "dictation";
  /** Langue de dictée quand source vaut dictation. */
  lang?: "fr" | "en";
}

/** Voix de synthèse d'une page, incluse sans mur payant (mêmes bornes que le serveur). */
export const MAX_VOICE_CHARS = 500;
export type PageVoiceLang = "fr" | "en";
export interface PageVoice {
  /** Texte réel écrit par l'utilisateur, lu par la voix de l'appareil, 500 caractères maximum. */
  text: string;
  lang: PageVoiceLang;
  /** Vitesse de lecture, de 0,5 à 1,5. */
  rate: number;
  /** Hauteur de la voix, de 0,5 à 1,5. */
  pitch: number;
}

export interface DesignPage {
  id: string;
  name?: string;
  /** Page importée d'un PDF : origine affichée dans le panneau Importer. */
  source?: PageSource;
  /** Notes du présentateur pour cette page (jamais rendues dans l'export). */
  notes?: string;
  /** Page masquée : exclue de la présentation et de l'export navigateur par défaut. */
  hidden?: boolean;
  /** Page verrouillée : ses éléments ne sont pas modifiables tant qu'elle l'est. */
  locked?: boolean;
  /** Durée de la page dans la timeline vidéo, en secondes (1 à 120). */
  durationSec?: number;
  /** Transition vers cette page : objet réglé, null = aucune, absent = préférence de présentation. */
  transition?: PageTransition | null;
  /** Sous-titre affiché en présentation et incrusté dans le GIF exporté. */
  caption?: PageCaption;
  /** Voix de synthèse lue en présentation pour cette page. */
  voice?: PageVoice;
  background: Paint;
  elements: DesignElement[];
}

export interface PrintSpec {
  widthMm: number;
  heightMm: number;
  bleedMm: number;
}

/** Pistes audio du document, incluses sans mur payant (mêmes bornes que le serveur). */
export const MAX_AUDIO_TRACKS = 6;
export const MAX_AUDIO_BYTES = 3_000_000;
export type AudioKind = "voice" | "music" | "sound";

/**
 * Piste audio façon Canva : voix off enregistrée sur une page, musique de
 * fond de toute la création ou son importé. Volume, boucle, silence et
 * rognage début/fin ; jouée en présentation, jointe aux exports ZIP.
 */
export interface AudioTrack {
  id: string;
  name: string;
  kind: AudioKind;
  /** data URL audio (MP3, M4A, OGG, WebM ou WAV), bornée à 3 Mo. */
  src: string;
  durationSec: number;
  volume: number;
  muted?: boolean;
  loop?: boolean;
  /** Page de la voix off ; absent = toute la création. */
  pageId?: string;
  startSec?: number;
  endSec?: number;
}

/** Polices personnalisées importées du document, incluses sans mur payant (mêmes bornes que le serveur). */
export const MAX_CUSTOM_FONTS = 4;
export const MAX_CUSTOM_FONT_BYTES = 1_500_000;

/**
 * Police importée façon Canva : fichier TTF, OTF, WOFF ou WOFF2 de l'utilisateur,
 * intégré au document, référencé par les textes en « custom:<id> ».
 * Rendue au canevas par FontFace et en tracés par le serveur à l'export.
 */
export interface CustomFont {
  id: string;
  name: string;
  format: "ttf" | "otf" | "woff" | "woff2";
  /** data URL de la police, bornée à 1,5 Mo. */
  src: string;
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
  /** Pistes audio (voix off, musique, sons), 6 au plus. */
  audio?: AudioTrack[];
  /** Polices personnalisées importées, 4 au plus. */
  fonts?: CustomFont[];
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

/** Site web publié depuis le Studio : adresse /creation/<slug>, vues réelles. */
export interface StudioWebState {
  published: boolean;
  slug: string | null;
  publishedAt: string | null;
  views: number;
  dirty: boolean;
  /** Mot de passe visiteur posé sur le site publié. */
  passwordProtected: boolean;
  /** Domaine personnalisé rattaché, prouvé par TXT quand domainVerified. */
  domain: string | null;
  domainVerified: boolean;
  domainTxtHost: string | null;
  domainTxtValue: string | null;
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
