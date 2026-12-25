import type { ApiClient, ScheduledPost, Session } from "../contract";
import { ApiError, problem } from "../errors";
import { randomString } from "@/lib/random";
import { tokenStore } from "../token";
import {
  JOB_DURATIONS,
  audit,
  db,
  id,
  logActivity,
  notify,
  now,
  save,
  storedList,
  writeLedger,
  type DbJob,
  type DbProject,
} from "./db";
import { availabilityChecks, generateLogoSpecs, generateNames, generateSlogans } from "./generators";
import { CREDIT_COSTS, FREE_QUOTAS, LOW_CREDITS_THRESHOLD } from "@/lib/credits";
import { PLANS } from "@/lib/plans";
import { paletteFromColors } from "@/lib/render/color";
import { FONTS } from "@/lib/render/fonts";
import { findOfficialTerms, renderStampSvg } from "@/lib/render/stamp";
import { DEFAULT_SPEC, LOGO_VARIANTS, renderLogoSvg } from "@/lib/render/logo";
import { hashSeed, renderArtwork, styleFromPrompt } from "@/lib/render/artwork";
import { validElementLink, type DesignDoc, type StudioDesign } from "@/lib/studio/types";
import { planVideoExport } from "@/lib/studio/video-export";
import { DEFAULT_TEMPLATES } from "@/lib/apparel/defaults";
import { checkElements } from "@/lib/apparel/rules";
import { layoutJerseySheet } from "@/lib/apparel/jersey";
import type { ApparelDesign, ApparelIssue, ApparelTemplate, RosterEntry, RulePreset } from "@/lib/apparel/types";
import { slugify } from "@/lib/format";
import { brandAssets } from "@/lib/render/logo-assets";
import { resolveFontVars } from "@/lib/render/export";
import { defaultSiteContent, siteMediaIds } from "@/lib/render/site";
import { brandStyle, sectorIcons, socialsOf } from "@/lib/site-defaults";
import type {
  BrandKit,
  EmailSignatureData,
  Website,
  WebsiteMessage,
  CreditRequest,
  JobEvent,
  JobKind,
  Logo,
  NameSuggestion,
  Project,
  PublicKit,
  StampData,
  PlatformRole,
  User,
  Workspace,
  WorkspaceRole,
} from "@/lib/types";

/** Base64 d'un texte UTF-8 (SVG avec accents) pour une data URL. */
function base64Utf8(text: string) {
  return btoa(Array.from(new TextEncoder().encode(text), (byte) => String.fromCodePoint(byte)).join(""));
}

const wait = (ms = 180) =>
  new Promise<void>((resolve) => {
    setTimeout(resolve, ms);
  });
const today = () => new Date().toISOString().slice(0, 10);

/** Couleur collée (« 0F766E », « #F59E0B ») : forme canonique #rrggbb, comme côté serveur. */
const cleanHex = (value: string) => {
  const color = value.trim().toLowerCase();
  return /^[0-9a-f]{6}$/.test(color) ? `#${color}` : color;
};
const cleanPalette = (palette?: string[]) =>
  palette ? [...new Set(palette.map(cleanHex))] : undefined;

/** Énumération Studio collée (« WAX », « Flyer-A5 ») : minuscules comme côté serveur. */
const cleanEnum = (value: string) => value.trim().toLowerCase();

/** Identifiant collé : trimé en minuscules comme côté serveur (les identifiants de démo ne sont pas des UUID). */
const cleanUuid = (value: string) => value.trim().toLowerCase();
const cleanOptionalUuid = (value?: string | null) => {
  if (value === null) return null;
  const normalized = value?.trim().toLowerCase();
  return normalized ? normalized : undefined;
};

/**
 * Jeton public collé (kit, BAT, invitation) : trimé, casse conservée,
 * même borne que le serveur — hors alphabet base64url ou plus de
 * 64 caractères, il ne peut pas correspondre et devient introuvable.
 */
const cleanPublicToken = (value: string) => {
  const token = value.trim();
  return /^[A-Za-z0-9_-]{1,64}$/.test(token) ? token : "";
};

/** Épingle de commentaire : pageId trimé (casse conservée) comme côté serveur. */
const cleanCommentAnchor = <T extends { pageId: string }>(anchor?: T) =>
  anchor ? { ...anchor, pageId: anchor.pageId.trim() } : undefined;

/** Code de connexion collé, même règle que le serveur ; renvoie le code canonique ou lève 400 si illisible. */
const cleanTotpCode = (value: string | undefined): string | undefined => {
  if (value === undefined) return undefined;
  const code = value.replace(/\s/g, "").toLowerCase();
  if (code === "") return undefined;
  if (!/^(\d{6}|[0-9a-z]{4}-?[0-9a-z]{4})$/.test(code))
    throw problem(400, "Code de double authentification invalide", "INVALID_TOTP");
  return code;
};

function currentUser() {
  const data = db();
  const user = data.users.find((u) => u.id === data.currentUserId);
  if (!user || !tokenStore.get()) throw problem(401, "Session expirée", "UNAUTHENTICATED");
  if (user.suspendedAt) throw problem(403, "Compte suspendu", "SUSPENDED");
  return user;
}

function toUser(user: ReturnType<typeof currentUser>): User {
  const { password: _password, suspendedAt: _suspended, ...rest } = user;
  const missing = [
    rest.fullName.trim().length >= 2 ? null : "name",
    rest.email || rest.phone ? null : "contact",
    rest.emailVerifiedAt ? null : "verified",
    rest.totpEnabled ? null : "totp",
    rest.avatarUrl ? null : "avatar",
  ].filter((key): key is string => key !== null);
  return { ...rest, accountHealth: { score: Math.round(((5 - missing.length) / 5) * 100), missing } };
}

function roleIn(workspaceId: string): WorkspaceRole | null {
  const user = currentUser();
  return db().memberships.find((m) => m.userId === user.id && m.workspaceId === workspaceId)?.role ?? null;
}

const RANK: Record<WorkspaceRole, number> = { VIEWER: 1, EDITOR: 2, OWNER: 3 };

/** Équivalent du WorkspaceGuard côté API : un espace supprimé n'existe plus pour personne. */
function requireRole(workspaceId: string, minimum: WorkspaceRole) {
  const workspace = db().workspaces.find((w) => w.id === workspaceId);
  if (!workspace || workspace.deletedAt) throw problem(404, "Espace introuvable", "NOT_FOUND");
  const role = roleIn(workspaceId);
  if (!role) throw problem(404, "Ressource introuvable", "NOT_FOUND");
  if (RANK[role] < RANK[minimum]) throw problem(403, "Action non autorisée pour votre rôle", "FORBIDDEN");
  return role;
}

const PLATFORM_RANK: Record<PlatformRole, number> = { USER: 0, SUPPORT: 1, ADMIN: 2, SUPER_ADMIN: 3 };

/** Équivalent du RolesGuard : rôle plateforme minimal. */
function requirePlatform(minimum: PlatformRole) {
  const user = currentUser();
  if (PLATFORM_RANK[user.role] < PLATFORM_RANK[minimum]) throw problem(403, "Droits insuffisants", "FORBIDDEN");
  return user;
}

function projectOr404(pid: string): DbProject {
  const project = db().projects.find((p) => p.id === pid);
  if (!project) throw problem(404, "Projet introuvable", "NOT_FOUND");
  return project;
}

function latestVersion(logoId: string) {
  return db()
    .logoVersions.filter((v) => v.logoId === logoId)
    .sort((a, b) => b.number - a.number)[0]!;
}

// Créations du Studio : rangées à part (images intégrées), sous une clé dédiée du navigateur.
const STUDIO_KEY = "identite:mock-studio:v1";
let studioCache: StudioDesign[] | null = null;

function studioDesigns(): StudioDesign[] {
  if (studioCache) return studioCache;
  studioCache = storedList<StudioDesign>(STUDIO_KEY);
  return studioCache;
}

function saveStudioDesigns(designs: StudioDesign[]) {
  try {
    window.localStorage.setItem(STUDIO_KEY, JSON.stringify(designs));
    studioCache = designs;
  } catch {
    studioCache = null;
    throw problem(413, "Création trop lourde", "PAYLOAD_TOO_LARGE", "Le stockage du navigateur est plein : réduisez le nombre ou la taille des images.");
  }
}

// Planificateur de publications (mock) : même règle que le serveur, date à venir,
// un an au plus, création du projet seulement.
const PLANNER_KEY = "identite:mock-planner:v1";
let plannerCache: ScheduledPost[] | null = null;
function scheduledPosts(): ScheduledPost[] {
  if (plannerCache) return plannerCache;
  plannerCache = storedList<ScheduledPost>(PLANNER_KEY);
  return plannerCache;
}
function saveScheduledPosts(posts: ScheduledPost[]) {
  try {
    window.localStorage.setItem(PLANNER_KEY, JSON.stringify(posts));
    plannerCache = posts;
  } catch {
    plannerCache = null;
    throw problem(413, "Planificateur trop lourd", "PAYLOAD_TOO_LARGE", "Le stockage du navigateur est plein.");
  }
}
function plannerWhen(value: string): string {
  const when = new Date(value);
  if (Number.isNaN(when.getTime()) || when.getTime() <= Date.now()) {
    throw problem(400, "Choisissez une date et une heure à venir", "BAD_REQUEST");
  }
  if (when.getTime() - Date.now() > 366 * 86_400_000) {
    throw problem(400, "Planifiez au plus un an à l’avance", "BAD_REQUEST");
  }
  return when.toISOString();
}

function studioDesign(sdid: string) {
  const design = studioDesigns().find((d) => d.id === sdid);
  if (!design) throw problem(404, "Création introuvable", "NOT_FOUND");
  return design;
}

// Versions du Studio (mock, en mémoire) : instantané à la création et à chaque
// sauvegarde dont le document a changé, 20 dernières conservées par création.
interface MockStudioVersion { id: string; createdAt: string; name: string; doc: StudioDesign["doc"]; thumbnail: string | null }
/**
 * Même règle de lien que le serveur : chaque lien d'élément est stocké en
 * forme canonique (wa.me sans schéma accepté), un lien illisible ou avec
 * identifiants refuse la sauvegarde entière (400), comme en production.
 */
function cleanStudioDocLinks(doc: DesignDoc): DesignDoc {
  return {
    ...doc,
    pages: doc.pages.map((page) => ({
      ...page,
      elements: page.elements.map((element) => {
        if (element.link === undefined) return element;
        const link = validElementLink(element.link);
        if (!link) throw problem(400, "Lien d'élément invalide", "BAD_REQUEST");
        return { ...element, link };
      }),
    })),
  };
}

const studioVersions = new Map<string, MockStudioVersion[]>();
/** Site web Studio simulé : même état que le serveur, en mémoire de session. */
const studioWebsites = new Map<string, { slug: string; publishedAt: string | null; views: number; passwordProtected?: boolean; domain?: string | null; domainToken?: string | null }>();
function studioWebState(design: StudioDesign) {
  const site = studioWebsites.get(design.id);
  return {
    published: Boolean(site?.publishedAt),
    slug: site?.slug ?? null,
    publishedAt: site?.publishedAt ?? null,
    views: site?.views ?? 0,
    dirty: Boolean(site?.publishedAt && design.updatedAt > site.publishedAt),
    passwordProtected: Boolean(site?.passwordProtected),
    domain: site?.domain ?? null,
    domainVerified: false,
    domainTxtHost: site?.domain ? `_marka.${site.domain}` : null,
    domainTxtValue: site?.domainToken ?? null,
  };
}

function snapshotStudio(design: StudioDesign) {
  const list = studioVersions.get(design.id) ?? [];
  const fingerprint = JSON.stringify(design.doc);
  if (list[0] && JSON.stringify(list[0].doc) === fingerprint && list[0].name === design.name) return;
  studioVersions.set(design.id, [{ id: id("sv"), createdAt: now(), name: design.name, doc: structuredClone(design.doc), thumbnail: design.thumbnail }, ...list].slice(0, 20));
}
function studioSummary(design: StudioDesign) {
  const { doc: _doc, ...summary } = structuredClone(design);
  return { ...summary, isFavorite: Boolean(design.isFavorite), deletedAt: design.deletedAt ?? null };
}

// Traduction de démonstration : petit dictionnaire FR/EN, repli honnête étiqueté.
const MOCK_TRANSLATIONS: [string, string][] = [
  ["bonjour", "hello"], ["merci", "thank you"], ["bienvenue", "welcome"], ["nouveau", "new"], ["nouvelle", "new"],
  ["offre spéciale", "special offer"], ["promotion", "sale"], ["prix", "price"], ["gratuit", "free"], ["découvrir", "discover"],
  ["commander", "order now"], ["acheter", "buy"], ["contactez-nous", "contact us"], ["appelez-nous", "call us"],
  ["ouverture", "opening"], ["qualité", "quality"], ["service", "service"], ["restaurant", "restaurant"], ["boutique", "shop"],
  ["livraison", "delivery"], ["disponible", "available"], ["maintenant", "now"], ["aujourd'hui", "today"], ["demain", "tomorrow"],
  ["formation", "training"], ["atelier", "workshop"], ["événement", "event"], ["fête", "celebration"], ["mariage", "wedding"],
  ["anniversaire", "birthday"], ["solde", "sale"], ["réduction", "discount"], ["meilleur", "best"], ["rapide", "fast"],
];
function mockTranslate(text: string, target: "fr" | "en") {
  let out = text;
  const pairs = [...MOCK_TRANSLATIONS].sort((a, b) => b[0].length - a[0].length);
  for (const [fr, en] of pairs) {
    const [from, to] = target === "en" ? [fr, en] : [en, fr];
    out = out.replace(new RegExp(from.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "gi"), (match) =>
      match[0] === match[0]?.toUpperCase() ? to.charAt(0).toUpperCase() + to.slice(1) : to,
    );
  }
  return out;
}

const ROSTER_INVALID = "Fichier d’effectif invalide";
const NAME_NOT_FOUND = "Nom introuvable";

// Textile : tenues rangées à part (images intégrées), sous une clé dédiée du navigateur.
const APPAREL_KEY = "identite:mock-apparel:v1";
const RULES_DISCLAIMER = "Les préréglages reprennent les principales règles connues ; le règlement officiel de la compétition fait foi.";
const MOCK_PRESETS: RulePreset[] = [
  { id: "rp-football-men", code: "FOOTBALL_MEN", name: "Football hommes (FIFA, UEFA)" },
  { id: "rp-football-women", code: "FOOTBALL_WOMEN", name: "Football femmes (FIFA, UEFA)" },
  { id: "rp-fiba", code: "FIBA", name: "Basket (FIBA)" },
  { id: "rp-free", code: "FREE", name: "Libre (t-shirt, loisir)" },
];
let apparelCache: ApparelDesign[] | null = null;

function apparelDesigns(): ApparelDesign[] {
  if (apparelCache) return apparelCache;
  apparelCache = storedList<ApparelDesign>(APPAREL_KEY);
  return apparelCache;
}

function saveApparel(designs: ApparelDesign[]) {
  try {
    window.localStorage.setItem(APPAREL_KEY, JSON.stringify(designs));
    apparelCache = designs;
  } catch {
    apparelCache = null;
    throw problem(413, "Tenue trop lourde", "PAYLOAD_TOO_LARGE", "Le stockage du navigateur est plein : réduisez le nombre ou la taille des images.");
  }
}

function apparelDesign(did: string) {
  const design = apparelDesigns().find((d) => d.id === did);
  if (!design) throw problem(404, "Tenue introuvable", "NOT_FOUND");
  return design;
}

function apparelTemplate(tid: string): ApparelTemplate {
  const template = DEFAULT_TEMPLATES.find((t) => t.id === tid);
  if (!template) throw problem(400, "Support introuvable ou désactivé", "BAD_REQUEST");
  return template;
}

/** Une tenue modifiée après l'envoi du BAT doit être revalidée. */
function unlockApparel(design: ApparelDesign) {
  if (design.status === "PROOF_SENT" || design.status === "APPROVED") Object.assign(design, { status: "DRAFT", approvedAt: null, proofToken: null });
  design.updatedAt = now();
}

/** Contrôle de l'effectif : numéros en double, tailles absentes du support. */
function rosterIssues(entries: RosterEntry[], sizes: string[]): ApparelIssue[] {
  const issues: ApparelIssue[] = [];
  const seen = new Set<string>();
  for (const e of entries) {
    if (e.number && seen.has(e.number)) issues.push({ code: "DUPLICATE_NUMBER", severity: "error", message: `Numéro ${e.number} attribué deux fois` });
    if (e.number) seen.add(e.number);
    if (!sizes.includes(e.size)) issues.push({ code: "UNKNOWN_SIZE", severity: "error", message: `Taille ${e.size} indisponible pour ${e.displayName}` });
  }
  return issues;
}

function apparelCheck(design: ApparelDesign) {
  const template = apparelTemplate(design.templateId);
  const issues = checkElements(template.zones, design.elements, design.technique, design.garmentColor);
  if (design.roster) issues.push(...rosterIssues(design.roster.entries, template.sizes.map((s) => s.label)));
  const errors = issues.filter((i) => i.severity === "error");
  return { ok: errors.length === 0, errors, warnings: issues.filter((i) => i.severity === "warning"), disclaimer: design.rulePresetId ? RULES_DISCLAIMER : undefined, referenceSize: "M" };
}

/** CSV d'effectif (virgule ou point-virgule) : nom, nom_imprime, numero, taille, poste, quantite. */
function parseRoster(csv: string): RosterEntry[] {
  const lines = csv.split(/\r?\n/).filter((l) => l.trim());
  const separator = (lines[0] ?? "").includes(";") ? ";" : ",";
  // En-têtes Excel FR (« Numéro », « Nom imprimé ») : forme canonique comme côté serveur.
  const header = (lines[0] ?? "").split(separator).map((h) => h.trim().toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[\s-]+/g, "_"));
  const missing = ["nom", "numero", "taille"].filter((c) => !header.includes(c));
  if (!lines.length || missing.length) throw problem(422, ROSTER_INVALID, "UNPROCESSABLE", `Colonnes manquantes : ${missing.join(", ") || "nom, numero, taille"}`);
  // Mêmes bornes que côté serveur : l'import CSV ne contourne pas les limites
  // de l'enregistrement direct (500 lignes, quantité 1 à 1000, longueurs).
  if (lines.length - 1 > 500) throw problem(422, ROSTER_INVALID, "UNPROCESSABLE", `Effectif trop grand : 500 lignes maximum (${lines.length - 1} reçues)`);
  return lines.slice(1).map((line, i) => {
    const cells = line.split(separator).map((c) => c.trim());
    const get = (key: string) => cells[header.indexOf(key)] ?? "";
    const quantity = get("quantite") ? Number(get("quantite")) : 1;
    if (!get("nom")) throw problem(422, ROSTER_INVALID, "UNPROCESSABLE", `Ligne ${i + 2} : nom manquant`);
    if (!Number.isInteger(quantity) || quantity < 1 || quantity > 1000) throw problem(422, ROSTER_INVALID, "UNPROCESSABLE", `Ligne ${i + 2} : quantité invalide (1 à 1000)`);
    // Blancs internes réduits comme côté serveur : le nom imprimé est relu
    // sur le maillot et le BAT public.
    const clean = (v: string) => v.trim().replace(/\s+/g, " ");
    const playerName = clean(get("nom"));
    const displayName = clean(get("nom_imprime")) || playerName.toUpperCase();
    const size = clean(get("taille")).toUpperCase();
    const role = clean(get("poste")) || null;
    if (playerName.length > 120 || displayName.length > 40) throw problem(422, ROSTER_INVALID, "UNPROCESSABLE", `Ligne ${i + 2} : nom trop long (120 caractères, 40 imprimés)`);
    if (size.length > 20 || (role !== null && role.length > 40)) throw problem(422, ROSTER_INVALID, "UNPROCESSABLE", `Ligne ${i + 2} : taille ou poste trop long`);
    if (get("numero") && !/^\d{1,3}$/.test(get("numero"))) throw problem(422, ROSTER_INVALID, "UNPROCESSABLE", `Ligne ${i + 2} : numéro invalide (1 à 3 chiffres)`);
    return { playerName, displayName, number: get("numero") || null, size, quantity, role };
  });
}

// Sites web : rangés à part (images téléversées en data URL), sous une clé dédiée du navigateur.
const SITES_KEY = "identite:mock-sites:v1";
type MockSite = Omit<Website, "dirty" | "url" | "formUrl" | "assetsUrl" | "unreadMessages" | "displayedLogoId" | "free"> & {
  messages: WebsiteMessage[];
};
let sitesCache: MockSite[] | null = null;

function mockSites(): MockSite[] {
  if (sitesCache) return sitesCache;
  sitesCache = storedList<MockSite>(SITES_KEY);
  return sitesCache;
}

function saveMockSites(sites: MockSite[]) {
  try {
    window.localStorage.setItem(SITES_KEY, JSON.stringify(sites));
    sitesCache = sites;
  } catch {
    sitesCache = null;
    throw problem(413, "Site trop lourd", "PAYLOAD_TOO_LARGE", "Le stockage du navigateur est plein : retirez des images du site.");
  }
}

function mockSite(webid: string) {
  const site = mockSites().find((s) => s.id === webid);
  if (!site) throw problem(404, "Site introuvable", "NOT_FOUND");
  return site;
}

/** Logo du site : le choisi, sinon le favori ou le plus récent du projet. */
function siteLogo(projectId: string, logoId: string | null) {
  const logos = db().logos.filter((l) => l.projectId === projectId);
  return (
    logos.find((l) => l.id === logoId) ??
    logos.find((l) => l.isFavorite) ??
    [...logos].sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0]
  );
}

function siteDto(site: MockSite): Website {
  const project = projectOr404(site.projectId);
  const workspace = db().workspaces.find((w) => w.id === project.workspaceId);
  const { messages, ...rest } = site;
  return structuredClone({
    ...rest,
    dirty: site.published && !!site.publishedAt && Date.parse(site.updatedAt) > Date.parse(site.publishedAt),
    url: `${typeof window === "undefined" ? "" : window.location.origin}/site/${site.slug}`,
    formUrl: "",
    assetsUrl: "",
    unreadMessages: messages.filter((m) => !m.readAt).length,
    displayedLogoId: siteLogo(site.projectId, site.logoId)?.id ?? null,
    free: workspace?.planCode === "FREE",
  });
}

function toLogo(logo: ReturnType<typeof db>["logos"][number]): Logo {
  const { jobId: _jobId, ...rest } = logo;
  const current = latestVersion(logo.id);
  return { ...rest, current: { id: current.id, number: current.number, label: current.label, spec: current.spec, createdAt: current.createdAt } };
}

function toName(name: ReturnType<typeof db>["names"][number]): NameSuggestion {
  const userId = db().currentUserId ?? "";
  const { jobId: _jobId, votes, ...rest } = name;
  return {
    ...rest,
    votes: Object.values(votes).reduce<number>((sum, v) => sum + v, 0),
    myVote: votes[userId] ?? 0,
  };
}

function toProject(project: DbProject): Project {
  const data = db();
  const chosen = data.names.find((n) => n.id === project.chosenNameId);
  const logos = data.logos.filter((l) => l.projectId === project.id);
  const favorite = logos.find((l) => l.isFavorite) ?? logos[0];
  return {
    ...project,
    chosenName: chosen ? toName(chosen) : null,
    progress: {
      brief: Boolean(project.brief),
      name: Boolean(chosen),
      logo: logos.length > 0,
      signatures: data.signatures.some((s) => s.projectId === project.id) || data.slogans.some((s) => s.projectId === project.id && s.isChosen),
      kit: data.brandKits.some((k) => k.projectId === project.id),
      site: typeof window !== "undefined" && mockSites().some((site) => site.projectId === project.id && site.published),
    },
    previewSpec: favorite ? latestVersion(favorite.id).spec : null,
  };
}

function toWorkspace(workspace: ReturnType<typeof db>["workspaces"][number], role: WorkspaceRole): Workspace {
  const { renewsAt: _renewsAt, deletedAt: _deletedAt, ...rest } = workspace;
  // Même forme que le serveur : membres réels comptés, plafond de l'offre du mock.
  const memberCount = db().memberships.filter((m) => m.workspaceId === workspace.id).length;
  const maxMembers = { FREE: 1, PACK: 1, ASSOCIATION: 3, PRO: 5, AGENCY: 15 }[workspace.planCode] ?? null;
  return { ...rest, viewerDownloads: Boolean(workspace.viewerDownloads), role, memberCount, maxMembers };
}

function projectName(project: DbProject) {
  return db().names.find((n) => n.id === project.chosenNameId)?.value ?? project.title;
}

// ─── Tâches de génération ───

function startJob(project: DbProject, kind: JobKind, cost: number, input: Record<string, unknown>, idempotencyKey: string) {
  // Même forme canonique que le serveur : une clé collée avec des espaces
  // aux bords retrouve la même tâche au lieu d'en créer une deuxième.
  idempotencyKey = idempotencyKey.trim();
  // Même règle que le serveur : retour de relance aux blancs réduits,
  // espaces seuls = aucun retour.
  if (typeof input.feedback === "string") {
    const text = input.feedback.trim().replace(/\s+/g, " ");
    input = { ...input, feedback: text === "" ? undefined : text };
  }
  const data = db();
  const existing = data.jobs.find((j) => j.input.idempotencyKey === idempotencyKey);
  if (existing) return existing; // Idempotency-Key : même requête, même tâche

  const workspace = data.workspaces.find((w) => w.id === project.workspaceId)!;
  if (workspace.creditBalance < cost) throw problem(402, "Crédits insuffisants", "INSUFFICIENT_CREDITS");

  if (workspace.planCode === "FREE" && (kind === "NAMES" || kind === "LOGOS")) {
    const usage = data.freeUsage[workspace.id]?.day === today() ? data.freeUsage[workspace.id]! : { day: today(), names: 0, logos: 0 };
    if (kind === "NAMES" && usage.names >= FREE_QUOTAS.nameBatchesPerDay) throw problem(429, "Quota gratuit atteint : 3 lots de noms par jour", "FREE_QUOTA");
    if (kind === "LOGOS" && usage.logos >= FREE_QUOTAS.logoBatchesPerDay) throw problem(429, "Quota gratuit atteint : 1 lot de logos par jour", "FREE_QUOTA");
    if (kind === "NAMES") usage.names += 1;
    else usage.logos += 1;
    data.freeUsage[workspace.id] = usage;
  }

  const job: DbJob = {
    id: id("job"),
    projectId: project.id,
    workspaceId: workspace.id,
    kind,
    status: "QUEUED",
    progress: 0,
    costCredits: cost,
    error: null,
    createdAt: now(),
    startedAt: now(),
    finishedAt: null,
    input: { ...input, idempotencyKey },
    durationMs: JOB_DURATIONS[kind],
    materialized: false,
    willFail: typeof input.feedback === "string" && input.feedback.includes("__echec__"),
  };
  // Débit au lancement, dans la même transaction que la création de la tâche (§11.4)
  if (cost > 0) writeLedger(workspace.id, -cost, "GENERATION", `${kind} — ${projectName(project)}`, { jobId: job.id });
  data.jobs.unshift(job);
  if (project.status === "DRAFT") project.status = "IN_PROGRESS";
  save();
  return job;
}

function materialize(job: DbJob) {
  if (job.materialized) return;
  const data = db();
  job.materialized = true;
  job.finishedAt = now();
  const project = data.projects.find((p) => p.id === job.projectId);

  if (job.willFail || !project) {
    job.status = "FAILED";
    job.error = "Le fournisseur IA n'a pas répondu après 3 tentatives.";
    // Remboursement automatique (PAY-05)
    if (job.costCredits > 0) writeLedger(job.workspaceId, job.costCredits, "REFUND", `Échec ${job.kind}`, { jobId: job.id });
    save();
    return;
  }

  const seed = Date.parse(job.createdAt) % 100000;
  if (job.kind === "NAMES") {
    const existing = new Set(data.names.filter((n) => n.projectId === project.id).map((n) => n.value.toLowerCase()));
    const reference = data.names.find((n) => n.id === job.input.referenceNameId)?.value;
    const names = generateNames({
      brief: project.brief,
      title: project.title,
      entityType: project.entityType,
      exclude: existing,
      feedback: job.input.feedback as string | undefined,
      reference,
      seed,
    });
    for (const name of names) {
      data.names.unshift({ ...name, id: id("nm"), projectId: project.id, jobId: job.id, isFavorite: false, isRejected: false, votes: {}, checks: [], createdAt: now() });
    }
    logActivity(project.id, `a généré ${names.length} noms`);
  }

  if (job.kind === "LOGOS") {
    const chosen = data.names.find((n) => n.id === project.chosenNameId);
    const slogan = data.slogans.find((s) => s.projectId === project.id && s.isChosen)?.text;
    const reference = typeof job.input.referenceLogoId === "string" ? latestVersion(job.input.referenceLogoId)?.spec : undefined;
    const specs = generateLogoSpecs({
      text: chosen?.value ?? project.title,
      tagline: slogan ?? (chosen?.acronym && chosen.meaning.startsWith("Sigle") ? chosen.meaning.replace(/^Sigle de « (.*) »\.$/, "$1") : ""),
      type: job.input.type as Logo["type"],
      style: job.input.style as Logo["style"],
      palette: job.input.palette as string[] | undefined,
      brief: project.brief,
      feedback: job.input.feedback as string | undefined,
      reference,
      seed,
    });
    for (const spec of specs) {
      const logoId = id("lg");
      data.logos.unshift({
        id: logoId,
        projectId: project.id,
        jobId: job.id,
        type: spec.type,
        engine: job.input.engine as Logo["engine"],
        style: job.input.style as Logo["style"],
        isFavorite: false,
        isExclusive: false,
        createdAt: now(),
      });
      data.logoVersions.push({ id: id("lv"), logoId, number: 1, label: "Proposition", spec, createdAt: now() });
    }
    logActivity(project.id, `a généré ${specs.length} logos`);
  }

  if (job.kind === "SLOGANS") {
    const exclude = new Set(data.slogans.filter((s) => s.projectId === project.id).map((s) => s.text.toLowerCase()));
    const texts = generateSlogans({
      name: projectName(project),
      brief: project.brief,
      tone: job.input.tone as never,
      maxWords: Number(job.input.maxWords ?? 8),
      language: (job.input.language as "fr" | "en") ?? "fr",
      kind: (job.input.kind as never) ?? "SLOGAN",
      exclude,
      seed,
    });
    for (const text of texts) {
      data.slogans.unshift({ id: id("sl"), projectId: project.id, text, kind: (job.input.kind as never) ?? "SLOGAN", tone: job.input.tone as never, isFavorite: false, isChosen: false, createdAt: now() });
    }
    logActivity(project.id, `a généré ${texts.length} propositions de signature`);
  }

  if (job.kind === "BRAND_GUIDE" || job.kind === "EXPORT_ZIP") {
    const kit = data.brandKits.find((k) => k.id === job.input.kitId);
    if (kit) {
      if (job.kind === "BRAND_GUIDE") kit.guideReady = true;
      else kit.zipReady = true;
    }
    if (data.currentUserId) {
      notify(data.currentUserId, {
        type: "EXPORT_READY",
        title: job.kind === "BRAND_GUIDE" ? "Charte graphique prête" : "Archive ZIP prête",
        body: `${projectName(project)} : votre export est disponible pendant 7 jours.`,
        href: `/app/projets/${project.id}/kit`,
      });
    }
  }

  job.status = "SUCCEEDED";
  job.progress = 100;
  const workspace = data.workspaces.find((w) => w.id === job.workspaceId);
  if (workspace && workspace.creditBalance <= LOW_CREDITS_THRESHOLD && data.currentUserId) {
    notify(data.currentUserId, { type: "LOW_CREDITS", title: "Crédits bas", body: `Il reste ${workspace.creditBalance} crédits dans ${workspace.name}.`, href: "/app/facturation" });
  }
  save();
}

function jobState(job: DbJob): JobEvent {
  if (job.status === "CANCELED") return { jobId: job.id, status: job.status, progress: job.progress, error: job.error };
  const elapsed = Date.now() - Date.parse(job.createdAt);
  if (!job.materialized && elapsed >= job.durationMs) materialize(job);
  if (!job.materialized) {
    job.status = elapsed < 300 ? "QUEUED" : "RUNNING";
    job.progress = Math.min(95, Math.round((elapsed / job.durationMs) * 100));
  }
  return { jobId: job.id, status: job.status, progress: job.progress, error: job.error };
}

function session(userId: string): Session {
  const data = db();
  data.currentUserId = userId;
  const token = `mock.${userId}.${Date.now()}`;
  tokenStore.set(token);
  save();
  const user = data.users.find((u) => u.id === userId)!;
  return { accessToken: token, user: toUser(user) };
}

function kitToDto(kit: ReturnType<typeof db>["brandKits"][number]): BrandKit {
  const spec = kit.logoSpec;
  // Simulation : sigle et origine du nom retenu actuel (l'API les fige dans la version).
  const project = db().projects.find((p) => p.id === kit.projectId);
  const chosen = db().names.find((n) => n.id === project?.chosenNameId);
  const fontIds = spec ? [spec.fontId, "montserrat"] : ["montserrat"];
  return {
    id: kit.id,
    projectId: kit.projectId,
    version: kit.version,
    name: kit.name ?? null,
    acronym: chosen?.acronym ?? null,
    meaning: chosen?.meaning ?? null,
    devise: null,
    mission: null,
    logoSvg: null,
    guideCost: kit.guideReady ? 0 : CREDIT_COSTS.BRAND_GUIDE_PDF,
    restoredFrom: kit.restoredFrom ?? null,
    palette: spec ? paletteFromColors(spec.colors) : [],
    fonts: [...new Set(fontIds)].map((fid) => {
      const font = FONTS.find((f) => f.id === fid)!;
      return { id: font.id, name: font.name, license: "SIL Open Font License 1.1" };
    }),
    logoSpec: spec,
    slogan: kit.slogan,
    shareToken: kit.shareToken,
    shareExpiresAt: kit.shareExpiresAt,
    hasPassword: Boolean(kit.sharePassword),
    guidePdfUrl: kit.guideReady ? `/app/projets/${kit.projectId}/kit/charte?v=${kit.version}` : null,
    zipUrl: kit.zipReady ? "client" : null,
    createdAt: kit.createdAt,
  };
}

export const mockClient: ApiClient = {
  mode: "mock",
  isAvailable: (feature) => feature !== "googleLogin" && feature !== "studioExport",

  auth: {
    async register({ fullName: rawName, email: rawEmail, password }) {
      await wait();
      const email = rawEmail.trim().toLowerCase();
      const fullName = rawName.trim().replace(/\s+/g, " ");
      if (fullName.length < 2) throw problem(400, "Le nom est requis", "NAME_REQUIRED");
      const data = db();
      if (data.users.some((u) => u.email.toLowerCase() === email.toLowerCase())) throw problem(409, "Un compte existe déjà avec cet e-mail", "EMAIL_TAKEN");
      if (password.length < 8) throw problem(400, "Le mot de passe doit contenir au moins 8 caractères", "WEAK_PASSWORD");
      const userId = id("u");
      const workspaceId = id("w");
      data.users.push({ id: userId, email, phone: null, password, fullName, avatarUrl: null, locale: "fr", country: "GN", role: "USER", emailVerifiedAt: null, totpEnabled: false, suspendedAt: null, createdAt: now() });
      // Espace personnel créé à l'inscription (PRJ-01)
      data.workspaces.push({ id: workspaceId, name: `Espace de ${fullName.split(" ")[0]}`, slug: workspaceId, kind: "PERSONAL", creditBalance: 0, planCode: "FREE", renewsAt: null });
      data.memberships.push({ userId, workspaceId, role: "OWNER", joinedAt: now() });
      writeLedger(workspaceId, 10, "PROMO", "Crédits de bienvenue");
      return session(userId);
    },
    async login({ email: rawEmail, password, totpCode }) {
      await wait(300);
      cleanTotpCode(totpCode);
      const email = rawEmail.trim().toLowerCase();
      const user = db().users.find((u) => u.email.trim().toLowerCase() === email);
      if (!user || user.password !== password) throw problem(401, "E-mail ou mot de passe incorrect", "INVALID_CREDENTIALS");
      if (user.suspendedAt) throw problem(403, "Ce compte est suspendu", "SUSPENDED");
      return session(user.id);
    },
    async refresh() {
      const data = db();
      if (!data.currentUserId || !data.users.some((u) => u.id === data.currentUserId)) return null;
      return session(data.currentUserId);
    },
    async logout() {
      db().currentUserId = null;
      tokenStore.set(null);
      save();
    },
    async google(idToken, totpCode) {
      if (!idToken.trim() || idToken.trim().length > 8192)
        throw problem(400, "Jeton Google requis", "INVALID_TOKEN");
      cleanTotpCode(totpCode);
      throw problem(501, "Connexion Google indisponible en mode simulé", "NOT_AVAILABLE");
    },
    async verifyEmail(token) {
      await wait();
      if (!token.trim() || token.trim().length > 8192)
        throw problem(400, "Lien invalide ou expiré", "INVALID_TOKEN");
    },
    async requestOtp() {
      await wait();
    },
    async verifyOtp(phone, code) {
      await wait();
      if (code.replace(/\s/g, "") !== "123456") throw problem(400, "Code incorrect (en mode simulé : 123456)", "INVALID_OTP");
      const user = db().users.find((u) => u.phone === phone.replace(/[\s.()-]/g, "")) ?? db().users[0]!;
      return session(user.id);
    },
    async forgotPassword() {
      await wait();
    },
    async resetPassword(token) {
      await wait();
      if (!token.trim() || token.trim().length > 8192)
        throw problem(400, "Lien invalide ou expiré", "INVALID_TOKEN");
    },
    async setup2fa() {
      await wait();
      const secret = "JBSWY3DPEHPK3PXP";
      return { secret, otpauthUrl: `otpauth://totp/Marka:${currentUser().email}?secret=${secret}&issuer=Marka` };
    },
    async verify2fa(code) {
      await wait();
      if (!/^\d{6}$/.test(code.replace(/\s/g, ""))) throw problem(400, "Code à 6 chiffres attendu", "INVALID_TOTP");
      currentUser().totpEnabled = true;
      save();
      return { backupCodes: Array.from({ length: 10 }, () => `${randomString(4)}-${randomString(4)}`.toLowerCase()) };
    },
  },

  me: {
    async get() {
      return toUser(currentUser());
    },
    async update(patch) {
      await wait();
      const cleanPatch = { ...patch };
      if (cleanPatch.fullName !== undefined) {
        cleanPatch.fullName = cleanPatch.fullName.trim().replace(/\s+/g, " ");
        if (cleanPatch.fullName.length < 2) throw problem(400, "Le nom est requis", "NAME_REQUIRED");
      }
      // Locale/pays normalisés comme côté serveur ; espaces seuls = champ absent (valeur conservée).
      if (cleanPatch.locale !== undefined) {
        const locale = cleanPatch.locale.trim().toLowerCase().split(/[-_]/)[0];
        if (locale === "") delete cleanPatch.locale;
        else cleanPatch.locale = locale;
      }
      if (cleanPatch.country !== undefined) {
        const country = cleanPatch.country.trim().toUpperCase();
        if (country === "") delete cleanPatch.country;
        else cleanPatch.country = country;
      }
      // Avatar normalisé comme côté serveur ; espaces seuls = absent, non-https refusé.
      if (cleanPatch.avatarUrl !== undefined && cleanPatch.avatarUrl !== null) {
        const trimmed = cleanPatch.avatarUrl.trim();
        if (trimmed === "") delete cleanPatch.avatarUrl;
        else {
          let url: URL | null = null;
          try { url = new URL(trimmed); } catch { url = null; }
          if (!url || url.protocol !== "https:") throw problem(400, "L’URL de l’avatar doit être en https", "VALIDATION");
          // Même borne que le serveur : 2048 caractères en forme canonique.
          if (url.href.length > 2048) throw problem(400, "L’URL de l’avatar est trop longue", "VALIDATION");
          cleanPatch.avatarUrl = url.href;
        }
      }
      Object.assign(currentUser(), cleanPatch);
      save();
      return toUser(currentUser());
    },
    async remove() {
      await wait();
      const user = currentUser();
      const data = db();
      data.users = data.users.filter((u) => u.id !== user.id);
      data.currentUserId = null;
      tokenStore.set(null);
      save();
    },
    async exportData() {
      const data = db();
      const user = currentUser();
      const blob = new Blob([JSON.stringify({ exportedAt: new Date().toISOString(), user: { ...toUser(user), memberships: data.memberships.filter((m) => m.userId === user.id) } }, null, 2)], { type: "application/json" });
      return { url: URL.createObjectURL(blob) };
    },
  },

  workspaces: {
    async list() {
      const user = currentUser();
      const data = db();
      return data.memberships
        .filter((m) => m.userId === user.id)
        .map((m) => ({ workspace: data.workspaces.find((w) => w.id === m.workspaceId), role: m.role }))
        .filter(({ workspace }) => workspace && !workspace.deletedAt)
        .map(({ workspace, role }) => toWorkspace(workspace!, role));
    },
    async create({ name: rawName }) {
      await wait();
      const user = currentUser();
      const data = db();
      const name = rawName.trim().replace(/\s+/g, " ");
      if (name.length < 2) throw problem(400, "Le nom de l’espace est trop court", "VALIDATION");
      const workspace = { id: id("w"), name, slug: name.toLowerCase().replace(/\W+/g, "-"), kind: "ORGANIZATION" as const, creditBalance: 0, planCode: "FREE" as const, renewsAt: null };
      data.workspaces.push(workspace);
      data.memberships.push({ userId: user.id, workspaceId: workspace.id, role: "OWNER", joinedAt: now() });
      save();
      return toWorkspace(workspace, "OWNER");
    },
    async update(wid, { name, viewerDownloads }) {
      requireRole(wid, "OWNER");
      const workspace = db().workspaces.find((w) => w.id === wid)!;
      if (name !== undefined) {
        const cleanName = name.trim().replace(/\s+/g, " ");
        if (cleanName.length < 2) throw problem(400, "Le nom de l’espace est trop court", "VALIDATION");
        workspace.name = cleanName;
      }
      if (viewerDownloads !== undefined) workspace.viewerDownloads = viewerDownloads;
      audit("workspace.update", "Workspace", wid);
      save();
      return toWorkspace(workspace, "OWNER");
    },
    async remove(wid, confirm) {
      await wait();
      requireRole(wid, "OWNER");
      const data = db();
      const workspace = data.workspaces.find((w) => w.id === wid)!;
      if (workspace.kind === "PERSONAL") throw problem(400, "L’espace personnel disparaît avec le compte", "VALIDATION");
      if (confirm.trim().replace(/\s+/g, " ") !== workspace.name) throw problem(400, "Saisissez le nom exact de l’espace pour confirmer", "VALIDATION");
      workspace.deletedAt = now();
      for (const project of data.projects) if (project.workspaceId === wid && !project.deletedAt) project.deletedAt = now();
      data.invitations = data.invitations.filter((i) => i.workspaceId !== wid);
      audit("workspace.delete", "Workspace", wid);
      save();
    },
    async members(wid) {
      requireRole(wid, "VIEWER");
      const data = db();
      return data.memberships
        .filter((m) => m.workspaceId === wid)
        .map((m) => {
          const user = data.users.find((u) => u.id === m.userId);
          return { userId: m.userId, fullName: user?.fullName ?? "—", email: user?.email ?? null, avatarUrl: user?.avatarUrl ?? null, role: m.role, joinedAt: m.joinedAt };
        });
    },
    async invitations(wid) {
      requireRole(wid, "OWNER");
      return db().invitations.filter((i) => i.workspaceId === wid).map(({ token, ...rest }) => ({ ...rest, link: `/invitation/${token}` }));
    },
    async invite(wid, { email, role, asLink }) {
      await wait();
      requireRole(wid, "OWNER");
      const token = id("inv");
      const normalizedEmail = email?.trim().toLowerCase() || undefined;
      role = role.trim().toUpperCase() as typeof role;
      const invitation = { id: id("i"), workspaceId: wid, email: asLink || !normalizedEmail ? "lien d'invitation" : normalizedEmail, role, token, expiresAt: new Date(Date.now() + 7 * 864e5).toISOString() };
      db().invitations.push(invitation);
      save();
      return { id: invitation.id, email: invitation.email, role, expiresAt: invitation.expiresAt, link: `/invitation/${token}` };
    },
    async updateMember(wid, uid, role) {
      requireRole(wid, "OWNER");
      const membership = db().memberships.find((m) => m.workspaceId === wid && m.userId === uid);
      if (membership) membership.role = role.trim().toUpperCase() as typeof role;
      save();
    },
    async removeMember(wid, uid) {
      // Retrait par un propriétaire, ou départ volontaire de n'importe quel membre.
      const role = requireRole(wid, "VIEWER");
      const user = currentUser();
      if (uid !== user.id && role !== "OWNER") throw problem(403, "Seul un propriétaire peut retirer un autre membre", "FORBIDDEN");
      const data = db();
      const member = data.memberships.find((m) => m.workspaceId === wid && m.userId === uid);
      if (!member) throw problem(404, "Membre introuvable", "NOT_FOUND");
      const owners = data.memberships.filter((m) => m.workspaceId === wid && m.role === "OWNER").length;
      if (member.role === "OWNER" && owners <= 1) throw problem(409, "L’espace doit garder au moins un propriétaire", "CONFLICT");
      data.memberships = data.memberships.filter((m) => m !== member);
      save();
    },
    async acceptInvitation(token) {
      await wait();
      const user = currentUser();
      const data = db();
      const invitation = data.invitations.find((i) => i.token === cleanPublicToken(token));
      if (!invitation || Date.parse(invitation.expiresAt) < Date.now()) throw problem(410, "Invitation expirée ou invalide", "INVITATION_EXPIRED");
      if (!data.memberships.some((m) => m.userId === user.id && m.workspaceId === invitation.workspaceId)) {
        data.memberships.push({ userId: user.id, workspaceId: invitation.workspaceId, role: invitation.role, joinedAt: now() });
      }
      data.invitations = data.invitations.filter((i) => i.id !== invitation.id);
      save();
      return toWorkspace(data.workspaces.find((w) => w.id === invitation.workspaceId)!, invitation.role);
    },
  },

  projects: {
    async list(wid, filters = {}) {
      await wait(120);
      // Même règle que le serveur : « TRUE » collé vaut corbeille,
      // « false » vaut liste active, autre texte refusé.
      const trashRaw = filters.trash as boolean | string | undefined;
      const trashNorm = typeof trashRaw === "string" ? trashRaw.trim().toLowerCase() : trashRaw;
      if (trashNorm !== undefined && trashNorm !== "" && trashNorm !== true && trashNorm !== false && trashNorm !== "true" && trashNorm !== "false")
        throw problem(400, "Paramètre corbeille illisible", "VALIDATION");
      const trash = trashNorm === true || trashNorm === "true";
      // La corbeille relève de qui peut supprimer et restaurer : le propriétaire.
      requireRole(wid, trash ? "OWNER" : "VIEWER");
      const q = filters.q?.toLowerCase().trim().replace(/\s+/g, " ");
      return db()
        .projects.filter((p) => p.workspaceId === wid)
        .filter((p) => (trash ? p.deletedAt && Date.now() - Date.parse(p.deletedAt) < 30 * 864e5 : !p.deletedAt))
        .filter((p) => !filters.entityType?.trim() || p.entityType === filters.entityType.trim().toUpperCase())
        .filter((p) => !filters.status?.trim() || p.status === filters.status.trim().toUpperCase())
        .filter((p) => !q || p.title.toLowerCase().includes(q) || projectName(p).toLowerCase().includes(q))
        .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
        .map(toProject);
    },
    async create(wid, { title, entityType, existingName }) {
      await wait();
      requireRole(wid, "EDITOR");
      const data = db();
      const cleanTitle = title.trim().replace(/\s+/g, " ");
      if (!cleanTitle) throw problem(400, "Le titre est requis", "VALIDATION");
      const cleanName = existingName?.trim().replace(/\s+/g, " ");
      const project: DbProject = { id: id("p"), workspaceId: wid, entityType: entityType.trim().toUpperCase() as typeof entityType, status: "DRAFT", title: cleanTitle, chosenNameId: null, brief: null, createdAt: now(), updatedAt: now(), deletedAt: null };
      data.projects.push(project);
      if (cleanName) {
        // Parcours « J'ai déjà un nom »
        const nameId = id("nm");
        data.names.push({ id: nameId, projectId: project.id, jobId: null, value: cleanName, acronym: null, meaning: "Nom saisi par l'utilisateur", style: "PROPER", pronunciation: null, score: null, isFavorite: true, isRejected: false, votes: {}, checks: [], createdAt: now() });
        project.chosenNameId = nameId;
        project.status = "IN_PROGRESS";
      }
      logActivity(project.id, "a créé le projet");
      save();
      return toProject(project);
    },
    async get(pid) {
      await wait(80);
      const project = projectOr404(pid);
      requireRole(project.workspaceId, "VIEWER");
      return toProject(project);
    },
    async update(pid, patch) {
      const project = projectOr404(pid);
      requireRole(project.workspaceId, "EDITOR");
      const cleanPatch = { ...patch };
      if (cleanPatch.entityType !== undefined) cleanPatch.entityType = cleanPatch.entityType.trim().toUpperCase() as typeof cleanPatch.entityType;
      if (cleanPatch.status !== undefined) cleanPatch.status = cleanPatch.status.trim().toUpperCase() as typeof cleanPatch.status;
      if (cleanPatch.title !== undefined) {
        cleanPatch.title = cleanPatch.title.trim().replace(/\s+/g, " ");
        if (!cleanPatch.title) throw problem(400, "Le titre est requis", "VALIDATION");
      }
      Object.assign(project, cleanPatch, { updatedAt: now() });
      save();
      return toProject(project);
    },
    async remove(pid) {
      await wait();
      const project = projectOr404(pid);
      requireRole(project.workspaceId, "OWNER");
      project.deletedAt = now();
      save();
    },
    async restore(pid) {
      const project = projectOr404(pid);
      requireRole(project.workspaceId, "OWNER");
      project.deletedAt = null;
      save();
      return toProject(project);
    },
    async duplicate(pid) {
      await wait();
      const source = projectOr404(pid);
      requireRole(source.workspaceId, "EDITOR");
      const copy: DbProject = { ...structuredClone(source), id: id("p"), title: `${source.title} (copie)`, chosenNameId: null, status: "DRAFT", createdAt: now(), updatedAt: now() };
      db().projects.push(copy);
      save();
      return toProject(copy);
    },
    async saveBrief(pid, brief) {
      await wait();
      const project = projectOr404(pid);
      requireRole(project.workspaceId, "EDITOR");
      // Même normalisation que le serveur : blancs réduits, listes
      // sans vides ni doublons, secteur d'espaces refusé.
      const text = (value: string) => value.trim().replace(/\s+/g, " ");
      const tags = (values: string[]) => {
        const seen = new Set<string>();
        return values.map(text).filter((value) => {
          if (value === "" || seen.has(value.toLowerCase())) return false;
          seen.add(value.toLowerCase());
          return true;
        });
      };
      const normalized = {
        ...brief,
        sector: text(brief.sector),
        mission: text(brief.mission),
        values: tags(brief.values),
        audience: text(brief.audience),
        mustInclude: tags(brief.mustInclude),
        mustAvoid: tags(brief.mustAvoid),
        tone: text(brief.tone),
        languages: [...new Set(brief.languages.map((v) => v.trim().toLowerCase().split(/[-_]/)[0]).filter(Boolean))],
        nameStyles: [...new Set(brief.nameStyles.map((v) => v.trim().toUpperCase()).filter(Boolean))] as typeof brief.nameStyles,
      };
      if (normalized.sector === "") throw problem(400, "Le secteur est requis", "VALIDATION");
      if (normalized.mission.length > 500) throw problem(400, "La mission est limitée à 500 caractères", "VALIDATION");
      project.brief = normalized;
      project.updatedAt = now();
      if (project.status === "DRAFT") project.status = "IN_PROGRESS";
      logActivity(pid, "a enregistré le brief");
      save();
      return toProject(project);
    },
    async activity(pid) {
      return db().activity.filter((a) => a.projectId === pid).slice(0, 30);
    },
  },

  names: {
    async generate(pid, input, key) {
      await wait();
      const project = projectOr404(pid);
      requireRole(project.workspaceId, "EDITOR");
      return { jobId: startJob(project, "NAMES", CREDIT_COSTS.NAMES_BATCH, { ...input }, key).id };
    },
    async list(pid, options) {
      await wait(100);
      const project = projectOr404(pid);
      requireRole(project.workspaceId, "VIEWER");
      return db().names
        .filter((n) => n.projectId === pid && (!options?.favorites || n.isFavorite) && (options?.rejected || !n.isRejected))
        .map(toName);
    },
    async update(nid, patch) {
      const name = db().names.find((n) => n.id === nid);
      if (!name) throw problem(404, NAME_NOT_FOUND);
      requireRole(projectOr404(name.projectId).workspaceId, "EDITOR");
      Object.assign(name, patch);
      if (patch.isRejected) name.isFavorite = false;
      save();
      return toName(name);
    },
    async check(nid) {
      await wait(900);
      const data = db();
      const name = data.names.find((n) => n.id === nid);
      if (!name) throw problem(404, NAME_NOT_FOUND);
      // Cache 24 h (NOM-25)
      const fresh = name.checks[0] && Date.now() - Date.parse(name.checks[0].checkedAt) < 864e5;
      if (!fresh) {
        const others = data.projects.filter((p) => p.chosenNameId && p.id !== name.projectId).map((p) => projectName(p));
        name.checks = availabilityChecks(name.value, others);
        const domainsFree = name.checks.filter((c) => c.kind === "DOMAIN" && c.status === "AVAILABLE").length;
        name.score = Math.min(99, Math.round((name.score ?? 60) * 0.8 + domainsFree * 3.4));
        save();
      }
      return name.checks;
    },
    async vote(nid, value) {
      const user = currentUser();
      const name = db().names.find((n) => n.id === nid)!;
      requireRole(projectOr404(name.projectId).workspaceId, "VIEWER");
      if (name.votes[user.id] === value) delete name.votes[user.id];
      else name.votes[user.id] = value;
      save();
      return toName(name);
    },
    async choose(pid, nid) {
      await wait();
      const project = projectOr404(pid);
      requireRole(project.workspaceId, "EDITOR");
      const data = db();
      const name = data.names.find((n) => n.id === nid);
      if (!name) throw problem(404, NAME_NOT_FOUND);
      const hadName = Boolean(project.chosenNameId);
      project.chosenNameId = nid;
      project.updatedAt = now();
      name.isFavorite = true;
      // Changer de nom final crée une nouvelle version du kit (NOM-33)
      if (hadName && data.brandKits.some((k) => k.projectId === pid)) {
        const last = data.brandKits.filter((k) => k.projectId === pid).sort((a, b) => b.version - a.version)[0]!;
        data.brandKits.push({ ...last, id: id("kit"), version: last.version + 1, name: name.value, restoredFrom: null, shareToken: null, guideReady: false, zipReady: false, createdAt: now() });
      }
      logActivity(pid, `a retenu le nom « ${name.value} »`);
      save();
      return toProject(project);
    },
    async tryPublic(input) {
      await wait(700);
      // Même normalisation que côté serveur : secteur d'espaces refusé.
      const sector = input.sector.trim().replace(/\s+/g, " ");
      if (sector === "") throw problem(400, "Le secteur est requis", "VALIDATION");
      const keywords = [...new Map(input.keywords.map((k) => k.trim().replace(/\s+/g, " ")).filter(Boolean).map((k) => [k.toLowerCase(), k])).values()];
      const data = db();
      if (data.publicTries.day !== today()) data.publicTries = { day: today(), count: 0 };
      if (data.publicTries.count >= FREE_QUOTAS.publicTriesPerDay) throw problem(429, "Vous avez utilisé vos 3 essais du jour. Créez un compte gratuit pour continuer.", "TRY_LIMIT");
      data.publicTries.count += 1;
      save();
      const names = generateNames({
        brief: { sector, mission: "", values: keywords, audience: "", languages: ["fr"], nameStyles: [], maxLength: 16, mustInclude: keywords, mustAvoid: [], tone: "" },
        title: sector,
        entityType: input.entityType.trim().toUpperCase() as typeof input.entityType,
        exclude: new Set(),
        seed: Date.now() % 100000,
      });
      return { names: names.map(({ value, meaning, style }) => ({ value, meaning, style })), remaining: FREE_QUOTAS.publicTriesPerDay - data.publicTries.count };
    },
  },

  logos: {
    async generate(pid, input, key) {
      await wait();
      const project = projectOr404(pid);
      requireRole(project.workspaceId, "EDITOR");
      // Type, style et moteur canoniques comme côté serveur (trim + majuscules).
      const clean = {
        ...input,
        type: input.type.trim().toUpperCase() as typeof input.type,
        style: input.style.trim().toUpperCase() as typeof input.style,
        engine: input.engine.trim().toUpperCase() as typeof input.engine,
      };
      const cost = clean.engine === "IMAGE_VECTORIZE" ? CREDIT_COSTS.LOGOS_IMAGE_VECTORIZE : CREDIT_COSTS.LOGOS_SVG_COMPOSER;
      return { jobId: startJob(project, "LOGOS", cost, { ...clean, palette: cleanPalette(input.palette) }, key).id };
    },
    async importLogo(pid, { palette }) {
      await wait();
      const project = projectOr404(pid);
      requireRole(project.workspaceId, "EDITOR");
      const data = db();
      const logoId = id("lg");
      const [primary = "#111827", secondary = "#6b7280", text = "#111827"] = cleanPalette(palette) ?? [];
      data.logos.unshift({ id: logoId, projectId: pid, jobId: null, type: "ICON_TEXT", engine: "UPLOAD", style: "MODERN", isFavorite: true, isExclusive: false, createdAt: now() });
      data.logoVersions.push({
        id: id("lv"),
        logoId,
        number: 1,
        label: "Logo importé",
        spec: { ...DEFAULT_SPEC, text: projectName(project), colors: { primary, secondary, text, background: "#ffffff" } },
        createdAt: now(),
      });
      logActivity(pid, "a importé un logo existant");
      save();
      return toLogo(data.logos[0]!);
    },
    async list(pid, options) {
      await wait(100);
      const project = projectOr404(pid);
      requireRole(project.workspaceId, "VIEWER");
      return db().logos.filter((l) => l.projectId === pid && (!options?.favorites || l.isFavorite)).map(toLogo);
    },
    async get(lid) {
      const logo = db().logos.find((l) => l.id === lid);
      if (!logo) throw problem(404, "Logo introuvable", "NOT_FOUND");
      requireRole(projectOr404(logo.projectId).workspaceId, "VIEWER");
      return toLogo(logo);
    },
    async update(lid, patch) {
      const logo = db().logos.find((l) => l.id === lid)!;
      requireRole(projectOr404(logo.projectId).workspaceId, "EDITOR");
      Object.assign(logo, patch);
      save();
      return toLogo(logo);
    },
    async versions(lid) {
      return db()
        .logoVersions.filter((v) => v.logoId === lid)
        .sort((a, b) => b.number - a.number)
        .map(({ logoId: _logoId, ...v }) => v);
    },
    async saveVersion(lid, { spec, label }) {
      await wait();
      const logo = db().logos.find((l) => l.id === lid)!;
      requireRole(projectOr404(logo.projectId).workspaceId, "EDITOR");
      const number = latestVersion(lid).number + 1;
      const version = { id: id("lv"), logoId: lid, number, label: label?.trim().replace(/\s+/g, " ") || null, spec, createdAt: now() };
      db().logoVersions.push(version);
      logActivity(logo.projectId, `a enregistré la version ${number} d'un logo`);
      save();
      const { logoId: _logoId, ...rest } = version;
      return rest;
    },
    async requestExport(lid) {
      const logo = db().logos.find((l) => l.id === lid)!;
      requireRole(projectOr404(logo.projectId).workspaceId, "EDITOR");
      return { jobId: "client-export" };
    },
    async variants(lid) {
      const logo = db().logos.find((l) => l.id === lid);
      if (!logo) throw problem(404, "Logo introuvable", "NOT_FOUND");
      requireRole(projectOr404(logo.projectId).workspaceId, "VIEWER");
      const version = latestVersion(lid);
      return {
        versionId: version.id,
        variants: LOGO_VARIANTS.map((def) => ({
          id: def.id,
          file: `logo-${def.id}.svg`,
          dark: def.dark,
          svg: renderLogoSvg(version.spec, { variant: def.variant, layout: def.layout, withBackground: false }).svg,
        })),
      };
    },
  },

  studio: {
    async list(pid, options) {
      requireRole(projectOr404(pid).workspaceId, "VIEWER");
      return studioDesigns()
        .filter((d) => d.projectId === pid && (options?.trash ? Boolean(d.deletedAt) : !d.deletedAt))
        .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
        .map(studioSummary);
    },
    async create(pid, input) {
      await wait();
      const project = projectOr404(pid);
      requireRole(project.workspaceId, "EDITOR");
      const design: StudioDesign = {
        id: id("sd"),
        projectId: pid,
        name: input.name.trim().replace(/\s+/g, " "),
        format: cleanEnum(input.format),
        width: Math.round(input.doc.width),
        height: Math.round(input.doc.height),
        doc: cleanStudioDocLinks(input.doc),
        thumbnail: input.thumbnail ?? null,
        isFavorite: false,
        deletedAt: null,
        createdAt: now(),
        updatedAt: now(),
      };
      saveStudioDesigns([design, ...studioDesigns()]);
      snapshotStudio(design);
      logActivity(pid, `a créé « ${design.name} » dans le Studio`);
      return structuredClone(design);
    },
    async get(sdid) {
      const design = studioDesign(sdid);
      requireRole(projectOr404(design.projectId).workspaceId, "VIEWER");
      return structuredClone(design);
    },
    async save(sdid, patch) {
      const design = studioDesign(sdid);
      requireRole(projectOr404(design.projectId).workspaceId, "EDITOR");
      // Co-édition : même refus 409 que le serveur si la base a bougé.
      if (patch.doc && patch.baseUpdatedAt && patch.baseUpdatedAt !== design.updatedAt) {
        throw problem(409, "Un autre membre vient d'enregistrer cette création", "STUDIO_CONFLICT");
      }
      const normalizedName = patch.name?.trim().replace(/\s+/g, " ");
      if (normalizedName) design.name = normalizedName;
      if (patch.doc) Object.assign(design, { doc: cleanStudioDocLinks(patch.doc), width: Math.round(patch.doc.width), height: Math.round(patch.doc.height) });
      if (patch.thumbnail) design.thumbnail = patch.thumbnail;
      design.updatedAt = now();
      saveStudioDesigns(studioDesigns());
      snapshotStudio(design);
      return studioSummary(design);
    },
    async duplicate(sdid) {
      const source = studioDesign(sdid);
      requireRole(projectOr404(source.projectId).workspaceId, "EDITOR");
      const copy: StudioDesign = { ...structuredClone(source), id: id("sd"), name: `${source.name} (copie)`.slice(0, 120), isFavorite: false, deletedAt: null, createdAt: now(), updatedAt: now() };
      saveStudioDesigns([copy, ...studioDesigns()]);
      snapshotStudio(copy);
      return structuredClone(copy);
    },
    async remove(sdid) {
      const design = studioDesign(sdid);
      requireRole(projectOr404(design.projectId).workspaceId, "EDITOR");
      design.deletedAt = now();
      design.updatedAt = now();
      saveStudioDesigns(studioDesigns());
    },
    async undelete(sdid) {
      const design = studioDesign(sdid);
      requireRole(projectOr404(design.projectId).workspaceId, "EDITOR");
      design.deletedAt = null;
      design.updatedAt = now();
      saveStudioDesigns(studioDesigns());
      return studioSummary(design);
    },
    async setFavorite(sdid, isFavorite) {
      const design = studioDesign(sdid);
      requireRole(projectOr404(design.projectId).workspaceId, "EDITOR");
      design.isFavorite = Boolean(isFavorite);
      saveStudioDesigns(studioDesigns());
      return studioSummary(design);
    },
    async versions(sdid) {
      const design = studioDesign(sdid);
      requireRole(projectOr404(design.projectId).workspaceId, "VIEWER");
      if (!studioVersions.has(sdid)) snapshotStudio(design);
      return (studioVersions.get(sdid) ?? []).map((v) => ({ id: v.id, createdAt: v.createdAt, name: v.name, pageCount: v.doc.pages.length }));
    },
    async restoreVersion(sdid, vid) {
      const design = studioDesign(sdid);
      requireRole(projectOr404(design.projectId).workspaceId, "EDITOR");
      const version = (studioVersions.get(sdid) ?? []).find((v) => v.id === vid);
      if (!version) throw problem(404, "Version introuvable", "NOT_FOUND");
      snapshotStudio(design);
      Object.assign(design, { name: version.name, doc: structuredClone(version.doc), thumbnail: version.thumbnail, width: Math.round(version.doc.width), height: Math.round(version.doc.height), updatedAt: now() });
      saveStudioDesigns(studioDesigns());
      return structuredClone(design);
    },
    async duplicateVersion(sdid, vid) {
      const source = studioDesign(sdid);
      requireRole(projectOr404(source.projectId).workspaceId, "EDITOR");
      const version = (studioVersions.get(sdid) ?? []).find((v) => v.id === vid);
      if (!version) throw problem(404, "Version introuvable", "NOT_FOUND");
      const copy: StudioDesign = { ...structuredClone(source), id: id("sd"), name: `${version.name} (copie)`.slice(0, 120), doc: structuredClone(version.doc), thumbnail: version.thumbnail, width: Math.round(version.doc.width), height: Math.round(version.doc.height), isFavorite: false, deletedAt: null, createdAt: now(), updatedAt: now() };
      saveStudioDesigns([copy, ...studioDesigns()]);
      snapshotStudio(copy);
      return studioSummary(copy);
    },
    async translate(pid, input) {
      await wait();
      requireRole(projectOr404(pid).workspaceId, "EDITOR");
      const target = cleanEnum(input.target).split(/[-_]/)[0];
      if (target !== "fr" && target !== "en") throw problem(400, "Langue cible inconnue", "BAD_REQUEST");
      // Mêmes bornes que le serveur : 1 à 80 textes, chacun non vide et
      // de 500 caractères au plus une fois trimé.
      const texts = Array.isArray(input.texts)
        ? input.texts.map((text) => (typeof text === "string" ? text.trim() : text))
        : input.texts;
      if (
        !Array.isArray(texts) ||
        texts.length < 1 ||
        texts.length > 80 ||
        texts.some((text) => typeof text !== "string" || text.length < 1 || text.length > 500)
      )
        throw problem(400, "Textes requis (1 à 80, 500 caractères maximum chacun)", "BAD_REQUEST");
      return { texts: (texts as string[]).map((text) => mockTranslate(text, target)), provider: "local", demo: true };
    },
    async requestExport() {
      throw problem(501, "Bientôt disponible", "NOT_AVAILABLE", "Le PDF d'impression est produit par le serveur de la plateforme.");
    },
    async writing(pid, input) {
      await wait();
      requireRole(projectOr404(pid).workspaceId, "EDITOR");
      // Même validation que le serveur : texte non vide borné, action et
      // langue connues (forme collée normalisée, « fr-FR » = « fr »).
      const action = input.action.trim().toLowerCase();
      const language = input.language?.trim().toLowerCase().split(/[-_]/)[0] || undefined;
      const rawText = input.text.trim();
      if (!rawText || rawText.length > 2000) throw problem(400, "Texte requis (2000 caractères maximum)", "BAD_REQUEST");
      if (!["rewrite", "shorten", "lengthen", "title"].includes(action)) throw problem(400, "Action d’écriture inconnue", "BAD_REQUEST");
      if (language && !["fr", "en"].includes(language)) throw problem(400, "Langue inconnue", "BAD_REQUEST");
      // Repli local honnête (même esprit que le serveur sans Groq) : mise en
      // forme du texte fourni, aucune information inventée.
      const text = rawText.replace(/[ \t]+/g, " ");
      const sentences = text.split(/(?<=[.!?…])\s+/).filter(Boolean);
      const cap = (value: string) => (value ? value.charAt(0).toLocaleUpperCase("fr") + value.slice(1) : value);
      let out = text;
      if (action === "title") {
        out = cap((sentences[0] ?? text).replace(/[.!?…]+$/, "").split(/\s+/).slice(0, 8).join(" "));
      } else if (action === "shorten") {
        out = sentences.length > 1 ? sentences.slice(0, Math.max(1, Math.ceil(sentences.length / 2))).join(" ") : text;
      } else if (action === "lengthen" && sentences.length > 1) {
        out = sentences.map((part, i) => (i === 0 ? cap(part) : `De plus, ${part.charAt(0).toLocaleLowerCase("fr") + part.slice(1)}`)).join(" ");
      } else {
        out = sentences.map(cap).join(" ");
        if (!/[.!?…]$/.test(out)) out += ".";
      }
      return { text: out, provider: "local" as const, demo: true };
    },
    async videoPlan(sdid, pages, maxSide) {
      const design = studioDesign(sdid);
      requireRole(projectOr404(design.projectId).workspaceId, "EDITOR");
      const wanted = [...new Set(pages)].filter((i) => Number.isInteger(i) && i >= 0 && i < design.doc.pages.length && !design.doc.pages[i]!.hidden);
      if (!wanted.length || wanted.length > 30) throw problem(400, "Pages requises (30 au plus)", "BAD_REQUEST");
      return planVideoExport(design.doc, wanted, maxSide);
    },
    async webStatus(sdid) {
      const design = studioDesign(sdid);
      requireRole(projectOr404(design.projectId).workspaceId, "VIEWER");
      return studioWebState(design);
    },
    async publishWeb(sdid) {
      const design = studioDesign(sdid);
      requireRole(projectOr404(design.projectId).workspaceId, "EDITOR");
      const existing = studioWebsites.get(sdid);
      const slug = existing?.slug ?? `${slugify(design.name).slice(0, 40).replace(/-+$/, "") || "creation"}-${Math.random().toString(16).slice(2, 10)}`;
      studioWebsites.set(sdid, { slug, publishedAt: now(), views: existing?.views ?? 0, passwordProtected: existing?.passwordProtected });
      logActivity(design.projectId, `a publié le site web de sa création (/creation/${slug})`);
      return studioWebState(design);
    },
    async unpublishWeb(sdid) {
      const design = studioDesign(sdid);
      requireRole(projectOr404(design.projectId).workspaceId, "EDITOR");
      const existing = studioWebsites.get(sdid);
      if (existing) studioWebsites.set(sdid, { ...existing, publishedAt: null });
      return studioWebState(design);
    },
    async setWebPassword(sdid, password) {
      const design = studioDesign(sdid);
      requireRole(projectOr404(design.projectId).workspaceId, "EDITOR");
      if (password !== null && (password.length < 4 || password.length > 72)) throw new Error("Mot de passe de 4 à 72 caractères");
      const existing = studioWebsites.get(sdid);
      if (existing) studioWebsites.set(sdid, { ...existing, passwordProtected: password !== null });
      else if (password !== null) throw new Error("Publiez d'abord le site web");
      return studioWebState(design);
    },
    async setWebDomain(sdid, domain) {
      const design = studioDesign(sdid);
      requireRole(projectOr404(design.projectId).workspaceId, "EDITOR");
      const existing = studioWebsites.get(sdid);
      if (!existing) throw new Error("Publiez d'abord le site web");
      if (domain === null) {
        studioWebsites.set(sdid, { ...existing, domain: null, domainToken: null });
      } else {
        const normalized = domain.trim().toLowerCase().replace(/\.$/, "");
        if (!/^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]*[a-z0-9])?)+$/.test(normalized))
          throw new Error("Domaine invalide : écrivez par exemple boutique.gn");
        studioWebsites.set(sdid, { ...existing, domain: normalized, domainToken: `marka-verification=${Math.random().toString(16).slice(2, 10).repeat(4)}` });
      }
      return studioWebState(design);
    },
    async verifyWebDomain(sdid) {
      const design = studioDesign(sdid);
      requireRole(projectOr404(design.projectId).workspaceId, "EDITOR");
      // Démonstration locale : aucun DNS réel à interroger, rien n'est inventé.
      throw new Error("Vérification DNS impossible en démonstration locale : elle se fait sur le serveur Marka");
    },
    async presence(sdid, input) {
      // Simulation locale : aucun autre membre n'est inventé, on est seul.
      const design = studioDesign(sdid);
      requireRole(projectOr404(design.projectId).workspaceId, "VIEWER");
      const me = {
        userId: "mock-me",
        sessionId: input.sessionId,
        name: "Vous",
        color: "#0a7a42",
        pageIndex: input.pageIndex,
        cursor: input.cursor,
        selectionCount: input.selectionCount,
        updatedAt: Date.now(),
      };
      return { me, peers: [me] };
    },
    async leavePresence() {},
    presenceEvents() {
      return () => {};
    },
    async cutout() {
      throw problem(501, "Détourage IA non activé", "NOT_AVAILABLE", "Le détourage par IA est fourni par le serveur de la plateforme : utilisez le fond uni, la baguette ou les pinceaux.");
    },
    async generateImages(pid, rawInput, key) {
      await wait();
      const project = projectOr404(pid);
      requireRole(project.workspaceId, "EDITOR");
      // Même normalisation que le serveur : style/ratio/format canoniques,
      // format fait d'espaces = image libre.
      const format = rawInput.format?.trim().toLowerCase();
      const input = {
        ...rawInput,
        style: cleanEnum(rawInput.style) as typeof rawInput.style,
        aspect: cleanEnum(rawInput.aspect) as typeof rawInput.aspect,
        format: format ? format : undefined,
      };
      const job = startJob(project, "STUDIO_IMAGES", CREDIT_COSTS.STUDIO_IMAGES, { ...input }, key);
      // Même générateur que le fournisseur de démonstration de l'API.
      const ratio = input.aspect === "square" ? 1 : input.aspect === "portrait" ? 4 / 5 : 16 / 9;
      const width = ratio >= 1 ? 1200 : Math.round(1200 * ratio);
      const height = ratio >= 1 ? Math.round(1200 / ratio) : 1200;
      // Même normalisation que le serveur : minuscules, doublons retirés ;
      // moins de 2 couleurs distinctes = palette par défaut.
      const distinct = cleanPalette(input.palette) ?? [];
      const palette = distinct.length >= 2 ? distinct : ["#0f6b5c", "#f2b705", "#14281d", "#f6fbf4"];
      const style = input.style === "auto" ? (styleFromPrompt(input.prompt) ?? "abstract") : input.style;
      const seed = hashSeed(`${input.prompt}|${input.style}|${palette.join()}`);
      job.result = {
        demo: true,
        provider: "mock",
        images: Array.from({ length: input.count ?? 4 }, (_, i) => {
          const url = `data:image/svg+xml;base64,${base64Utf8(renderArtwork({ style, palette, width, height, seed: seed + i * 7919 }))}`;
          return { assetId: `mock-${job.id}-${i}`, url, downloadUrl: url, width, height };
        }),
      };
      save();
      return { jobId: job.id };
    },
  },

  slogans: {
    async generate(pid, input, key) {
      await wait();
      const project = projectOr404(pid);
      requireRole(project.workspaceId, "EDITOR");
      // Même normalisation que côté serveur : ton/type majuscules, langue primaire.
      const normalized = {
        ...input,
        tone: input.tone.trim().toUpperCase() as typeof input.tone,
        kind: input.kind.trim().toUpperCase() as typeof input.kind,
        language: (input.language.trim().toLowerCase().split(/[-_]/)[0] || "fr") as typeof input.language,
      };
      return { jobId: startJob(project, "SLOGANS", CREDIT_COSTS.SLOGANS_BATCH, normalized, key).id };
    },
    async list(pid) {
      return db().slogans.filter((s) => s.projectId === pid);
    },
    async update(sid, patch) {
      const data = db();
      const slogan = data.slogans.find((s) => s.id === sid)!;
      requireRole(projectOr404(slogan.projectId).workspaceId, "EDITOR");
      if (patch.isChosen) data.slogans.filter((s) => s.projectId === slogan.projectId && s.kind === slogan.kind).forEach((s) => (s.isChosen = false));
      Object.assign(slogan, patch, patch.text !== undefined ? { text: patch.text.trim().replace(/\s+/g, " ") } : {});
      save();
      return slogan;
    },
  },

  signatures: {
    async list(pid) {
      return db().signatures.filter((s) => s.projectId === pid);
    },
    async create(pid, input) {
      await wait();
      const project = projectOr404(pid);
      requireRole(project.workspaceId, "EDITOR");
      const data = db();
      input = { ...input, kind: input.kind.trim().toUpperCase() as typeof input.kind };
      if (input.kind !== "EMAIL" && !input.attested) throw problem(400, "Vous devez certifier être habilité à représenter la structure", "ATTESTATION_REQUIRED");
      let status: "ACTIVE" | "PENDING_REVIEW" = "ACTIVE";
      if (input.kind === "STAMP") {
        const stamp = input.data as StampData;
        if (findOfficialTerms(stamp.ringText, stamp.bottomText, stamp.centerText).length) status = "PENDING_REVIEW";
      }
      if (input.kind !== "EMAIL") {
        const workspace = data.workspaces.find((w) => w.id === project.workspaceId)!;
        if (workspace.creditBalance < CREDIT_COSTS.HANDWRITTEN_OR_STAMP) throw problem(402, "Crédits insuffisants", "INSUFFICIENT_CREDITS");
        writeLedger(workspace.id, -CREDIT_COSTS.HANDWRITTEN_OR_STAMP, "GENERATION", input.kind === "STAMP" ? "Cachet" : "Paraphe");
      }
      const signature = {
        id: id("sg"),
        projectId: pid,
        kind: input.kind,
        status,
        templateId: input.templateId?.trim().toLowerCase() || null,
        data: input.data,
        html: null,
        isPrivate: input.kind !== "EMAIL",
        attestedAt: input.attested ? now() : null,
        createdAt: now(),
      };
      data.signatures.unshift(signature);
      logActivity(pid, `a créé une signature (${input.kind.toLowerCase()})`);
      if (status === "PENDING_REVIEW") audit("signature.pending_review", "Signature", signature.id);
      save();
      return signature;
    },
    async update(sid, patch) {
      const signature = db().signatures.find((s) => s.id === sid)!;
      requireRole(projectOr404(signature.projectId).workspaceId, "EDITOR");
      const { attested, ...rest } = patch;
      if ("templateId" in rest) {
        const cleanTemplateId = rest.templateId?.trim().toLowerCase();
        if (cleanTemplateId) rest.templateId = cleanTemplateId;
        else delete rest.templateId;
      }
      if (signature.kind !== "EMAIL" && !attested) throw problem(400, "Vous devez certifier être habilité à représenter la structure", "ATTESTATION_REQUIRED");
      Object.assign(signature, rest);
      if (attested) signature.attestedAt = now();
      if (signature.kind === "STAMP") {
        const stamp = signature.data as StampData;
        signature.status = findOfficialTerms(stamp.ringText, stamp.bottomText, stamp.centerText).length ? "PENDING_REVIEW" : "ACTIVE";
      }
      save();
      return signature;
    },
    async html() {
      throw problem(501, "Généré dans le navigateur en mode simulé");
    },
    async fileUrl(sid) {
      return { url: `mock://signatures/${sid}`, expiresAt: new Date(Date.now() + 15 * 60e3).toISOString() };
    },
    async batch(_pid, csv) {
      return { count: csv.trim().split(/\r?\n/).length - 1, jobId: "client-batch" };
    },
  },

  brandKits: {
    async list(pid) {
      return db()
        .brandKits.filter((k) => k.projectId === pid)
        .sort((a, b) => b.version - a.version)
        .map(kitToDto);
    },
    async create(pid) {
      await wait();
      const project = projectOr404(pid);
      requireRole(project.workspaceId, "EDITOR");
      const data = db();
      const logos = data.logos.filter((l) => l.projectId === pid);
      const logo = logos.find((l) => l.isFavorite) ?? logos[0];
      const version = Math.max(0, ...data.brandKits.filter((k) => k.projectId === pid).map((k) => k.version)) + 1;
      const kit = {
        id: id("kit"),
        projectId: pid,
        version,
        name: projectName(project),
        restoredFrom: null,
        logoSpec: logo ? latestVersion(logo.id).spec : null,
        slogan: data.slogans.find((s) => s.projectId === pid && s.isChosen)?.text ?? null,
        shareToken: null,
        sharePassword: null,
        shareExpiresAt: null,
        guideReady: false,
        zipReady: false,
        createdAt: now(),
      };
      data.brandKits.push(kit);
      if (logo) logo.isExclusive = data.workspaces.find((w) => w.id === project.workspaceId)?.planCode !== "FREE";
      logActivity(pid, `a assemblé le kit v${version}`);
      save();
      return kitToDto(kit);
    },
    async restore(kid) {
      await wait();
      const data = db();
      const source = data.brandKits.find((k) => k.id === kid)!;
      requireRole(projectOr404(source.projectId).workspaceId, "EDITOR");
      const version = Math.max(...data.brandKits.filter((k) => k.projectId === source.projectId).map((k) => k.version)) + 1;
      const kit = { ...source, id: id("kit"), version, restoredFrom: source.version, shareToken: null, sharePassword: null, shareExpiresAt: null, zipReady: false, createdAt: now() };
      data.brandKits.push(kit);
      logActivity(source.projectId, `a restauré le kit v${source.version} (nouvelle version v${version})`);
      save();
      return kitToDto(kit);
    },
    async generateGuide(kid, idempotencyKey) {
      const kit = db().brandKits.find((k) => k.id === kid)!;
      const project = projectOr404(kit.projectId);
      requireRole(project.workspaceId, "EDITOR");
      return { jobId: startJob(project, "BRAND_GUIDE", kit.guideReady ? 0 : CREDIT_COSTS.BRAND_GUIDE_PDF, { kitId: kid }, idempotencyKey).id };
    },
    async generateZip(kid) {
      const kit = db().brandKits.find((k) => k.id === kid)!;
      const project = projectOr404(kit.projectId);
      requireRole(project.workspaceId, "EDITOR");
      return { jobId: startJob(project, "EXPORT_ZIP", 0, { kitId: kid }, `zip-${kid}-${Date.now()}`).id };
    },
    async share(kid, { enabled, password, expiresAt }) {
      await wait();
      const kit = db().brandKits.find((k) => k.id === kid)!;
      requireRole(projectOr404(kit.projectId).workspaceId, "EDITOR");
      const expiry = expiresAt?.trim() || null;
      // Même borne que le serveur (4 à 100 après trim) ; révocation jamais bloquée.
      const cleanPassword = password?.trim() || null;
      if (enabled && cleanPassword && (cleanPassword.length < 4 || cleanPassword.length > 100))
        throw problem(400, "Le mot de passe doit contenir 4 à 100 caractères", "VALIDATION");
      if (enabled && expiry && (Number.isNaN(Date.parse(expiry)) || Date.parse(expiry) <= Date.now()))
        throw problem(400, "La date d'expiration doit être dans le futur", "VALIDATION");
      kit.shareToken = enabled ? id("share").replace(/-/g, "").slice(0, 24) : null;
      kit.sharePassword = enabled ? cleanPassword : null;
      kit.shareExpiresAt = enabled ? expiry : null;
      save();
      return kitToDto(kit);
    },
    async publicKit(token, password) {
      await wait();
      const data = db();
      const kit = data.brandKits.find((k) => k.shareToken === cleanPublicToken(token));
      if (!kit || (kit.shareExpiresAt && Date.parse(kit.shareExpiresAt) < Date.now())) throw problem(404, "Ce lien de partage n'existe pas ou a expiré", "NOT_FOUND");
      // Comme le serveur : absent = requis, différent (ou plus de 100
      // caractères, borne de création) = incorrect.
      if (kit.sharePassword && !password?.trim()) throw problem(401, "Mot de passe requis", "PASSWORD_REQUIRED");
      if (kit.sharePassword && kit.sharePassword !== password?.trim()) throw problem(401, "Mot de passe incorrect", "PASSWORD_INVALID");
      const project = projectOr404(kit.projectId);
      const name = data.names.find((n) => n.id === project.chosenNameId);
      const dto: PublicKit = { ...kitToDto(kit), projectName: projectName(project), acronym: name?.acronym ?? null, meaning: name?.meaning ?? null, entityType: project.entityType };
      return dto;
    },
  },

  planner: {
    async list(pid) {
      requireRole(projectOr404(pid).workspaceId, "VIEWER");
      return scheduledPosts()
        .filter((post) => post.projectId === pid)
        .sort((a, b) => a.scheduledAt.localeCompare(b.scheduledAt))
        .slice(0, 200)
        .map((post) => structuredClone(post));
    },
    async create(pid, input) {
      await wait();
      const project = projectOr404(pid);
      requireRole(project.workspaceId, "EDITOR");
      const design = studioDesigns().find((d) => d.id === input.designId && d.projectId === pid && !d.deletedAt);
      if (!design) throw problem(400, "Cette création n’existe pas dans le projet", "BAD_REQUEST");
      if (scheduledPosts().filter((post) => post.projectId === pid && post.status === "PLANNED").length >= 200) {
        throw problem(400, "Limite de 200 publications planifiées atteinte", "BAD_REQUEST");
      }
      const post: ScheduledPost = {
        id: id("sp"),
        projectId: pid,
        designId: design.id,
        designName: design.name,
        designFormat: design.format,
        thumbnail: design.thumbnail,
        channel: input.channel,
        caption: (input.caption ?? "").trim().slice(0, 2200),
        scheduledAt: plannerWhen(input.scheduledAt),
        status: "PLANNED",
        publishedAt: null,
        createdAt: now(),
        updatedAt: now(),
      };
      saveScheduledPosts([post, ...scheduledPosts()]);
      return structuredClone(post);
    },
    async update(postId, patchInput) {
      await wait();
      const post = scheduledPosts().find((entry) => entry.id === postId);
      if (!post) throw problem(404, "Publication planifiée introuvable", "NOT_FOUND");
      requireRole(projectOr404(post.projectId).workspaceId, "EDITOR");
      const next: ScheduledPost = {
        ...post,
        ...(patchInput.channel !== undefined && { channel: patchInput.channel }),
        ...(patchInput.caption !== undefined && { caption: patchInput.caption.trim().slice(0, 2200) }),
        ...(patchInput.scheduledAt !== undefined && {
          scheduledAt: (patchInput.status ?? post.status) === "PLANNED" ? plannerWhen(patchInput.scheduledAt) : new Date(patchInput.scheduledAt).toISOString(),
        }),
        ...(patchInput.status !== undefined && {
          status: patchInput.status,
          publishedAt: patchInput.status === "PUBLISHED" ? now() : null,
        }),
        updatedAt: now(),
      };
      saveScheduledPosts(scheduledPosts().map((entry) => (entry.id === postId ? next : entry)));
      return structuredClone(next);
    },
    async remove(postId) {
      await wait();
      const post = scheduledPosts().find((entry) => entry.id === postId);
      if (!post) throw problem(404, "Publication planifiée introuvable", "NOT_FOUND");
      requireRole(projectOr404(post.projectId).workspaceId, "EDITOR");
      saveScheduledPosts(scheduledPosts().filter((entry) => entry.id !== postId));
    },
  },

  apparel: {
    async templates() {
      // Même ordre de taille que le seed serveur : position dans la liste (0–49).
      return structuredClone(DEFAULT_TEMPLATES).map((tpl) => ({
        ...tpl,
        sizes: tpl.sizes.map((size, i) => ({ ...size, sortOrder: i })),
      }));
    },
    async rulePresets() {
      return { disclaimer: RULES_DISCLAIMER, presets: structuredClone(MOCK_PRESETS) };
    },
    async list(pid) {
      requireRole(projectOr404(pid).workspaceId, "VIEWER");
      return apparelDesigns()
        .filter((d) => d.projectId === pid)
        .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
        .map((d) => ({
          id: d.id,
          templateId: d.templateId,
          name: d.name,
          technique: d.technique,
          garmentColor: d.garmentColor,
          status: d.status,
          updatedAt: d.updatedAt,
          template: { name: d.template.name, category: d.template.category },
          _count: { elements: d.elements.length },
        }));
    },
    async create(pid, input) {
      await wait();
      requireRole(projectOr404(pid).workspaceId, "EDITOR");
      const template = apparelTemplate(input.templateId);
      const preset = input.rulePresetId ? MOCK_PRESETS.find((p) => p.id === input.rulePresetId) : null;
      if (input.rulePresetId && !preset) throw problem(404, "Préréglage introuvable", "NOT_FOUND");
      if (!input.name.trim()) throw problem(400, "Le nom est requis", "VALIDATION");
      const design: ApparelDesign = {
        id: id("ad"),
        projectId: pid,
        templateId: template.id,
        rulePresetId: preset?.id ?? null,
        name: input.name.trim().replace(/\s+/g, " "),
        technique: input.technique.trim().toUpperCase() as typeof input.technique,
        garmentColor: cleanHex(input.garmentColor),
        status: "DRAFT",
        proofToken: null,
        approvedAt: null,
        createdAt: now(),
        updatedAt: now(),
        template: { id: template.id, name: template.name, category: template.category },
        rulePreset: preset ?? null,
        elements: [],
        roster: null,
      };
      saveApparel([design, ...apparelDesigns()]);
      logActivity(pid, `a créé la tenue « ${design.name} »`);
      return structuredClone(design);
    },
    async get(did) {
      const design = apparelDesign(did);
      requireRole(projectOr404(design.projectId).workspaceId, "VIEWER");
      return structuredClone(design);
    },
    async update(did, patch) {
      const design = apparelDesign(did);
      requireRole(projectOr404(design.projectId).workspaceId, "EDITOR");
      if (patch.rulePresetId !== undefined) {
        const preset = patch.rulePresetId ? MOCK_PRESETS.find((p) => p.id === patch.rulePresetId) : null;
        if (patch.rulePresetId && !preset) throw problem(404, "Préréglage introuvable", "NOT_FOUND");
        Object.assign(design, { rulePresetId: preset?.id ?? null, rulePreset: preset ?? null });
      }
      if (patch.name !== undefined) { const n = patch.name.trim().replace(/\s+/g, " "); if (!n) throw problem(400, "Le nom est requis", "VALIDATION"); design.name = n; }
      if (patch.technique?.trim()) design.technique = patch.technique.trim().toUpperCase() as typeof patch.technique;
      if (patch.garmentColor) design.garmentColor = cleanHex(patch.garmentColor);
      unlockApparel(design);
      saveApparel(apparelDesigns());
      return structuredClone(design);
    },
    async remove(did) {
      const design = apparelDesign(did);
      requireRole(projectOr404(design.projectId).workspaceId, "EDITOR");
      saveApparel(apparelDesigns().filter((d) => d.id !== did));
    },
    async saveElements(did, elements) {
      const design = apparelDesign(did);
      requireRole(projectOr404(design.projectId).workspaceId, "EDITOR");
      const keys = new Set(apparelTemplate(design.templateId).zones.map((z) => z.key));
      const normalized = elements.map((e) => ({ ...e, zoneKey: e.zoneKey.trim().toLowerCase() }));
      const unknown = [...new Set(normalized.filter((e) => !keys.has(e.zoneKey)).map((e) => e.zoneKey))];
      if (unknown.length) throw problem(400, `Zones absentes de ce support : ${unknown.join(", ")}`, "BAD_REQUEST");
      design.elements = normalized.map((e, i) => ({ ...structuredClone(e), kind: e.kind.trim().toUpperCase() as typeof e.kind, id: id("el"), rotationDeg: e.rotationDeg ?? 0, zIndex: e.zIndex !== undefined && Number.isInteger(e.zIndex) && e.zIndex >= 0 && e.zIndex <= 99 ? e.zIndex : i }));
      unlockApparel(design);
      saveApparel(apparelDesigns());
      return structuredClone(design);
    },
    async check(did) {
      await wait();
      const design = apparelDesign(did);
      requireRole(projectOr404(design.projectId).workspaceId, "EDITOR");
      return apparelCheck(design);
    },
    async importRoster(did, csv, name) {
      const design = apparelDesign(did);
      requireRole(projectOr404(design.projectId).workspaceId, "EDITOR");
      const entries = parseRoster(csv);
      const issues = rosterIssues(entries, apparelTemplate(design.templateId).sizes.map((s) => s.label));
      if (issues.length) throw new ApiError({ status: 422, title: "Effectif non conforme", detail: issues[0]!.message, code: "UNPROCESSABLE", issues });
      const rosterName = name?.trim().replace(/\s+/g, " ") ?? "";
      design.roster = { name: rosterName.length > 0 ? rosterName : "Effectif", entries };
      unlockApparel(design);
      saveApparel(apparelDesigns());
      const bySize: Record<string, number> = {};
      for (const e of entries) bySize[e.size] = (bySize[e.size] ?? 0) + e.quantity;
      return { roster: structuredClone(design.roster), summary: { players: entries.length, garments: Object.values(bySize).reduce((a, b) => a + b, 0), bySize } };
    },
    async proof(did) {
      await wait();
      const design = apparelDesign(did);
      requireRole(projectOr404(design.projectId).workspaceId, "EDITOR");
      if (design.status === "APPROVED" || design.status === "IN_PRODUCTION") throw problem(409, "Cette tenue est déjà approuvée", "CONFLICT");
      const report = apparelCheck(design);
      if (!report.ok) throw new ApiError({ status: 422, title: "BAT refusé", detail: "Corrigez les erreurs avant d’envoyer le BAT", code: "UNPROCESSABLE", issues: report.errors });
      design.proofToken ??= id().replace(/-/g, "").slice(0, 32);
      design.status = "PROOF_SENT";
      saveApparel(apparelDesigns());
      return { token: design.proofToken, url: `${window.location.origin}/bat/${design.proofToken}` };
    },
    async revokeProof(did) {
      const design = apparelDesign(did);
      requireRole(projectOr404(design.projectId).workspaceId, "EDITOR");
      design.proofToken = null;
      if (design.status === "PROOF_SENT") design.status = "DRAFT";
      saveApparel(apparelDesigns());
      return { revoked: true as const };
    },
    async publicProof(token) {
      await wait();
      const design = apparelDesigns().find((d) => d.proofToken === cleanPublicToken(token));
      if (!design) throw problem(404, "BAT introuvable ou révoqué", "NOT_FOUND");
      const template = apparelTemplate(design.templateId);
      return structuredClone({
        name: design.name,
        technique: design.technique,
        garmentColor: design.garmentColor,
        status: design.status,
        approvedAt: design.approvedAt,
        template: { name: template.name, category: template.category, zones: template.zones },
        elements: design.elements,
        roster: design.roster ? { name: design.roster.name, entries: design.roster.entries.map(({ displayName, number, size, quantity }) => ({ displayName, number, size, quantity })) } : null,
      });
    },
    async approveProof(token, approverName) {
      await wait();
      if (approverName.trim().replace(/\s+/g, " ").length < 2) throw problem(400, "Nom du signataire trop court", "VALIDATION");
      const design = apparelDesigns().find((d) => d.proofToken === cleanPublicToken(token));
      if (!design) throw problem(404, "BAT introuvable ou révoqué", "NOT_FOUND");
      if (design.status === "APPROVED") return { status: design.status, approvedAt: design.approvedAt };
      if (design.status !== "PROOF_SENT") throw problem(410, "Ce BAT n’est plus en attente d’approbation", "GONE");
      Object.assign(design, { status: "APPROVED", approvedAt: now() });
      saveApparel(apparelDesigns());
      return { status: design.status, approvedAt: design.approvedAt };
    },
    async jerseySheet(_pid, input) {
      await wait();
      return layoutJerseySheet(input);
    },
  },

  websites: {
    async get(pid) {
      requireRole(projectOr404(pid).workspaceId, "VIEWER");
      const site = mockSites().find((s) => s.projectId === pid);
      return site ? siteDto(site) : null;
    },
    async create(pid) {
      await wait();
      const project = projectOr404(pid);
      requireRole(project.workspaceId, "EDITOR");
      if (mockSites().some((s) => s.projectId === pid)) throw problem(409, "Ce projet a déjà un site web", "SITE_EXISTS");
      const logo = siteLogo(pid, null);
      if (!logo) throw problem(400, "Créez d’abord un logo : le site reprend votre identité visuelle", "NO_LOGO");
      const data = db();
      const name = projectName(project);
      const chosen = (kind: string) => data.slogans.find((s) => s.projectId === pid && s.isChosen && s.kind === kind)?.text ?? null;
      const card = data.signatures.find((s) => s.projectId === pid && s.kind === "EMAIL")?.data as EmailSignatureData | undefined;
      const brief = project.brief;
      const content = defaultSiteContent({
        name,
        slogan: chosen("SLOGAN"),
        mission: chosen("MISSION") ?? brief?.mission ?? null,
        sector: brief?.sector ?? null,
        values: brief?.values ?? [],
        audience: brief?.audience ?? null,
        language: brief?.languages?.[0] === "en" ? "en" : "fr",
        ...brandStyle(latestVersion(logo.id).spec),
        contact: { phone: card?.phones.find(Boolean) ?? "", email: card?.email ?? "", address: card?.address ?? "" },
        social: card ? socialsOf(card.socials) : {},
        icons: sectorIcons(brief?.sector ?? ""),
      });
      const stem = slugify(name).slice(0, 40);
      const base = stem.length >= 3 ? stem : `${stem || "mon"}-site`;
      const taken = new Set(mockSites().map((s) => s.slug));
      const slug = taken.has(base) ? `${base}-${id().slice(0, 4)}` : base;
      const site: MockSite = {
        id: id("site"),
        projectId: pid,
        slug,
        logoId: null,
        content,
        published: false,
        publishedAt: null,
        views: 0,
        media: [],
        messages: [],
        createdAt: now(),
        updatedAt: now(),
      };
      saveMockSites([...mockSites(), site]);
      logActivity(pid, "a créé le site web");
      save();
      return siteDto(site);
    },
    async update(webid, input) {
      const site = mockSite(webid);
      requireRole(projectOr404(site.projectId).workspaceId, "EDITOR");
      if (input.content) {
        const owned = new Set(site.media.map((m) => m.id));
        if (siteMediaIds(input.content).some((mid) => !owned.has(mid))) throw problem(400, "Image inconnue dans le contenu du site", "BAD_REQUEST");
        site.content = structuredClone(input.content);
      }
      if (input.slug !== undefined && input.slug !== site.slug) {
        const slug = input.slug.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
        if (!/^[a-z0-9](?:[a-z0-9-]{1,46}[a-z0-9])$/.test(slug) || ["admin", "api", "app", "site", "sites", "www", "aide", "support"].includes(slug)) {
          throw problem(400, "Adresse invalide : 3 à 48 lettres minuscules, chiffres ou tirets", "SLUG_INVALID");
        }
        if (mockSites().some((s) => s.slug === slug && s.id !== webid)) throw problem(409, "Cette adresse est déjà prise", "SLUG_TAKEN");
        site.slug = slug;
      }
      if (input.logoId !== undefined) { const logoId = cleanOptionalUuid(input.logoId); if (logoId !== undefined) site.logoId = logoId; }
      site.updatedAt = now();
      saveMockSites(mockSites());
      return siteDto(site);
    },
    async brand(webid) {
      const site = mockSite(webid);
      requireRole(projectOr404(site.projectId).workspaceId, "VIEWER");
      const logo = siteLogo(site.projectId, site.logoId);
      if (!logo) throw problem(400, "Le projet n’a plus de logo", "NO_LOGO");
      // Rendu du navigateur : polices nommées (l'API vectorise le texte).
      const assets = brandAssets(latestVersion(logo.id).spec);
      for (const group of [assets.logo, assets.mark]) {
        for (const asset of Object.values(group)) asset.svg = resolveFontVars(asset.svg);
      }
      return { name: projectName(projectOr404(site.projectId)), logoId: logo.id, assets };
    },
    async publish(webid) {
      await wait(400);
      const site = mockSite(webid);
      const project = projectOr404(site.projectId);
      requireRole(project.workspaceId, "EDITOR");
      if (!siteLogo(site.projectId, site.logoId)) throw problem(400, "Le projet n’a plus de logo", "NO_LOGO");
      const stamp = now();
      Object.assign(site, { published: true, publishedAt: stamp, updatedAt: stamp });
      saveMockSites(mockSites());
      logActivity(site.projectId, `a publié le site web (/site/${site.slug})`);
      save();
      return siteDto(site);
    },
    async unpublish(webid) {
      const site = mockSite(webid);
      requireRole(projectOr404(site.projectId).workspaceId, "EDITOR");
      site.published = false;
      saveMockSites(mockSites());
      logActivity(site.projectId, "a dépublié le site web");
      save();
      return siteDto(site);
    },
    async remove(webid) {
      const site = mockSite(webid);
      requireRole(projectOr404(site.projectId).workspaceId, "OWNER");
      saveMockSites(mockSites().filter((s) => s.id !== webid));
      logActivity(site.projectId, "a supprimé le site web");
      save();
    },
    async addMedia(webid, input) {
      await wait();
      const site = mockSite(webid);
      requireRole(projectOr404(site.projectId).workspaceId, "EDITOR");
      if (site.media.length >= 24) throw problem(400, "24 images au plus par site", "BAD_REQUEST");
      const match = /^data:(image\/(?:png|jpeg|webp));base64,/.exec(input.dataUrl);
      if (!match) throw problem(400, "Image JPEG, PNG ou WebP attendue", "BAD_REQUEST");
      const sizeBytes = Math.floor(((input.dataUrl.length - match[0].length) * 3) / 4);
      if (sizeBytes > 4 * 1024 * 1024) throw problem(400, "Image de 4 Mo au plus", "BAD_REQUEST");
      const media = { id: id("media"), url: input.dataUrl, alt: input.alt?.trim().replace(/\s+/g, " ") ?? "", mimeType: match[1]!, sizeBytes };
      site.media.push(media);
      saveMockSites(mockSites());
      return { id: media.id, url: media.url, alt: media.alt };
    },
    async removeMedia(webid, mid) {
      const site = mockSite(webid);
      requireRole(projectOr404(site.projectId).workspaceId, "EDITOR");
      if (!site.media.some((m) => m.id === mid)) throw problem(404, "Image introuvable", "NOT_FOUND");
      site.media = site.media.filter((m) => m.id !== mid);
      if (siteMediaIds(site.content).includes(mid)) {
        site.content.sections = site.content.sections.map((section) => {
          if (section.type === "hero" && section.image?.kind === "media" && section.image.id === mid) return { ...section, image: null };
          if (section.type === "gallery") return { ...section, images: section.images.filter((img) => img.kind !== "media" || img.id !== mid) };
          return section;
        });
        site.updatedAt = now();
      }
      saveMockSites(mockSites());
      return siteDto(site);
    },
    async messages(webid) {
      const site = mockSite(webid);
      requireRole(projectOr404(site.projectId).workspaceId, "EDITOR");
      return structuredClone(site.messages);
    },
    async markMessage(webid, msgid, read) {
      const site = mockSite(webid);
      requireRole(projectOr404(site.projectId).workspaceId, "EDITOR");
      const message = site.messages.find((m) => m.id === msgid);
      if (!message) throw problem(404, "Message introuvable", "NOT_FOUND");
      message.readAt = read ? now() : null;
      saveMockSites(mockSites());
      return structuredClone(message);
    },
    async removeMessage(webid, msgid) {
      const site = mockSite(webid);
      requireRole(projectOr404(site.projectId).workspaceId, "EDITOR");
      site.messages = site.messages.filter((m) => m.id !== msgid);
      saveMockSites(mockSites());
    },
    async exportZip() {
      throw problem(501, "Bientôt disponible", "NOT_AVAILABLE", "L’archive du site est produite par le serveur de la plateforme.");
    },
  },

  ai: {
    async status() {
      // Le mock est une démonstration assumée : rien n'est branché.
      return { provider: "mock" as const, groq: { configured: false }, cloudflare: { configured: false } };
    },
  },

  jobs: {
    async get(jid) {
      const job = db().jobs.find((j) => j.id === jid);
      if (!job) throw problem(404, "Tâche introuvable");
      jobState(job);
      const { workspaceId: _w, input: _i, durationMs: _d, materialized: _m, willFail: _f, ...rest } = job;
      return rest;
    },
    async recentImages(pid, limit = 8, sort = "recent", style = "all", q = "", favorite = false, aspect = "all", provider = "all", period = "all", withPalette = false, cost = "all", withTitle = false, palette: string[] = [], withoutFavorite = false, withoutTitle = false, withoutPalette = false, withStyle = false, withoutStyle = false, multipleImages = false, singleImage = false, allFavorites = false, allTitled = false, partiallyFavorites = false, partiallyTitled = false, nonSquare = false, nonPortrait = false, nonLandscape = false, richPalette = false, simplePalette = false, detailedPrompt = false, concisePrompt = false, withoutPrompt = false, withPrompt = false, withAspect = false, withoutAspect = false, withDimensions = false, withoutDimensions = false, withDuration = false, withoutDuration = false, withProvider = false, withoutProvider = false, withSize = false, withoutSize = false, withFinishedAt = false, withoutFinishedAt = false, withStartedAt = false, withoutStartedAt = false, withCreatedAt = false, withoutCreatedAt = false, withCost = false, withoutCost = false, incoherentDates = false, coherentDates = false, withMimeType = false) {
      // Même normalisation que le serveur : valeurs collées ramenées à leur forme canonique.
      sort = (sort.trim().toLowerCase() || "recent") as typeof sort;
      style = style.trim().toLowerCase() || "all";
      aspect = aspect.trim().toLowerCase() || "all";
      provider = provider.trim().toLowerCase() || "all";
      period = period.trim().toLowerCase() || "all";
      cost = cost.trim().toLowerCase() || "all";
      palette = palette.map((color) => color.trim().toLowerCase()).filter(Boolean);
      const needle = q
        .replace(/\s+/g, " ")
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .toLowerCase()
        .trim();
      return db()
        .jobs.filter(
          (j) =>
            j.projectId === pid &&
            j.kind === "STUDIO_IMAGES" &&
            j.status === "SUCCEEDED" &&
            (style === "all" || (typeof j.input?.style === "string" ? j.input.style : "auto") === style) &&
            (aspect === "all" || (["square", "portrait", "landscape"].includes(j.input?.aspect as string) ? j.input!.aspect : "square") === aspect) &&
            (!favorite || (j.result?.images ?? []).some((image) => image.favorite)) &&
            (!withoutFavorite || !(j.result?.images ?? []).some((image) => image.favorite)) &&
            (!withTitle ||
              (j.result?.images ?? []).some(
                (image) => typeof image.title === "string" && image.title.trim() !== "",
              )) &&
            (!withoutTitle ||
              !(j.result?.images ?? []).some(
                (image) => typeof image.title === "string" && image.title.trim() !== "",
              )) &&
            (palette.length < 2 ||
              (Array.isArray(j.input?.palette) &&
                j.input.palette.length === palette.length &&
                j.input.palette.every(
                  (color, i) =>
                    typeof color === "string" && color.toLowerCase() === palette[i].toLowerCase(),
                ))) &&
            (!withPalette ||
              (Array.isArray(j.input?.palette) &&
                j.input.palette.filter(
                  (color) => typeof color === "string" && /^#[0-9a-f]{6}$/i.test(color),
                ).length >= 2)) &&
            (!withoutPalette ||
              !(
                Array.isArray(j.input?.palette) &&
                j.input.palette.filter(
                  (color) => typeof color === "string" && /^#[0-9a-f]{6}$/i.test(color),
                ).length >= 2
              )) &&
            (!withStyle ||
              ["abstract", "gradient", "geometric", "waves", "wax", "bogolan", "confetti"].includes(
                j.input?.style as string,
              )) &&
            (!withoutStyle ||
              !["abstract", "gradient", "geometric", "waves", "wax", "bogolan", "confetti"].includes(
                j.input?.style as string,
              )) &&
            (!multipleImages || (j.result?.images ?? []).length >= 2) &&
            (!singleImage || (j.result?.images ?? []).length === 1) &&
            (!allFavorites || ((j.result?.images ?? []).length > 0 && (j.result?.images ?? []).every((image) => image.favorite))) &&
            (!allTitled ||
              ((j.result?.images ?? []).length > 0 &&
                (j.result?.images ?? []).every(
                  (image) => typeof image.title === "string" && image.title.trim() !== "",
                ))) &&
            (!partiallyFavorites ||
              ((j.result?.images ?? []).some((image) => image.favorite) &&
                (j.result?.images ?? []).some((image) => !image.favorite))) &&
            (!partiallyTitled ||
              ((j.result?.images ?? []).some(
                (image) => typeof image.title === "string" && image.title.trim() !== "",
              ) &&
                (j.result?.images ?? []).some(
                  (image) => !(typeof image.title === "string" && image.title.trim() !== ""),
                ))) &&
            (!nonSquare || j.input?.aspect === "portrait" || j.input?.aspect === "landscape") &&
            (!nonPortrait || j.input?.aspect === "square" || j.input?.aspect === "landscape") &&
            (!nonLandscape || j.input?.aspect === "square" || j.input?.aspect === "portrait") &&
            (!richPalette ||
              (Array.isArray(j.input?.palette) &&
                j.input.palette.filter(
                  (color) => typeof color === "string" && /^#[0-9a-f]{6}$/i.test(color),
                ).length >= 4)) &&
            (!simplePalette ||
              (Array.isArray(j.input?.palette) &&
                (() => {
                  const count = j.input.palette.filter(
                    (color) => typeof color === "string" && /^#[0-9a-f]{6}$/i.test(color),
                  ).length;
                  return count >= 2 && count <= 3;
                })())) &&
            (!detailedPrompt ||
              (typeof j.input?.prompt === "string" && j.input.prompt.trim().length >= 80)) &&
            (!concisePrompt ||
              (typeof j.input?.prompt === "string" && j.input.prompt.trim().length > 0 && j.input.prompt.trim().length < 80)) &&
            (!withoutPrompt ||
              !(typeof j.input?.prompt === "string" && j.input.prompt.trim().length > 0)) &&
            (!withPrompt ||
              (typeof j.input?.prompt === "string" && j.input.prompt.trim().length > 0)) &&
            (!withAspect ||
              ["square", "portrait", "landscape"].includes(j.input?.aspect as string)) &&
            (!withoutAspect ||
              !["square", "portrait", "landscape"].includes(j.input?.aspect as string)) &&
            (!withDimensions ||
              (j.result?.images ?? []).some(
                (image) =>
                  Number.isInteger(image.width) && (image.width as number) > 0 && (image.width as number) <= 8192 &&
                  Number.isInteger(image.height) && (image.height as number) > 0 && (image.height as number) <= 8192,
              )) &&
            (!withoutDimensions ||
              !(j.result?.images ?? []).some(
                (image) =>
                  Number.isInteger(image.width) && (image.width as number) > 0 && (image.width as number) <= 8192 &&
                  Number.isInteger(image.height) && (image.height as number) > 0 && (image.height as number) <= 8192,
              )) &&
            (!withDuration || (Number.isInteger(j.durationMs) && j.durationMs >= 0 && j.durationMs <= 3_600_000)) &&
            (!withoutDuration || !(Number.isInteger(j.durationMs) && j.durationMs >= 0 && j.durationMs <= 3_600_000)) &&
            (!withProvider || j.provider === "cloudflare-flux" || j.provider === "mock") &&
            (!withoutProvider || (j.provider !== "cloudflare-flux" && j.provider !== "mock")) &&
            (!withSize ||
              (j.result?.images ?? []).some(
                (image) =>
                  Number.isInteger(image.sizeBytes) && (image.sizeBytes as number) > 0 && (image.sizeBytes as number) <= 100_000_000,
              )) &&
            (!withoutSize ||
              !(j.result?.images ?? []).some(
                (image) =>
                  Number.isInteger(image.sizeBytes) && (image.sizeBytes as number) > 0 && (image.sizeBytes as number) <= 100_000_000,
              )) &&
            (!withFinishedAt || (typeof j.finishedAt === "string" && Number.isFinite(Date.parse(j.finishedAt)))) &&
            (!withoutFinishedAt || !(typeof j.finishedAt === "string" && Number.isFinite(Date.parse(j.finishedAt)))) &&
            (!withStartedAt || (typeof j.startedAt === "string" && Number.isFinite(Date.parse(j.startedAt)))) &&
            (!withoutStartedAt || !(typeof j.startedAt === "string" && Number.isFinite(Date.parse(j.startedAt)))) &&
            (!withCreatedAt || (typeof j.createdAt === "string" && Number.isFinite(Date.parse(j.createdAt)))) &&
            (!withoutCreatedAt || !(typeof j.createdAt === "string" && Number.isFinite(Date.parse(j.createdAt)))) &&
            (!withCost || (Number.isInteger(j.costCredits) && j.costCredits >= 0 && j.costCredits <= 1000)) &&
            (!withoutCost || !(Number.isInteger(j.costCredits) && j.costCredits >= 0 && j.costCredits <= 1000)) &&
            (!incoherentDates || (typeof j.startedAt === "string" && typeof j.finishedAt === "string" && Number.isFinite(Date.parse(j.startedAt)) && Number.isFinite(Date.parse(j.finishedAt)) && Date.parse(j.finishedAt) < Date.parse(j.startedAt))) &&
            (!coherentDates || (typeof j.startedAt === "string" && typeof j.finishedAt === "string" && Number.isFinite(Date.parse(j.startedAt)) && Number.isFinite(Date.parse(j.finishedAt)) && Date.parse(j.finishedAt) >= Date.parse(j.startedAt))) &&
            (!withMimeType ||
              (j.result?.images ?? []).some((image) =>
                ["image/png", "image/jpeg", "image/webp"].includes(image.mimeType as string),
              )) &&
            (provider === "all" || (j.provider ?? "mock") === provider) &&
            (cost === "all" || (cost === "free" ? j.costCredits === 0 : j.costCredits > 0)) &&
            (period === "all" ||
              new Date(j.createdAt).getTime() >=
                (period === "today"
                  ? new Date().setUTCHours(0, 0, 0, 0)
                  : Date.now() - (period === "week" ? 7 : 30) * 24 * 60 * 60 * 1000)) &&
            (!needle ||
              (typeof j.input?.prompt === "string" &&
                j.input.prompt
                  .normalize("NFD")
                  .replace(/[\u0300-\u036f]/g, "")
                  .toLowerCase()
                  .includes(needle)) ||
              (j.result?.images ?? []).some(
                (image) =>
                  typeof image.title === "string" &&
                  image.title
                    .normalize("NFD")
                    .replace(/[\u0300-\u036f]/g, "")
                    .toLowerCase()
                    .includes(needle),
              )),
        )
        .sort((a, b) => {
          // « Favoris d'abord » : lots étoilés en tête, récents ensuite.
          if (sort === "favorites") {
            const starred = (j: typeof a) =>
              (j.result?.images ?? []).some((image) => image.favorite) ? 1 : 0;
            const byStar = starred(b) - starred(a);
            if (byStar !== 0) return byStar;
          }
          if (sort === "cheapest" || sort === "priciest") {
            const cost = (j: typeof a) =>
              Number.isInteger(j.costCredits) && j.costCredits >= 0 && j.costCredits <= 1000
                ? j.costCredits
                : null;
            const ca = cost(a);
            const cb = cost(b);
            if (ca === null) return cb === null ? b.createdAt.localeCompare(a.createdAt) : 1;
            if (cb === null) return -1;
            if (ca !== cb) return sort === "priciest" ? cb - ca : ca - cb;
          }
          if (sort === "largest" || sort === "smallest") {
            const biggest = (j: typeof a) => {
              const sizes = (j.result?.images ?? [])
                .map((image) => image.sizeBytes)
                .filter(
                  (size): size is number =>
                    Number.isInteger(size) && (size as number) > 0 && (size as number) <= 100_000_000,
                );
              return sizes.length > 0 ? Math.max(...sizes) : null;
            };
            const sa = biggest(a);
            const sb = biggest(b);
            if (sa === null) return sb === null ? b.createdAt.localeCompare(a.createdAt) : 1;
            if (sb === null) return -1;
            if (sa !== sb) return sort === "largest" ? sb - sa : sa - sb;
          }
          if (sort === "resolution" || sort === "low-resolution") {
            const pixels = (j: typeof a) => {
              const areas = (j.result?.images ?? [])
                .map((image) =>
                  Number.isInteger(image.width) && image.width > 0 && image.width <= 8192 &&
                  Number.isInteger(image.height) && image.height > 0 && image.height <= 8192
                    ? image.width * image.height
                    : undefined,
                )
                .filter((area): area is number => area !== undefined);
              return areas.length > 0 ? Math.max(...areas) : null;
            };
            const pa = pixels(a);
            const pb = pixels(b);
            if (pa === null) return pb === null ? b.createdAt.localeCompare(a.createdAt) : 1;
            if (pb === null) return -1;
            if (pa !== pb) return sort === "low-resolution" ? pa - pb : pb - pa;
          }
          if (sort === "widest") {
            const widest = (j: typeof a) => {
              const widths = (j.result?.images ?? [])
                .map((image) =>
                  Number.isInteger(image.width) && image.width > 0 && image.width <= 8192
                    ? image.width
                    : undefined,
                )
                .filter((width): width is number => width !== undefined);
              return widths.length > 0 ? Math.max(...widths) : null;
            };
            const wa = widest(a);
            const wb = widest(b);
            if (wa === null) return wb === null ? b.createdAt.localeCompare(a.createdAt) : 1;
            if (wb === null) return -1;
            if (wa !== wb) return wb - wa;
          }
          if (sort === "tallest") {
            const tallest = (j: typeof a) => {
              const heights = (j.result?.images ?? [])
                .map((image) =>
                  Number.isInteger(image.height) && image.height > 0 && image.height <= 8192
                    ? image.height
                    : undefined,
                )
                .filter((height): height is number => height !== undefined);
              return heights.length > 0 ? Math.max(...heights) : null;
            };
            const ha = tallest(a);
            const hb = tallest(b);
            if (ha === null) return hb === null ? b.createdAt.localeCompare(a.createdAt) : 1;
            if (hb === null) return -1;
            if (ha !== hb) return hb - ha;
          }
          if (sort === "narrowest") {
            const narrowest = (j: typeof a) => {
              const widths = (j.result?.images ?? [])
                .map((image) =>
                  Number.isInteger(image.width) && image.width > 0 && image.width <= 8192
                    ? image.width
                    : undefined,
                )
                .filter((width): width is number => width !== undefined);
              return widths.length > 0 ? Math.max(...widths) : null;
            };
            const wa = narrowest(a);
            const wb = narrowest(b);
            if (wa === null) return wb === null ? b.createdAt.localeCompare(a.createdAt) : 1;
            if (wb === null) return -1;
            if (wa !== wb) return wa - wb;
          }
          if (sort === "shortest") {
            const shortest = (j: typeof a) => {
              const heights = (j.result?.images ?? [])
                .map((image) =>
                  Number.isInteger(image.height) && image.height > 0 && image.height <= 8192
                    ? image.height
                    : undefined,
                )
                .filter((height): height is number => height !== undefined);
              return heights.length > 0 ? Math.max(...heights) : null;
            };
            const ha = shortest(a);
            const hb = shortest(b);
            if (ha === null) return hb === null ? b.createdAt.localeCompare(a.createdAt) : 1;
            if (hb === null) return -1;
            if (ha !== hb) return ha - hb;
          }
          if (sort === "most-square") {
            const squareness = (j: typeof a) => {
              const deviations = (j.result?.images ?? [])
                .map((image) =>
                  Number.isInteger(image.width) && image.width > 0 && image.width <= 8192 &&
                  Number.isInteger(image.height) && image.height > 0 && image.height <= 8192
                    ? Math.abs(Math.log(image.width / image.height))
                    : undefined,
                )
                .filter((deviation): deviation is number => deviation !== undefined);
              return deviations.length > 0 ? Math.min(...deviations) : null;
            };
            const da = squareness(a);
            const db = squareness(b);
            if (da === null) return db === null ? b.createdAt.localeCompare(a.createdAt) : 1;
            if (db === null) return -1;
            if (da !== db) return da - db;
          }
          if (sort === "least-square") {
            const elongation = (j: typeof a) => {
              const deviations = (j.result?.images ?? [])
                .map((image) =>
                  Number.isInteger(image.width) && image.width > 0 && image.width <= 8192 &&
                  Number.isInteger(image.height) && image.height > 0 && image.height <= 8192
                    ? Math.abs(Math.log(image.width / image.height))
                    : undefined,
                )
                .filter((deviation): deviation is number => deviation !== undefined);
              return deviations.length > 0 ? Math.max(...deviations) : null;
            };
            const da = elongation(a);
            const db = elongation(b);
            if (da === null) return db === null ? b.createdAt.localeCompare(a.createdAt) : 1;
            if (db === null) return -1;
            if (da !== db) return db - da;
          }
          if (sort === "longest-prompt" || sort === "shortest-prompt") {
            const length = (j: typeof a) => {
              const prompt = j.input?.prompt;
              if (typeof prompt !== "string") return null;
              const trimmed = prompt.trim();
              return trimmed.length > 0 ? Math.min(trimmed.length, 10000) : null;
            };
            const la = length(a);
            const lb = length(b);
            if (la === null) return lb === null ? b.createdAt.localeCompare(a.createdAt) : 1;
            if (lb === null) return -1;
            if (la !== lb) return sort === "shortest-prompt" ? la - lb : lb - la;
          }
          if (sort === "title" || sort === "title-desc") {
            const label = (j: typeof a) => {
              const title = (j.result?.images ?? []).find(
                (image) => typeof image.title === "string" && image.title.trim() !== "",
              )?.title;
              const text = title ?? (typeof j.input?.prompt === "string" ? j.input.prompt : "");
              return text
                .normalize("NFD")
                .replace(/[\u0300-\u036f]/g, "")
                .toLowerCase()
                .trim();
            };
            const la = label(a);
            const lb = label(b);
            if (!la) return lb ? 1 : b.createdAt.localeCompare(a.createdAt);
            if (!lb) return -1;
            if (la !== lb) return sort === "title-desc" ? lb.localeCompare(la) : la.localeCompare(lb);
          }
          if (sort === "most-favorites" || sort === "fewest-favorites") {
            const count = (j: typeof a) => {
              const images = j.result?.images;
              return Array.isArray(images) && images.length > 0
                ? Math.min(images.filter((image) => image.favorite).length, 100)
                : null;
            };
            const ca = count(a);
            const cb = count(b);
            if (ca === null) return cb === null ? b.createdAt.localeCompare(a.createdAt) : 1;
            if (cb === null) return -1;
            if (ca !== cb) return sort === "fewest-favorites" ? ca - cb : cb - ca;
          }
          if (sort === "most-titled" || sort === "fewest-titled") {
            const count = (j: typeof a) => {
              const images = j.result?.images;
              return Array.isArray(images) && images.length > 0
                ? Math.min(images.filter((image) => typeof image.title === "string" && image.title.trim() !== "").length, 100)
                : null;
            };
            const ca = count(a);
            const cb = count(b);
            if (ca === null) return cb === null ? b.createdAt.localeCompare(a.createdAt) : 1;
            if (cb === null) return -1;
            if (ca !== cb) return sort === "fewest-titled" ? ca - cb : cb - ca;
          }
          if (sort === "most-images" || sort === "fewest-images") {
            const count = (j: typeof a) => {
              const images = j.result?.images;
              return Array.isArray(images) && images.length > 0
                ? Math.min(images.length, 100)
                : null;
            };
            const ca = count(a);
            const cb = count(b);
            if (ca === null) return cb === null ? b.createdAt.localeCompare(a.createdAt) : 1;
            if (cb === null) return -1;
            if (ca !== cb) return sort === "fewest-images" ? ca - cb : cb - ca;
          }
          if (sort === "most-colors" || sort === "fewest-colors") {
            const count = (j: typeof a) => {
              const colors = Array.isArray(j.input?.palette)
                ? (j.input.palette as unknown[]).filter(
                    (c): c is string => typeof c === "string" && /^#[0-9a-fA-F]{6}$/.test(c),
                  )
                : [];
              return colors.length >= 2 ? Math.min(colors.length, 6) : null;
            };
            const ca = count(a);
            const cb = count(b);
            if (ca === null) return cb === null ? b.createdAt.localeCompare(a.createdAt) : 1;
            if (cb === null) return -1;
            if (ca !== cb) return sort === "fewest-colors" ? ca - cb : cb - ca;
          }
          if (sort === "fastest" || sort === "slowest") {
            const dur = (j: typeof a) =>
              Number.isInteger(j.durationMs) && j.durationMs >= 0 && j.durationMs <= 3_600_000
                ? j.durationMs
                : null;
            const da = dur(a);
            const db = dur(b);
            if (da === null) return db === null ? b.createdAt.localeCompare(a.createdAt) : 1;
            if (db === null) return -1;
            if (da !== db) return sort === "slowest" ? db - da : da - db;
          }
          if (sort === "oldest") {
            const created = (j: typeof a) => {
              const time = typeof j.createdAt === "string" ? Date.parse(j.createdAt) : NaN;
              return Number.isFinite(time) ? time : null;
            };
            const ca = created(a);
            const cb = created(b);
            if (ca === null) return cb === null ? 0 : 1;
            if (cb === null) return -1;
            if (ca !== cb) return ca - cb;
          }
          return b.createdAt.localeCompare(a.createdAt);
        })
        .slice(0, Math.min(24, Math.max(1, limit)))
        .map((j) => ({
          id: j.id,
          prompt: typeof j.input?.prompt === "string" ? j.input.prompt : "",
          style: typeof j.input?.style === "string" ? j.input.style : "auto",
          aspect: ["square", "portrait", "landscape"].includes(j.input?.aspect as string)
            ? (j.input!.aspect as "square" | "portrait" | "landscape")
            : "square",
          provider: j.provider ?? "mock",
          palette: Array.isArray(j.input?.palette)
            ? (j.input.palette as unknown[]).filter(
                (c): c is string => typeof c === "string" && /^#[0-9a-fA-F]{6}$/.test(c),
              )
            : [],
          costCredits:
            Number.isInteger(j.costCredits) && j.costCredits >= 0 && j.costCredits <= 1000
              ? j.costCredits
              : null,
          durationMs:
            Number.isInteger(j.durationMs) && j.durationMs >= 0 && j.durationMs <= 3_600_000
              ? j.durationMs
              : null,
          createdAt: j.createdAt,
          images: j.result?.images ?? [],
        }));
    },
    async recentPrompts(pid, limit = 6) {
      const seen = new Map<string, { prompt: string; style: string; aspect: "square" | "portrait" | "landscape"; palette: string[]; lastUsedAt: string; count: number }>();
      for (const j of db()
        .jobs.filter((job) => job.projectId === pid && job.kind === "STUDIO_IMAGES" && job.status === "SUCCEEDED")
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt))) {
        const prompt = typeof j.input?.prompt === "string" ? j.input.prompt.trim() : "";
        if (prompt.length < 3) continue;
        const key = prompt.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
        const existing = seen.get(key);
        if (existing) {
          existing.count += 1;
          continue;
        }
        seen.set(key, {
          prompt,
          style: typeof j.input?.style === "string" ? j.input.style : "auto",
          aspect: ["square", "portrait", "landscape"].includes(j.input?.aspect as string)
            ? (j.input!.aspect as "square" | "portrait" | "landscape")
            : "square",
          palette: Array.isArray(j.input?.palette)
            ? (j.input.palette as unknown[]).filter(
                (c): c is string => typeof c === "string" && /^#[0-9a-fA-F]{6}$/.test(c),
              )
            : [],
          lastUsedAt: j.createdAt,
          count: 1,
        });
      }
      return [...seen.values()].slice(0, Math.min(12, Math.max(1, limit)));
    },
    async imageStats(pid) {
      const lots = db().jobs.filter(
        (job) => job.projectId === pid && job.kind === "STUDIO_IMAGES" && job.status === "SUCCEEDED",
      );
      const failedGenerations = db().jobs.filter(
        (job) => job.projectId === pid && job.kind === "STUDIO_IMAGES" && job.status === "FAILED",
      ).length;
      const images = lots.flatMap((job) => job.result?.images ?? []);
      return {
        generations: lots.length,
        freeGenerations: lots.filter((job) => job.costCredits === 0).length,
        paidGenerations: lots.filter((job) => job.costCredits > 0).length,
        creditsSpent: lots.reduce((sum, job) => sum + Math.max(0, job.costCredits), 0),
        generationsToday: lots.filter(
          (job) => Date.parse(job.createdAt) >= new Date().setUTCHours(0, 0, 0, 0),
        ).length,
        aiGenerations: lots.filter((job) => job.provider === "cloudflare-flux").length,
        demoGenerations: lots.filter((job) => (job.provider ?? "mock") === "mock").length,
        failedGenerations,
        successRatePercent:
          lots.length + failedGenerations > 0
            ? Math.round((lots.length / (lots.length + failedGenerations)) * 100)
            : null,
        lastGenerationAt:
          lots.map((job) => job.createdAt).sort().at(-1) ?? null,
        firstGenerationAt:
          lots.map((job) => job.createdAt).sort().at(0) ?? null,
        images: images.length,
        favorites: images.filter((image) => image.favorite).length,
        favoriteRatePercent:
          images.length > 0
            ? Math.round(
                (images.filter((image) => image.favorite).length / images.length) * 100,
              )
            : null,
        titled: images.filter((image) => image.title).length,
        averageDurationMs: (() => {
          const durations = lots
            .slice(0, 100)
            .map((job) => job.durationMs)
            .filter((ms) => Number.isInteger(ms) && ms >= 0 && ms <= 3_600_000);
          return durations.length > 0
            ? Math.round(durations.reduce((sum, ms) => sum + ms, 0) / durations.length)
            : null;
        })(),
        topStyle: (() => {
          const known = ["abstract", "gradient", "geometric", "waves", "wax", "bogolan", "confetti"];
          const counts = new Map<string, number>();
          for (const job of lots.slice(0, 100)) {
            const style = job.input?.style;
            if (typeof style === "string" && known.includes(style)) {
              counts.set(style, (counts.get(style) ?? 0) + 1);
            }
          }
          let best: { style: string; count: number } | null = null;
          for (const job of lots.slice(0, 100)) {
            const style = job.input?.style;
            if (typeof style !== "string") continue;
            const count = counts.get(style);
            if (count !== undefined && (best === null || count > best.count)) best = { style, count };
          }
          return best;
        })(),
        topAspect: (() => {
          const known = ["square", "portrait", "landscape"];
          const counts = new Map<string, number>();
          for (const job of lots.slice(0, 100)) {
            const aspect = job.input?.aspect;
            if (typeof aspect === "string" && known.includes(aspect)) {
              counts.set(aspect, (counts.get(aspect) ?? 0) + 1);
            }
          }
          let best: { aspect: string; count: number } | null = null;
          for (const job of lots.slice(0, 100)) {
            const aspect = job.input?.aspect;
            if (typeof aspect !== "string") continue;
            const count = counts.get(aspect);
            if (count !== undefined && (best === null || count > best.count)) best = { aspect, count };
          }
          return best;
        })(),
        topPalette: (() => {
          const valid = (value: unknown): string[] =>
            Array.isArray(value)
              ? value
                  .filter((c): c is string => typeof c === "string" && /^#[0-9a-fA-F]{6}$/.test(c))
                  .map((c) => c.toLowerCase())
                  .slice(0, 6)
              : [];
          const counts = new Map<string, number>();
          for (const job of lots.slice(0, 100)) {
            const colors = valid(job.input?.palette);
            if (colors.length >= 2) counts.set(colors.join(","), (counts.get(colors.join(",")) ?? 0) + 1);
          }
          let best: { colors: string[]; count: number } | null = null;
          for (const job of lots.slice(0, 100)) {
            const colors = valid(job.input?.palette);
            if (colors.length < 2) continue;
            const count = counts.get(colors.join(","));
            if (count !== undefined && (best === null || count > best.count)) best = { colors, count };
          }
          return best;
        })(),
        activityTrend: (() => {
          const start = new Date();
          start.setUTCHours(0, 0, 0, 0);
          start.setUTCDate(start.getUTCDate() - 6);
          const prevStart = new Date(start.getTime() - 7 * 86_400_000);
          const at = (job: (typeof lots)[number]) => Date.parse(job.createdAt);
          const last7Days = lots.filter((job) => at(job) >= start.getTime()).length;
          const previous7Days = lots.filter(
            (job) => at(job) >= prevStart.getTime() && at(job) < start.getTime(),
          ).length;
          return {
            last7Days,
            previous7Days,
            changePercent:
              previous7Days > 0
                ? Math.round(((last7Days - previous7Days) / previous7Days) * 100)
                : null,
          };
        })(),
        activitySummary: (() => {
          const days = Array.from({ length: 7 }, (_, i) => {
            const day = new Date();
            day.setUTCHours(0, 0, 0, 0);
            day.setUTCDate(day.getUTCDate() - (6 - i));
            const date = day.toISOString().slice(0, 10);
            return { date, count: lots.filter((job) => job.createdAt.slice(0, 10) === date).length };
          });
          let bestDay: { date: string; count: number } | null = null;
          for (const day of days) {
            if (day.count > 0 && (bestDay === null || day.count >= bestDay.count)) bestDay = day;
          }
          let currentStreak = 0;
          for (let i = days.length - 1; i >= 0; i -= 1) {
            if (days[i].count > 0) currentStreak += 1;
            else if (i === days.length - 1) continue;
            else break;
          }
          return { activeDays: days.filter((day) => day.count > 0).length, bestDay, currentStreak };
        })(),
        activityLast7Days: Array.from({ length: 7 }, (_, i) => {
          const day = new Date();
          day.setUTCHours(0, 0, 0, 0);
          day.setUTCDate(day.getUTCDate() - (6 - i));
          const date = day.toISOString().slice(0, 10);
          return {
            date,
            count: lots.filter((job) => job.createdAt.slice(0, 10) === date).length,
          };
        }),
        storageBytes: images.reduce(
          (sum, image) =>
            sum +
            (Number.isInteger(image.sizeBytes) &&
            (image.sizeBytes as number) > 0 &&
            (image.sizeBytes as number) <= 100_000_000
              ? (image.sizeBytes as number)
              : 0),
          0,
        ),
      };
    },
    async imageDetail(pid, assetId) {
      const job = db()
        .jobs.filter((j) => j.projectId === pid && j.kind === "STUDIO_IMAGES")
        .find((j) => (j.result?.images ?? []).some((img) => img.assetId === assetId));
      const image = job?.result?.images?.find((img) => img.assetId === assetId);
      if (!job || !image) throw problem(404, "Image introuvable");
      const siblings = db()
        .jobs.filter((j) => j.projectId === pid && j.kind === "STUDIO_IMAGES")
        .flatMap((j) => (j.result?.images ?? []).map((img) => ({ id: img.assetId, at: j.createdAt })))
        .filter((img): img is { id: string; at: string } => Boolean(img.id))
        .sort((a, b) => b.at.localeCompare(a.at) || b.id.localeCompare(a.id));
      const at = siblings.findIndex((img) => img.id === assetId);
      return {
        id: assetId,
        url: image.url,
        downloadUrl: image.downloadUrl ?? image.url,
        prompt: typeof job.input?.prompt === "string" ? job.input.prompt : "",
        style: typeof job.input?.style === "string" ? job.input.style : "auto",
        aspect: ["square", "portrait", "landscape"].includes(job.input?.aspect as string)
          ? (job.input!.aspect as "square" | "portrait" | "landscape")
          : "square",
        palette: Array.isArray(job.input?.palette)
          ? (job.input.palette as unknown[]).filter(
              (c): c is string => typeof c === "string" && /^#[0-9a-fA-F]{6}$/.test(c),
            )
          : [],
        provider: job.provider ?? "mock",
        favorite: Boolean(image.favorite),
        title: image.title ?? null,
        width: image.width ?? null,
        height: image.height ?? null,
        sizeBytes: image.sizeBytes ?? null,
        mimeType: image.mimeType ?? null,
        createdAt: job.createdAt,
        olderAssetId: at >= 0 ? (siblings[at + 1]?.id ?? null) : null,
        newerAssetId: at > 0 ? siblings[at - 1].id : null,
        position: at >= 0 ? at + 1 : 1,
        total: Math.max(siblings.length, 1),
        batch: (job.result?.images ?? [])
          .filter((img) => img.assetId)
          .slice(0, 8)
          .map((img) => ({ id: img.assetId!, url: img.url, favorite: Boolean(img.favorite) })),
        costCredits: Number.isInteger(job.costCredits) ? job.costCredits : null,
        durationMs: Number.isInteger(job.durationMs) ? job.durationMs : null,
      };
    },
    async imageContent(pid, assetId) {
      const image = db()
        .jobs.filter((j) => j.projectId === pid)
        .flatMap((j) => j.result?.images ?? [])
        .find((img) => img.assetId === assetId);
      if (!image) throw problem(404, "Image introuvable");
      return (await fetch(image.url)).blob();
    },
    async exportImagesCsv(pid) {
      // Même forme que l'API réelle : point-virgule, BOM, formules neutralisées.
      const cell = (value: string) =>
        `"${(/^[=+\-@\t\r]/.test(value) ? `'${value}` : value).replace(/"/g, '""')}"`;
      const rows = [["date", "idee", "titre", "style", "format", "origine", "credits", "favori", "type", "poids_octets"]];
      const jobs = db()
        .jobs.filter((j) => j.projectId === pid && j.kind === "STUDIO_IMAGES" && j.status === "SUCCEEDED")
        .sort((a, b) => +new Date(b.createdAt) - +new Date(a.createdAt))
        .slice(0, 200);
      for (const job of jobs) {
        for (const image of job.result?.images ?? []) {
          if (!image.assetId) continue;
          rows.push([
            new Date(job.createdAt).toISOString(),
            typeof job.input?.prompt === "string" ? job.input.prompt.slice(0, 500) : "",
            image.title ?? "",
            typeof job.input?.style === "string" ? job.input.style : "auto",
            ["square", "portrait", "landscape"].includes(job.input?.aspect as string) ? (job.input!.aspect as string) : "square",
            job.provider ?? "mock",
            Number.isInteger(job.costCredits) && job.costCredits >= 0 ? String(job.costCredits) : "",
            image.favorite ? "oui" : "non",
            ["image/png", "image/jpeg", "image/webp"].includes(image.mimeType as string) ? (image.mimeType as string) : "",
            Number.isInteger(image.sizeBytes) && (image.sizeBytes as number) >= 0 ? String(image.sizeBytes) : "",
          ]);
        }
      }
      return new Blob(["\uFEFF" + rows.map((row) => row.map(cell).join(";")).join("\r\n") + "\r\n"], {
        type: "text/csv;charset=utf-8",
      });
    },
    async deleteImage(pid, assetId) {
      const data = db();
      let found = false;
      for (const job of data.jobs.filter((j) => j.projectId === pid)) {
        const images = job.result?.images ?? [];
        if (images.some((img) => img.assetId === assetId)) {
          found = true;
          if (job.result) job.result.images = images.filter((img) => img.assetId !== assetId);
        }
      }
      if (!found) throw problem(404, "Image introuvable");
      save();
      return { id: assetId, deleted: true as const };
    },
    async setFavorite(pid, assetId, favorite) {
      const data = db();
      let found = false;
      for (const job of data.jobs.filter((j) => j.projectId === pid)) {
        for (const img of job.result?.images ?? []) {
          if (img.assetId === assetId) {
            found = true;
            img.favorite = favorite;
          }
        }
      }
      if (!found) throw problem(404, "Image introuvable");
      save();
      return { id: assetId, favorite };
    },
    async setTitle(pid, assetId, rawTitle) {
      // Même normalisation que le serveur : blancs internes réduits.
      const title =
        typeof rawTitle === "string" ? rawTitle.trim().replace(/\s+/g, " ") : rawTitle;
      const data = db();
      let found = false;
      for (const job of data.jobs.filter((j) => j.projectId === pid)) {
        for (const img of job.result?.images ?? []) {
          if (img.assetId === assetId) {
            found = true;
            img.title = title;
          }
        }
      }
      if (!found) throw problem(404, "Image introuvable");
      save();
      return { id: assetId, title };
    },
    async cancel(jid) {
      const job = db().jobs.find((j) => j.id === jid);
      if (!job) throw problem(404, "Tâche introuvable");
      jobState(job);
      if (job.status === "CANCELED") return { id: job.id, status: job.status };
      if (job.status !== "QUEUED") throw problem(409, "La génération est déjà en cours, elle ne peut plus être annulée");
      job.status = "CANCELED";
      job.materialized = true;
      save();
      return { id: job.id, status: job.status };
    },
    subscribe(jid, onEvent) {
      const timer = setInterval(() => {
        const job = db().jobs.find((j) => j.id === jid);
        if (!job) return clearInterval(timer);
        const event = jobState(job);
        onEvent(event);
        if (event.status === "SUCCEEDED" || event.status === "FAILED" || event.status === "CANCELED") clearInterval(timer);
      }, 350);
      return () => clearInterval(timer);
    },
  },

  comments: {
    async list(pid, filter) {
      return db().comments.filter((c) => c.projectId === pid && (!filter || (c.targetType === filter.targetType.trim().toUpperCase() && c.targetId === cleanUuid(filter.targetId))));
    },
    async create(pid, input) {
      const user = currentUser();
      requireRole(projectOr404(pid).workspaceId, "VIEWER");
      const data = db();
      if (!input.body.trim()) throw problem(400, "Le commentaire ne peut pas être vide");
      if (input.anchor && !input.anchor.pageId.trim()) throw problem(400, "La page de l’épingle est introuvable");
      const parentId = cleanOptionalUuid(input.parentId);
      const parent = parentId ? data.comments.find((c) => c.id === parentId && c.projectId === pid && !c.parentId) : null;
      if (parentId && !parent) throw problem(400, "Ce fil de discussion n'existe pas sur cet élément");
      // Une réponse rouvre un fil résolu.
      if (parent) Object.assign(parent, { resolvedAt: null, resolvedById: null });
      const comment = {
        id: id("c"),
        projectId: pid,
        authorId: user.id,
        authorName: user.fullName,
        mentions: [],
        targetType: input.targetType.trim().toUpperCase() as typeof input.targetType,
        targetId: cleanUuid(input.targetId),
        body: input.body.trim(),
        anchor: parent ? null : (cleanCommentAnchor(input.anchor) ?? null),
        parentId: parent?.id ?? null,
        resolvedAt: null,
        resolvedById: null,
        createdAt: now(),
      };
      data.comments.unshift(comment);
      save();
      return comment;
    },
    async resolve(cid, resolved) {
      const user = currentUser();
      const comment = db().comments.find((c) => c.id === cid);
      if (!comment) throw problem(404, "Commentaire introuvable");
      if (comment.authorId !== user.id) requireRole(projectOr404(comment.projectId).workspaceId, "EDITOR");
      Object.assign(comment, resolved ? { resolvedAt: now(), resolvedById: user.id } : { resolvedAt: null, resolvedById: null });
      save();
      return comment;
    },
    async remove(cid) {
      const user = currentUser();
      const data = db();
      const comment = data.comments.find((c) => c.id === cid);
      if (!comment) throw problem(404, "Commentaire introuvable");
      if (comment.authorId !== user.id) requireRole(projectOr404(comment.projectId).workspaceId, "OWNER");
      data.comments = data.comments.filter((c) => c.id !== cid && c.parentId !== cid);
      save();
    },
  },

  notifications: {
    async list() {
      const user = currentUser();
      return db().notifications.filter((n) => n.userId === user.id);
    },
    async markRead(nid) {
      const notification = db().notifications.find((n) => n.id === nid);
      if (notification) notification.readAt = now();
      save();
    },
    async markAllRead() {
      const user = currentUser();
      let updated = 0;
      for (const notification of db().notifications) {
        if (notification.userId === user.id && !notification.readAt) {
          notification.readAt = now();
          updated += 1;
        }
      }
      save();
      return { updated };
    },
  },

  billing: {
    async plans() {
      return PLANS;
    },
    async credits(wid) {
      requireRole(wid, "VIEWER");
      const workspace = db().workspaces.find((w) => w.id === wid)!;
      const startOfDay = new Date();
      startOfDay.setUTCHours(0, 0, 0, 0);
      const quotas = { NAMES: 3, LOGOS: 1, STUDIO_IMAGES: 10 } as const;
      const freeToday = Object.fromEntries(
        Object.entries(quotas).map(([kind, quota]) => {
          const used = db().jobs.filter(
            (j) =>
              j.workspaceId === wid &&
              j.kind === kind &&
              j.costCredits === 0 &&
              j.status !== "FAILED" &&
              j.createdAt >= startOfDay.toISOString(),
          ).length;
          return [kind, { quota, used, remaining: Math.max(0, quota - used) }];
        }),
      );
      return {
        balance: workspace.creditBalance,
        planCode: workspace.planCode,
        renewsAt: workspace.renewsAt,
        freeToday,
        freeResetsAt: new Date(startOfDay.getTime() + 86_400_000).toISOString(),
      };
    },
    async ledger(wid) {
      requireRole(wid, "OWNER");
      return db()
        .ledger.filter((l) => l.workspaceId === wid)
        .map(({ id, delta, reason, note, createdAt }) => ({ id, delta, reason, note, createdAt }));
    },
    async checkout(wid, input, key) {
      await wait(500);
      requireRole(wid, "OWNER");
      const data = db();
      const existing = data.payments.find((p) => p.id === key);
      if (existing) return { paymentId: existing.id, status: existing.status === "REFUNDED" ? "SUCCEEDED" : existing.status };
      const plan = PLANS.find((p) => p.code === input.planCode);
      if (!plan || plan.priceGnf == null) throw problem(400, "Offre indisponible", "PLAN_UNAVAILABLE");
      if (input.provider !== "CARD" && !/^\+2246\d{8}$/.test((input.phone ?? "").replace(/\s/g, ""))) {
        throw problem(400, "Numéro Orange Money invalide (format +224 6XX XX XX XX)", "INVALID_PHONE");
      }
      const amount = input.interval === "year" ? plan.priceGnf * 10 : plan.priceGnf;
      data.payments.unshift({
        id: key,
        workspaceId: wid,
        provider: input.provider,
        amountGnf: amount,
        status: "PENDING",
        planCode: plan.code,
        createdAt: now(),
        creditsGranted: plan.includedCredits || plan.monthlyCredits,
        resolveAt: Date.now() + 4000,
        willFail: (input.phone ?? "").endsWith("0000"),
      });
      save();
      return {
        paymentId: key,
        status: "PENDING",
        instructions: input.provider === "CARD" ? undefined : "Validez le paiement sur votre téléphone en composant #144# puis votre code secret Orange Money.",
        redirectUrl: undefined,
      };
    },
    async payment(paymentId) {
      const data = db();
      const payment = data.payments.find((p) => p.id === paymentId);
      if (!payment) throw problem(404, "Paiement introuvable");
      // Simulation du webhook : aucun crédit sans confirmation, une seule fois (PAY-03)
      if (payment.status === "PENDING" && Date.now() >= payment.resolveAt) {
        payment.status = payment.willFail ? "FAILED" : "SUCCEEDED";
        if (payment.status === "SUCCEEDED") {
          const workspace = data.workspaces.find((w) => w.id === payment.workspaceId)!;
          workspace.planCode = payment.planCode ?? workspace.planCode;
          const plan = PLANS.find((p) => p.code === payment.planCode);
          workspace.renewsAt = plan?.interval ? new Date(Date.now() + 30 * 864e5).toISOString() : null;
          writeLedger(workspace.id, payment.creditsGranted, plan?.interval ? "SUBSCRIPTION_GRANT" : "PURCHASE", `Offre ${plan?.name}`, { paymentId });
          const sequence = String(data.invoices.length + 1).padStart(6, "0");
          data.invoices.unshift({ id: id("inv"), workspaceId: workspace.id, paymentId, number: `FAC-${new Date().getFullYear()}-${sequence}`, amountGnf: payment.amountGnf, taxGnf: 0, issuedAt: now(), pdfUrl: null });
          if (data.currentUserId) notify(data.currentUserId, { type: "PAYMENT", title: "Paiement confirmé", body: `${payment.creditsGranted} crédits ajoutés.`, href: "/app/facturation" });
        }
        save();
      }
      const { workspaceId: _w, creditsGranted: _c, resolveAt: _r, willFail: _f, ...rest } = payment;
      return rest;
    },
    async applyPromo(wid, code) {
      await wait();
      requireRole(wid, "OWNER");
      if (code.trim().toUpperCase() !== "BIENVENUE") throw problem(400, "Code promo invalide", "INVALID_PROMO");
      writeLedger(wid, 10, "PROMO", "Code BIENVENUE");
      save();
      return { credits: 10 };
    },
    async sendAssociationProof(wid) {
      await wait(600);
      requireRole(wid, "OWNER");
      audit("association_proof.submitted", "Workspace", wid);
      save();
    },
    async cancelSubscription(wid) {
      requireRole(wid, "OWNER");
      audit("subscription.cancel", "Workspace", wid);
      save();
    },
    async invoices(wid) {
      requireRole(wid, "OWNER");
      return db()
        .invoices.filter((i) => i.workspaceId === wid)
        .map(({ workspaceId: _w, paymentId: _p, ...rest }) => rest);
    },
  },

  library: {
    async fonts() {
      return FONTS.map((f) => ({ id: f.id, name: f.name, category: f.category, license: "OFL" as const, isActive: true }));
    },
    // Démonstration locale : visuels génératifs, pas de banque de photos (elle demande une clé côté serveur).
    async capabilities() {
      await wait(80);
      return { aiImages: { provider: "demo", demo: true }, photos: false, cutout: false };
    },
    async photos(input) {
      await wait(120);
      // Même normalisation que le serveur : recherche aux blancs réduits,
      // orientation en minuscules, locale en sous-tag primaire (« fr-FR »),
      // espaces seuls = filtre absent, page entière de 1 à 50.
      const q = input.q?.trim().replace(/\s+/g, " ") || undefined;
      const orientation = input.orientation?.trim().toLowerCase() || undefined;
      const locale = input.locale?.trim().toLowerCase().split(/[-_]/)[0] || undefined;
      if (
        (q && q.length > 80) ||
        (input.page !== undefined && (!Number.isInteger(input.page) || input.page < 1 || input.page > 50)) ||
        (orientation && !["landscape", "portrait", "square"].includes(orientation)) ||
        (locale && !["fr", "en"].includes(locale))
      ) {
        throw problem(400, "Recherche de photos invalide", "VALIDATION");
      }
      throw problem(501, "Banque de photos non activée", "NOT_AVAILABLE");
    },
    async photoFile() {
      throw problem(501, "Banque de photos non activée", "NOT_AVAILABLE");
    },
  },

  admin: {
    async stats() {
      await wait();
      requirePlatform("SUPPORT");
      const data = db();
      const days = Array.from({ length: 14 }, (_, i) => {
        const date = new Date(Date.now() - (13 - i) * 864e5).toISOString().slice(0, 10);
        const r = (Math.sin(i * 1.7) + 1.4) / 2.4;
        return { date, revenueGnf: Math.round(r * 1_800_000), aiCostUsd: Math.round(r * 900) / 100, generations: Math.round(r * 140) };
      });
      const count = (kind: JobKind) => data.jobs.filter((j) => j.kind === kind).length;
      return {
        signups: data.users.length + 312,
        activeUsers: 187,
        generations: { NAMES: count("NAMES") + 820, LOGOS: count("LOGOS") + 410, LOGO_EXPORT: count("LOGO_EXPORT") + 95, SLOGANS: count("SLOGANS") + 260, SIGNATURE: 140, BRAND_GUIDE: 52, EXPORT_ZIP: 61, DESIGN_EXPORT: count("DESIGN_EXPORT") + 38, STUDIO_IMAGES: count("STUDIO_IMAGES") + 74 },
        conversionRate: 0.064,
        revenueGnf: days.reduce((s, d) => s + d.revenueGnf, 0),
        aiCostUsd: days.reduce((s, d) => s + d.aiCostUsd, 0),
        daily: days,
      };
    },
    async users(input) {
      requirePlatform("SUPPORT");
      const term = input?.q?.trim().replace(/\s+/g, " ").toLowerCase() ?? "";
      const data = db();
      return data.users
        .filter((u) => !term || u.fullName.toLowerCase().includes(term) || u.email.toLowerCase().includes(term))
        .filter((u) => !input?.role || u.role === input.role)
        .filter((u) => input?.suspended === undefined || Boolean(u.suspendedAt) === input.suspended)
        .map((u) => ({ id: u.id, fullName: u.fullName, email: u.email, role: u.role, createdAt: u.createdAt, suspendedAt: u.suspendedAt, totpEnabled: u.totpEnabled, workspaces: data.memberships.filter((m) => m.userId === u.id).length }));
    },
    async updateUser(uid, patch) {
      const actor = requirePlatform("ADMIN");
      const data = db();
      const user = data.users.find((u) => u.id === uid)!;
      if (uid === actor.id && patch.suspended) throw problem(403, "Action impossible sur votre propre compte", "FORBIDDEN");
      // Hiérarchie : on n'agit que sur un rang inférieur au sien (le super admin agit sur tous).
      if (uid !== actor.id && actor.role !== "SUPER_ADMIN" && PLATFORM_RANK[user.role] >= PLATFORM_RANK[actor.role]) {
        throw problem(403, "Action impossible sur un compte de rang égal ou supérieur", "FORBIDDEN");
      }
      if (patch.suspended !== undefined) user.suspendedAt = patch.suspended ? now() : null;
      if (patch.reset2fa) user.totpEnabled = false;
      audit(patch.reset2fa ? "user.reset_2fa" : patch.suspended ? "user.suspend" : "user.reactivate", "User", uid);
      save();
      return (await mockClient.admin.users()).find((u) => u.id === uid)!;
    },
    async adjustCredits({ workspaceId, delta, reason }) {
      requirePlatform("ADMIN");
      const normalizedReason = reason.trim().replace(/\s+/g, " ");
      if (!Number.isInteger(delta) || delta === 0 || Math.abs(delta) > 2_147_483_647) throw problem(400, "Le nombre de crédits doit être un entier non nul", "VALIDATION");
      if (normalizedReason.length < 5 || normalizedReason.length > 500) throw problem(400, "Le motif est obligatoire (5 à 500 caractères)", "VALIDATION");
      writeLedger(workspaceId, delta, "ADMIN_ADJUSTMENT", normalizedReason);
      audit("credits.adjust", "Workspace", workspaceId);
      save();
    },
    async requestCredits({ workspaceId, delta, reason }) {
      const actor = requirePlatform("SUPPORT");
      const data = db();
      const workspace = data.workspaces.find((w) => w.id === workspaceId);
      if (!workspace) throw problem(404, "Espace introuvable", "NOT_FOUND");
      const normalizedReason = reason.trim().replace(/\s+/g, " ");
      if (!Number.isInteger(delta) || delta === 0 || Math.abs(delta) > 2_147_483_647) throw problem(400, "Le nombre de crédits doit être un entier non nul", "VALIDATION");
      if (normalizedReason.length < 5 || normalizedReason.length > 500) throw problem(400, "Le motif est obligatoire (5 à 500 caractères)", "VALIDATION");
      const request = {
        id: id("cr"),
        workspaceId,
        workspaceName: workspace.name,
        delta,
        reason: normalizedReason,
        status: "PENDING" as const,
        requestedBy: actor.fullName,
        requestedById: actor.id,
        decidedBy: null,
        decisionNote: null,
        decidedAt: null,
        createdAt: now(),
      };
      data.creditRequests ??= [];
      data.creditRequests.unshift(request);
      audit("credits.request", "Workspace", workspaceId);
      save();
      const { requestedById: _requester, ...dto } = request;
      return dto;
    },
    async creditRequests(status) {
      requirePlatform("SUPPORT");
      const normalizedStatus = status?.trim().toUpperCase();
      return (db().creditRequests ?? []).filter((r) => !normalizedStatus || r.status === normalizedStatus).map(({ requestedById: _requester, ...dto }): CreditRequest => dto);
    },
    async decideCreditRequest(requestId, approve, note) {
      const actor = requirePlatform("ADMIN");
      const data = db();
      const request = (data.creditRequests ?? []).find((r) => r.id === requestId);
      if (!request) throw problem(404, "Demande introuvable", "NOT_FOUND");
      if (request.status !== "PENDING") throw problem(409, "Cette demande a déjà été traitée", "CONFLICT");
      if (request.requestedById === actor.id) throw problem(403, "Une demande est validée par un autre administrateur que son auteur", "FORBIDDEN");
      if (approve) writeLedger(request.workspaceId, request.delta, "ADMIN_ADJUSTMENT", `Demande du support validée : ${request.reason}`);
      Object.assign(request, { status: approve ? "APPROVED" : "REJECTED", decidedBy: actor.fullName, decisionNote: note?.trim().replace(/\s+/g, " ") || null, decidedAt: now() });
      audit(approve ? "credits.request.approve" : "credits.request.reject", "Workspace", request.workspaceId);
      save();
      const { requestedById: _requester, ...dto } = request;
      return dto;
    },
    async payments() {
      requirePlatform("SUPPORT");
      const data = db();
      return data.payments.map(({ workspaceId, creditsGranted: _c, resolveAt: _r, willFail: _f, ...rest }) => ({ ...rest, workspaceName: data.workspaces.find((w) => w.id === workspaceId)?.name }));
    },
    async refund(paymentId) {
      requirePlatform("ADMIN");
      const data = db();
      const payment = data.payments.find((p) => p.id === paymentId);
      if (!payment || payment.status !== "SUCCEEDED") throw problem(400, "Seul un paiement réussi peut être remboursé");
      payment.status = "REFUNDED";
      writeLedger(payment.workspaceId, -payment.creditsGranted, "REFUND", "Remboursement du paiement", { paymentId });
      audit("payment.refund", "Payment", paymentId);
      save();
    },
    async moderation() {
      requirePlatform("SUPPORT");
      const data = db();
      return data.signatures
        .filter((s) => s.status === "PENDING_REVIEW")
        .map((s) => {
          const project = data.projects.find((p) => p.id === s.projectId);
          const stamp = s.data as StampData;
          return {
            id: s.id,
            kind: "STAMP" as const,
            title: stamp.ringText,
            reason: `Termes officiels : ${findOfficialTerms(stamp.ringText, stamp.bottomText, stamp.centerText).join(", ")}`,
            workspaceName: data.workspaces.find((w) => w.id === project?.workspaceId)?.name ?? "—",
            createdAt: s.createdAt,
            previewSvg: renderStampSvg(stamp, { idPrefix: `mod-${s.id}` }),
          };
        });
    },
    async review(sid, decision) {
      requirePlatform("SUPPORT");
      const normalizedDecision = decision.trim().toUpperCase() as typeof decision;
      const signature = db().signatures.find((s) => s.id === sid);
      if (signature) signature.status = normalizedDecision === "APPROVE" ? "ACTIVE" : "REJECTED";
      audit(`moderation.${normalizedDecision.toLowerCase()}`, "Signature", sid);
      save();
    },
    async auditLogs() {
      requirePlatform("SUPER_ADMIN");
      return db().audit;
    },
  },
};
