// Types côté front, alignés sur le schéma Prisma du cahier des charges (§12).
// À terme, ils seront importés depuis packages/shared.

import type { BrandAssets } from "@/lib/render/compose";
import type { SiteContent } from "@/lib/render/site";

export type PlatformRole = "USER" | "SUPPORT" | "ADMIN" | "SUPER_ADMIN";
export type WorkspaceRole = "OWNER" | "EDITOR" | "VIEWER";
export type WorkspaceKind = "PERSONAL" | "ORGANIZATION";
export type EntityType = "ASSOCIATION" | "APPLICATION" | "PLATFORM" | "COMPANY" | "EVENT" | "OTHER";
export type ProjectStatus = "DRAFT" | "IN_PROGRESS" | "FINALIZED" | "ARCHIVED";
export type NameStyle = "DESCRIPTIVE" | "INVENTED" | "COMPOUND" | "METAPHORICAL" | "ACRONYM" | "PROPER";
export type CheckKind = "DOMAIN" | "SOCIAL" | "APP_STORE" | "TRADEMARK" | "PHONETIC";
export type CheckStatus = "AVAILABLE" | "TAKEN" | "UNKNOWN";
export type LogoType = "WORDMARK" | "MONOGRAM" | "ICON_TEXT" | "EMBLEM";
export type LogoEngine = "SVG_COMPOSER" | "IMAGE_VECTORIZE" | "UPLOAD";
export type LogoStyle = "MINIMAL" | "MODERN" | "CLASSIC" | "INSTITUTIONAL" | "PLAYFUL" | "AFRICAN";
export type SignatureKind = "EMAIL" | "HANDWRITTEN" | "STAMP";
export type SignatureStatus = "ACTIVE" | "PENDING_REVIEW" | "REJECTED";
export type JobKind = "NAMES" | "LOGOS" | "LOGO_EXPORT" | "SLOGANS" | "SIGNATURE" | "BRAND_GUIDE" | "EXPORT_ZIP" | "DESIGN_EXPORT" | "STUDIO_IMAGES";
export type JobStatus = "QUEUED" | "RUNNING" | "SUCCEEDED" | "FAILED" | "CANCELED";
export type LedgerReason = "PURCHASE" | "SUBSCRIPTION_GRANT" | "GENERATION" | "REFUND" | "ADMIN_ADJUSTMENT" | "PROMO";
export type PaymentProvider = "ORANGE_MONEY" | "MOBILE_MONEY_AGGREGATOR" | "CARD";
export type PaymentStatus = "PENDING" | "SUCCEEDED" | "FAILED" | "REFUNDED";
export type PlanCode = "FREE" | "PACK" | "ASSOCIATION" | "PRO" | "AGENCY";
export type SloganKind = "SLOGAN" | "DEVISE" | "MISSION";
export type SloganTone = "INSPIRING" | "INSTITUTIONAL" | "CATCHY" | "ENGAGED";

export const ENTITY_TYPES: EntityType[] = ["ASSOCIATION", "APPLICATION", "PLATFORM", "COMPANY", "EVENT", "OTHER"];
export const PROJECT_STATUSES: ProjectStatus[] = ["DRAFT", "IN_PROGRESS", "FINALIZED", "ARCHIVED"];
export const NAME_STYLES: NameStyle[] = ["DESCRIPTIVE", "INVENTED", "COMPOUND", "METAPHORICAL", "ACRONYM", "PROPER"];
export const LOGO_TYPES: LogoType[] = ["WORDMARK", "MONOGRAM", "ICON_TEXT", "EMBLEM"];
export const LOGO_STYLES: LogoStyle[] = ["MINIMAL", "MODERN", "CLASSIC", "INSTITUTIONAL", "PLAYFUL", "AFRICAN"];
export const SLOGAN_TONES: SloganTone[] = ["INSPIRING", "INSTITUTIONAL", "CATCHY", "ENGAGED"];

export interface User {
  id: string;
  email: string | null;
  phone: string | null;
  fullName: string;
  avatarUrl: string | null;
  locale: string;
  country: string;
  role: PlatformRole;
  emailVerifiedAt: string | null;
  totpEnabled: boolean;
  createdAt: string;
  /** Santé du compte calculée par le serveur depuis les champs réels. */
  accountHealth?: { score: number; missing: string[] };
}

export interface Workspace {
  id: string;
  name: string;
  slug: string;
  kind: WorkspaceKind;
  creditBalance: number;
  role: WorkspaceRole; // rôle de l'utilisateur courant dans l'espace
  planCode: PlanCode;
  /** Les lecteurs peuvent télécharger fichiers et exports (réglage du propriétaire). */
  viewerDownloads?: boolean;
  /** Membres réels comptés par le serveur et plafond de l'offre en vigueur. */
  memberCount?: number;
  /** Null quand le serveur ne connaît pas le plafond : jamais deviné. */
  maxMembers?: number | null;
}

/** Ajustement de crédits proposé par le support, validé ou refusé par un admin. */
export interface CreditRequest {
  id: string;
  workspaceId: string;
  workspaceName: string;
  delta: number;
  reason: string;
  status: "PENDING" | "APPROVED" | "REJECTED";
  requestedBy: string | null;
  decidedBy: string | null;
  decisionNote: string | null;
  decidedAt: string | null;
  createdAt: string;
}

export interface Member {
  userId: string;
  fullName: string;
  email: string | null;
  avatarUrl?: string | null;
  role: WorkspaceRole;
  joinedAt: string;
}

export interface Invitation {
  id: string;
  /** Vide pour une invitation par lien. */
  email: string;
  role: WorkspaceRole;
  expiresAt: string;
  /** Donné à la création seulement (le jeton n'est pas conservé en clair). */
  link?: string;
}

export interface Brief {
  sector: string;
  mission: string;
  values: string[];
  audience: string;
  languages: string[];
  nameStyles: NameStyle[];
  maxLength: number | null;
  mustInclude: string[];
  mustAvoid: string[];
  tone: string;
}

export interface Project {
  id: string;
  workspaceId: string;
  entityType: EntityType;
  status: ProjectStatus;
  title: string;
  chosenName: NameSuggestion | null;
  brief: Brief | null;
  createdAt: string;
  updatedAt: string;
  deletedAt: string | null;
  // Avancement du parcours (calculé par l'API)
  progress: { brief: boolean; name: boolean; logo: boolean; signatures: boolean; kit: boolean; site?: boolean };
  previewSpec?: LogoSpec | null;
}

export interface AvailabilityCheck {
  kind: CheckKind;
  target: string;
  status: CheckStatus;
  url?: string;
  checkedAt: string;
}

export interface NameSuggestion {
  id: string;
  projectId: string;
  value: string;
  acronym: string | null;
  meaning: string;
  style: NameStyle;
  pronunciation: string | null;
  score: number | null;
  isFavorite: boolean;
  isRejected: boolean;
  votes: number;
  myVote: -1 | 0 | 1;
  checks: AvailabilityCheck[];
  createdAt: string;
}

export interface LogoColors {
  primary: string;
  secondary: string;
  text: string;
  background: string;
}

export type LogoLayout = "horizontal" | "vertical" | "icon" | "text";
export type IconFrame = "none" | "circle" | "rounded" | "hexagon";

/** Description déclarative d'un logo : le SVG en est dérivé (packages/render). */
export interface LogoSpec {
  type: LogoType;
  text: string;
  tagline: string;
  fontId: string;
  fontWeight: number;
  letterSpacing: number; // en em
  uppercase: boolean;
  iconId: string | null;
  iconScale: number; // 0.5 – 1.5
  iconFrame: IconFrame;
  layout: LogoLayout;
  colors: LogoColors;
}

export interface LogoVersion {
  id: string;
  number: number;
  label: string | null;
  spec: LogoSpec;
  /** SVG produit par le serveur ; dans les listes, seulement pour un logo importé non retravaillé. */
  svg?: string;
  createdAt: string;
}

export interface Logo {
  id: string;
  projectId: string;
  type: LogoType;
  engine: LogoEngine;
  style: LogoStyle;
  isFavorite: boolean;
  isExclusive: boolean;
  current: LogoVersion;
  createdAt: string;
}

export interface Slogan {
  id: string;
  projectId: string;
  text: string;
  kind: SloganKind;
  tone: SloganTone | null;
  isFavorite: boolean;
  isChosen: boolean;
  createdAt: string;
}

export interface EmailSignatureData {
  fullName: string;
  jobTitle: string;
  phones: string[];
  email: string;
  website: string;
  address: string;
  socials: { network: string; url: string }[];
  photoUrl: string;
  legal: string;
  bannerUrl?: string;
  bannerLink?: string;
}

export type StampShape = "round" | "oval" | "rectangle";
export type InkColor = "blue" | "violet" | "red" | "black";

export interface StampData {
  shape: StampShape;
  ringText: string;
  bottomText: string;
  centerText: string;
  centerMode: "acronym" | "title" | "logo";
  ink: InkColor;
  inkEffect: boolean;
}

export interface HandwrittenData {
  text: string;
  fontId: string;
  ink: InkColor;
  strokes?: string; // tracé dessiné (path d)
}

export interface Signature {
  id: string;
  projectId: string;
  kind: SignatureKind;
  status: SignatureStatus;
  templateId: string | null;
  data: EmailSignatureData | StampData | HandwrittenData;
  html: string | null;
  isPrivate: boolean;
  attestedAt: string | null;
  createdAt: string;
}

export interface PaletteColor {
  hex: string;
  rgb: string;
  cmyk: string;
  role: string;
}

export interface BrandKit {
  id: string;
  projectId: string;
  version: number;
  /** Contenu figé de la version (null : reprendre celui du projet). */
  name: string | null;
  acronym: string | null;
  meaning: string | null;
  devise: string | null;
  mission: string | null;
  palette: PaletteColor[];
  fonts: { id: string; name: string; license: string }[];
  logoSpec: LogoSpec | null;
  /** SVG d'origine d'un logo importé non retravaillé (la spec n'en est qu'une approximation). */
  logoSvg: string | null;
  slogan: string | null;
  shareToken: string | null;
  shareExpiresAt: string | null;
  hasPassword: boolean;
  /** Liens de téléchargement signés, valables 15 min (null : à générer ou non autorisé). */
  guidePdfUrl: string | null;
  zipUrl: string | null;
  /** Coût de la charte : 0 si elle a déjà été produite pour cette version. */
  guideCost: number;
  /** Version restaurée (KIT-06). */
  restoredFrom: number | null;
  createdAt: string;
}

export interface PublicKit extends BrandKit {
  projectName: string;
  acronym: string | null;
  meaning: string | null;
  entityType: EntityType;
}

export interface GenerationJob {
  id: string;
  projectId: string;
  kind: JobKind;
  status: JobStatus;
  progress: number;
  costCredits: number;
  /** Fournisseur IA ayant produit le résultat (groq, cloudflare-flux, mock…). */
  provider?: string | null;
  error: string | null;
  /** Sortie d'une tâche d'export : lien signé de l'archive tant qu'elle est conservée. */
  result?: {
    downloadUrl?: string;
    fileName?: string;
    files?: number;
    restricted?: boolean;
    expired?: boolean;
    /** Images du Studio (URL signées, ou data URL en mode simulé). */
    images?: { assetId?: string; url: string; downloadUrl?: string; width: number; height: number; favorite?: boolean; title?: string | null; sizeBytes?: number | null; mimeType?: string | null }[];
    provider?: string;
    /** Fournisseur de démonstration : visuels génératifs. */
    demo?: boolean;
    /** Cause réelle du repli démonstration, quand le serveur la connaît. */
    demoReason?: "not-configured" | "provider-quota" | "provider-error";
  } | null;
  createdAt: string;
  finishedAt: string | null;
}

/** Lot d'images IA déjà généré, retrouvé dans l'historique du projet. */
export interface RecentImageJob {
  id: string;
  prompt: string;
  /** Style choisi à la génération ("auto" si inconnu). */
  style?: string;
  /** Format choisi à la génération ("square" si inconnu). */
  aspect?: "square" | "portrait" | "landscape";
  provider?: string | null;
  /** Couleurs utilisées à la génération (#rrggbb), pour les reprendre. */
  palette?: string[];
  /** Coût réel du lot en crédits (0 = quota gratuit, null/absent = inconnu). */
  costCredits?: number | null;
  /** Durée réelle de génération du lot, null/absent si inconnue. */
  durationMs?: number | null;
  createdAt: string;
  images: { assetId?: string; url: string; downloadUrl?: string; width: number; height: number; favorite?: boolean; title?: string | null; sizeBytes?: number | null; mimeType?: string | null }[];
}

/** Idée déjà générée dans le projet, proposée à relancer en un toucher. */
export interface RecentPrompt {
  prompt: string;
  /** Style de la dernière génération ("auto" si inconnu). */
  style: string;
  /** Format de la dernière génération ("square" si inconnu). */
  aspect: "square" | "portrait" | "landscape";
  /** Couleurs de la dernière génération (#rrggbb), pour les reprendre. */
  palette?: string[];
  lastUsedAt: string;
  /** Nombre de générations de cette idée. */
  count: number;
}

/** Détail d'une image générée pour l'aperçu plein écran (URL fraîche, métadonnées assainies). */
export interface ImageDetail {
  id: string;
  url: string;
  downloadUrl: string;
  prompt: string;
  style: string;
  aspect: "square" | "portrait" | "landscape";
  palette: string[];
  provider: string | null;
  favorite: boolean;
  /** Titre personnalisé donné par l'utilisateur, null sans titre. */
  title: string | null;
  width: number | null;
  height: number | null;
  sizeBytes: number | null;
  /** Format réel du fichier (image/png, image/jpeg, image/webp), null si inconnu. */
  mimeType: string | null;
  createdAt: string;
  /** Voisines dans le projet pour naviguer dans la visionneuse. */
  olderAssetId: string | null;
  newerAssetId: string | null;
  /** Position depuis la plus récente (1 = dernière générée) et total réel. */
  position: number;
  total: number;
  /** Images du même lot (miniatures de la visionneuse), URLs fraîches. */
  batch: { id: string; url: string; favorite: boolean }[];
  /** Coût réel du lot en crédits (0 = quota gratuit), null si inconnu. */
  costCredits: number | null;
  /** Durée réelle de génération du lot, null si inconnue. */
  durationMs: number | null;
}

/** Compteurs réels du projet affichés dans le main IA (jamais estimés). */
export interface ImageStats {
  generations: number;
  /** Générations réussies au quota gratuit (0 crédit). */
  freeGenerations: number;
  /** Générations réussies payées en crédits. */
  paidGenerations: number;
  /** Total réel de crédits dépensés sur les générations réussies. */
  creditsSpent: number;
  /** Générations réussies depuis minuit (heure de Conakry). */
  generationsToday: number;
  /** Générations réussies par l'IA réelle (Cloudflare FLUX). */
  aiGenerations: number;
  /** Générations réussies en démonstration (mock). */
  demoGenerations: number;
  /** Générations en échec (annulations exclues). */
  failedGenerations: number;
  /** Réussies / (réussies + échecs), arrondi, ou null sans tentative terminée. */
  successRatePercent: number | null;
  /** Date ISO de la dernière génération réussie, ou null si aucune. */
  lastGenerationAt: string | null;
  /** Date ISO de la première génération réussie, ou null si aucune (API ancienne : absent). */
  firstGenerationAt?: string | null;
  images: number;
  favorites: number;
  /** Favoris / images présentes, arrondi, ou null sans image (API ancienne : absent). */
  favoriteRatePercent?: number | null;
  titled: number;
  /** Poids total réel des images présentes, ou null si valeur inexploitable. */
  storageBytes: number | null;
  /** Durée moyenne réelle des 100 dernières générations réussies, ou null si inconnue. */
  averageDurationMs: number | null;
  /** Style explicite le plus utilisé (100 dernières générations), ou null si aucun. */
  topStyle: { style: string; count: number } | null;
  /** Format le plus utilisé (100 dernières générations), ou null si aucun valide. */
  topAspect: { aspect: string; count: number } | null;
  /** Palette la plus utilisée (100 dernières générations), ou null si aucune valide. */
  topPalette: { colors: string[]; count: number } | null;
  /** Générations réussies par jour sur 7 jours (UTC), du plus ancien à aujourd'hui. */
  activityLast7Days: { date: string; count: number }[];
  /** Tendance : 7 derniers jours contre les 7 précédents ; % null sans base. */
  activityTrend?: { last7Days: number; previous7Days: number; changePercent: number | null };
  /** Jours actifs sur 7 et meilleur jour (le plus récent en cas d'égalité), ou null. */
  activitySummary?: {
    activeDays: number;
    bestDay: { date: string; count: number } | null;
    /** Jours actifs consécutifs se terminant aujourd'hui (ou hier), borné à 7. */
    currentStreak?: number;
  };
}

export interface JobEvent {
  jobId: string;
  status: JobStatus;
  progress: number;
  error?: string | null;
  provider?: string | null;
}

export interface Plan {
  code: PlanCode;
  name: string;
  priceGnf: number | null; // null = prix à définir
  interval: "month" | "year" | null;
  monthlyCredits: number;
  includedCredits: number;
  maxMembers: number;
  features: string[];
  highlighted?: boolean;
}

export interface LedgerEntry {
  id: string;
  delta: number;
  reason: LedgerReason;
  note: string | null;
  createdAt: string;
}

export interface Payment {
  id: string;
  provider: PaymentProvider;
  amountGnf: number;
  status: PaymentStatus;
  planCode: PlanCode | null;
  createdAt: string;
  workspaceName?: string;
}

export interface Invoice {
  id: string;
  number: string;
  amountGnf: number;
  taxGnf: number;
  issuedAt: string;
  pdfUrl: string | null;
}

export interface AppNotification {
  id: string;
  type: "INVITATION" | "COMMENT" | "EXPORT_READY" | "LOW_CREDITS" | "PAYMENT" | "SITE_MESSAGE";
  title: string;
  body: string;
  href: string | null;
  readAt: string | null;
  createdAt: string;
}

export type CommentTarget = "PROJECT" | "NAME" | "LOGO" | "SIGNATURE" | "SLOGAN" | "KIT" | "DESIGN";

/** Épingle d'un commentaire sur une page du Studio, en proportion de la page (0 à 1). */
export interface CommentAnchor {
  pageId: string;
  x: number;
  y: number;
}

export interface Comment {
  id: string;
  authorId: string;
  authorName: string;
  targetType: CommentTarget;
  targetId: string;
  body: string;
  /** Membres mentionnés avec @ (COL-02). */
  mentions: { userId: string; fullName: string }[];
  /** Épingle sur une création du Studio (premier message d'un fil). */
  anchor?: CommentAnchor | null;
  /** Fil auquel répond ce message. */
  parentId?: string | null;
  resolvedAt?: string | null;
  resolvedById?: string | null;
  createdAt: string;
}

export interface Paginated<T> {
  items: T[];
  nextCursor: string | null;
}

// ─── Back-office ───
export interface AdminStats {
  signups: number;
  activeUsers: number;
  generations: Record<JobKind, number>;
  conversionRate: number;
  revenueGnf: number;
  aiCostUsd: number;
  daily: { date: string; revenueGnf: number; aiCostUsd: number; generations: number }[];
}

export interface AdminUser {
  id: string;
  fullName: string;
  email: string | null;
  role: PlatformRole;
  createdAt: string;
  suspendedAt: string | null;
  totpEnabled: boolean;
  workspaces: number;
}

export interface ModerationItem {
  id: string;
  kind: "STAMP" | "REPORT" | "ASSOCIATION_PROOF";
  title: string;
  reason: string;
  workspaceName: string;
  createdAt: string;
  previewSvg?: string;
}

export interface AuditEntry {
  id: string;
  actorName: string;
  action: string;
  entityType: string;
  entityId: string;
  ip: string | null;
  createdAt: string;
}

/** Photo de la banque (Pexels) : vignette servie par Pexels, fichier relayé par l'API. */
export interface LibraryPhoto {
  id: string;
  width: number;
  height: number;
  alt: string;
  color: string | null;
  thumbUrl: string;
  author: string;
  authorUrl: string;
  pageUrl: string;
  source: "pexels";
}

export interface PhotoPage {
  photos: LibraryPhoto[];
  page: number;
  hasMore: boolean;
}

export type PhotoOrientation = "landscape" | "portrait" | "square";

/** Ressources activées sur la plateforme. */
export interface LibraryCapabilities {
  aiImages: { provider: string; demo: boolean };
  photos: boolean;
  /** Détourage automatique par IA (fournisseur configuré sur l'API). */
  cutout?: boolean;
}

export interface LibraryFont {
  id: string;
  name: string;
  category: "sans" | "serif" | "display" | "condensed" | "script" | "mono";
  license: "OFL";
  isActive: boolean;
}

// ─── Site web de la marque ───

/** Image téléversée pour le site (URL publique servie par l'API, data URL en simulation). */
export interface WebsiteMedia {
  id: string;
  url: string;
  alt: string;
  mimeType: string;
  sizeBytes: number;
}

export interface Website {
  id: string;
  projectId: string;
  /** Adresse publique : /site/<slug>. */
  slug: string;
  /** Logo choisi ; null : le favori ou le plus récent du projet. */
  logoId: string | null;
  content: SiteContent;
  published: boolean;
  publishedAt: string | null;
  /** Modifications enregistrées depuis la dernière publication. */
  dirty: boolean;
  views: number;
  url: string;
  /** Point d'envoi du formulaire de contact. */
  formUrl: string;
  /** Base des routes publiques (polices, images) ; vide en simulation. */
  assetsUrl: string;
  media: WebsiteMedia[];
  unreadMessages: number;
  /** Logo affiché ; null si le projet n'en a plus. */
  displayedLogoId: string | null;
  /** Offre gratuite : mention de la plateforme imposée, export réservé aux offres payantes. */
  free: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface WebsiteMessage {
  id: string;
  websiteId: string;
  name: string;
  email: string | null;
  phone: string | null;
  message: string;
  readAt: string | null;
  createdAt: string;
}

/** Logo et symbole du site en toutes couleurs (texte vectorisé par l'API). */
export interface WebsiteBrand {
  name: string;
  logoId: string;
  assets: BrandAssets;
}
