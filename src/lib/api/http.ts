import type { ApiClient, ApiFeature, Session, StudioDesignVersion, StudioPresenceEvent, StudioPresencePeer, StudioVideoPlan } from "./contract";
import { ApiError, problem, type ProblemDetails } from "./errors";
import { tokenStore } from "./token";
import { readLimitedBlob, readLimitedJson, ResponseTooLargeError } from "@/lib/limited-response";
import { PLANS } from "@/lib/plans";
import type { AdminStats, AdminUser, AppNotification, AuditEntry, CreditRequest, ModerationItem, BrandKit, Comment, Brief, EmailSignatureData, GenerationJob, HandwrittenData, ImageDetail, ImageStats, Invitation, JobEvent, JobStatus, LedgerEntry, LibraryCapabilities, LibraryFont, LibraryPhoto, Logo, LogoSpec, LogoVersion, Member, NameSuggestion, PaletteColor, PhotoPage, Slogan, Plan, Project, PublicKit, RecentImageJob, RecentPrompt, Signature, StampData, User, Website, WebsiteBrand, WebsiteMedia, WebsiteMessage, Workspace } from "@/lib/types";
import { JERSEY_STYLES, type JerseyInput, type JerseyLayout } from "@/lib/apparel/jersey";
import type { ApparelCheck, ApparelContent, ApparelDesign, ApparelDesignSummary, ApparelElement, ApparelRoster, ApparelTemplate, PublicProof, RosterSummary, RulePreset } from "@/lib/apparel/types";
import { SITE_SOCIALS, SITE_THEMES, type SiteContent, type SiteImage, type SiteSection } from "@/lib/render/site";
import type { DesignDoc, StudioDesign, StudioDesignSummary, StudioWebState } from "@/lib/studio/types";

// Client de l'API NestJS (/api/v1). Le jeton d'accès vit en mémoire ;
// le jeton de rafraîchissement est un cookie httpOnly posé par l'API (§14.1).
// L'API renvoie les types de src/lib/types.ts : ce client ne gère que le transport
// (pagination, noms de paramètres) et les modules pas encore livrés.

/** Adresse publique canonique, même règle que le serveur. */
const normalizeSiteSlug = (value: string) =>
  value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");

/** URL d'avatar canonique, même règle que le serveur (espaces seuls = absent, https seulement). */
const normalizeAvatarUrl = (value: string | null): string | null | undefined => {
  if (value === null) return null; // null = retirer l’avatar, comme côté serveur
  const trimmed = value.trim();
  if (trimmed === "") return undefined;
  try {
    const url = new URL(trimmed);
    return url.protocol === "https:" ? url.href : trimmed;
  } catch {
    return trimmed;
  }
};

/** Code de connexion collé, même règle que le serveur : blancs retirés, minuscules, vide = absent. */
const normalizeTotpCode = (value: string | undefined): string | undefined => {
  if (value === undefined) return undefined;
  const code = value.replace(/\s/g, "").toLowerCase();
  return code === "" ? undefined : code;
};

/** Valeur d'énumération de requête canonique, même règle que le serveur (trim, minuscules, vide = absent). */
const normalizeQueryValue = (value: string | undefined): string | undefined => {
  const normalized = value?.trim().toLowerCase();
  return normalized ? normalized : undefined;
};

/**
 * Profil, espace, membre et invitation reçus de l'API : mêmes bornes que le
 * serveur. Un rôle inconnu retombe au moindre privilège (USER / VIEWER),
 * une offre inconnue à FREE, un avatar non-https à null — jamais un écran
 * cassé ni un droit affiché qui n'existe pas. Sans identifiant, l'entrée de
 * liste est écartée ; un profil ou un espace unique illisible est dit en clair.
 */
const cleanText = (value: unknown, max: number) =>
  typeof value === "string" && value.length <= max ? value : "";
const cleanNullableText = (value: unknown, max: number) =>
  typeof value === "string" && value.length <= max ? value : null;
const cleanOneOf = <T extends string>(value: unknown, allowed: readonly T[], fallback: T): T =>
  typeof value === "string" && (allowed as readonly string[]).includes(value) ? (value as T) : fallback;
const cleanHttpsUrl = (value: unknown) =>
  typeof value === "string" && value.length <= 2048 && value.startsWith("https://") ? value : null;
const asRecord = (raw: unknown): Record<string, unknown> | null =>
  raw && typeof raw === "object" ? (raw as Record<string, unknown>) : null;

const cleanUser = (raw: unknown): User | null => {
  const user = asRecord(raw);
  if (!user || typeof user.id !== "string" || !user.id || user.id.length > 80) return null;
  return {
    id: user.id,
    email: cleanNullableText(user.email, 254),
    phone: cleanNullableText(user.phone, 30),
    fullName: typeof user.fullName === "string" ? user.fullName.slice(0, 120) : "",
    avatarUrl: cleanHttpsUrl(user.avatarUrl),
    locale: user.locale === "en" ? "en" : "fr",
    country: typeof user.country === "string" && /^[A-Z]{2}$/.test(user.country) ? user.country : "GN",
    role: cleanOneOf(user.role, ["USER", "SUPPORT", "ADMIN", "SUPER_ADMIN"] as const, "USER"),
    emailVerifiedAt: cleanNullableText(user.emailVerifiedAt, 40),
    totpEnabled: user.totpEnabled === true,
    createdAt: cleanText(user.createdAt, 40),
    accountHealth: cleanAccountHealth(user.accountHealth),
  };
};

const HEALTH_KEYS = ["name", "contact", "verified", "totp", "avatar"] as const;
const cleanAccountHealth = (raw: unknown): User["accountHealth"] => {
  const health = asRecord(raw);
  if (!health || typeof health.score !== "number" || !Number.isFinite(health.score)) return undefined;
  const missing = Array.isArray(health.missing)
    ? health.missing.filter((key): key is string => typeof key === "string" && (HEALTH_KEYS as readonly string[]).includes(key))
    : [];
  return { score: Math.min(100, Math.max(0, Math.round(health.score))), missing: [...new Set(missing)] };
};

const cleanUserOrThrow = (raw: unknown): User => {
  const user = cleanUser(raw);
  if (!user) throw problem(502, "Réponse illisible", "INVALID_RESPONSE", "Le profil reçu du serveur est illisible, réessayez.");
  return user;
};

/**
 * Réponses du compte reçues de l'API (activation 2FA, codes de secours,
 * export personnel) : mêmes bornes que le serveur. Un secret ou une URL
 * otpauth hors forme, ou un export illisible, est dit en clair plutôt
 * qu'affiché ou téléchargé tel quel.
 */
/**
 * Session reçue de l'API (connexion, inscription, Google, OTP, refresh,
 * activation 2FA) : le jeton d'accès n'est stocké que dans sa forme JWT
 * bornée (trois segments base64url) avec un profil lisible — jamais un
 * jeton absent, démesuré ou hors forme qui casserait chaque requête
 * suivante en silence. Seuls accessToken et user sont gardés.
 */
const cleanSession = (raw: unknown): Session | null => {
  const session = asRecord(raw);
  const accessToken = session?.accessToken;
  if (
    typeof accessToken !== "string" || accessToken.length > 4096 ||
    !/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(accessToken)
  ) {
    return null;
  }
  const user = cleanUser(session?.user);
  return user ? { accessToken, user } : null;
};

const cleanTotpSetup = (raw: unknown): { secret: string; otpauthUrl: string } => {
  const setup = asRecord(raw);
  const secret = setup?.secret;
  const otpauthUrl = setup?.otpauthUrl;
  if (
    typeof secret !== "string" || !/^[A-Z2-7]{16,64}$/.test(secret) ||
    typeof otpauthUrl !== "string" || otpauthUrl.length > 512 ||
    !otpauthUrl.startsWith("otpauth://totp/") || !otpauthUrl.includes("issuer=Marka")
  ) {
    throw problem(502, "Réponse illisible", "INVALID_RESPONSE", "L'activation de la double authentification reçue du serveur est illisible, réessayez.");
  }
  return { secret, otpauthUrl };
};

const cleanBackupCodes = (raw: unknown): string[] =>
  (Array.isArray(raw) ? raw : [])
    .filter((code): code is string => typeof code === "string" && /^[0-9a-z]{4}-[0-9a-z]{4}$/.test(code))
    .slice(0, 20);

/** Enveloppe d'export vérifiée avant téléchargement ; le contenu reste celui du serveur. */
const cleanExportData = (raw: unknown): unknown => {
  const data = asRecord(raw);
  const user = asRecord(data?.user);
  if (
    !data || typeof data.exportedAt !== "string" || data.exportedAt.length > 40 ||
    !user || typeof user.id !== "string" || !user.id || user.id.length > 80
  ) {
    throw problem(502, "Réponse illisible", "INVALID_RESPONSE", "L'export de vos données reçu du serveur est illisible, réessayez.");
  }
  return data;
};

const cleanWorkspace = (raw: unknown): Workspace | null => {
  const ws = asRecord(raw);
  if (!ws || typeof ws.id !== "string" || !ws.id || ws.id.length > 80) return null;
  return {
    id: ws.id,
    name: typeof ws.name === "string" ? ws.name.slice(0, 120) : "",
    slug: cleanText(ws.slug, 120),
    kind: cleanOneOf(ws.kind, ["PERSONAL", "ORGANIZATION"] as const, "PERSONAL"),
    creditBalance: Number.isSafeInteger(ws.creditBalance) ? (ws.creditBalance as number) : 0,
    // Rôle courant absent ou inconnu (support/admin) : moindre privilège affiché.
    role: cleanOneOf(ws.role, ["OWNER", "EDITOR", "VIEWER"] as const, "VIEWER"),
    planCode: cleanOneOf(ws.planCode, ["FREE", "PACK", "ASSOCIATION", "PRO", "AGENCY"] as const, "FREE"),
    viewerDownloads: ws.viewerDownloads === true,
    memberCount:
      Number.isSafeInteger(ws.memberCount) && (ws.memberCount as number) >= 0 && (ws.memberCount as number) <= 100_000
        ? (ws.memberCount as number)
        : undefined,
    maxMembers:
      Number.isSafeInteger(ws.maxMembers) && (ws.maxMembers as number) > 0 && (ws.maxMembers as number) <= 10_000
        ? (ws.maxMembers as number)
        : null,
  };
};

const cleanWorkspaceOrThrow = (raw: unknown): Workspace => {
  const ws = cleanWorkspace(raw);
  if (!ws) throw problem(502, "Réponse illisible", "INVALID_RESPONSE", "L'espace reçu du serveur est illisible, réessayez.");
  return ws;
};

const cleanMember = (raw: unknown): Member | null => {
  const member = asRecord(raw);
  if (!member || typeof member.userId !== "string" || !member.userId || member.userId.length > 80) return null;
  return {
    userId: member.userId,
    fullName: typeof member.fullName === "string" ? member.fullName.slice(0, 120) : "",
    email: cleanNullableText(member.email, 254),
    avatarUrl: cleanHttpsUrl(member.avatarUrl),
    role: cleanOneOf(member.role, ["OWNER", "EDITOR", "VIEWER"] as const, "VIEWER"),
    joinedAt: cleanText(member.joinedAt, 40),
  };
};

const cleanInvitation = (raw: unknown): Invitation | null => {
  const invitation = asRecord(raw);
  if (!invitation || typeof invitation.id !== "string" || !invitation.id || invitation.id.length > 80) return null;
  const link =
    typeof invitation.link === "string" && invitation.link.length <= 260 && invitation.link.startsWith("/invitation/")
      ? invitation.link
      : undefined;
  return {
    id: invitation.id,
    email: cleanText(invitation.email, 254),
    role: cleanOneOf(invitation.role, ["OWNER", "EDITOR", "VIEWER"] as const, "VIEWER"),
    expiresAt: cleanText(invitation.expiresAt, 40),
    ...(link ? { link } : {}),
  };
};

const cleanInvitationOrThrow = (raw: unknown): Invitation => {
  const invitation = cleanInvitation(raw);
  if (!invitation) throw problem(502, "Réponse illisible", "INVALID_RESPONSE", "L'invitation reçue du serveur est illisible, réessayez.");
  return invitation;
};

/**
 * Commentaires et notifications reçus de l'API : mêmes bornes que le
 * serveur. L'épingle Studio hors forme tombe à null (jamais une punaise hors
 * page), le lien de notification reste interne à l'application (jamais une
 * adresse externe posée telle quelle dans un lien), les entrées sans
 * identifiant sont écartées des listes.
 */
const cleanComment = (raw: unknown): Comment | null => {
  const comment = asRecord(raw);
  if (!comment || typeof comment.id !== "string" || !comment.id || comment.id.length > 80) return null;
  const rawAnchor = asRecord(comment.anchor);
  const proportion = (value: unknown) =>
    typeof value === "number" && Number.isFinite(value) && value >= 0 && value <= 1 ? value : null;
  const pageId = rawAnchor && typeof rawAnchor.pageId === "string" ? rawAnchor.pageId.trim() : "";
  const x = rawAnchor ? proportion(rawAnchor.x) : null;
  const y = rawAnchor ? proportion(rawAnchor.y) : null;
  const mentions = (Array.isArray(comment.mentions) ? comment.mentions.slice(0, 50) : []).flatMap((entry) => {
    const mention = asRecord(entry);
    if (!mention || typeof mention.userId !== "string" || !mention.userId || mention.userId.length > 80) return [];
    return [{ userId: mention.userId, fullName: typeof mention.fullName === "string" ? mention.fullName.slice(0, 120) : "" }];
  });
  return {
    id: comment.id,
    authorId: cleanText(comment.authorId, 80),
    authorName: typeof comment.authorName === "string" ? comment.authorName.slice(0, 120) : "",
    targetType: cleanOneOf(comment.targetType, ["PROJECT", "NAME", "LOGO", "SIGNATURE", "SLOGAN", "KIT", "DESIGN"] as const, "PROJECT"),
    targetId: cleanText(comment.targetId, 80),
    body: typeof comment.body === "string" ? comment.body.slice(0, 2000) : "",
    mentions,
    anchor: pageId && pageId.length <= 40 && x !== null && y !== null ? { pageId, x, y } : null,
    parentId: cleanNullableText(comment.parentId, 80) || null,
    resolvedAt: cleanNullableText(comment.resolvedAt, 40),
    resolvedById: cleanNullableText(comment.resolvedById, 80) || null,
    createdAt: cleanText(comment.createdAt, 40),
  };
};

const cleanCommentOrThrow = (raw: unknown): Comment => {
  const comment = cleanComment(raw);
  if (!comment) throw problem(502, "Réponse illisible", "INVALID_RESPONSE", "Le commentaire reçu du serveur est illisible, réessayez.");
  return comment;
};

const cleanNotification = (raw: unknown): AppNotification | null => {
  const notification = asRecord(raw);
  if (!notification || typeof notification.id !== "string" || !notification.id || notification.id.length > 80) return null;
  const href =
    typeof notification.href === "string" &&
    notification.href.length <= 500 &&
    notification.href.startsWith("/") &&
    !notification.href.startsWith("//") &&
    !notification.href.includes("\\")
      ? notification.href
      : null;
  return {
    id: notification.id,
    type: cleanOneOf(notification.type, ["INVITATION", "COMMENT", "EXPORT_READY", "LOW_CREDITS", "PAYMENT", "SITE_MESSAGE"] as const, "COMMENT"),
    title: typeof notification.title === "string" ? notification.title.slice(0, 300) : "",
    body: typeof notification.body === "string" ? notification.body.slice(0, 1000) : "",
    href,
    readAt: cleanNullableText(notification.readAt, 40),
    createdAt: cleanText(notification.createdAt, 40),
  };
};

type JobImage = NonNullable<NonNullable<GenerationJob["result"]>["images"]>[number];

/**
 * Images d'un lot reçues de l'API : une entrée hors forme (URL absente ou
 * non affichable, dimensions absurdes) est écartée au lieu de casser la
 * grille du main IA. Même borne large que le serveur (lot de 4 en réel).
 */
const cleanJobImages = (images: unknown): JobImage[] => {
  if (!Array.isArray(images)) return [];
  const dimension = (value: unknown) =>
    Number.isInteger(value) && (value as number) > 0 && (value as number) <= 8192 ? (value as number) : 0;
  return images.slice(0, 16).flatMap((entry) => {
    if (!entry || typeof entry !== "object") return [];
    const image = entry as Record<string, unknown>;
    if (typeof image.url !== "string" || !/^(https?:|blob:|data:image\/)/.test(image.url)) return [];
    return [{
      ...(typeof image.assetId === "string" && image.assetId ? { assetId: image.assetId } : {}),
      url: image.url,
      ...(typeof image.downloadUrl === "string" && /^(https?:|blob:|data:image\/)/.test(image.downloadUrl)
        ? { downloadUrl: image.downloadUrl }
        : {}),
      width: dimension(image.width),
      height: dimension(image.height),
      favorite: image.favorite === true,
      title: typeof image.title === "string" && image.title.length <= 60 ? image.title : null,
      sizeBytes:
        Number.isInteger(image.sizeBytes) && (image.sizeBytes as number) > 0 && (image.sizeBytes as number) <= 100_000_000
          ? (image.sizeBytes as number)
          : null,
      mimeType:
        image.mimeType === "image/png" || image.mimeType === "image/jpeg" || image.mimeType === "image/webp"
          ? image.mimeType
          : null,
    }];
  });
};


/**
 * Tâche, lot, idée, compteurs et détail d'image reçus de l'API : mêmes
 * bornes que le serveur. Un statut inconnu retombe à FAILED (la sonde
 * s'arrête au lieu de tourner sans fin), un lien non http(s) est écarté,
 * l'idée est bornée — jamais un écran cassé par une réponse hors forme.
 * Aucun élément ajouté au main IA : nettoyage seulement.
 */
const sliceText = (value: unknown, max: number) =>
  typeof value === "string" ? value.slice(0, max) : "";
const jobCount = (value: unknown, max: number) =>
  Number.isInteger(value) && (value as number) >= 0 && (value as number) <= max
    ? (value as number)
    : 0;
const jobNullableCount = (value: unknown, max: number) =>
  Number.isInteger(value) && (value as number) >= 0 && (value as number) <= max
    ? (value as number)
    : null;
const jobLink = (value: unknown) => {
  const text = sliceText(value, 8192);
  return /^https?:\/\//.test(text) ? text : "";
};
const cleanJobPalette = (value: unknown): string[] => {
  if (!Array.isArray(value)) return [];
  const colors = value.filter(
    (color): color is string => typeof color === "string" && /^#[0-9a-fA-F]{6}$/.test(color),
  );
  return colors.length >= 2 ? colors.slice(0, 6) : [];
};
const JOB_KINDS = ["NAMES", "LOGOS", "LOGO_EXPORT", "SLOGANS", "SIGNATURE", "BRAND_GUIDE", "EXPORT_ZIP", "DESIGN_EXPORT", "STUDIO_IMAGES"] as const;
const JOB_ASPECTS = ["square", "portrait", "landscape"] as const;

const cleanJobResult = (raw: unknown): GenerationJob["result"] => {
  const result = asRecord(raw);
  if (!result) return null;
  const downloadUrl = jobLink(result.downloadUrl);
  return {
    ...(downloadUrl ? { downloadUrl } : {}),
    ...(sliceText(result.fileName, 200) ? { fileName: sliceText(result.fileName, 200) } : {}),
    ...(result.files !== undefined ? { files: jobCount(result.files, 100_000) } : {}),
    ...(result.restricted === true ? { restricted: true } : {}),
    ...(result.expired === true ? { expired: true } : {}),
    ...(Array.isArray(result.images) ? { images: cleanJobImages(result.images) } : {}),
    ...(sliceText(result.provider, 60) ? { provider: sliceText(result.provider, 60) } : {}),
    ...(result.demo === true ? { demo: true } : {}),
    ...(cleanOneOf(result.demoReason, ["not-configured", "provider-quota", "provider-error"] as const, "provider-error") === result.demoReason
      ? { demoReason: result.demoReason as "not-configured" | "provider-quota" | "provider-error" }
      : {}),
  };
};

/**
 * Accusé d'acceptation d'une génération/export : sans identifiant de tâche
 * lisible, on dit l'échec en clair au lieu de sonder /jobs/undefined.
 * `restricted` n'est conservé que booléen ; le coût reste côté serveur.
 */
const cleanJobAccepted = (raw: unknown): { jobId: string; restricted?: boolean } => {
  const ack = asRecord(raw);
  if (!ack || typeof ack.jobId !== "string" || !ack.jobId.trim() || ack.jobId.length > 80) {
    throw problem(502, "Réponse illisible", "INVALID_RESPONSE", "La tâche lancée est illisible côté serveur, réessayez.");
  }
  return {
    jobId: ack.jobId,
    ...(typeof ack.restricted === "boolean" ? { restricted: ack.restricted } : {}),
  };
};

/**
 * Accusés d'action (annulation, favori, titre, suppression) : l'identifiant
 * reçu doit être celui demandé et l'état celui confirmé, sinon on dit
 * l'illisible en clair au lieu d'afficher un succès qui n'a pas eu lieu
 * (étoile/titre/carte retirée à tort dans la grille du main IA).
 */
const cleanActionAck = (raw: unknown, expectedId: string) => {
  const ack = asRecord(raw);
  if (!ack || ack.id !== expectedId) {
    throw problem(502, "Réponse illisible", "INVALID_RESPONSE", "La confirmation reçue du serveur est illisible, réessayez.");
  }
  return ack;
};
const cleanJobCanceled = (raw: unknown, jid: string): { id: string; status: string } => {
  const ack = cleanActionAck(raw, jid);
  if (ack.status !== "CANCELED") {
    throw problem(502, "Réponse illisible", "INVALID_RESPONSE", "L'annulation n'est pas confirmée par le serveur, réessayez.");
  }
  return { id: jid, status: "CANCELED" };
};
const cleanImageFavorite = (raw: unknown, assetId: string, favorite: boolean): { id: string; favorite: boolean } => {
  const ack = cleanActionAck(raw, assetId);
  if (ack.favorite !== favorite) {
    throw problem(502, "Réponse illisible", "INVALID_RESPONSE", "Le favori n'est pas confirmé par le serveur, réessayez.");
  }
  return { id: assetId, favorite };
};
const cleanImageTitle = (raw: unknown, assetId: string): { id: string; title: string | null } => {
  const ack = cleanActionAck(raw, assetId);
  const title = ack.title;
  const valid =
    title === null ||
    (typeof title === "string" && title.length >= 1 && title.length <= 60 &&
      ![...title].some((char) => char.charCodeAt(0) < 32 || char.charCodeAt(0) === 127));
  if (!valid) {
    throw problem(502, "Réponse illisible", "INVALID_RESPONSE", "Le titre reçu du serveur est illisible, réessayez.");
  }
  return { id: assetId, title: title as string | null };
};
const cleanImageDeleted = (raw: unknown, assetId: string): { id: string; deleted: true } => {
  const ack = cleanActionAck(raw, assetId);
  if (ack.deleted !== true) {
    throw problem(502, "Réponse illisible", "INVALID_RESPONSE", "La suppression n'est pas confirmée par le serveur, réessayez.");
  }
  return { id: assetId, deleted: true };
};

const cleanGenerationJob = (raw: unknown): GenerationJob => {
  const job = asRecord(raw);
  if (!job || typeof job.id !== "string" || !job.id || job.id.length > 80) {
    throw problem(502, "Réponse illisible", "INVALID_RESPONSE", "La tâche reçue du serveur est illisible, réessayez.");
  }
  const status = cleanOneOf(job.status, JOB_STATUSES, "FAILED");
  return {
    id: job.id,
    projectId: sliceText(job.projectId, 80),
    kind: cleanOneOf(job.kind, JOB_KINDS, "STUDIO_IMAGES"),
    status,
    progress: progressOf(status),
    costCredits: jobCount(job.costCredits, 1000),
    provider: sliceText(job.provider, 60) || null,
    error: sliceText(job.error, 1000) || null,
    result: cleanJobResult(job.result),
    createdAt: cleanText(job.createdAt, 40),
    finishedAt: cleanNullableText(job.finishedAt, 40),
  };
};

const cleanRecentImageJob = (raw: unknown): RecentImageJob | null => {
  const lot = asRecord(raw);
  if (!lot || typeof lot.id !== "string" || !lot.id || lot.id.length > 80) return null;
  return {
    id: lot.id,
    prompt: sliceText(lot.prompt, 2000),
    style: sliceText(lot.style, 40) || "auto",
    aspect: cleanOneOf(lot.aspect, JOB_ASPECTS, "square"),
    provider: sliceText(lot.provider, 60) || null,
    palette: cleanJobPalette(lot.palette),
    costCredits: jobNullableCount(lot.costCredits, 1000),
    durationMs: jobNullableCount(lot.durationMs, 3_600_000),
    createdAt: cleanText(lot.createdAt, 40),
    images: cleanJobImages(lot.images),
  };
};

const cleanRecentPrompt = (raw: unknown): RecentPrompt | null => {
  const entry = asRecord(raw);
  if (!entry || typeof entry.prompt !== "string" || entry.prompt.trim().length < 3) return null;
  return {
    prompt: entry.prompt.slice(0, 2000),
    style: sliceText(entry.style, 40) || "auto",
    aspect: cleanOneOf(entry.aspect, JOB_ASPECTS, "square"),
    palette: cleanJobPalette(entry.palette),
    lastUsedAt: cleanText(entry.lastUsedAt, 40),
    count: Math.max(1, jobCount(entry.count, 100)),
  };
};

const cleanImageStats = (raw: unknown): ImageStats => {
  const stats = asRecord(raw);
  if (!stats) throw problem(502, "Réponse illisible", "INVALID_RESPONSE", "Les compteurs reçus du serveur sont illisibles, réessayez.");
  const big = (value: unknown) => jobCount(value, 1_000_000_000);
  const day = (value: unknown) => {
    const entry = asRecord(value);
    const date = sliceText(entry?.date, 10);
    return /^\d{4}-\d{2}-\d{2}$/.test(date) ? { date, count: jobCount(entry?.count, 1_000_000) } : null;
  };
  const topStyle = asRecord(stats.topStyle);
  const topAspect = asRecord(stats.topAspect);
  const topPalette = asRecord(stats.topPalette);
  const trend = asRecord(stats.activityTrend) ?? {};
  const summary = asRecord(stats.activitySummary) ?? {};
  return {
    generations: big(stats.generations),
    freeGenerations: big(stats.freeGenerations),
    paidGenerations: big(stats.paidGenerations),
    creditsSpent: big(stats.creditsSpent),
    generationsToday: big(stats.generationsToday),
    aiGenerations: big(stats.aiGenerations),
    demoGenerations: big(stats.demoGenerations),
    failedGenerations: big(stats.failedGenerations),
    successRatePercent: jobNullableCount(stats.successRatePercent, 100),
    lastGenerationAt: cleanNullableText(stats.lastGenerationAt, 40),
    firstGenerationAt: cleanNullableText(stats.firstGenerationAt, 40),
    images: big(stats.images),
    favorites: big(stats.favorites),
    favoriteRatePercent: jobNullableCount(stats.favoriteRatePercent, 100),
    titled: big(stats.titled),
    storageBytes: jobNullableCount(stats.storageBytes, 100_000_000_000),
    averageDurationMs: jobNullableCount(stats.averageDurationMs, 3_600_000),
    topStyle: sliceText(topStyle?.style, 40)
      ? { style: sliceText(topStyle?.style, 40), count: jobCount(topStyle?.count, 100) }
      : null,
    topAspect: cleanOneOf(topAspect?.aspect, JOB_ASPECTS, "square") === topAspect?.aspect
      ? { aspect: topAspect.aspect as string, count: jobCount(topAspect.count, 100) }
      : null,
    topPalette: cleanJobPalette(topPalette?.colors).length >= 2
      ? { colors: cleanJobPalette(topPalette?.colors), count: jobCount(topPalette?.count, 100) }
      : null,
    activityLast7Days: Array.isArray(stats.activityLast7Days)
      ? stats.activityLast7Days.slice(0, 7).flatMap((entry) => { const cleaned = day(entry); return cleaned ? [cleaned] : []; })
      : [],
    activityTrend: {
      last7Days: jobCount(trend.last7Days, 1_000_000),
      previous7Days: jobCount(trend.previous7Days, 1_000_000),
      changePercent:
        Number.isInteger(trend.changePercent) && (trend.changePercent as number) >= -100 && (trend.changePercent as number) <= 100_000
          ? (trend.changePercent as number)
          : null,
    },
    activitySummary: {
      activeDays: jobCount(summary.activeDays, 7),
      bestDay: day(summary.bestDay),
      currentStreak: jobCount(summary.currentStreak, 7),
    },
  };
};

const cleanImageDetail = (raw: unknown): ImageDetail => {
  const detail = asRecord(raw);
  if (!detail || typeof detail.id !== "string" || !detail.id || detail.id.length > 80 || !jobLink(detail.url)) {
    throw problem(502, "Réponse illisible", "INVALID_RESPONSE", "L'image reçue du serveur est illisible, réessayez.");
  }
  const dimension = (value: unknown) =>
    Number.isInteger(value) && (value as number) > 0 && (value as number) <= 8192 ? (value as number) : null;
  const total = Math.max(1, jobCount(detail.total, 1_000_000));
  return {
    id: detail.id,
    url: jobLink(detail.url),
    downloadUrl: jobLink(detail.downloadUrl),
    prompt: sliceText(detail.prompt, 2000),
    style: sliceText(detail.style, 40) || "auto",
    aspect: cleanOneOf(detail.aspect, JOB_ASPECTS, "square"),
    palette: cleanJobPalette(detail.palette),
    provider: sliceText(detail.provider, 60) || null,
    favorite: detail.favorite === true,
    title: typeof detail.title === "string" && detail.title.length <= 60 ? detail.title : null,
    width: dimension(detail.width),
    height: dimension(detail.height),
    sizeBytes: jobNullableCount(detail.sizeBytes, 100_000_000) || null,
    mimeType:
      detail.mimeType === "image/png" || detail.mimeType === "image/jpeg" || detail.mimeType === "image/webp"
        ? detail.mimeType
        : null,
    createdAt: cleanText(detail.createdAt, 40),
    olderAssetId: sliceText(detail.olderAssetId, 80) || null,
    newerAssetId: sliceText(detail.newerAssetId, 80) || null,
    position: Math.min(total, Math.max(1, jobCount(detail.position, 1_000_000))),
    total,
    batch: Array.isArray(detail.batch)
      ? detail.batch.slice(0, 8).flatMap((entry) => {
          const sibling = asRecord(entry);
          return sibling && typeof sibling.id === "string" && sibling.id && sibling.id.length <= 80 && jobLink(sibling.url)
            ? [{ id: sibling.id, url: jobLink(sibling.url), favorite: sibling.favorite === true }]
            : [];
        })
      : [],
    costCredits: jobNullableCount(detail.costCredits, 1000),
    durationMs: jobNullableCount(detail.durationMs, 3_600_000),
  };
};

/**
 * Palette et polices d'un kit reçues de l'API : une entrée hors forme
 * (hex invalide, rôle inconnu, texte démesuré) est écartée au lieu de
 * casser la page du kit. Mêmes bornes larges que le serveur.
 */
const cleanKitPalette = (palette: unknown): PaletteColor[] => {
  if (!Array.isArray(palette)) return [];
  const roles = ["primary", "secondary", "text", "background"];
  const text = (value: unknown, max: number) =>
    typeof value === "string" && value.length <= max ? value : "";
  return palette.slice(0, 16).flatMap((entry) => {
    if (!entry || typeof entry !== "object") return [];
    const color = entry as Record<string, unknown>;
    if (typeof color.hex !== "string" || !/^#?[0-9a-f]{3}([0-9a-f]{3})?$/i.test(color.hex.trim())) return [];
    if (typeof color.role !== "string" || !roles.includes(color.role)) return [];
    return [{ hex: color.hex, rgb: text(color.rgb, 20), cmyk: text(color.cmyk, 24), role: color.role }];
  });
};

const cleanKitFonts = (fonts: unknown): BrandKit["fonts"] => {
  if (!Array.isArray(fonts)) return [];
  const text = (value: unknown, max: number) =>
    typeof value === "string" && value.trim() && value.length <= max ? value : null;
  return fonts.slice(0, 8).flatMap((entry) => {
    if (!entry || typeof entry !== "object") return [];
    const font = entry as Record<string, unknown>;
    const id = text(font.id, 80);
    const name = text(font.name, 120);
    const license = text(font.license, 200);
    return id && name && license ? [{ id, name, license }] : [];
  });
};

/**
 * Contenu figé d'un kit reçu de l'API : un champ hors forme (type inattendu,
 * texte démesuré) retombe à null — l'écran reprend alors le projet — au lieu
 * de casser l'affichage. Mêmes bornes larges que le serveur.
 */
const cleanBrandKit = <T extends BrandKit>(kit: T): T => {
  const text = (value: unknown, max: number) =>
    typeof value === "string" && value.trim() && value.length <= max ? value : null;
  return {
    ...kit,
    name: text(kit.name, 200),
    acronym: text(kit.acronym, 60),
    meaning: text(kit.meaning, 500),
    devise: text(kit.devise, 500),
    mission: text(kit.mission, 500),
    slogan: text(kit.slogan, 500),
    palette: cleanKitPalette(kit.palette),
    fonts: cleanKitFonts(kit.fonts),
  };
};

/**
 * Spec de logo reçue de l'API : mêmes bornes que le schéma serveur. Une spec
 * hors forme (couleurs absentes, énumération inconnue, nombres absurdes) est
 * ramenée champ par champ à la spec par défaut au lieu de casser l'aperçu
 * recomposé depuis la spec dans la grille des logos.
 */
const cleanLogoSpec = (raw: unknown): LogoSpec => {
  const spec = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const colors = (spec.colors && typeof spec.colors === "object" ? spec.colors : {}) as Record<string, unknown>;
  const hex = (value: unknown, fallback: string) =>
    typeof value === "string" && /^#[0-9a-f]{6}$/i.test(value.trim()) ? value.trim().toLowerCase() : fallback;
  const text = (value: unknown, max: number, fallback: string) =>
    typeof value === "string" && value.trim() && value.trim().length <= max ? value.trim() : fallback;
  const num = (value: unknown, min: number, max: number, fallback: number) =>
    typeof value === "number" && Number.isFinite(value) && value >= min && value <= max ? value : fallback;
  const oneOf = <T extends string>(value: unknown, allowed: readonly T[], fallback: T): T =>
    typeof value === "string" && (allowed as readonly string[]).includes(value) ? (value as T) : fallback;
  return {
    type: oneOf(spec.type, ["WORDMARK", "MONOGRAM", "ICON_TEXT", "EMBLEM"] as const, "ICON_TEXT"),
    text: text(spec.text, 40, "Ma marque"),
    tagline: typeof spec.tagline === "string" && spec.tagline.trim().length <= 60 ? spec.tagline.trim() : "",
    fontId: text(spec.fontId, 80, "montserrat"),
    fontWeight: Math.round(num(spec.fontWeight, 100, 1000, 700)),
    letterSpacing: num(spec.letterSpacing, -0.1, 0.5, 0),
    uppercase: spec.uppercase === true,
    iconId: typeof spec.iconId === "string" && spec.iconId.trim() && spec.iconId.length <= 80 ? spec.iconId : null,
    iconScale: num(spec.iconScale, 0.5, 1.5, 1),
    iconFrame: oneOf(spec.iconFrame, ["none", "circle", "rounded", "hexagon"] as const, "circle"),
    layout: oneOf(spec.layout, ["horizontal", "vertical", "icon", "text"] as const, "horizontal"),
    colors: {
      primary: hex(colors.primary, "#0f766e"),
      secondary: hex(colors.secondary, "#f59e0b"),
      text: hex(colors.text, "#0f172a"),
      background: hex(colors.background, "#ffffff"),
    },
  };
};

const cleanLogoVersion = (version: LogoVersion): LogoVersion => ({
  ...version,
  label: typeof version.label === "string" && version.label.length <= 200 ? version.label : null,
  spec: cleanLogoSpec(version.spec),
  ...(typeof version.svg === "string" && version.svg.length <= 5_000_000 ? { svg: version.svg } : { svg: undefined }),
});

/**
 * Historique du projet, variantes de logo et fichiers de signature reçus de
 * l'API : mêmes bornes que le serveur. Une entrée d'historique sans
 * identifiant ou libellé est écartée ; des variantes sans SVG valide ou une
 * signature illisible sont dites en clair (502) plutôt qu'affichées ou
 * copiées telles quelles.
 */
const cleanProjectActivity = (raw: unknown) =>
  (Array.isArray(raw) ? raw.slice(0, 50) : []).flatMap((entry) => {
    const item = asRecord(entry);
    if (!item) return [];
    const id = cleanText(item.id, 80);
    const action = cleanText(item.action, 300);
    if (!id || !action) return [];
    return [
      {
        id,
        actor: cleanText(item.actor, 120) || "Système",
        action,
        createdAt:
          typeof item.createdAt === "string" &&
          item.createdAt.length <= 40 &&
          !Number.isNaN(Date.parse(item.createdAt))
            ? item.createdAt
            : "",
      },
    ];
  });

const LOGO_VARIANT_IDS = ["color", "black", "white", "icon", "horizontal", "vertical"] as const;

const cleanLogoVariants = (raw: unknown) => {
  const data = asRecord(raw) ?? {};
  const seen = new Set<string>();
  const variants = (Array.isArray(data.variants) ? data.variants.slice(0, 12) : []).flatMap((entry) => {
    const variant = asRecord(entry);
    if (
      !variant ||
      typeof variant.id !== "string" ||
      !(LOGO_VARIANT_IDS as readonly string[]).includes(variant.id) ||
      seen.has(variant.id) ||
      typeof variant.svg !== "string" ||
      variant.svg.length > 5_000_000 ||
      !variant.svg.trimStart().startsWith("<svg")
    ) {
      return [];
    }
    seen.add(variant.id);
    return [
      {
        id: variant.id,
        file:
          typeof variant.file === "string" && /^[a-z0-9-]{1,40}$/.test(variant.file)
            ? variant.file
            : variant.id,
        dark: variant.dark === true,
        svg: variant.svg,
      },
    ];
  });
  const versionId = cleanText(data.versionId, 80);
  if (!versionId || variants.length === 0)
    throw problem(502, "Réponse illisible", "INVALID_RESPONSE", "Les variantes du logo reçues du serveur sont illisibles, réessayez.");
  return { versionId, variants };
};

const cleanSignatureHtml = (raw: unknown) => {
  const data = asRecord(raw) ?? {};
  const html = typeof data.html === "string" && data.html.length <= 2_000_000 ? data.html : "";
  if (!html)
    throw problem(502, "Réponse illisible", "INVALID_RESPONSE", "La signature e-mail reçue du serveur est illisible, réessayez.");
  return { html, text: cleanText(data.text, 10_000) };
};

const cleanSignatureFile = (raw: unknown) => {
  const data = asRecord(raw) ?? {};
  const url =
    typeof data.url === "string" && data.url.length <= 4_096 && /^https?:\/\//.test(data.url)
      ? data.url
      : "";
  if (!url)
    throw problem(502, "Réponse illisible", "INVALID_RESPONSE", "Le lien du fichier de signature reçu du serveur est illisible, réessayez.");
  return {
    url,
    expiresAt:
      typeof data.expiresAt === "string" &&
      data.expiresAt.length <= 40 &&
      !Number.isNaN(Date.parse(data.expiresAt))
        ? data.expiresAt
        : "",
  };
};

const cleanLogo = <T extends Logo>(logo: T): T => ({
  ...logo,
  current: logo.current ? cleanLogoVersion(logo.current) : logo.current,
});

/**
 * Projet reçu de l'API : brief, nom retenu, avancement et aperçu validés
 * champ par champ (mêmes bornes que le serveur) au lieu de casser la carte
 * projet ou l'éditeur du brief sur une valeur hors forme (values.map,
 * previewSpec.colors absent, lien de vérification non https).
 */
const cleanBrief = (raw: unknown): Brief | null => {
  if (!raw || typeof raw !== "object") return null;
  const brief = raw as Record<string, unknown>;
  const text = (value: unknown, max: number) => (typeof value === "string" && value.length <= max ? value : "");
  const tags = (value: unknown, maxItems: number) =>
    Array.isArray(value)
      ? value.filter((item): item is string => typeof item === "string" && !!item.trim() && item.length <= 40).slice(0, maxItems)
      : [];
  const languages = Array.isArray(brief.languages)
    ? [...new Set(brief.languages.filter((item): item is string => item === "fr" || item === "en"))]
    : [];
  const styles = ["DESCRIPTIVE", "INVENTED", "COMPOUND", "METAPHORICAL", "ACRONYM", "PROPER"];
  return {
    sector: text(brief.sector, 120),
    mission: text(brief.mission, 500),
    values: tags(brief.values, 10),
    audience: text(brief.audience, 300),
    languages: languages.length ? languages : ["fr"],
    nameStyles: Array.isArray(brief.nameStyles)
      ? [...new Set(brief.nameStyles.filter((item): item is Brief["nameStyles"][number] => typeof item === "string" && styles.includes(item)))]
      : [],
    maxLength:
      Number.isInteger(brief.maxLength) && (brief.maxLength as number) >= 3 && (brief.maxLength as number) <= 30
        ? (brief.maxLength as number)
        : null,
    mustInclude: tags(brief.mustInclude, 10),
    mustAvoid: tags(brief.mustAvoid, 20),
    tone: text(brief.tone, 40),
  };
};

const cleanChosenName = (raw: unknown): NameSuggestion | null => {
  if (!raw || typeof raw !== "object") return null;
  const name = raw as Record<string, unknown>;
  if (typeof name.id !== "string" || !name.id || typeof name.value !== "string" || !name.value.trim()) return null;
  const text = (value: unknown, max: number) => (typeof value === "string" && value.length <= max ? value : "");
  const styles = ["DESCRIPTIVE", "INVENTED", "COMPOUND", "METAPHORICAL", "ACRONYM", "PROPER"];
  const kinds = ["DOMAIN", "SOCIAL", "APP_STORE", "TRADEMARK", "PHONETIC"];
  const statuses = ["AVAILABLE", "TAKEN", "UNKNOWN"];
  return {
    id: name.id,
    projectId: text(name.projectId, 80),
    value: name.value.slice(0, 120),
    acronym: typeof name.acronym === "string" && name.acronym.length <= 40 ? name.acronym : null,
    meaning: text(name.meaning, 600),
    style: (typeof name.style === "string" && styles.includes(name.style) ? name.style : "DESCRIPTIVE") as NameSuggestion["style"],
    pronunciation: typeof name.pronunciation === "string" && name.pronunciation.length <= 120 ? name.pronunciation : null,
    score: Number.isInteger(name.score) && (name.score as number) >= 0 && (name.score as number) <= 100 ? (name.score as number) : null,
    isFavorite: name.isFavorite === true,
    isRejected: name.isRejected === true,
    votes: Number.isInteger(name.votes) && Math.abs(name.votes as number) <= 100_000 ? (name.votes as number) : 0,
    myVote: name.myVote === 1 || name.myVote === -1 ? name.myVote : 0,
    checks: Array.isArray(name.checks)
      ? name.checks.slice(0, 20).flatMap((entry) => {
          if (!entry || typeof entry !== "object") return [];
          const check = entry as Record<string, unknown>;
          if (typeof check.kind !== "string" || !kinds.includes(check.kind)) return [];
          if (typeof check.status !== "string" || !statuses.includes(check.status)) return [];
          return [{
            kind: check.kind as NameSuggestion["checks"][number]["kind"],
            target: text(check.target, 200),
            status: check.status as NameSuggestion["checks"][number]["status"],
            ...(typeof check.url === "string" && check.url.length <= 500 && check.url.startsWith("https://") ? { url: check.url } : {}),
            checkedAt: text(check.checkedAt, 40),
          }];
        })
      : [],
    createdAt: text(name.createdAt, 40),
  };
};


/** Nom reçu hors forme (sans identifiant ni valeur) : réponse illisible dite en clair. */
const cleanNameOrThrow = (raw: unknown): NameSuggestion => {
  const name = cleanChosenName(raw);
  if (!name) throw problem(502, "Réponse illisible", "INVALID_RESPONSE", "Le nom reçu du serveur est illisible, réessayez.");
  return name;
};

/**
 * Slogan reçu de l'API : mêmes bornes que le serveur (texte 300, type et ton
 * dans les énumérations). Une entrée sans identifiant ni texte est écartée
 * des listes au lieu de casser l'écran des slogans.
 */
const cleanSlogan = (raw: unknown): Slogan | null => {
  if (!raw || typeof raw !== "object") return null;
  const slogan = raw as Record<string, unknown>;
  if (typeof slogan.id !== "string" || !slogan.id || typeof slogan.text !== "string" || !slogan.text.trim()) return null;
  const kinds = ["SLOGAN", "DEVISE", "MISSION"];
  const tones = ["INSPIRING", "INSTITUTIONAL", "CATCHY", "ENGAGED"];
  const text = (value: unknown, max: number) => (typeof value === "string" && value.length <= max ? value : "");
  return {
    id: slogan.id,
    projectId: text(slogan.projectId, 80),
    text: slogan.text.slice(0, 300),
    kind: (typeof slogan.kind === "string" && kinds.includes(slogan.kind) ? slogan.kind : "SLOGAN") as Slogan["kind"],
    tone: (typeof slogan.tone === "string" && tones.includes(slogan.tone) ? slogan.tone : null) as Slogan["tone"],
    isFavorite: slogan.isFavorite === true,
    isChosen: slogan.isChosen === true,
    createdAt: text(slogan.createdAt, 40),
  };
};

const cleanSloganOrThrow = (raw: unknown): Slogan => {
  const slogan = cleanSlogan(raw);
  if (!slogan) throw problem(502, "Réponse illisible", "INVALID_RESPONSE", "Le slogan reçu du serveur est illisible, réessayez.");
  return slogan;
};

const cleanProject = (project: Project): Project => {
  const progress = (project.progress && typeof project.progress === "object" ? project.progress : {}) as Record<string, unknown>;
  return {
    ...project,
    title: typeof project.title === "string" && project.title.length <= 200 ? project.title : "",
    brief: cleanBrief(project.brief),
    chosenName: cleanChosenName(project.chosenName),
    progress: {
      brief: progress.brief === true,
      name: progress.name === true,
      logo: progress.logo === true,
      signatures: progress.signatures === true,
      kit: progress.kit === true,
      site: progress.site === true,
    },
    previewSpec: project.previewSpec ? cleanLogoSpec(project.previewSpec) : null,
  };
};

/**
 * Données de signature reçues de l'API : mêmes bornes que les schémas
 * serveur. Un champ hors forme est ramené à un repli vide du type au lieu
 * de casser l'écran des signatures (phones.map, socials.map, énumérations).
 */
const cleanSignatureData = (kind: Signature["kind"], raw: unknown): Signature["data"] => {
  const data = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const text = (value: unknown, max: number) =>
    typeof value === "string" && value.trim().length <= max ? value.trim() : "";
  const oneOf = <T extends string>(value: unknown, allowed: readonly T[], fallback: T): T =>
    typeof value === "string" && (allowed as readonly string[]).includes(value) ? (value as T) : fallback;
  const ink = oneOf(data.ink, ["blue", "violet", "red", "black"] as const, "blue");
  if (kind === "STAMP") {
    const stamp: StampData = {
      shape: oneOf(data.shape, ["round", "oval", "rectangle"] as const, "round"),
      ringText: text(data.ringText, 60),
      bottomText: text(data.bottomText, 40),
      centerText: text(data.centerText, 80),
      centerMode: oneOf(data.centerMode, ["acronym", "title", "logo"] as const, "acronym"),
      ink,
      inkEffect: data.inkEffect === true,
    };
    return stamp;
  }
  if (kind === "HANDWRITTEN") {
    const handwritten: HandwrittenData = {
      text: text(data.text, 40),
      fontId: text(data.fontId, 80) || "montserrat",
      ink,
      ...(typeof data.strokes === "string" &&
      data.strokes.length <= 50_000 &&
      /^[MLQCZ0-9.,\s-]*$/i.test(data.strokes)
        ? { strokes: data.strokes }
        : {}),
    };
    return handwritten;
  }
  const email: EmailSignatureData = {
    fullName: text(data.fullName, 80),
    jobTitle: text(data.jobTitle, 80),
    phones: Array.isArray(data.phones)
      ? data.phones.slice(0, 3).flatMap((phone) => {
          const cleaned = text(phone, 30);
          return cleaned ? [cleaned] : [];
        })
      : [],
    email: text(data.email, 120),
    website: text(data.website, 120),
    address: text(data.address, 160),
    socials: Array.isArray(data.socials)
      ? data.socials.slice(0, 8).flatMap((entry) => {
          if (!entry || typeof entry !== "object") return [];
          const social = entry as Record<string, unknown>;
          const network = text(social.network, 30);
          const url = text(social.url, 200);
          return network || url ? [{ network, url }] : [];
        })
      : [],
    photoUrl: text(data.photoUrl, 500),
    legal: text(data.legal, 400),
    ...(text(data.bannerUrl, 500) ? { bannerUrl: text(data.bannerUrl, 500) } : {}),
    ...(text(data.bannerLink, 500) ? { bannerLink: text(data.bannerLink, 500) } : {}),
  };
  return email;
};

const cleanSignature = <T extends Signature>(signature: T): T => ({
  ...signature,
  data: cleanSignatureData(signature.kind, signature.data),
});

/**
 * Contenu de site reçu de l'API : mêmes bornes que le schéma serveur.
 * Une section ou un champ hors forme est écarté ou ramené à un repli sûr
 * au lieu de casser l'éditeur (sections.map, couleurs, polices).
 */
const cleanSiteContent = (raw: unknown): SiteContent => {
  const root = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const obj = (value: unknown) =>
    (value && typeof value === "object" ? value : {}) as Record<string, unknown>;
  const text = (value: unknown, max: number) =>
    typeof value === "string" && value.length <= max ? value : "";
  const color = (value: unknown, fallback: string) =>
    typeof value === "string" && /^#[0-9a-f]{3}([0-9a-f]{3})?$/i.test(value.trim())
      ? value.trim()
      : fallback;
  const font = (value: unknown, fallbackId: string, fallbackWeight: number) => {
    const f = obj(value);
    return {
      id: typeof f.id === "string" && /^[a-z0-9-]{1,60}$/.test(f.id) ? f.id : fallbackId,
      weight:
        Number.isInteger(f.weight) && (f.weight as number) >= 100 && (f.weight as number) <= 900
          ? (f.weight as number)
          : fallbackWeight,
    };
  };
  const image = (value: unknown): SiteImage | null => {
    const img = obj(value);
    if (img.kind === "media" && typeof img.id === "string" && img.id.length <= 64 && img.id)
      return { kind: "media", id: img.id, alt: text(img.alt, 160) };
    if (img.kind === "mockup" && typeof img.scene === "string" && /^[a-z]{2,20}$/.test(img.scene))
      return { kind: "mockup", scene: img.scene };
    return null;
  };
  const items = <T,>(value: unknown, max: number, clean: (entry: Record<string, unknown>) => T | null): T[] =>
    Array.isArray(value)
      ? value.slice(0, max).flatMap((entry) => {
          const cleaned = entry && typeof entry === "object" ? clean(entry as Record<string, unknown>) : null;
          return cleaned ? [cleaned] : [];
        })
      : [];
  const seen = new Set<string>();
  const sections: SiteSection[] = (Array.isArray(root.sections) ? root.sections : [])
    .slice(0, 7)
    .flatMap((entry): SiteSection[] => {
      if (!entry || typeof entry !== "object") return [];
      const section = entry as Record<string, unknown>;
      const type = section.type;
      if (typeof type !== "string" || seen.has(type)) return [];
      const base = { visible: section.visible !== false, title: text(section.title, 120) };
      switch (type) {
        case "hero":
          seen.add(type);
          return [{ ...base, type, subtitle: text(section.subtitle, 240), cta: text(section.cta, 40),
            ctaTarget: section.ctaTarget === "whatsapp" || section.ctaTarget === "services" ? section.ctaTarget : "contact",
            image: image(section.image) }];
        case "about":
          seen.add(type);
          return [{ ...base, type, text: text(section.text, 3000),
            values: (Array.isArray(section.values) ? section.values : []).slice(0, 8)
              .filter((v): v is string => typeof v === "string" && v.length <= 60) }];
        case "services":
          seen.add(type);
          return [{ ...base, type, intro: text(section.intro, 400),
            items: items(section.items, 12, (item) => ({
              title: text(item.title, 80), text: text(item.text, 400),
              icon: typeof item.icon === "string" && /^[a-z0-9-]{1,40}$/.test(item.icon) ? item.icon : "sparkles",
            })) }];
        case "gallery":
          seen.add(type);
          return [{ ...base, type,
            images: (Array.isArray(section.images) ? section.images : []).slice(0, 16)
              .flatMap((img) => { const cleaned = image(img); return cleaned ? [cleaned] : []; }) }];
        case "testimonials":
          seen.add(type);
          return [{ ...base, type, items: items(section.items, 12, (item) => ({
            quote: text(item.quote, 600), author: text(item.author, 80), role: text(item.role, 80) })) }];
        case "faq":
          seen.add(type);
          return [{ ...base, type, items: items(section.items, 16, (item) => ({
            question: text(item.question, 200), answer: text(item.answer, 1200) })) }];
        case "contact":
          seen.add(type);
          return [{ ...base, type, text: text(section.text, 400), form: section.form !== false }];
        default:
          return [];
      }
    });
  const colors = obj(root.colors);
  const fonts = obj(root.fonts);
  const contact = obj(root.contact);
  const socialRaw = obj(root.social);
  const seo = obj(root.seo);
  return {
    language: root.language === "en" ? "en" : "fr",
    theme: SITE_THEMES.includes(root.theme as SiteContent["theme"]) ? (root.theme as SiteContent["theme"]) : "modern",
    colors: {
      primary: color(colors.primary, "#111827"),
      secondary: color(colors.secondary, "#f59e0b"),
      text: color(colors.text, "#111827"),
      background: color(colors.background, "#ffffff"),
    },
    fonts: { heading: font(fonts.heading, "montserrat", 700), body: font(fonts.body, "inter", 400) },
    sections,
    contact: {
      phone: text(contact.phone, 40), whatsapp: text(contact.whatsapp, 40),
      email: text(contact.email, 200), address: text(contact.address, 300), hours: text(contact.hours, 300),
    },
    social: Object.fromEntries(
      SITE_SOCIALS.flatMap((key) => {
        const value = text(socialRaw[key], 300);
        return value ? [[key, value]] : [];
      }),
    ),
    seo: { title: text(seo.title, 120), description: text(seo.description, 300) },
    credit: root.credit !== false,
  };
};

/**
 * Enveloppe du site, médias, messages et identité reçus de l'API : mêmes
 * bornes que le serveur. Adresse à sa forme canonique, compteurs jamais
 * négatifs, liens http(s) seulement (jamais un schéma quelconque posé
 * dans un lien ou une image), messages bornés comme à la réception.
 */
const cleanSiteLink = (value: unknown) =>
  typeof value === "string" && value.length <= 2048 && /^https?:\/\//.test(value) ? value : "";
const cleanCount = (value: unknown) =>
  Number.isInteger(value) && (value as number) >= 0 ? (value as number) : 0;
const cleanIso = (value: unknown) =>
  typeof value === "string" && value.length <= 40 && !Number.isNaN(Date.parse(value)) ? value : null;

const cleanWebsiteMedia = (raw: unknown): WebsiteMedia | null => {
  const media = asRecord(raw);
  if (!media || typeof media.id !== "string" || !media.id || media.id.length > 80) return null;
  const url =
    typeof media.url === "string" &&
    (/^https?:\/\//.test(media.url) && media.url.length <= 2048
      ? media.url
      : /^data:image\/(png|jpeg|webp);base64,/.test(media.url) && media.url.length <= 5_600_000
        ? media.url
        : "");
  if (!url) return null;
  return {
    id: media.id,
    url,
    alt: cleanText(media.alt, 160),
    mimeType: cleanOneOf(media.mimeType, ["image/png", "image/jpeg", "image/webp"] as const, "image/png"),
    sizeBytes:
      Number.isInteger(media.sizeBytes) && (media.sizeBytes as number) >= 0 && (media.sizeBytes as number) <= 4 * 1024 * 1024
        ? (media.sizeBytes as number)
        : 0,
  };
};

const cleanWebsite = (raw: unknown): Website | null => {
  const site = asRecord(raw);
  if (!site || typeof site.id !== "string" || !site.id || site.id.length > 80) return null;
  const slug = cleanText(site.slug, 48);
  return {
    id: site.id,
    projectId: cleanText(site.projectId, 80),
    slug: /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug) ? slug : "",
    logoId: cleanNullableText(site.logoId, 80) || null,
    content: cleanSiteContent(site.content),
    published: site.published === true,
    publishedAt: cleanIso(site.publishedAt),
    dirty: site.dirty === true,
    views: cleanCount(site.views),
    url: cleanSiteLink(site.url),
    formUrl: cleanSiteLink(site.formUrl),
    assetsUrl: cleanSiteLink(site.assetsUrl),
    media: (Array.isArray(site.media) ? site.media.slice(0, 24) : []).flatMap((entry) => {
      const cleaned = cleanWebsiteMedia(entry);
      return cleaned ? [cleaned] : [];
    }),
    unreadMessages: cleanCount(site.unreadMessages),
    displayedLogoId: cleanNullableText(site.displayedLogoId, 80) || null,
    free: site.free !== false,
    createdAt: cleanIso(site.createdAt) ?? "",
    updatedAt: cleanIso(site.updatedAt) ?? "",
  };
};

const cleanWebsiteOrThrow = (raw: unknown): Website => {
  const site = cleanWebsite(raw);
  if (!site) throw problem(502, "Réponse illisible", "INVALID_RESPONSE", "Le site reçu du serveur est illisible, réessayez.");
  return site;
};

const cleanWebsiteMessage = (raw: unknown): WebsiteMessage | null => {
  const message = asRecord(raw);
  if (!message || typeof message.id !== "string" || !message.id || message.id.length > 80) return null;
  return {
    id: message.id,
    websiteId: cleanText(message.websiteId, 80),
    name: cleanText(message.name, 120),
    email: cleanNullableText(message.email, 200) || null,
    phone: cleanNullableText(message.phone, 40) || null,
    message: cleanText(message.message, 4000),
    readAt: cleanIso(message.readAt),
    createdAt: cleanIso(message.createdAt) ?? "",
  };
};

const cleanWebsiteBrand = (raw: unknown): WebsiteBrand => {
  const brand = asRecord(raw) ?? {};
  const assets = asRecord(brand.assets) ?? {};
  const colors = asRecord(assets.colors) ?? {};
  const hex = (value: unknown, fallback: string) =>
    typeof value === "string" && /^#[0-9a-f]{6}$/i.test(value.trim()) ? value.trim() : fallback;
  const asset = (value: unknown) => {
    const entry = asRecord(value) ?? {};
    const dimension = (entryValue: unknown) =>
      typeof entryValue === "number" && Number.isFinite(entryValue) && entryValue >= 0 && entryValue <= 10_000
        ? entryValue
        : 0;
    return {
      svg: typeof entry.svg === "string" && entry.svg.length <= 5_000_000 ? entry.svg : "",
      width: dimension(entry.width),
      height: dimension(entry.height),
    };
  };
  const assetSet = (value: unknown) => {
    const set = asRecord(value) ?? {};
    return { color: asset(set.color), white: asset(set.white), black: asset(set.black) };
  };
  return {
    name: cleanText(brand.name, 200),
    logoId: cleanText(brand.logoId, 80),
    assets: {
      logo: assetSet(assets.logo),
      mark: assetSet(assets.mark),
      colors: {
        primary: hex(colors.primary, "#111827"),
        secondary: hex(colors.secondary, "#f59e0b"),
        background: hex(colors.background, "#ffffff"),
      },
      name: cleanText(assets.name, 200),
    },
  };
};


/**
 * Création Studio reçue de l'API : mêmes bornes que le schéma serveur
 * (30 pages, 300 éléments/page, dimensions 16–20 000). Une page ou un
 * élément hors forme est écarté, un document illisible repart sur une page
 * blanche aux dimensions de la création — jamais d'écran vide ni de plantage
 * de l'éditeur (pages.map, elements.map).
 */
const cleanStudioDoc = (raw: unknown, fallbackWidth: unknown, fallbackHeight: unknown): DesignDoc => {
  const root = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const dimension = (value: unknown, fallback: unknown) =>
    typeof value === "number" && Number.isFinite(value) && value >= 16 && value <= 20_000
      ? value
      : typeof fallback === "number" && Number.isFinite(fallback) && fallback >= 16 && fallback <= 20_000
        ? fallback
        : 1080;
  const width = dimension(root.width, fallbackWidth);
  const height = dimension(root.height, fallbackHeight);
  const printRaw = (root.print && typeof root.print === "object" ? root.print : null) as
    | Record<string, unknown>
    | null;
  const printNum = (value: unknown, min: number, max: number) =>
    typeof value === "number" && Number.isFinite(value) && value >= min && value <= max ? value : null;
  const print =
    printRaw &&
    printNum(printRaw.widthMm, 10, 5000) !== null &&
    printNum(printRaw.heightMm, 10, 5000) !== null &&
    printNum(printRaw.bleedMm, 0, 20) !== null
      ? {
          widthMm: printRaw.widthMm as number,
          heightMm: printRaw.heightMm as number,
          bleedMm: printRaw.bleedMm as number,
        }
      : null;
  const elementTypes = new Set(["text", "shape", "icon", "image", "svg"]);
  // Mêmes bornes que le schéma serveur pour les champs lus par l'éditeur :
  // un élément hors forme est écarté plutôt que de planter le rendu
  // (texte non textuel, image sans source, SVG démesuré…).
  const numIn = (value: unknown, min: number, max: number) =>
    typeof value === "number" && Number.isFinite(value) && value >= min && value <= max;
  const hex = (value: unknown) => typeof value === "string" && /^#[0-9a-fA-F]{6}$/.test(value);
  const paintOk = (value: unknown) => {
    if (!value || typeof value !== "object") return false;
    const paint = value as Record<string, unknown>;
    if (paint.type === "none") return true;
    if (paint.type === "solid") return hex(paint.color);
    if (paint.type === "pattern") {
      return (
        numIn(paint.tileWidth, 0.1, 1000) &&
        numIn(paint.tileHeight, 0.1, 1000) &&
        (paint.rotation === undefined || numIn(paint.rotation, -180, 180)) &&
        (paint.flip === undefined || typeof paint.flip === "boolean") &&
        (paint.skew === undefined || numIn(paint.skew, -20, 20)) &&
        Array.isArray(paint.shapes) &&
        paint.shapes.length >= 1 &&
        paint.shapes.length <= 256 &&
        // Même budget de sommets que le serveur : forme, points et trous.
        paint.shapes.reduce((sum: number, shape: unknown) => {
          if (!shape || typeof shape !== "object") return sum + 4097;
          const s = shape as Record<string, unknown>;
          const pts = Array.isArray(s.points) ? s.points.length : 0;
          const holes = Array.isArray(s.holes)
            ? s.holes.reduce((acc: number, hole: unknown) => acc + (Array.isArray(hole) ? hole.length : 4097), 0)
            : 0;
          return sum + 1 + pts + holes;
        }, 0) <= 4096 &&
        paint.shapes.every((shape) => {
          if (!shape || typeof shape !== "object") return false;
          const s = shape as Record<string, unknown>;
          return (
            (s.kind === "rect" || s.kind === "ellipse" || s.kind === "polygon") &&
            numIn(s.x, -1000, 2000) && numIn(s.y, -1000, 2000) &&
            numIn(s.width, 0, 2000) && numIn(s.height, 0, 2000) &&
            (s.color == null || hex(s.color)) &&
            (s.strokeColor == null || hex(s.strokeColor)) &&
            (s.opacity === undefined || numIn(s.opacity, 0, 1)) &&
            (s.strokeWidth === undefined || numIn(s.strokeWidth, 0, 200)) &&
            (s.points === undefined ||
              (Array.isArray(s.points) && s.points.length <= 24 &&
                s.points.every((pt) => Array.isArray(pt) && numIn(pt[0], -1000, 2000) && numIn(pt[1], -1000, 2000)))) &&
            (s.holes === undefined ||
              (Array.isArray(s.holes) && s.holes.length <= 8 &&
                s.holes.every((hole) => Array.isArray(hole) && hole.length >= 2 && hole.length <= 24 &&
                  hole.every((pt) => Array.isArray(pt) && numIn(pt[0], -1000, 2000) && numIn(pt[1], -1000, 2000))))) &&
            (s.evenOdd === undefined || typeof s.evenOdd === "boolean")
          );
        })
      );
    }
    if (paint.type === "linear" || paint.type === "radial") {
      return (
        Array.isArray(paint.stops) &&
        paint.stops.length >= 2 &&
        paint.stops.length <= 8 &&
        paint.stops.every(
          (stop) =>
            stop &&
            typeof stop === "object" &&
            numIn((stop as Record<string, unknown>).offset, 0, 1) &&
            hex((stop as Record<string, unknown>).color),
        )
      );
    }
    return false;
  };
  const elementOk = (e: Record<string, unknown>) => {
    if (
      typeof e.id !== "string" ||
      e.id.length === 0 ||
      e.id.length > 64 ||
      typeof e.type !== "string" ||
      !elementTypes.has(e.type) ||
      !numIn(e.x, -100_000, 100_000) ||
      !numIn(e.y, -100_000, 100_000) ||
      !numIn(e.width, 0.1, 100_000) ||
      !numIn(e.height, 0.1, 100_000) ||
      !numIn(e.rotation, -3600, 3600) ||
      !numIn(e.opacity, 0, 1) ||
      // Découpes PDF : mêmes bornes que le schéma serveur.
      !(e.clips === undefined ||
        (Array.isArray(e.clips) && e.clips.length <= 4 &&
          e.clips.every((clip) => !!clip && typeof clip === "object" &&
            Array.isArray((clip as Record<string, unknown>).paths) &&
            ((clip as Record<string, unknown>).paths as unknown[]).length >= 1 &&
            ((clip as Record<string, unknown>).paths as unknown[]).length <= 8 &&
            ((clip as Record<string, unknown>).paths as unknown[]).every((path) =>
              Array.isArray(path) && path.length >= 3 && path.length <= 240 &&
              path.every((pt) => Array.isArray(pt) && numIn(pt[0], -2, 3) && numIn(pt[1], -2, 3))) &&
            ((clip as Record<string, unknown>).evenOdd === undefined ||
              typeof (clip as Record<string, unknown>).evenOdd === "boolean"))))
    ) {
      return false;
    }
    switch (e.type) {
      case "text":
        return (
          typeof e.text === "string" &&
          e.text.length <= 5000 &&
          typeof e.fontId === "string" &&
          e.fontId.length <= 80 &&
          numIn(e.fontWeight, 100, 1000) &&
          numIn(e.fontSize, 1, 5000) &&
          numIn(e.letterSpacing, -0.5, 2) &&
          numIn(e.lineHeight, 0.5, 4) &&
          ["left", "center", "right"].includes(e.align as string) &&
          typeof e.uppercase === "boolean" &&
          paintOk(e.fill)
        );
      case "shape":
        return (
          ["rect", "ellipse", "triangle", "polygon", "star", "line", "arrow", "blob", "arch", "cube", "sphere", "cylinder", "cone", "pyramid", "torus"].includes(
            e.shape as string,
          ) &&
          paintOk(e.fill) &&
          (e.points === undefined ||
            (Array.isArray(e.points) &&
              e.points.length >= 2 &&
              e.points.length <= 240 &&
              e.points.every((pt) => Array.isArray(pt) && numIn(pt[0], 0, 1) && numIn(pt[1], 0, 1)))) &&
          (e.open === undefined || typeof e.open === "boolean") &&
          (e.evenOdd === undefined || typeof e.evenOdd === "boolean") &&
          (e.holes === undefined ||
            (Array.isArray(e.holes) && e.holes.length <= 24 &&
              e.holes.every((hole) => Array.isArray(hole) && hole.length >= 2 && hole.length <= 240 &&
                hole.every((pt) => Array.isArray(pt) && numIn(pt[0], 0, 1) && numIn(pt[1], 0, 1)))))
        );
      case "icon":
        return (
          typeof e.iconId === "string" &&
          e.iconId.length <= 80 &&
          Array.isArray(e.node) &&
          e.node.length <= 40 &&
          hex(e.color) &&
          numIn(e.strokeWidth, 0.1, 12)
        );
      case "image":
        return (
          typeof e.src === "string" &&
          e.src.length <= 5_600_000 &&
          /^data:image\/(png|jpeg|gif);base64,/.test(e.src) &&
          numIn(e.naturalWidth, 0.1, 100_000) &&
          numIn(e.naturalHeight, 0.1, 100_000) &&
          ["cover", "contain"].includes(e.fit as string) &&
          ["none", "circle", "rounded", "arch", "blob"].includes(e.mask as string)
        );
      case "svg":
        return (
          typeof e.svg === "string" &&
          e.svg.length <= 500_000 &&
          ["logo", "stamp", "graphic", "drawing", "model3d", "library3d"].includes(e.source as string)
        );
      default:
        return false;
    }
  };
  const pages = (Array.isArray(root.pages) ? root.pages : [])
    .slice(0, 30)
    .flatMap((entry, index) => {
      if (!entry || typeof entry !== "object") return [];
      const page = entry as Record<string, unknown>;
      const background = (page.background && typeof page.background === "object"
        ? page.background
        : {}) as Record<string, unknown>;
      const elements = (Array.isArray(page.elements) ? page.elements : [])
        .slice(0, 300)
        .filter(
          (el) => !!el && typeof el === "object" && elementOk(el as Record<string, unknown>),
        ) as DesignDoc["pages"][number]["elements"];
      return [{
        id: typeof page.id === "string" && /^[\w-]{1,40}$/.test(page.id) ? page.id : `p${index + 1}`,
        ...(typeof page.name === "string" && page.name.length <= 120 ? { name: page.name } : {}),
        ...(typeof page.notes === "string" && page.notes.length <= 2000 ? { notes: page.notes } : {}),
        ...(page.hidden === true ? { hidden: true } : {}),
        ...(page.locked === true ? { locked: true } : {}),
        background: (paintOk(background)
          ? background
          : { type: "solid", color: "#ffffff" }) as DesignDoc["pages"][number]["background"],
        elements,
      }];
    });
  return {
    version: 1,
    width,
    height,
    print,
    pages: pages.length
      ? pages
      : [{ id: "p1", background: { type: "solid", color: "#ffffff" }, elements: [] }],
  };
};

const cleanStudioSummary = (design: StudioDesignSummary): StudioDesignSummary => ({
  ...design,
  name: typeof design.name === "string" && design.name.length <= 120 ? design.name : "Sans titre",
  format: typeof design.format === "string" && design.format.length <= 60 ? design.format : "custom",
  width:
    typeof design.width === "number" && Number.isFinite(design.width) && design.width >= 16 && design.width <= 20_000
      ? Math.round(design.width)
      : 1080,
  height:
    typeof design.height === "number" && Number.isFinite(design.height) && design.height >= 16 && design.height <= 20_000
      ? Math.round(design.height)
      : 1080,
  thumbnail:
    typeof design.thumbnail === "string" &&
    design.thumbnail.length <= 2_000_000 &&
    /^(data:image\/|https:\/\/)/.test(design.thumbnail)
      ? design.thumbnail
      : null,
  isFavorite: design.isFavorite === true,
  updatedAt: typeof design.updatedAt === "string" && design.updatedAt.length <= 40 ? design.updatedAt : "",
  createdAt: typeof design.createdAt === "string" && design.createdAt.length <= 40 ? design.createdAt : "",
});

const cleanStudioDesign = (design: StudioDesign): StudioDesign => ({
  ...cleanStudioSummary(design),
  doc: cleanStudioDoc(design.doc, design.width, design.height),
});

const cleanStudioVersions = (versions: StudioDesignVersion[]): StudioDesignVersion[] =>
  (Array.isArray(versions) ? versions : [])
    .slice(0, 20)
    .flatMap((version) =>
      version && typeof version.id === "string" && version.id
        ? [{
            id: version.id,
            createdAt: typeof version.createdAt === "string" ? version.createdAt : "",
            name: typeof version.name === "string" && version.name.length <= 120 ? version.name : "Sans titre",
            pageCount:
              Number.isInteger(version.pageCount) && version.pageCount >= 0 && version.pageCount <= 30
                ? version.pageCount
                : 0,
          }]
        : [],
    );

const BASE_URL = (process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:3001/api/v1").replace(/\/$/, "");

/**
 * Délai maximal d'un appel API. L'API gratuite s'endort entre deux visites :
 * laisser le temps du réveil, mais ne jamais laisser l'écran tourner sans
 * fin. Le flux SSE des jobs n'est pas concerné (réponse longue, repli sur
 * interrogation périodique à la coupure).
 */
const REQUEST_TIMEOUT_MS = 75_000;

/**
 * Bornes de taille des réponses, en plus du délai : un document Studio
 * fait au plus 14 Mo côté serveur, une photo bibliothèque 15 Mo — 32 Mio
 * laisse la marge sans laisser une réponse démesurée saturer l'onglet.
 * Session et erreurs sont de petits JSON.
 */
const MAX_JSON_BYTES = 32 * 1024 * 1024;
const MAX_BLOB_BYTES = 32 * 1024 * 1024;
const MAX_SMALL_JSON_BYTES = 64 * 1024;

/** Modules servis par l'API ; la phase 6 du planning (paiements) n'est pas encore livrée. */
const FEATURES: Record<ApiFeature, boolean> = {
  slogans: true,
  signatures: true,
  brandKits: true,
  comments: true,
  payments: false,
  moderation: true,
  smsLogin: false,
  googleLogin: Boolean(process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID),
  studioExport: true,
};

/** Action d'un module pas encore servi par l'API. */
function unavailable(): never {
  throw problem(501, "Bientôt disponible", "NOT_AVAILABLE", "Cette fonction arrive avec une prochaine version de la plateforme.");
}

/** Lecture d'un module pas encore servi : liste vide plutôt qu'une erreur à l'écran. */
const none = async <T>(): Promise<T[]> => [];

interface RequestOptions {
  method?: "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
  body?: unknown;
  idempotencyKey?: string;
  headers?: Record<string, string>;
  auth?: boolean;
  retry?: boolean;
  /** Fichier binaire plutôt que JSON. */
  blob?: boolean;
}

let refreshing: Promise<Session | null> | null = null;

async function refreshSession(): Promise<Session | null> {
  refreshing ??= (async () => {
    try {
      // Réponses API (jetons, liens signés) : jamais stockées dans le cache du navigateur.
      // Même délai borné que les requêtes : sans lui, une API qui ne répond
      // pas bloque indéfiniment toutes les requêtes en attente du refresh.
      const response = await fetch(`${BASE_URL}/auth/refresh`, {
        method: "POST",
        credentials: "include",
        cache: "no-store",
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      });
      if (!response.ok) return null;
      const session = cleanSession(await readLimitedJson(response, MAX_SMALL_JSON_BYTES));
      if (!session) return null;
      tokenStore.set(session.accessToken);
      return session;
    } catch {
      return null;
    } finally {
      setTimeout(() => (refreshing = null), 0);
    }
  })();
  return refreshing;
}

async function request<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const headers: Record<string, string> = { Accept: "application/json", ...options.headers };
  const isForm = typeof FormData !== "undefined" && options.body instanceof FormData;
  if (options.body !== undefined && !isForm) headers["Content-Type"] = "application/json";
  // Clé canonique comme côté serveur : bords trimés, espaces seuls = absente.
  const idempotencyKey = options.idempotencyKey?.trim();
  if (idempotencyKey) headers["Idempotency-Key"] = idempotencyKey;
  const token = tokenStore.get();
  if (token && options.auth !== false) headers.Authorization = `Bearer ${token}`;

  let response: Response;
  try {
    response = await fetch(`${BASE_URL}${path}`, {
      method: options.method ?? "GET",
      headers,
      credentials: "include",
      cache: "no-store",
      body: options.body === undefined ? undefined : isForm ? (options.body as FormData) : JSON.stringify(options.body),
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
  } catch {
    throw problem(
      0,
      "Serveur injoignable",
      "NETWORK",
      "Le serveur met trop de temps à répondre ou est injoignable. Réessayez dans un instant.",
    );
  }

  if (response.status === 401 && options.auth !== false && options.retry !== false) {
    const session = await refreshSession();
    if (session) return request<T>(path, { ...options, retry: false });
    tokenStore.set(null);
  }

  if (!response.ok) {
    let problem: ProblemDetails = { title: response.statusText, status: response.status };
    try {
      const parsed = (await readLimitedJson(response, MAX_SMALL_JSON_BYTES)) as ProblemDetails;
      if (parsed && typeof parsed.title === "string") problem = parsed;
    } catch {
      // Réponse non JSON ou démesurée : le statut suffit.
    }
    throw new ApiError(problem);
  }
  if (response.status === 204) return undefined as T;
  try {
    if (options.blob) return (await readLimitedBlob(response, MAX_BLOB_BYTES)) as T;
    return (await readLimitedJson(response, MAX_JSON_BYTES)) as T;
  } catch (error) {
    if (error instanceof ResponseTooLargeError) {
      throw problem(
        502,
        "Réponse trop lourde",
        "RESPONSE_TOO_LARGE",
        "Le serveur a renvoyé une réponse anormalement lourde. Réessayez dans un instant.",
      );
    }
    throw problem(
      502,
      "Réponse illisible",
      "RESPONSE_INVALID",
      "Le serveur a renvoyé une réponse illisible. Réessayez dans un instant.",
    );
  }
}

const get = <T>(path: string) => request<T>(path);
/** Liste paginée par curseur (§13.1) : première page de 100 éléments. */
const items = async <T>(path: string) => (await request<{ items: T[] }>(`${path}${path.includes("?") ? "&" : "?"}limit=100`)).items;
const post = <T>(path: string, body?: unknown, idempotencyKey?: string) =>
  request<T>(path, { method: "POST", body: body ?? {}, idempotencyKey });
const patch = <T>(path: string, body: unknown) => request<T>(path, { method: "PATCH", body });
const put = <T>(path: string, body: unknown) => request<T>(path, { method: "PUT", body });
const del = <T>(path: string) => request<T>(path, { method: "DELETE" });
/** Route publique : ni jeton d'accès ni tentative de rafraîchissement. */
const publicPost = <T>(path: string, body: unknown) => request<T>(path, { method: "POST", body, auth: false });

/** Session ouverte : jeton validé avant stockage, il reste en mémoire. */
function keep(raw: unknown): Session {
  const session = cleanSession(raw);
  if (!session) {
    throw problem(502, "Réponse illisible", "INVALID_RESPONSE", "La session reçue du serveur est illisible, réessayez.");
  }
  tokenStore.set(session.accessToken);
  return session;
}

/** Progression affichée : l'API publie des états, pas de pourcentage. */
function progressOf(status: JobStatus) {
  return status === "SUCCEEDED" || status === "FAILED" || status === "CANCELED" ? 100 : status === "RUNNING" ? 50 : 5;
}

/**
 * Offres, solde et grand livre reçus de l'API : mêmes bornes que le serveur.
 * Un prix illisible reste « à définir » (jamais un faux prix), un solde ou un
 * quota hors forme retombe à 0, les lignes du grand livre sans identifiant
 * sont écartées — jamais un écran cassé ni un montant inventé.
 */
const boundedCount = (value: unknown, max: number) =>
  Number.isSafeInteger(value) && (value as number) >= 0 && (value as number) <= max
    ? (value as number)
    : 0;

/**
 * Prix et quotas viennent de l'API, argumentaire du catalogue du front. Un prix à 0 hors
 * offre gratuite n'est pas encore fixé (§15.4) ; les offres textiles n'ont pas encore d'écran.
 */
function toPlan(raw: unknown): Plan | null {
  const plan = asRecord(raw);
  if (!plan) return null;
  const catalog = PLANS.find((p) => p.code === plan.code);
  if (!catalog) return null;
  const features = asRecord(plan.features);
  const price =
    typeof plan.priceGnf === "string" && /^\d{1,15}$/.test(plan.priceGnf)
      ? Number(plan.priceGnf)
      : 0;
  return {
    ...catalog,
    name: typeof plan.name === "string" && plan.name ? plan.name.slice(0, 120) : catalog.name,
    priceGnf: plan.code === "FREE" ? 0 : price || null,
    interval: plan.interval === "month" || plan.interval === "year" ? plan.interval : null,
    monthlyCredits: boundedCount(plan.monthlyCredits, 1_000_000),
    includedCredits:
      features && Number.isSafeInteger(features.oneTimeCredits) && (features.oneTimeCredits as number) >= 0
        ? Math.min(features.oneTimeCredits as number, 1_000_000)
        : catalog.includedCredits,
    maxMembers: boundedCount(plan.maxMembers, 10_000),
  };
}

const cleanCredits = (raw: unknown) => {
  const credits = asRecord(raw) ?? {};
  const rawFree = asRecord(credits.freeToday) ?? {};
  const freeToday: Partial<Record<"NAMES" | "LOGOS" | "STUDIO_IMAGES", { quota: number; used: number; remaining: number }>> = {};
  for (const kind of ["NAMES", "LOGOS", "STUDIO_IMAGES"] as const) {
    const entry = asRecord(rawFree[kind]);
    if (!entry) continue;
    const quota = boundedCount(entry.quota, 10_000);
    const used = boundedCount(entry.used, 10_000);
    freeToday[kind] = { quota, used, remaining: Math.max(0, quota - used) };
  }
  return {
    balance: Number.isSafeInteger(credits.balance) ? (credits.balance as number) : 0,
    planCode: cleanOneOf(credits.planCode, ["FREE", "PACK", "ASSOCIATION", "PRO", "AGENCY"] as const, "FREE"),
    renewsAt: cleanNullableText(credits.renewsAt, 40),
    freeResetsAt: cleanNullableText(credits.freeResetsAt, 40),
    freeToday,
  };
};

const cleanLedgerEntry = (raw: unknown): LedgerEntry | null => {
  const entry = asRecord(raw);
  if (!entry || typeof entry.id !== "string" || !entry.id || entry.id.length > 80) return null;
  return {
    id: entry.id,
    delta: Number.isSafeInteger(entry.delta) ? (entry.delta as number) : 0,
    reason: cleanOneOf(
      entry.reason,
      ["PURCHASE", "SUBSCRIPTION_GRANT", "GENERATION", "REFUND", "ADMIN_ADJUSTMENT", "PROMO"] as const,
      "ADMIN_ADJUSTMENT",
    ),
    note: typeof entry.note === "string" && entry.note.length <= 500 ? entry.note : null,
    createdAt: cleanText(entry.createdAt, 40),
  };
};

/**
 * Back-office reçu de l'API : mêmes bornes que le serveur. Un rôle inconnu
 * retombe à USER, un statut de demande inconnu à REJECTED (non actionnable),
 * un compteur illisible à 0 ; les entrées de liste sans identifiant sont
 * écartées, une réponse unique illisible est dite en clair.
 */
const boundedAmount = (value: unknown) =>
  typeof value === "number" && Number.isFinite(value) && value >= 0 ? Math.min(value, 1e15) : 0;

const cleanAdminStats = (raw: unknown): AdminStats => {
  const stats = asRecord(raw);
  if (!stats) throw problem(502, "Réponse illisible", "INVALID_RESPONSE", "Les statistiques reçues du serveur sont illisibles, réessayez.");
  const generationsRaw = asRecord(stats.generations) ?? {};
  const generations = Object.fromEntries(
    (["NAMES", "LOGOS", "LOGO_EXPORT", "SLOGANS", "SIGNATURE", "BRAND_GUIDE", "EXPORT_ZIP", "DESIGN_EXPORT", "STUDIO_IMAGES"] as const).map(
      (kind) => [kind, boundedCount(generationsRaw[kind], 1_000_000_000)],
    ),
  ) as AdminStats["generations"];
  const daily = (Array.isArray(stats.daily) ? stats.daily.slice(0, 31) : []).flatMap((entry) => {
    const day = asRecord(entry);
    if (!day || typeof day.date !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(day.date)) return [];
    return [{
      date: day.date,
      revenueGnf: boundedAmount(day.revenueGnf),
      aiCostUsd: boundedAmount(day.aiCostUsd),
      generations: boundedCount(day.generations, 1_000_000_000),
    }];
  });
  return {
    signups: boundedCount(stats.signups, 1_000_000_000),
    activeUsers: boundedCount(stats.activeUsers, 1_000_000_000),
    generations,
    conversionRate:
      typeof stats.conversionRate === "number" && Number.isFinite(stats.conversionRate) &&
      stats.conversionRate >= 0 && stats.conversionRate <= 1
        ? stats.conversionRate
        : 0,
    revenueGnf: boundedAmount(stats.revenueGnf),
    aiCostUsd: boundedAmount(stats.aiCostUsd),
    daily,
  };
};

const cleanAdminUser = (raw: unknown): AdminUser | null => {
  const user = asRecord(raw);
  if (!user || typeof user.id !== "string" || !user.id || user.id.length > 80) return null;
  return {
    id: user.id,
    fullName: typeof user.fullName === "string" ? user.fullName.slice(0, 120) : "",
    email: cleanNullableText(user.email, 254),
    role: cleanOneOf(user.role, ["USER", "SUPPORT", "ADMIN", "SUPER_ADMIN"] as const, "USER"),
    createdAt: cleanText(user.createdAt, 40),
    suspendedAt: cleanNullableText(user.suspendedAt, 40),
    totpEnabled: user.totpEnabled === true,
    workspaces: boundedCount(user.workspaces, 100_000),
  };
};

const cleanAdminUserOrThrow = (raw: unknown): AdminUser => {
  const user = cleanAdminUser(raw);
  if (!user) throw problem(502, "Réponse illisible", "INVALID_RESPONSE", "L'utilisateur reçu du serveur est illisible, réessayez.");
  return user;
};

const cleanCreditRequest = (raw: unknown): CreditRequest | null => {
  const request = asRecord(raw);
  if (!request || typeof request.id !== "string" || !request.id || request.id.length > 80) return null;
  return {
    id: request.id,
    workspaceId: cleanText(request.workspaceId, 80),
    workspaceName: typeof request.workspaceName === "string" ? request.workspaceName.slice(0, 120) : "",
    delta: Number.isSafeInteger(request.delta) ? (request.delta as number) : 0,
    reason: typeof request.reason === "string" ? request.reason.slice(0, 500) : "",
    status: cleanOneOf(request.status, ["PENDING", "APPROVED", "REJECTED"] as const, "REJECTED"),
    requestedBy: cleanNullableText(request.requestedBy, 120),
    decidedBy: cleanNullableText(request.decidedBy, 120),
    decisionNote: cleanNullableText(request.decisionNote, 500),
    decidedAt: cleanNullableText(request.decidedAt, 40),
    createdAt: cleanText(request.createdAt, 40),
  };
};

const cleanCreditRequestOrThrow = (raw: unknown): CreditRequest => {
  const request = cleanCreditRequest(raw);
  if (!request) throw problem(502, "Réponse illisible", "INVALID_RESPONSE", "La demande reçue du serveur est illisible, réessayez.");
  return request;
};

const cleanModerationItem = (raw: unknown): ModerationItem | null => {
  const item = asRecord(raw);
  if (!item || typeof item.id !== "string" || !item.id || item.id.length > 80) return null;
  const previewSvg =
    typeof item.previewSvg === "string" && item.previewSvg.length <= 1_000_000 ? item.previewSvg : undefined;
  return {
    id: item.id,
    kind: cleanOneOf(item.kind, ["STAMP", "REPORT", "ASSOCIATION_PROOF"] as const, "STAMP"),
    title: typeof item.title === "string" ? item.title.slice(0, 300) : "",
    reason: typeof item.reason === "string" ? item.reason.slice(0, 500) : "",
    workspaceName: typeof item.workspaceName === "string" ? item.workspaceName.slice(0, 120) : "",
    createdAt: cleanText(item.createdAt, 40),
    ...(previewSvg ? { previewSvg } : {}),
  };
};

const cleanAuditEntry = (raw: unknown): AuditEntry | null => {
  const entry = asRecord(raw);
  if (!entry || typeof entry.id !== "string" || !entry.id || entry.id.length > 80) return null;
  return {
    id: entry.id,
    actorName: typeof entry.actorName === "string" && entry.actorName ? entry.actorName.slice(0, 120) : "Système",
    action: cleanText(entry.action, 80),
    entityType: cleanText(entry.entityType, 80),
    entityId: cleanText(entry.entityId, 80),
    ip: cleanNullableText(entry.ip, 45),
    createdAt: cleanText(entry.createdAt, 40),
  };
};



/**
 * Bibliothèque reçue de l'API : mêmes bornes que le serveur. Une police
 * sans identifiant est écartée, des capacités illisibles retombent au
 * restrictif (démonstration, rien d'activé), une photo hors des hôtes
 * Pexels en https est écartée — jamais un lien quelconque posé dans le Studio.
 */
const cleanLibraryFont = (raw: unknown): LibraryFont | null => {
  const font = asRecord(raw);
  if (!font || typeof font.id !== "string" || !font.id || font.id.length > 60) return null;
  return {
    id: font.id,
    name: typeof font.name === "string" ? font.name.slice(0, 120) : "",
    category: cleanOneOf(font.category, ["sans", "serif", "display", "script"] as const, "sans"),
    license: "OFL",
    isActive: font.isActive === true,
  };
};

const cleanCapabilities = (raw: unknown): LibraryCapabilities => {
  const caps = asRecord(raw) ?? {};
  const ai = asRecord(caps.aiImages) ?? {};
  return {
    aiImages: {
      provider: typeof ai.provider === "string" ? ai.provider.slice(0, 60) : "",
      demo: ai.demo !== false,
    },
    photos: caps.photos === true,
    cutout: caps.cutout === true,
  };
};

const onPexelsHost = (value: unknown, host: string) => {
  if (typeof value !== "string" || value.length > 2048) return false;
  try {
    const url = new URL(value);
    return url.protocol === "https:" && url.hostname === host;
  } catch {
    return false;
  }
};

const cleanLibraryPhoto = (raw: unknown): LibraryPhoto | null => {
  const photo = asRecord(raw);
  if (
    !photo ||
    typeof photo.id !== "string" ||
    !/^\d{1,20}$/.test(photo.id) ||
    !Number.isInteger(photo.width) ||
    (photo.width as number) < 1 ||
    (photo.width as number) > 20000 ||
    !Number.isInteger(photo.height) ||
    (photo.height as number) < 1 ||
    (photo.height as number) > 20000 ||
    !onPexelsHost(photo.thumbUrl, "images.pexels.com") ||
    !onPexelsHost(photo.pageUrl, "www.pexels.com")
  )
    return null;
  return {
    id: photo.id,
    width: photo.width as number,
    height: photo.height as number,
    alt: typeof photo.alt === "string" ? photo.alt.slice(0, 500) : "",
    color:
      typeof photo.color === "string" && /^#[0-9a-fA-F]{6}$/.test(photo.color)
        ? photo.color
        : null,
    thumbUrl: photo.thumbUrl as string,
    author: typeof photo.author === "string" ? photo.author.slice(0, 200) : "",
    authorUrl: onPexelsHost(photo.authorUrl, "www.pexels.com")
      ? (photo.authorUrl as string)
      : (photo.pageUrl as string),
    pageUrl: photo.pageUrl as string,
    source: "pexels",
  };
};

const cleanPhotoPage = (raw: unknown): PhotoPage => {
  const page = asRecord(raw);
  if (!page || !Array.isArray(page.photos))
    throw problem(502, "Réponse illisible", "INVALID_RESPONSE", "La page de photos reçue du serveur est illisible, réessayez.");
  return {
    photos: page.photos.slice(0, 48).flatMap((entry) => {
      const photo = cleanLibraryPhoto(entry);
      return photo ? [photo] : [];
    }),
    page:
      Number.isInteger(page.page) && (page.page as number) >= 1 && (page.page as number) <= 50
        ? (page.page as number)
        : 1,
    hasMore: page.hasMore === true,
  };
};

/** Libellé textile relu partout (support, taille, zone, préréglage) : blancs réduits comme côté serveur, anciens enregistrements compris. */
const cleanLabel = (value: string) => value.trim().replace(/\s+/g, " ");
const cleanOptionalLabel = (value?: string) => {
  const normalized = value ? cleanLabel(value) : "";
  return normalized ? normalized : undefined;
};

/** Couleur collée (« 0F766E », « #F59E0B ») : forme canonique #rrggbb, comme côté serveur. */
const cleanHex = (value: string) => {
  const color = value.trim().toLowerCase();
  return /^[0-9a-f]{6}$/.test(color) ? `#${color}` : color;
};
const cleanPalette = (palette?: string[]) =>
  palette ? [...new Set(palette.map(cleanHex))] : undefined;

/** Énumération Studio collée (« WAX », « Flyer-A5 ») : minuscules comme côté serveur. */
const cleanEnum = (value: string) => value.trim().toLowerCase();
/** Ordre d’élément textile : entier 0–99 comme côté serveur, sinon position dans la liste. */
const cleanZIndex = (value: number | undefined, index: number) =>
  value !== undefined && Number.isInteger(value) && value >= 0 && value <= 99 ? value : index;
const cleanOptionalEnum = (value?: string) => {
  const normalized = value?.trim().toLowerCase();
  return normalized ? normalized : undefined;
};

/** Énumération projet collée (« association », « draft ») : majuscules comme côté serveur. */
const cleanUpperEnum = <T extends string>(value: T) => value.trim().toUpperCase() as T;
const cleanOptionalUpperEnum = <T extends string>(value?: T) => {
  const normalized = value?.trim().toUpperCase();
  return normalized ? (normalized as T) : undefined;
};
/** Langues du brief collées (« FR », « fr-FR ») : sous-tag primaire, doublons retirés. */
const cleanLanguages = (values: string[]) =>
  [...new Set(values.map((v) => v.trim().toLowerCase().split(/[-_]/)[0]).filter(Boolean))];
/** Langue collée (« FR », « fr-FR ») : sous-tag primaire comme côté serveur. */
const cleanOptionalLanguage = (value?: string) => {
  const normalized = value?.trim().toLowerCase().split(/[-_]/)[0];
  return normalized ? normalized : undefined;
};
/** Styles du brief collés : majuscules, vides et doublons retirés. */
const cleanStyles = <T extends string>(values: T[]) =>
  [...new Set(values.map((v) => v.trim().toUpperCase()).filter(Boolean))] as T[];

/** Identifiant collé (espaces aux bords, majuscules) : forme canonique minuscule, comme côté serveur. */
const cleanUuid = (value: string) => value.trim().toLowerCase();
const cleanOptionalUuid = (value?: string | null) => {
  if (value === null) return null;
  const normalized = value?.trim().toLowerCase();
  return normalized ? normalized : undefined;
};

/** Épingle de commentaire : pageId trimé (casse conservée) comme côté serveur. */
const cleanCommentAnchor = <T extends { pageId: string }>(anchor?: T) =>
  anchor ? { ...anchor, pageId: anchor.pageId.trim() } : undefined;

/**
 * Textile reçu de l'API : mêmes bornes que le serveur. La liste des tenues
 * ne porte jamais le jeton du BAT, les préréglages jamais leurs règles,
 * un statut inconnu retombe en brouillon — jamais un écran cassé ni une
 * approbation affichée qui n'existe pas.
 */
const APPAREL_CATEGORIES = ["TSHIRT", "POLO", "FOOTBALL_JERSEY", "BASKETBALL_JERSEY", "SHORTS", "HOODIE", "CAP", "BAG", "OTHER"] as const;
const APPAREL_VIEWS = ["FRONT", "BACK", "LEFT_SLEEVE", "RIGHT_SLEEVE", "SHORTS_FRONT", "OTHER"] as const;
const APPAREL_TECHNIQUES = ["SCREEN_PRINT", "HEAT_TRANSFER_VINYL", "FLOCK", "DTF", "DTG", "SUBLIMATION", "EMBROIDERY"] as const;
const APPAREL_STATUSES = ["DRAFT", "PROOF_SENT", "APPROVED", "IN_PRODUCTION"] as const;
const apparelInt = (value: unknown, min: number, max: number, fallback: number) =>
  Number.isInteger(value) && (value as number) >= min && (value as number) <= max ? (value as number) : fallback;
const apparelHex = (value: unknown) =>
  typeof value === "string" && /^#[0-9a-f]{6}$/i.test(value.trim()) ? value.trim() : "#FFFFFF";
const apparelIso = (value: unknown) =>
  typeof value === "string" && value.length <= 40 && !Number.isNaN(Date.parse(value)) ? value : null;

const cleanZones = (raw: unknown): ApparelTemplate["zones"] =>
  (Array.isArray(raw) ? raw.slice(0, 50) : []).flatMap((entry) => {
    const zone = asRecord(entry);
    if (!zone || typeof zone.key !== "string" || !/^[a-z][a-z0-9_]{1,39}$/.test(zone.key)) return [];
    return [{
      key: zone.key,
      view: cleanOneOf(zone.view, APPAREL_VIEWS, "OTHER"),
      label: typeof zone.label === "string" ? cleanLabel(zone.label).slice(0, 80) : "",
      offsetXMm: apparelInt(zone.offsetXMm, -1000, 1000, 0),
      offsetYMm: apparelInt(zone.offsetYMm, 0, 2000, 0),
      maxWidthMm: apparelInt(zone.maxWidthMm, 5, 2000, 5),
      maxHeightMm: apparelInt(zone.maxHeightMm, 5, 2000, 5),
      scaling: cleanOneOf(zone.scaling, ["FIXED", "PROPORTIONAL"] as const, "PROPORTIONAL"),
    }];
  });

const cleanTemplate = (raw: unknown): ApparelTemplate | null => {
  const tpl = asRecord(raw);
  if (!tpl || typeof tpl.id !== "string" || !tpl.id || tpl.id.length > 80) return null;
  return {
    id: tpl.id,
    category: cleanOneOf(tpl.category, APPAREL_CATEGORIES, "OTHER"),
    name: typeof tpl.name === "string" ? cleanLabel(tpl.name).slice(0, 80) : "",
    sizes: (Array.isArray(tpl.sizes) ? tpl.sizes.slice(0, 50) : []).map((entry, i) => {
      const size = asRecord(entry) ?? {};
      return {
        label: typeof size.label === "string" ? cleanLabel(size.label).slice(0, 20) : "",
        chestWidthMm: apparelInt(size.chestWidthMm, 100, 2000, 0),
        bodyLengthMm: apparelInt(size.bodyLengthMm, 100, 2000, 0),
        sortOrder: apparelInt(size.sortOrder, 0, 49, i),
      };
    }),
    zones: cleanZones(tpl.zones),
  };
};

const cleanRulePreset = (raw: unknown): RulePreset | null => {
  const preset = asRecord(raw);
  if (!preset || typeof preset.id !== "string" || !preset.id || preset.id.length > 80) return null;
  return {
    id: preset.id,
    code: typeof preset.code === "string" ? preset.code.slice(0, 40) : "",
    name: typeof preset.name === "string" ? cleanLabel(preset.name).slice(0, 120) : "",
  };
};

const cleanRoster = (raw: unknown): ApparelRoster | null => {
  const roster = asRecord(raw);
  if (!roster) return null;
  return {
    name: typeof roster.name === "string" ? roster.name.slice(0, 120) : "",
    entries: (Array.isArray(roster.entries) ? roster.entries.slice(0, 500) : []).map((entry) => {
      const e = asRecord(entry) ?? {};
      return {
        playerName: typeof e.playerName === "string" ? e.playerName.slice(0, 120) : "",
        displayName: typeof e.displayName === "string" ? e.displayName.slice(0, 40) : "",
        number: typeof e.number === "string" && /^\d{1,3}$/.test(e.number) ? e.number : null,
        size: typeof e.size === "string" ? e.size.slice(0, 20) : "",
        quantity: apparelInt(e.quantity, 1, 1000, 1),
        role: typeof e.role === "string" && e.role ? e.role.slice(0, 40) : null,
      };
    }),
  };
};

const cleanRosterSummary = (raw: unknown): RosterSummary => {
  const summary = asRecord(raw) ?? {};
  const bySize: Record<string, number> = {};
  for (const [size, count] of Object.entries(asRecord(summary.bySize) ?? {}).slice(0, 50)) {
    if (size.length <= 20 && Number.isInteger(count) && (count as number) >= 0 && (count as number) <= 500_000)
      bySize[size] = count as number;
  }
  return {
    players: apparelInt(summary.players, 0, 500, 0),
    garments: apparelInt(summary.garments, 0, 500_000, 0),
    bySize,
  };
};

const cleanTemplateRef = (raw: unknown) => {
  const tpl = asRecord(raw) ?? {};
  return {
    ...(typeof tpl.id === "string" && tpl.id.length <= 80 ? { id: tpl.id } : {}),
    name: typeof tpl.name === "string" ? tpl.name.slice(0, 80) : "",
    category: cleanOneOf(tpl.category, APPAREL_CATEGORIES, "OTHER"),
  };
};

const cleanDesignSummary = (raw: unknown): ApparelDesignSummary | null => {
  const design = asRecord(raw);
  if (!design || typeof design.id !== "string" || !design.id || design.id.length > 80) return null;
  const count = asRecord(design._count) ?? {};
  return {
    id: design.id,
    templateId: typeof design.templateId === "string" ? design.templateId.slice(0, 80) : "",
    name: typeof design.name === "string" ? design.name.slice(0, 120) : "",
    technique: cleanOneOf(design.technique, APPAREL_TECHNIQUES, "DTF"),
    garmentColor: apparelHex(design.garmentColor),
    status: cleanOneOf(design.status, APPAREL_STATUSES, "DRAFT"),
    updatedAt: apparelIso(design.updatedAt) ?? "",
    template: cleanTemplateRef(design.template),
    _count: { elements: apparelInt(count.elements, 0, 100, 0) },
  };
};

const cleanApparelCheck = (raw: unknown): ApparelCheck => {
  const check = asRecord(raw) ?? {};
  const issues = (value: unknown, severity: "error" | "warning") =>
    (Array.isArray(value) ? value.slice(0, 1000) : []).flatMap((entry) => {
      const issue = asRecord(entry);
      if (!issue || typeof issue.code !== "string" || !issue.code) return [];
      return [{
        code: issue.code.slice(0, 60),
        severity,
        message: typeof issue.message === "string" ? issue.message.slice(0, 500) : "",
        ...(typeof issue.elementId === "string" && issue.elementId.length <= 80 ? { elementId: issue.elementId } : {}),
        ...(typeof issue.zoneKey === "string" && issue.zoneKey.length <= 40 ? { zoneKey: issue.zoneKey } : {}),
      }];
    });
  const errors = issues(check.errors, "error");
  return {
    // Cohérent avec les erreurs reçues : jamais « conforme » avec des erreurs.
    ok: check.ok === true && errors.length === 0,
    errors,
    warnings: issues(check.warnings, "warning"),
    ...(typeof check.disclaimer === "string" && check.disclaimer ? { disclaimer: check.disclaimer.slice(0, 500) } : {}),
    referenceSize: typeof check.referenceSize === "string" ? check.referenceSize.slice(0, 20) : "",
  };
};

/**
 * Tenue textile reçue de l'API : le contenu d'élément relu en base est un
 * objet libre — un champ hors forme (couleurs non listées, texte non texte,
 * photo sans source affichable) est écarté au lieu de casser l'éditeur ou
 * le BAT public. Mêmes bornes larges que le serveur.
 */
const cleanApparelContent = (raw: unknown): ApparelContent => {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {};
  const c = raw as Record<string, unknown>;
  const text = (value: unknown, max: number) =>
    typeof value === "string" && value.length <= max ? value : undefined;
  const num = (value: unknown, min: number, max: number) =>
    typeof value === "number" && Number.isFinite(value) && value >= min && value <= max ? value : undefined;
  const hex = (value: unknown) =>
    typeof value === "string" && /^#[0-9a-f]{6}$/i.test(value.trim()) ? value : undefined;
  const imageSrc = (value: unknown) =>
    typeof value === "string" && value.length <= 16_000_000 && /^(https?:|blob:|data:image\/)/.test(value)
      ? value
      : undefined;
  const content: ApparelContent = {};
  if (Array.isArray(c.colors))
    content.colors = c.colors.slice(0, 16).flatMap((v) => { const h = hex(v); return h ? [h] : []; });
  if (c.source === "library" || c.source === "brand-kit" || c.source === "upload") content.source = c.source;
  if (typeof c.rightsAttested === "boolean") content.rightsAttested = c.rightsAttested;
  if (typeof c.gradient === "boolean") content.gradient = c.gradient;
  content.strokeMm = num(c.strokeMm, 0, 1000);
  content.pixelWidth = num(c.pixelWidth, 0, 100_000);
  content.style = text(c.style, 40);
  content.svg = text(c.svg, 5_000_000);
  content.logoId = text(c.logoId, 80);
  content.logoVariant = text(c.logoVariant, 40);
  content.text = text(c.text, 200);
  content.fontId = text(c.fontId, 80);
  content.fontWeight = num(c.fontWeight, 100, 1000);
  content.fill = hex(c.fill);
  if (c.textOutline === null) content.textOutline = null;
  else if (c.textOutline && typeof c.textOutline === "object") {
    const outline = c.textOutline as Record<string, unknown>;
    const color = hex(outline.color);
    const widthMm = num(outline.widthMm, 0, 50);
    if (color && widthMm !== undefined) content.textOutline = { color, widthMm };
  }
  content.curve = num(c.curve, -100, 100);
  content.letterSpacing = num(c.letterSpacing, -1, 2);
  if (c.photo && typeof c.photo === "object" && !Array.isArray(c.photo)) {
    const photo = c.photo as Record<string, unknown>;
    const src = imageSrc(photo.src);
    const naturalWidth = num(photo.naturalWidth, 1, 20_000);
    const naturalHeight = num(photo.naturalHeight, 1, 20_000);
    if (src && naturalWidth && naturalHeight) {
      const { original, cutout, ...rest } = photo;
      content.photo = {
        ...rest,
        src,
        naturalWidth,
        naturalHeight,
        ...(cutout === null ? { cutout: null } : imageSrc(cutout) ? { cutout: imageSrc(cutout) } : {}),
      } as ApparelContent["photo"];
      if (original && typeof original === "object" && !Array.isArray(original)) {
        const orig = original as Record<string, unknown>;
        const origSrc = imageSrc(orig.src);
        const ow = num(orig.naturalWidth, 1, 20_000);
        const oh = num(orig.naturalHeight, 1, 20_000);
        if (origSrc && ow && oh && content.photo)
          content.photo.original = { ...orig, src: origSrc, naturalWidth: ow, naturalHeight: oh } as NonNullable<ApparelContent["photo"]>["original"];
      }
    }
  }
  const spot = num(c.spotColors, 0, 16);
  if (spot !== undefined && Number.isInteger(spot)) content.spotColors = spot;
  return Object.fromEntries(Object.entries(content).filter(([, v]) => v !== undefined)) as ApparelContent;
};

const cleanApparelElements = (raw: unknown): ApparelElement[] => {
  if (!Array.isArray(raw)) return [];
  const kinds = ["LOGO", "SPONSOR", "TEXT", "PLAYER_NAME", "PLAYER_NUMBER", "IMAGE", "PATTERN"];
  const num = (value: unknown, min: number, max: number) =>
    typeof value === "number" && Number.isFinite(value) && value >= min && value <= max ? value : undefined;
  return raw.slice(0, 100).flatMap((entry, i) => {
    if (!entry || typeof entry !== "object") return [];
    const el = entry as Record<string, unknown>;
    const widthMm = num(el.widthMm, 1, 1000);
    const heightMm = num(el.heightMm, 1, 1000);
    if (typeof el.zoneKey !== "string" || !el.zoneKey || el.zoneKey.length > 40) return [];
    if (typeof el.kind !== "string" || !kinds.includes(el.kind)) return [];
    if (widthMm === undefined || heightMm === undefined) return [];
    return [{
      ...(typeof el.id === "string" && el.id.length <= 80 ? { id: el.id } : {}),
      zoneKey: el.zoneKey,
      kind: el.kind as ApparelElement["kind"],
      content: cleanApparelContent(el.content),
      widthMm,
      heightMm,
      offsetXMm: num(el.offsetXMm, -1000, 1000) ?? 0,
      offsetYMm: num(el.offsetYMm, -1000, 1000) ?? 0,
      rotationDeg: num(el.rotationDeg, -360, 360) ?? 0,
      zIndex: Number.isInteger(el.zIndex) && (el.zIndex as number) >= 0 && (el.zIndex as number) <= 99 ? (el.zIndex as number) : i,
    }];
  });
};

const cleanApparelDesign = (raw: unknown): ApparelDesign => {
  const design = asRecord(raw);
  if (!design || typeof design.id !== "string" || !design.id || design.id.length > 80)
    throw problem(502, "Réponse illisible", "INVALID_RESPONSE", "La tenue reçue du serveur est illisible, réessayez.");
  return {
    id: design.id,
    projectId: typeof design.projectId === "string" ? design.projectId.slice(0, 80) : "",
    templateId: typeof design.templateId === "string" ? design.templateId.slice(0, 80) : "",
    rulePresetId:
      typeof design.rulePresetId === "string" && design.rulePresetId.length <= 80 ? design.rulePresetId : null,
    name: typeof design.name === "string" ? design.name.slice(0, 120) : "",
    technique: cleanOneOf(design.technique, APPAREL_TECHNIQUES, "DTF"),
    garmentColor: apparelHex(design.garmentColor),
    status: cleanOneOf(design.status, APPAREL_STATUSES, "DRAFT"),
    proofToken:
      typeof design.proofToken === "string" && /^[A-Za-z0-9_-]{1,64}$/.test(design.proofToken)
        ? design.proofToken
        : null,
    approvedAt: apparelIso(design.approvedAt),
    createdAt: apparelIso(design.createdAt) ?? "",
    updatedAt: apparelIso(design.updatedAt) ?? "",
    template: { id: "", ...cleanTemplateRef(design.template) },
    rulePreset: design.rulePreset ? cleanRulePreset(design.rulePreset) : null,
    elements: cleanApparelElements(design.elements),
    roster: cleanRoster(design.roster),
  };
};

const cleanPublicProof = (raw: unknown): PublicProof => {
  const proof = asRecord(raw);
  if (!proof)
    throw problem(502, "Réponse illisible", "INVALID_RESPONSE", "Le BAT reçu du serveur est illisible, réessayez.");
  const tpl = asRecord(proof.template) ?? {};
  const roster = cleanRoster(proof.roster);
  return {
    name: typeof proof.name === "string" ? proof.name.slice(0, 120) : "",
    technique: cleanOneOf(proof.technique, APPAREL_TECHNIQUES, "DTF"),
    garmentColor: apparelHex(proof.garmentColor),
    status: cleanOneOf(proof.status, APPAREL_STATUSES, "DRAFT"),
    approvedAt: apparelIso(proof.approvedAt),
    template: {
      name: typeof tpl.name === "string" ? tpl.name.slice(0, 80) : "",
      category: cleanOneOf(tpl.category, APPAREL_CATEGORIES, "OTHER"),
      zones: cleanZones(tpl.zones),
    },
    elements: cleanApparelElements(proof.elements),
    roster: roster
      ? {
          name: roster.name,
          entries: roster.entries.map(({ displayName, number, size, quantity }) => ({ displayName, number, size, quantity })),
        }
      : null,
  };
};

function qs(params: Record<string, string | number | boolean | undefined>) {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== "" && value !== false) search.set(key, String(value));
  }
  const value = search.toString();
  return value ? `?${value}` : "";
}

/**
 * Diagnostic IA reçu de l'API : mêmes bornes que le serveur. Fournisseur
 * inconnu = démonstration, « configuré » seulement avec un vrai booléen
 * sous fournisseur groq — jamais un badge IA réelle sur une valeur mal
 * typée, et l'écran reste simple (aucun élément ajouté au main IA).
 */
const cleanAiStatus = (raw: unknown) => {
  const status = asRecord(raw) ?? {};
  const provider = status.provider === "groq" ? ("groq" as const) : ("mock" as const);
  const configured = (value: unknown) =>
    provider === "groq" && asRecord(value)?.configured === true;
  return {
    provider,
    groq: { configured: configured(status.groq) },
    cloudflare: { configured: configured(status.cloudflare) },
  };
};

/**
 * Aides IA du Studio reçues de l'API : mêmes bornes que le serveur. La
 * traduction doit rendre exactement autant de textes qu'envoyés (la
 * correspondance texte ↔ élément en dépend) ; un texte vide, un masque hors
 * forme PNG bornée ou une écriture vide sont dits en clair plutôt
 * qu'appliqués à la création. Badge honnête : « groq » seulement avec un
 * vrai `demo: false`, sinon repli local étiqueté.
 */
const cleanStudioAiBadge = (raw: Record<string, unknown>) =>
  raw.provider === "groq" && raw.demo === false
    ? { provider: "groq" as const, demo: false }
    : { provider: "local" as const, demo: true };

const cleanStudioTranslate = (raw: unknown, expected: number) => {
  const result = asRecord(raw) ?? {};
  const texts = Array.isArray(result.texts) ? result.texts : [];
  if (
    texts.length !== expected ||
    texts.some((text) => typeof text !== "string" || !text.trim())
  )
    throw problem(502, "Réponse illisible", "INVALID_RESPONSE", "La traduction reçue du serveur est illisible, réessayez.");
  return {
    texts: (texts as string[]).map((text) => text.slice(0, 1000)),
    ...cleanStudioAiBadge(result),
  };
};

const cleanStudioWriting = (raw: unknown) => {
  const result = asRecord(raw) ?? {};
  if (typeof result.text !== "string" || !result.text.trim())
    throw problem(502, "Réponse illisible", "INVALID_RESPONSE", "Le texte reçu du serveur est illisible, réessayez.");
  return { text: result.text.slice(0, 2000), ...cleanStudioAiBadge(result) };
};

const cleanStudioCutout = (raw: unknown) => {
  const result = asRecord(raw) ?? {};
  const mask = result.mask;
  if (
    typeof mask !== "string" ||
    mask.length > Math.ceil(4_000_000 * 1.4) + 64 ||
    !/^data:image\/png;base64,[A-Za-z0-9+/=]+$/.test(mask)
  )
    throw problem(502, "Réponse illisible", "INVALID_RESPONSE", "Le détourage reçu du serveur est illisible, réessayez.");
  const cost = result.costCredits;
  return {
    mask,
    costCredits: Number.isInteger(cost) && (cost as number) >= 0 && (cost as number) <= 100 ? (cost as number) : 0,
  };
};

const JOB_STATUSES = ["QUEUED", "RUNNING", "SUCCEEDED", "FAILED", "CANCELED"] as const;

/**
 * Événement temps réel reçu : mêmes bornes que le serveur (statut dans
 * l'énumération, erreur ≤ 500, fournisseur connu seulement) et seulement
 * pour la tâche attendue — un événement illisible ou d'une autre tâche est
 * sauté, le sondage périodique donne de toute façon l'état final.
 */
const cleanJobEvent = (raw: unknown, expectedJobId: string): JobEvent | null => {
  const event = asRecord(raw);
  if (!event || event.jobId !== expectedJobId) return null;
  if (typeof event.status !== "string" || !(JOB_STATUSES as readonly string[]).includes(event.status))
    return null;
  const status = event.status as JobStatus;
  return {
    jobId: expectedJobId,
    status,
    progress: progressOf(status),
    error: typeof event.error === "string" && event.error ? event.error.slice(0, 500) : null,
    provider:
      event.provider === "mock" || event.provider === "cloudflare-flux" || event.provider === "groq"
        ? event.provider
        : null,
  };
};

/** Lecture du flux SSE via fetch, pour pouvoir envoyer l'en-tête Authorization. */
function subscribeSse(path: string, expectedJobId: string, onEvent: (event: JobEvent) => void) {
  const controller = new AbortController();
  (async () => {
    try {
      const response = await fetch(`${BASE_URL}${path}`, {
        headers: { Accept: "text/event-stream", Authorization: `Bearer ${tokenStore.get() ?? ""}` },
        credentials: "include",
        cache: "no-store",
        signal: controller.signal,
      });
      if (!response.body) return;
      const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
      let buffer = "";
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += value;
        // Un événement d'état tient en quelques centaines d'octets : un tampon
        // qui grossit sans séparateur est un flux cassé, on coupe plutôt que
        // de laisser l'onglet accumuler sans borne (le sondage prend le relais).
        if (buffer.length > 64_000) {
          controller.abort();
          return;
        }
        const chunks = buffer.split("\n\n");
        buffer = chunks.pop() ?? "";
        for (const chunk of chunks) {
          const data = chunk
            .split("\n")
            .filter((line) => line.startsWith("data:"))
            .map((line) => line.slice(5).trim())
            .join("");
          if (!data) continue;
          try {
            const event = cleanJobEvent(JSON.parse(data) as unknown, expectedJobId);
            if (event) onEvent(event);
          } catch {
            // Un événement illisible est sauté, le flux continue : le sondage
            // périodique de useJob donne de toute façon l'état final.
          }
        }
      }
    } catch {
      // Abandon ou coupure réseau : le hook useJob bascule sur une interrogation périodique
    }
  })();
  return () => controller.abort();
}


/** Couleurs de présence bornées, mêmes valeurs que le serveur (vert et ambre d'abord). */
const PRESENCE_COLORS = ["#0B7A3E", "#B26A00", "#175CD3", "#B42318", "#0E7490", "#C11574", "#93370D", "#475467"] as const;
const clampNum = (value: unknown, min: number, max: number, fallback: number) =>
  typeof value === "number" && Number.isFinite(value) ? Math.min(max, Math.max(min, value)) : fallback;

/** Pair de présence reçu : mêmes bornes que le serveur, illisible = écarté. */
const cleanPresencePeer = (raw: unknown): StudioPresencePeer | null => {
  const peer = asRecord(raw);
  if (!peer) return null;
  const userId = cleanText(peer.userId, 64);
  const sessionId = cleanText(peer.sessionId, 64);
  if (!userId || !sessionId) return null;
  const cursor = asRecord(peer.cursor);
  return {
    userId,
    sessionId,
    name: cleanText(peer.name, 80) || "Membre",
    color: cleanOneOf(peer.color, PRESENCE_COLORS, PRESENCE_COLORS[0]),
    pageIndex: Math.floor(clampNum(peer.pageIndex, 0, 999, 0)),
    cursor: cursor ? { x: clampNum(cursor.x, -2000, 20000, 0), y: clampNum(cursor.y, -2000, 20000, 0) } : null,
    selectionCount: Math.floor(clampNum(peer.selectionCount, 0, 500, 0)),
    updatedAt: clampNum(peer.updatedAt, 0, Number.MAX_SAFE_INTEGER, 0),
  };
};
const cleanPresencePeers = (raw: unknown): StudioPresencePeer[] =>
  Array.isArray(raw) ? raw.slice(0, 24).flatMap((entry) => { const peer = cleanPresencePeer(entry); return peer ? [peer] : []; }) : [];

/** Événement de présence reçu par SSE : borné champ par champ, inconnu = sauté. */
const cleanPresenceEvent = (raw: unknown): StudioPresenceEvent | null => {
  const event = asRecord(raw);
  if (!event) return null;
  if (event.kind === "roster") return { kind: "roster", peers: cleanPresencePeers(event.peers) };
  if (event.kind === "peer") {
    const peer = cleanPresencePeer(event.peer);
    return peer ? { kind: "peer", peer } : null;
  }
  if (event.kind === "leave") {
    const userId = cleanText(event.userId, 64);
    const sessionId = cleanText(event.sessionId, 64);
    return userId && sessionId ? { kind: "leave", userId, sessionId } : null;
  }
  if (event.kind === "saved") {
    const userId = cleanText(event.userId, 64);
    if (!userId) return null;
    return {
      kind: "saved",
      userId,
      sessionId: cleanText(event.sessionId, 64) || null,
      name: cleanText(event.name, 80) || "Membre",
      updatedAt: clampNum(event.updatedAt, 0, Number.MAX_SAFE_INTEGER, 0),
    };
  }
  return null;
};

/**
 * Flux SSE de présence via fetch (en-tête Authorization), reconnexion bornée
 * avec attente croissante tant que l'éditeur est ouvert : une coupure réseau
 * ne doit pas faire disparaître les curseurs des autres pour toujours.
 */
function subscribePresenceSse(sdid: string, onEvent: (event: StudioPresenceEvent) => void) {
  const controller = new AbortController();
  (async () => {
    let delay = 2000;
    while (!controller.signal.aborted) {
      try {
        const response = await fetch(`${BASE_URL}/studio-designs/${sdid}/presence/events`, {
          headers: { Accept: "text/event-stream", Authorization: `Bearer ${tokenStore.get() ?? ""}` },
          credentials: "include",
          cache: "no-store",
          signal: controller.signal,
        });
        if (!response.ok || !response.body) throw new Error(`presence ${response.status}`);
        delay = 2000;
        const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
        let buffer = "";
        for (;;) {
          const { value, done } = await reader.read();
          if (done) break;
          buffer += value;
          if (buffer.length > 64_000) throw new Error("presence flux trop long");
          const chunks = buffer.split("\n\n");
          buffer = chunks.pop() ?? "";
          for (const chunk of chunks) {
            const data = chunk.split("\n").filter((line) => line.startsWith("data:")).map((line) => line.slice(5).trim()).join("");
            if (!data) continue;
            try {
              const event = cleanPresenceEvent(JSON.parse(data) as unknown);
              if (event) onEvent(event);
            } catch {
              // Événement illisible sauté, le flux continue.
            }
          }
        }
      } catch {
        if (controller.signal.aborted) return;
      }
      await new Promise((resolve) => setTimeout(resolve, delay));
      delay = Math.min(15_000, delay * 2);
    }
  })();
  return () => controller.abort();
}

/** État du site web Studio : seules les formes attendues sortent. */
function cleanStudioWebState(raw: unknown): StudioWebState {
  const r = asRecord(raw) ?? {};
  const slug = typeof r.slug === "string" && /^[a-z0-9](?:[a-z0-9-]{1,60}[a-z0-9])$/.test(r.slug) ? r.slug : null;
  return {
    published: r.published === true && slug !== null,
    slug,
    publishedAt: cleanIso(r.publishedAt),
    views: Number.isInteger(r.views) && (r.views as number) >= 0 ? Math.min(r.views as number, 100_000_000) : 0,
    dirty: r.dirty === true,
    passwordProtected: r.passwordProtected === true,
    domain: typeof r.domain === "string" && /^[a-z0-9](?:[a-z0-9.-]{1,251}[a-z0-9])$/.test(r.domain) ? r.domain : null,
    domainVerified: r.domainVerified === true,
    domainTxtHost: typeof r.domainTxtHost === "string" ? r.domainTxtHost.slice(0, 260) : null,
    domainTxtValue: typeof r.domainTxtValue === "string" && /^marka-verification=[0-9a-f]{32}$/.test(r.domainTxtValue) ? r.domainTxtValue : null,
  };
}


/** Plan vidéo relu borné : dimensions paires, durées et pistes bornées. */
function cleanStudioVideoPlan(raw: unknown): StudioVideoPlan {
  const r = asRecord(raw) ?? {};
  const num = (v: unknown, max: number) =>
    typeof v === "number" && Number.isFinite(v) ? Math.min(max, Math.max(0, v)) : 0;
  const pageSeconds = (Array.isArray(r.pageSeconds) ? r.pageSeconds.slice(0, 30) : []).map((v) => num(v, 120));
  const totalSeconds = num(r.totalSeconds, 3600);
  return {
    width: Math.max(2, Math.round(num(r.width, 1080))),
    height: Math.max(2, Math.round(num(r.height, 1080))),
    pageSeconds,
    totalSeconds,
    audioTracks: Math.floor(num(r.audioTracks, 6)),
    tooLong: r.tooLong === true || totalSeconds > 60,
  };
}

/** Planche maillots relue bornée : positions et alertes du serveur, jamais de valeur libre. */
const cleanJerseyLayout = (raw: unknown, input: JerseyInput): JerseyLayout => {
  const data = asRecord(raw) ?? {};
  const num = (v: unknown, fallback: number, max: number) =>
    typeof v === "number" && Number.isFinite(v) ? Math.min(max, Math.max(0, v)) : fallback;
  const pagesRaw = Array.isArray(data.pages) ? data.pages.slice(0, 40) : [];
  const pages = pagesRaw.map((pageRaw) => {
    const page = asRecord(pageRaw) ?? {};
    const placements = (Array.isArray(page.placements) ? page.placements.slice(0, 60) : []).flatMap((entry) => {
      const p = asRecord(entry);
      if (!p) return [];
      return [{
        index: Math.floor(num(p.index, 0, 59)),
        name: typeof p.name === "string" ? p.name.slice(0, 24) : "",
        number: typeof p.number === "string" && /^[0-9]{1,3}$/.test(p.number) ? p.number : "0",
        xMm: num(p.xMm, 10, 420), yMm: num(p.yMm, 10, 420),
        widthMm: num(p.widthMm, 0, 420), heightMm: num(p.heightMm, 0, 420),
        numberHeightMm: num(p.numberHeightMm, 0, 350), nameHeightMm: num(p.nameHeightMm, 0, 80),
        scale: num(p.scale, 1, 1),
      }];
    });
    return { placements };
  });
  const warnings = (Array.isArray(data.warnings) ? data.warnings.slice(0, 80) : []).flatMap((entry) => {
    const w = asRecord(entry);
    return w && typeof w.message === "string"
      ? [{ code: typeof w.code === "string" ? w.code.slice(0, 40) : "INFO", message: w.message.slice(0, 300), index: typeof w.index === "number" ? w.index : undefined }]
      : [];
  });
  return {
    sheet: input.sheet,
    sheetWidthMm: num(data.sheetWidthMm, input.sheet === "A3" ? 297 : 210, 420),
    sheetHeightMm: num(data.sheetHeightMm, input.sheet === "A3" ? 420 : 297, 420),
    marginMm: num(data.marginMm, 10, 50),
    mirror: typeof data.mirror === "boolean" ? data.mirror : input.mirror,
    nameArc: typeof data.nameArc === "boolean" ? data.nameArc : input.nameArc,
    styleId: JERSEY_STYLES.some((st) => st.id === data.styleId) ? (data.styleId as JerseyLayout["styleId"]) : input.styleId,
    pages: pages.length ? pages : [{ placements: [] }],
    warnings,
    totals: { players: input.players.length, pages: pages.length || 1 },
  };
};

export const httpClient: ApiClient = {
  mode: "http",
  isAvailable: (feature) => FEATURES[feature],

  auth: {
    // E-mail collé avec espaces/majuscules : forme canonique, comme côté serveur.
    register: async (input) =>
      keep(await publicPost<Session>("/auth/register", { ...input, email: input.email.trim().toLowerCase() })),
    login: async (input) =>
      keep(
        await publicPost<Session>("/auth/login", {
          ...input,
          email: input.email.trim().toLowerCase(),
          totpCode: normalizeTotpCode(input.totpCode),
        }),
      ),
    refresh: refreshSession,
    logout: async () => {
      await post("/auth/logout").catch(() => undefined);
      tokenStore.set(null);
    },
    google: async (idToken, totpCode) =>
      keep(await publicPost<Session>("/auth/google", { idToken: idToken.trim(), totpCode: normalizeTotpCode(totpCode) })),
    verifyEmail: (token) => publicPost("/auth/email/verify", { token: token.trim() }),
    requestOtp: (phone) => publicPost("/auth/otp/request", { phone: phone.replace(/[\s.()-]/g, "") }),
    verifyOtp: async (phone, code) =>
      keep(await publicPost<Session>("/auth/otp/verify", { phone: phone.replace(/[\s.()-]/g, ""), code: code.replace(/\s/g, "") })),
    forgotPassword: (email) => publicPost("/auth/password/forgot", { email: email.trim().toLowerCase() }),
    resetPassword: (token, password) => publicPost("/auth/password/reset", { token: token.trim(), password }),
    setup2fa: async () => cleanTotpSetup(await post("/auth/2fa/setup")),
    // L'activation ouvre une session marquée 2FA : le nouveau jeton remplace l'ancien.
    verify2fa: async (code) => {
      const { backupCodes, ...session } = await post<Session & { backupCodes: unknown }>("/auth/2fa/verify", { code: code.replace(/\s/g, "") });
      keep(session);
      return { backupCodes: cleanBackupCodes(backupCodes) };
    },
  },

  me: {
    get: async () => cleanUserOrThrow(await get("/me")),
    // Locale/pays/avatar normalisés comme côté serveur (« fr-FR » → fr, « gn » → GN, espaces = absent).
    update: async (body) =>
      cleanUserOrThrow(await patch("/me", {
        ...body,
        ...(body.avatarUrl !== undefined ? { avatarUrl: normalizeAvatarUrl(body.avatarUrl) } : {}),
        ...(body.locale !== undefined
          ? { locale: body.locale.trim().toLowerCase().split(/[-_]/)[0] || undefined }
          : {}),
        ...(body.country !== undefined ? { country: body.country.trim().toUpperCase() || undefined } : {}),
      })),
    remove: () => del("/me"),
    // L'API renvoie les données en JSON : enveloppe vérifiée, puis téléchargement.
    exportData: async () => {
      const data = cleanExportData(await get<unknown>("/me/export"));
      return { url: URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: "application/json" })) };
    },
  },

  workspaces: {
    list: async () => ((await get<unknown[]>("/workspaces")) ?? []).flatMap((ws) => { const cleaned = cleanWorkspace(ws); return cleaned ? [cleaned] : []; }),
    create: async (input) => cleanWorkspaceOrThrow(await post("/workspaces", input)),
    update: async (wid, body) => cleanWorkspaceOrThrow(await patch(`/workspaces/${wid}`, body)),
    remove: (wid, confirm) => request<void>(`/workspaces/${wid}`, { method: "DELETE", body: { confirm } }),
    members: async (wid) => ((await get<unknown[]>(`/workspaces/${wid}/members`)) ?? []).flatMap((m) => { const cleaned = cleanMember(m); return cleaned ? [cleaned] : []; }),
    invitations: async (wid) => ((await get<unknown[]>(`/workspaces/${wid}/invitations`)) ?? []).flatMap((i) => { const cleaned = cleanInvitation(i); return cleaned ? [cleaned] : []; }),
    invite: async (wid, input) => cleanInvitationOrThrow(await post(`/workspaces/${wid}/invitations`, { ...input, email: input.email?.trim().toLowerCase() || undefined, role: cleanUpperEnum(input.role) })),
    updateMember: (wid, uid, role) => patch(`/workspaces/${wid}/members/${uid}`, { role: cleanUpperEnum(role) }),
    removeMember: (wid, uid) => del(`/workspaces/${wid}/members/${uid}`),
    acceptInvitation: async (token) => cleanWorkspaceOrThrow(await post(`/invitations/${encodeURIComponent(token.trim())}/accept`)),
  },

  projects: {
    // Type/statut canoniques comme côté serveur (trim + majuscules, espaces = aucun filtre).
    list: async (wid, filters = {}) =>
      (await items<Project>(`/workspaces/${wid}/projects${qs({ q: filters.q?.trim().replace(/\s+/g, " ") || undefined, type: cleanOptionalUpperEnum(filters.entityType || undefined), status: cleanOptionalUpperEnum(filters.status), trash: filters.trash === true ? true : undefined })}`))
        .filter((project) => project && typeof project.id === "string" && project.id)
        .map(cleanProject),
    create: async (wid, input) => cleanProject(await post<Project>(`/workspaces/${wid}/projects`, { ...input, entityType: cleanUpperEnum(input.entityType) })),
    get: async (pid) => cleanProject(await get<Project>(`/projects/${pid}`)),
    update: async (pid, body) =>
      cleanProject(await patch<Project>(`/projects/${pid}`, {
        ...body,
        ...(body.entityType !== undefined ? { entityType: cleanOptionalUpperEnum(body.entityType) } : {}),
        ...(body.status !== undefined ? { status: cleanOptionalUpperEnum(body.status) } : {}),
      })),
    remove: (pid) => del(`/projects/${pid}`),
    restore: async (pid) => cleanProject(await post<Project>(`/projects/${pid}/restore`)),
    duplicate: async (pid) => cleanProject(await post<Project>(`/projects/${pid}/duplicate`)),
    saveBrief: async (pid, brief) => cleanProject(await put<Project>(`/projects/${pid}/brief`, { ...brief, languages: cleanLanguages(brief.languages), nameStyles: cleanStyles(brief.nameStyles) })),
    activity: async (pid) => cleanProjectActivity(await get(`/projects/${pid}/activity`)),
  },

  names: {
    generate: async (pid, input, key) => cleanJobAccepted(await post(`/projects/${pid}/names/generate`, { ...input, referenceNameId: cleanOptionalUuid(input.referenceNameId) }, key)),
    list: async (pid, options) =>
      (await get<unknown[]>(`/projects/${pid}/names${options?.favorites || options?.rejected ? `?${[options.favorites ? "favorites=true" : "", options.rejected ? "rejected=true" : ""].filter(Boolean).join("&")}` : ""}`))
        .flatMap((entry) => {
          const name = cleanChosenName(entry);
          return name ? [name] : [];
        }),
    update: async (nid, body) => cleanNameOrThrow(await patch(`/names/${nid}`, body)),
    // Vérifications relues avec les mêmes bornes que celles d'un nom (lien https seulement).
    check: async (nid) =>
      cleanNameOrThrow({ id: nid, value: "x", checks: (await post<{ checks: unknown }>(`/names/${nid}/checks`)).checks }).checks,
    vote: async (nid, value) => cleanNameOrThrow(await post(`/names/${nid}/votes`, { value })),
    choose: async (pid, nameId) => cleanProject(await post<Project>(`/projects/${pid}/chosen-name`, { nameId: cleanUuid(nameId) })),
    // Type d'entité canonique comme côté serveur (trim + majuscules).
    tryPublic: async (input) => {
      const data = await publicPost<{ names: unknown; remaining: unknown }>("/public/names/try", { ...input, entityType: input.entityType.trim().toUpperCase() as typeof input.entityType });
      const styles = ["DESCRIPTIVE", "INVENTED", "COMPOUND", "METAPHORICAL", "ACRONYM", "PROPER"];
      const names = (Array.isArray(data.names) ? data.names.slice(0, 30) : []).flatMap((entry) => {
        if (!entry || typeof entry !== "object") return [];
        const name = entry as Record<string, unknown>;
        if (typeof name.value !== "string" || !name.value.trim()) return [];
        return [{
          value: name.value.slice(0, 120),
          meaning: typeof name.meaning === "string" && name.meaning.length <= 600 ? name.meaning : "",
          style: (typeof name.style === "string" && styles.includes(name.style) ? name.style : "DESCRIPTIVE") as NameSuggestion["style"],
        }];
      });
      return { names, remaining: Number.isInteger(data.remaining) && (data.remaining as number) >= 0 && (data.remaining as number) <= 100 ? (data.remaining as number) : 0 };
    },
  },

  logos: {
    // Type, style et moteur canoniques comme côté serveur (trim + majuscules).
    generate: async (pid, input, key) =>
      cleanJobAccepted(await post(`/projects/${pid}/logos/generate`, {
        ...input,
        type: input.type.trim().toUpperCase() as typeof input.type,
        style: input.style.trim().toUpperCase() as typeof input.style,
        engine: input.engine.trim().toUpperCase() as typeof input.engine,
        palette: cleanPalette(input.palette),
        referenceLogoId: cleanOptionalUuid(input.referenceLogoId),
      }, key)),
    importLogo: async (pid, input) => cleanLogo(await post<Logo>(`/projects/${pid}/logos/import`, { ...input, palette: cleanPalette(input.palette) })),
    list: async (pid, options) => (await get<Logo[]>(`/projects/${pid}/logos${options?.favorites ? "?favorites=true" : ""}`)).map(cleanLogo),
    get: async (lid) => cleanLogo(await get<Logo>(`/logos/${lid}`)),
    update: async (lid, body) => cleanLogo(await patch<Logo>(`/logos/${lid}`, body)),
    versions: async (lid) => (await get<LogoVersion[]>(`/logos/${lid}/versions`)).map(cleanLogoVersion),
    saveVersion: async (lid, input) => cleanLogoVersion(await post<LogoVersion>(`/logos/${lid}/versions`, input)),
    // Formats canoniques comme côté serveur : minuscules, doublons retirés.
    requestExport: async (lid, input) =>
      cleanJobAccepted(await post(`/logos/${lid}/export`, {
        ...input,
        formats: [...new Set(input.formats.map((f) => f.trim().toLowerCase()).filter(Boolean))] as typeof input.formats,
        sizes: input.sizes ? [...new Set(input.sizes.map(Number))] : undefined,
      })),
    variants: async (lid, options) => cleanLogoVariants(await post(`/logos/${lid}/variants`, { transparent: options?.transparent })),
  },

  slogans: {
    // Ton, type et langue canoniques comme côté serveur.
    generate: async (pid, input, key) =>
      cleanJobAccepted(await post(`/projects/${pid}/slogans/generate`, {
        ...input,
        tone: input.tone.trim().toUpperCase() as typeof input.tone,
        kind: input.kind.trim().toUpperCase() as typeof input.kind,
        language: input.language.trim().toLowerCase().split(/[-_]/)[0] as typeof input.language,
      }, key)),
    list: async (pid) =>
      (await get<unknown[]>(`/projects/${pid}/slogans`)).flatMap((entry) => {
        const slogan = cleanSlogan(entry);
        return slogan ? [slogan] : [];
      }),
    update: async (sid, body) => cleanSloganOrThrow(await patch(`/slogans/${sid}`, body)),
  },

  signatures: {
    list: async (pid) => (await get<Signature[]>(`/projects/${pid}/signatures`)).map(cleanSignature),
    // Clé de modèle canonique comme côté serveur : trimée, minuscules, espaces seuls = défaut.
    create: async (pid, input) => cleanSignature(await post<Signature>(`/projects/${pid}/signatures`, { ...input, kind: cleanUpperEnum(input.kind), templateId: input.templateId?.trim().toLowerCase() || undefined })),
    update: async (sid, body) => cleanSignature(await patch<Signature>(`/signatures/${sid}`, { ...body, templateId: body.templateId?.trim().toLowerCase() || undefined })),
    html: async (sid) => cleanSignatureHtml(await get(`/signatures/${sid}/html`)),
    fileUrl: async (sid) => cleanSignatureFile(await get(`/signatures/${sid}/file`)),
    batch: async (pid, csv, templateId) => {
      const data = asRecord(await post(`/projects/${pid}/signatures/batch`, { csv, templateId: templateId.trim().toLowerCase() || undefined })) ?? {};
      const { jobId } = cleanJobAccepted(data);
      return {
        count: Number.isInteger(data.count) && (data.count as number) >= 0 && (data.count as number) <= 500 ? (data.count as number) : 0,
        jobId,
      };
    },
  },

  brandKits: {
    list: async (pid) => (await get<BrandKit[]>(`/projects/${pid}/brand-kits`)).map(cleanBrandKit),
    create: async (pid) => cleanBrandKit(await post<BrandKit>(`/projects/${pid}/brand-kits`)),
    restore: async (kid) => cleanBrandKit(await post<BrandKit>(`/brand-kits/${kid}/restore`)),
    generateGuide: async (kid, key) => cleanJobAccepted(await post(`/brand-kits/${kid}/guide`, {}, key)),
    generateZip: async (kid) => cleanJobAccepted(await post(`/brand-kits/${kid}/zip`)),
    share: async (kid, input) =>
      cleanBrandKit(await post<BrandKit>(`/brand-kits/${kid}/share`, {
        ...input,
        // Révocation : champs ignorés côté serveur, ne pas les envoyer.
        password: input.enabled ? input.password?.trim() || undefined : undefined,
        expiresAt: input.enabled ? input.expiresAt?.trim() || null : null,
      })),
    // Mot de passe en en-tête : il n'apparaît ni dans l'URL ni dans les journaux.
    publicKit: async (token, password) =>
      cleanBrandKit(await request<PublicKit>(`/public/kits/${encodeURIComponent(token.trim())}`, { auth: false, headers: password?.trim() ? { "X-Kit-Password": password.trim() } : {} })),
  },

  studio: {
    list: async (pid, options) =>
      (await get<StudioDesignSummary[]>(`/projects/${pid}/studio-designs${options?.trash ? "?trash=true" : ""}`))
        .filter((design) => design && typeof design.id === "string" && design.id)
        .map(cleanStudioSummary),
    create: async (pid, input) =>
      cleanStudioDesign(await post(`/projects/${pid}/studio-designs`, { ...input, format: cleanEnum(input.format) })),
    get: async (sdid) => cleanStudioDesign(await get(`/studio-designs/${sdid}`)),
    save: async (sdid, patch) => {
      try {
        return cleanStudioSummary(await put(`/studio-designs/${sdid}`, patch));
      } catch (error) {
        // Métadonnées de présence/co-édition refusées par une API plus
        // ancienne : la sauvegarde du design ne doit jamais être bloquée
        // par elles, on réessaie sans sessionId ni baseUpdatedAt.
        const message = error instanceof ApiError ? error.message : "";
        if (
          error instanceof ApiError &&
          error.status === 400 &&
          /property (sessionId|baseUpdatedAt) should not exist/.test(message) &&
          (patch.sessionId !== undefined || patch.baseUpdatedAt !== undefined)
        ) {
          const { sessionId: _sessionId, baseUpdatedAt: _baseUpdatedAt, ...rest } = patch;
          return cleanStudioSummary(await put(`/studio-designs/${sdid}`, rest));
        }
        throw error;
      }
    },
    duplicate: async (sdid) => cleanStudioDesign(await post(`/studio-designs/${sdid}/duplicate`)),
    remove: (sdid) => del(`/studio-designs/${sdid}`),
    undelete: async (sdid) => cleanStudioSummary(await post(`/studio-designs/${sdid}/undelete`)),
    setFavorite: async (sdid, isFavorite) =>
      cleanStudioSummary(await patch(`/studio-designs/${sdid}/favorite`, { isFavorite })),
    versions: async (sdid) => cleanStudioVersions(await get(`/studio-designs/${sdid}/versions`)),
    restoreVersion: async (sdid, vid) =>
      cleanStudioDesign(await post(`/studio-designs/${sdid}/versions/${vid}/restore`)),
    duplicateVersion: async (sdid, vid) =>
      cleanStudioSummary(await post(`/studio-designs/${sdid}/versions/${vid}/duplicate`)),
    translate: async (pid, input) => cleanStudioTranslate(await post(`/projects/${pid}/studio-translate`, { texts: input.texts.map((text) => text.trim()), target: cleanOptionalLanguage(input.target) }), input.texts.length),
    requestExport: async (sdid, input, key) => cleanJobAccepted(await post(`/studio-designs/${sdid}/export`, { ...input, format: cleanEnum(input.format) }, key)),
    videoPlan: async (sdid, pages, maxSide) =>
      cleanStudioVideoPlan(await post(`/studio-designs/${sdid}/video-plan`, { pages: pages.slice(0, 30), maxSide })),
    generateImages: async (pid, input, key) => cleanJobAccepted(await post(`/projects/${pid}/studio-images`, { ...input, style: cleanEnum(input.style), aspect: cleanEnum(input.aspect), format: cleanOptionalEnum(input.format), palette: cleanPalette(input.palette) }, key)),
    cutout: async (pid, input, key) => cleanStudioCutout(await post(`/projects/${pid}/studio-cutout`, input, key)),
    writing: async (pid, input) => cleanStudioWriting(await post(`/projects/${pid}/studio-writing`, { ...input, text: input.text.trim(), action: cleanEnum(input.action), language: cleanOptionalLanguage(input.language) })),
    presence: async (sdid, input) => {
      const raw = asRecord(await post(`/studio-designs/${sdid}/presence`, input));
      const me = cleanPresencePeer(raw?.me);
      if (!me) throw new Error("Présence illisible");
      return { me, peers: cleanPresencePeers(raw?.peers) };
    },
    leavePresence: async (sdid, sessionId) => {
      await del(`/studio-designs/${sdid}/presence?sessionId=${encodeURIComponent(sessionId)}`);
    },
    presenceEvents: (sdid, onEvent) => subscribePresenceSse(sdid, onEvent),
    webStatus: async (sdid) => cleanStudioWebState(await get(`/studio-designs/${sdid}/website`)),
    publishWeb: async (sdid) => cleanStudioWebState(await post(`/studio-designs/${sdid}/website/publish`)),
    unpublishWeb: async (sdid) => cleanStudioWebState(await post(`/studio-designs/${sdid}/website/unpublish`)),
    setWebPassword: async (sdid, password) => cleanStudioWebState(await post(`/studio-designs/${sdid}/website/password`, { password })),
    setWebDomain: async (sdid, domain) => cleanStudioWebState(await post(`/studio-designs/${sdid}/website/domain`, { domain })),
    verifyWebDomain: async (sdid) => cleanStudioWebState(await post(`/studio-designs/${sdid}/website/domain/verify`)),
  },

  planner: {
    list: (pid) => get(`/projects/${pid}/planner`),
    create: (pid, input) => post(`/projects/${pid}/planner`, input),
    update: (id, patchInput) => patch(`/planner/${id}`, patchInput),
    remove: (id) => del(`/planner/${id}`),
  },

  apparel: {
    templates: async () =>
      (await get<unknown[]>("/apparel/templates")).flatMap((entry) => {
        const tpl = cleanTemplate(entry);
        return tpl ? [tpl] : [];
      }),
    rulePresets: async () => {
      const data = asRecord(await get<unknown>("/apparel/rule-presets")) ?? {};
      return {
        disclaimer: typeof data.disclaimer === "string" ? data.disclaimer.slice(0, 500) : "",
        presets: (Array.isArray(data.presets) ? data.presets : []).flatMap((entry) => {
          const preset = cleanRulePreset(entry);
          return preset ? [preset] : [];
        }),
      };
    },
    list: async (pid) =>
      (await get<unknown[]>(`/projects/${pid}/apparel-designs`)).flatMap((entry) => {
        const summary = cleanDesignSummary(entry);
        return summary ? [summary] : [];
      }),
    create: async (pid, input) => cleanApparelDesign(await post(`/projects/${pid}/apparel-designs`, { ...input, templateId: cleanUuid(input.templateId), rulePresetId: cleanOptionalUuid(input.rulePresetId), technique: cleanUpperEnum(input.technique), garmentColor: cleanHex(input.garmentColor) })),
    get: async (did) => cleanApparelDesign(await get(`/apparel-designs/${did}`)),
    update: async (did, input) => cleanApparelDesign(await patch(`/apparel-designs/${did}`, { ...input, rulePresetId: cleanOptionalUuid(input.rulePresetId), technique: cleanOptionalUpperEnum(input.technique), garmentColor: input.garmentColor ? cleanHex(input.garmentColor) : undefined })),
    remove: (did) => del(`/apparel-designs/${did}`),
    // Champs attendus seulement : les identifiants locaux de l'éditeur sont remplacés par l'API.
    saveElements: async (did, elements) =>
      cleanApparelDesign(await put(`/apparel-designs/${did}/elements`, {
        elements: elements.map(({ zoneKey, kind, content, widthMm, heightMm, offsetXMm, offsetYMm, rotationDeg, zIndex }, i) => ({ zoneKey: cleanEnum(zoneKey), kind: cleanUpperEnum(kind), content, widthMm, heightMm, offsetXMm, offsetYMm, rotationDeg, zIndex: cleanZIndex(zIndex, i) })),
      })),
    check: async (did, input) =>
      cleanApparelCheck(await post(`/apparel-designs/${did}/check`, { printShopId: cleanOptionalUuid(input?.printShopId) })),
    importRoster: async (did, csv, name) => {
      const data = asRecord(await post<unknown>(`/apparel-designs/${did}/roster/import`, { csv, name })) ?? {};
      const roster = cleanRoster(data.roster);
      if (!roster)
        throw problem(502, "Réponse illisible", "INVALID_RESPONSE", "L'effectif reçu du serveur est illisible, réessayez.");
      return { roster, summary: cleanRosterSummary(data.summary) };
    },
    proof: async (did) => {
      const data = asRecord(await post<unknown>(`/apparel-designs/${did}/proof`, {})) ?? {};
      if (typeof data.token !== "string" || !/^[A-Za-z0-9_-]{1,64}$/.test(data.token))
        throw problem(502, "Réponse illisible", "INVALID_RESPONSE", "Le lien de BAT reçu du serveur est illisible, réessayez.");
      return {
        token: data.token,
        url:
          typeof data.url === "string" && data.url.length <= 500 && data.url.endsWith(`/bat/${data.token}`)
            ? data.url
            : `${window.location.origin}/bat/${data.token}`,
      };
    },
    revokeProof: async (did) => {
      await post(`/apparel-designs/${did}/proof`, { revoke: true });
      return { revoked: true as const };
    },
    publicProof: async (token) => cleanPublicProof(await request(`/public/proofs/${encodeURIComponent(token.trim())}`, { auth: false })),
    approveProof: async (token, approverName) => {
      const data = asRecord(
        await request<unknown>(`/public/proofs/${encodeURIComponent(token.trim())}/approve`, {
          method: "POST",
          body: { approverName },
          auth: false,
        }),
      ) ?? {};
      return {
        status: cleanOneOf(data.status, APPAREL_STATUSES, "PROOF_SENT"),
        approvedAt: apparelIso(data.approvedAt),
      };
    },
    jerseySheet: async (pid, input) =>
      cleanJerseyLayout(
        await post(`/projects/${pid}/apparel/jersey-sheet/validate`, {
          players: input.players.slice(0, 60).map((p) => ({ name: p.name.slice(0, 24), number: p.number })),
          styleId: input.styleId,
          fillColor: cleanHex(input.fillColor),
          outlineColor: cleanHex(input.outlineColor),
          numberHeightCm: Math.min(35, Math.max(8, input.numberHeightCm)),
          sheet: input.sheet,
          mirror: input.mirror,
          nameArc: input.nameArc,
        }),
        input,
      ),
  },

  websites: {
    get: async (pid) => {
      const site = (await get<{ website: unknown }>(`/projects/${pid}/website`)).website;
      return site ? cleanWebsiteOrThrow(site) : null;
    },
    create: async (pid) => cleanWebsiteOrThrow(await post(`/projects/${pid}/website`)),
    update: async (webid, input) => cleanWebsiteOrThrow(await patch(`/websites/${webid}`, { ...input, ...(input.slug === undefined ? {} : { slug: normalizeSiteSlug(input.slug) }), ...(input.logoId === undefined ? {} : { logoId: cleanOptionalUuid(input.logoId) }) })),
    brand: async (webid) => cleanWebsiteBrand(await get(`/websites/${webid}/brand`)),
    publish: async (webid) => cleanWebsiteOrThrow(await post(`/websites/${webid}/publish`)),
    unpublish: async (webid) => cleanWebsiteOrThrow(await post(`/websites/${webid}/unpublish`)),
    remove: (webid) => del(`/websites/${webid}`),
    addMedia: async (webid, input) => {
      const media = cleanWebsiteMedia(await post(`/websites/${webid}/media`, input));
      if (!media) throw problem(502, "Réponse illisible", "INVALID_RESPONSE", "L'image reçue du serveur est illisible, réessayez.");
      return { id: media.id, url: media.url, alt: media.alt };
    },
    removeMedia: async (webid, mid) => cleanWebsiteOrThrow(await del(`/websites/${webid}/media/${mid}`)),
    messages: async (webid) => {
      const items = (await get<{ items?: unknown }>(`/websites/${webid}/messages`)).items;
      return (Array.isArray(items) ? items.slice(0, 200) : []).flatMap((entry) => {
        const cleaned = cleanWebsiteMessage(entry);
        return cleaned ? [cleaned] : [];
      });
    },
    markMessage: async (webid, msgid, read) => {
      const message = cleanWebsiteMessage(await patch(`/websites/${webid}/messages/${msgid}`, { read }));
      if (!message) throw problem(502, "Réponse illisible", "INVALID_RESPONSE", "Le message reçu du serveur est illisible, réessayez.");
      return message;
    },
    removeMessage: (webid, msgid) => del(`/websites/${webid}/messages/${msgid}`),
    exportZip: async (webid) => {
      const result = asRecord(await post(`/websites/${webid}/export`)) ?? {};
      const url =
        typeof result.url === "string" && result.url.length <= 4096 && /^https?:\/\//.test(result.url)
          ? result.url
          : "";
      if (!url) throw problem(502, "Réponse illisible", "INVALID_RESPONSE", "Le lien d'export reçu du serveur est illisible, réessayez.");
      return { url };
    },
  },

  ai: {
    status: async () => cleanAiStatus(await get("/ai/status")),
  },

  jobs: {
    get: async (jid) => cleanGenerationJob(await get(`/jobs/${jid}`)),
    cancel: async (jid) => cleanJobCanceled(await post(`/jobs/${jid}/cancel`), jid),
    recentImages: (pid, limit, sort, style, q, favorite, aspect, provider, period, withPalette, cost, withTitle, palette, withoutFavorite, withoutTitle, withoutPalette, withStyle, withoutStyle, multipleImages, singleImage, allFavorites, allTitled, partiallyFavorites, partiallyTitled, nonSquare, nonPortrait, nonLandscape, richPalette, simplePalette, detailedPrompt, concisePrompt, withoutPrompt, withPrompt, withAspect, withoutAspect, withDimensions, withoutDimensions, withDuration, withoutDuration, withProvider, withoutProvider, withSize, withoutSize, withFinishedAt, withoutFinishedAt, withStartedAt, withoutStartedAt, withCreatedAt, withoutCreatedAt, withCost, withoutCost, incoherentDates, coherentDates, withMimeType) => {
      const params = new URLSearchParams();
      sort = normalizeQueryValue(sort) as typeof sort;
      style = normalizeQueryValue(style);
      aspect = normalizeQueryValue(aspect);
      provider = normalizeQueryValue(provider);
      period = normalizeQueryValue(period);
      cost = normalizeQueryValue(cost);
      q = q?.replace(/\s+/g, " ").trim() || undefined;
      palette = palette?.map((color) => color.trim().toLowerCase()).filter(Boolean);
      if (limit) params.set("limit", String(limit));
      if (sort && sort !== "recent") params.set("sort", sort);
      if (style && style !== "all") params.set("style", style);
      if (q) params.set("q", q);
      if (favorite) params.set("favorite", "true");
      if (aspect && aspect !== "all") params.set("aspect", aspect);
      if (provider && provider !== "all") params.set("provider", provider);
      if (period && period !== "all") params.set("period", period);
      if (withPalette) params.set("withPalette", "true");
      if (cost && cost !== "all") params.set("cost", cost);
      if (withTitle) params.set("withTitle", "true");
      if (palette && palette.length >= 2) params.set("palette", palette.join(","));
      if (withoutFavorite) params.set("withoutFavorite", "true");
      if (withoutTitle) params.set("withoutTitle", "true");
      if (withoutPalette) params.set("withoutPalette", "true");
      if (withStyle) params.set("withStyle", "true");
      if (withoutStyle) params.set("withoutStyle", "true");
      if (multipleImages) params.set("multipleImages", "true");
      if (singleImage) params.set("singleImage", "true");
      if (allFavorites) params.set("allFavorites", "true");
      if (allTitled) params.set("allTitled", "true");
      if (partiallyFavorites) params.set("partiallyFavorites", "true");
      if (partiallyTitled) params.set("partiallyTitled", "true");
      if (nonSquare) params.set("nonSquare", "true");
      if (nonPortrait) params.set("nonPortrait", "true");
      if (nonLandscape) params.set("nonLandscape", "true");
      if (richPalette) params.set("richPalette", "true");
      if (simplePalette) params.set("simplePalette", "true");
      if (detailedPrompt) params.set("detailedPrompt", "true");
      if (concisePrompt) params.set("concisePrompt", "true");
      if (withoutPrompt) params.set("withoutPrompt", "true");
      if (withPrompt) params.set("withPrompt", "true");
      if (withAspect) params.set("withAspect", "true");
      if (withoutAspect) params.set("withoutAspect", "true");
      if (withDimensions) params.set("withDimensions", "true");
      if (withoutDimensions) params.set("withoutDimensions", "true");
      if (withDuration) params.set("withDuration", "true");
      if (withoutDuration) params.set("withoutDuration", "true");
      if (withProvider) params.set("withProvider", "true");
      if (withoutProvider) params.set("withoutProvider", "true");
      if (withSize) params.set("withSize", "true");
      if (withoutSize) params.set("withoutSize", "true");
      if (withFinishedAt) params.set("withFinishedAt", "true");
      if (withoutFinishedAt) params.set("withoutFinishedAt", "true");
      if (withStartedAt) params.set("withStartedAt", "true");
      if (withoutStartedAt) params.set("withoutStartedAt", "true");
      if (withCreatedAt) params.set("withCreatedAt", "true");
      if (withoutCreatedAt) params.set("withoutCreatedAt", "true");
      if (withCost) params.set("withCost", "true");
      if (withoutCost) params.set("withoutCost", "true");
      if (incoherentDates) params.set("incoherentDates", "true");
      if (coherentDates) params.set("coherentDates", "true");
      if (withMimeType) params.set("withMimeType", "true");
      const qs = params.toString();
      return get<unknown[]>(`/projects/${pid}/jobs/recent-images${qs ? `?${qs}` : ""}`).then((lots) =>
        Array.isArray(lots)
          ? lots.slice(0, 24).flatMap((lot) => { const cleaned = cleanRecentImageJob(lot); return cleaned ? [cleaned] : []; })
          : [],
      );
    },
    recentPrompts: async (pid, limit) =>
      ((await get<unknown[]>(`/projects/${pid}/jobs/recent-prompts${limit ? `?limit=${limit}` : ""}`)) ?? [])
        .slice(0, 12)
        .flatMap((entry) => { const cleaned = cleanRecentPrompt(entry); return cleaned ? [cleaned] : []; }),
    imageStats: async (pid) => cleanImageStats(await get(`/projects/${pid}/jobs/image-stats`)),
    imageDetail: async (pid, assetId) => cleanImageDetail(await get(`/projects/${pid}/jobs/images/${assetId}`)),
    imageContent: (pid, assetId) =>
      request<Blob>(`/projects/${pid}/jobs/images/${assetId}/content`, { blob: true }),
    exportImagesCsv: (pid) =>
      request<Blob>(`/projects/${pid}/jobs/images-export.csv`, { blob: true }),
    deleteImage: async (pid, assetId) => cleanImageDeleted(await del(`/projects/${pid}/jobs/images/${assetId}`), assetId),
    setFavorite: async (pid, assetId, favorite) =>
      cleanImageFavorite(await post(`/projects/${pid}/jobs/images/${assetId}/favorite`, { favorite }), assetId, favorite),
    setTitle: async (pid, assetId, title) =>
      cleanImageTitle(await post(`/projects/${pid}/jobs/images/${assetId}/title`, { title }), assetId),
    subscribe: (jid, onEvent) => subscribeSse(`/jobs/${jid}/events`, jid, onEvent),
  },

  comments: {
    list: async (pid, filter) =>
      ((await get<unknown[]>(`/projects/${pid}/comments${filter ? `?targetType=${cleanUpperEnum(filter.targetType)}&targetId=${cleanUuid(filter.targetId)}` : ""}`)) ?? [])
        .slice(0, 200)
        .flatMap((entry) => { const cleaned = cleanComment(entry); return cleaned ? [cleaned] : []; }),
    create: async (pid, input) =>
      cleanCommentOrThrow(await post(`/projects/${pid}/comments`, { ...input, targetType: cleanUpperEnum(input.targetType), targetId: cleanUuid(input.targetId), anchor: cleanCommentAnchor(input.anchor), parentId: cleanOptionalUuid(input.parentId) })),
    resolve: async (cid, resolved) => cleanCommentOrThrow(await patch(`/comments/${cid}`, { resolved })),
    remove: (cid) => del(`/comments/${cid}`),
  },

  notifications: {
    list: async () =>
      ((await items<unknown>("/notifications")) ?? []).flatMap((entry) => {
        const cleaned = cleanNotification(entry);
        return cleaned ? [cleaned] : [];
      }),
    markRead: (id) => patch(`/notifications/${id}/read`, {}),
    markAllRead: async () => {
      const raw = asRecord(await patch<unknown>("/notifications/read-all", {}));
      const updated =
        raw && typeof raw.updated === "number" && Number.isInteger(raw.updated) && raw.updated >= 0 && raw.updated <= 100_000
          ? raw.updated
          : 0;
      return { updated };
    },
  },

  billing: {
    plans: async () =>
      ((await request<unknown[]>("/plans", { auth: false })) ?? [])
        .map(toPlan)
        .filter((plan): plan is Plan => plan !== null),
    credits: async (wid) => cleanCredits(await get(`/workspaces/${wid}/credits`)),
    ledger: async (wid) =>
      ((await items<unknown>(`/workspaces/${wid}/ledger`)) ?? []).flatMap((entry) => {
        const cleaned = cleanLedgerEntry(entry);
        return cleaned ? [cleaned] : [];
      }),
    // Phase 6 : paiements, codes promo, justificatifs et factures.
    checkout: unavailable,
    payment: unavailable,
    applyPromo: unavailable,
    sendAssociationProof: unavailable,
    cancelSubscription: unavailable,
    invoices: none,
  },

  library: {
    fonts: async () =>
      ((await items<unknown>("/library/fonts")) ?? []).flatMap((entry) => {
        const font = cleanLibraryFont(entry);
        return font ? [font] : [];
      }),
    capabilities: async () => cleanCapabilities(await get("/library/capabilities")),
    photos: async ({ q, page, orientation, locale }) =>
      cleanPhotoPage(
        await get(
          `/library/photos${qs({ q: cleanOptionalLabel(q), page, orientation: cleanOptionalEnum(orientation), locale: cleanOptionalLanguage(locale) })}`,
        ),
      ),
    photoFile: (id) => request<Blob>(`/library/photos/${encodeURIComponent(id)}/file`, { blob: true, headers: { Accept: "image/*" } }),
  },

  admin: {
    stats: async () => cleanAdminStats(await get("/admin/stats")),
    users: async (input) =>
      ((await items<unknown>(
        `/admin/users${qs({ q: input?.q, role: cleanOptionalUpperEnum(input?.role), suspended: input?.suspended })}`,
      )) ?? []).flatMap((entry) => {
        const cleaned = cleanAdminUser(entry);
        return cleaned ? [cleaned] : [];
      }),
    updateUser: async (uid, { suspended, reset2fa }) =>
      cleanAdminUserOrThrow(await patch(`/admin/users/${uid}`, { suspended, resetTwoFactor: reset2fa })),
    adjustCredits: (input) => post("/admin/credits/adjust", { ...input, workspaceId: cleanUuid(input.workspaceId) }),
    requestCredits: async (input) =>
      cleanCreditRequestOrThrow(await post("/admin/credits/requests", { ...input, workspaceId: cleanUuid(input.workspaceId) })),
    creditRequests: async (status) => {
      const raw = await get(`/admin/credits/requests${qs({ status: cleanOptionalUpperEnum(status) })}`);
      return (Array.isArray(raw) ? raw.slice(0, 100) : []).flatMap((entry) => {
        const cleaned = cleanCreditRequest(entry);
        return cleaned ? [cleaned] : [];
      });
    },
    decideCreditRequest: async (id, approve, note) =>
      cleanCreditRequestOrThrow(await patch(`/admin/credits/requests/${id}`, { approve, note })),
    payments: none,
    refund: unavailable,
    moderation: async () => {
      const raw = await get("/admin/moderation");
      return (Array.isArray(raw) ? raw.slice(0, 100) : []).flatMap((entry) => {
        const cleaned = cleanModerationItem(entry);
        return cleaned ? [cleaned] : [];
      });
    },
    review: (id, decision, note) => patch(`/admin/signatures/${id}/review`, { decision: cleanUpperEnum(decision), note: note || undefined }),
    auditLogs: async () =>
      ((await items<unknown>("/admin/audit-logs")) ?? []).flatMap((entry) => {
        const cleaned = cleanAuditEntry(entry);
        return cleaned ? [cleaned] : [];
      }),
  },
};
