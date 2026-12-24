import type { ApiClient, ApiFeature, Session } from "./contract";
import { ApiError, problem, type ProblemDetails } from "./errors";
import { tokenStore } from "./token";
import { PLANS } from "@/lib/plans";
import type { GenerationJob, JobEvent, JobStatus, Plan, Website, WebsiteMessage } from "@/lib/types";
import type { ApparelTemplate, RulePreset } from "@/lib/apparel/types";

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

const BASE_URL = (process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:3001/api/v1").replace(/\/$/, "");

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
      const response = await fetch(`${BASE_URL}/auth/refresh`, { method: "POST", credentials: "include", cache: "no-store" });
      if (!response.ok) return null;
      const session = (await response.json()) as Session;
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
      // L'API gratuite s'endort entre deux visites : laisser le temps du réveil,
      // mais ne jamais laisser l'écran tourner sans fin.
      signal: AbortSignal.timeout(75_000),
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
      problem = (await response.json()) as ProblemDetails;
    } catch {
      // Réponse non JSON
    }
    throw new ApiError(problem);
  }
  if (response.status === 204) return undefined as T;
  if (options.blob) return (await response.blob()) as T;
  return (await response.json()) as T;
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

/** Session ouverte : le jeton d'accès reste en mémoire. */
function keep(session: Session) {
  tokenStore.set(session.accessToken);
  return session;
}

/** Progression affichée : l'API publie des états, pas de pourcentage. */
function progressOf(status: JobStatus) {
  return status === "SUCCEEDED" || status === "FAILED" || status === "CANCELED" ? 100 : status === "RUNNING" ? 50 : 5;
}

/** Offre telle que l'API la renvoie (montants en chaîne, droits en objet). */
interface ApiPlan {
  code: string;
  name: string;
  priceGnf: string;
  interval: Plan["interval"];
  monthlyCredits: number;
  maxMembers: number;
  features: { oneTimeCredits?: number };
}

/**
 * Prix et quotas viennent de l'API, argumentaire du catalogue du front. Un prix à 0 hors
 * offre gratuite n'est pas encore fixé (§15.4) ; les offres textiles n'ont pas encore d'écran.
 */
function toPlan(plan: ApiPlan): Plan | null {
  const catalog = PLANS.find((p) => p.code === plan.code);
  if (!catalog) return null;
  return {
    ...catalog,
    name: plan.name,
    priceGnf: plan.code === "FREE" ? 0 : Number(plan.priceGnf) || null,
    interval: plan.interval,
    monthlyCredits: plan.monthlyCredits,
    includedCredits: plan.features.oneTimeCredits ?? catalog.includedCredits,
    maxMembers: plan.maxMembers,
  };
}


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

const cleanTemplate = (tpl: ApparelTemplate): ApparelTemplate => ({
  ...tpl,
  name: cleanLabel(tpl.name),
  // Ordre de taille : entier 0–49 comme côté serveur, sinon position dans la liste.
  sizes: tpl.sizes.map((size, i) => ({
    ...size,
    label: cleanLabel(size.label),
    sortOrder:
      size.sortOrder !== undefined && Number.isInteger(size.sortOrder) && size.sortOrder >= 0 && size.sortOrder <= 49
        ? size.sortOrder
        : i,
  })),
  zones: tpl.zones.map((zone) => ({ ...zone, label: cleanLabel(zone.label) })),
});

function qs(params: Record<string, string | number | boolean | undefined>) {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== "" && value !== false) search.set(key, String(value));
  }
  const value = search.toString();
  return value ? `?${value}` : "";
}

/** Lecture du flux SSE via fetch, pour pouvoir envoyer l'en-tête Authorization. */
function subscribeSse(path: string, onEvent: (event: JobEvent) => void) {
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
        const chunks = buffer.split("\n\n");
        buffer = chunks.pop() ?? "";
        for (const chunk of chunks) {
          const data = chunk
            .split("\n")
            .filter((line) => line.startsWith("data:"))
            .map((line) => line.slice(5).trim())
            .join("");
          if (data) {
            const event = JSON.parse(data) as Omit<JobEvent, "progress">;
            onEvent({ ...event, progress: progressOf(event.status) });
          }
        }
      }
    } catch {
      // Abandon ou coupure réseau : le hook useJob bascule sur une interrogation périodique
    }
  })();
  return () => controller.abort();
}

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
    setup2fa: () => post("/auth/2fa/setup"),
    // L'activation ouvre une session marquée 2FA : le nouveau jeton remplace l'ancien.
    verify2fa: async (code) => {
      const { backupCodes, ...session } = await post<Session & { backupCodes: string[] }>("/auth/2fa/verify", { code: code.replace(/\s/g, "") });
      keep(session);
      return { backupCodes };
    },
  },

  me: {
    get: () => get("/me"),
    // Locale/pays/avatar normalisés comme côté serveur (« fr-FR » → fr, « gn » → GN, espaces = absent).
    update: (body) =>
      patch("/me", {
        ...body,
        ...(body.avatarUrl !== undefined ? { avatarUrl: normalizeAvatarUrl(body.avatarUrl) } : {}),
        ...(body.locale !== undefined
          ? { locale: body.locale.trim().toLowerCase().split(/[-_]/)[0] || undefined }
          : {}),
        ...(body.country !== undefined ? { country: body.country.trim().toUpperCase() || undefined } : {}),
      }),
    remove: () => del("/me"),
    // L'API renvoie les données en JSON : elles sont proposées au téléchargement telles quelles.
    exportData: async () => {
      const data = await get<unknown>("/me/export");
      return { url: URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: "application/json" })) };
    },
  },

  workspaces: {
    list: () => get("/workspaces"),
    create: (input) => post("/workspaces", input),
    update: (wid, body) => patch(`/workspaces/${wid}`, body),
    remove: (wid, confirm) => request<void>(`/workspaces/${wid}`, { method: "DELETE", body: { confirm } }),
    members: (wid) => get(`/workspaces/${wid}/members`),
    invitations: (wid) => get(`/workspaces/${wid}/invitations`),
    invite: (wid, input) => post(`/workspaces/${wid}/invitations`, { ...input, email: input.email?.trim().toLowerCase() || undefined, role: cleanUpperEnum(input.role) }),
    updateMember: (wid, uid, role) => patch(`/workspaces/${wid}/members/${uid}`, { role: cleanUpperEnum(role) }),
    removeMember: (wid, uid) => del(`/workspaces/${wid}/members/${uid}`),
    acceptInvitation: (token) => post(`/invitations/${encodeURIComponent(token.trim())}/accept`),
  },

  projects: {
    // Type/statut canoniques comme côté serveur (trim + majuscules, espaces = aucun filtre).
    list: (wid, filters = {}) =>
      items(`/workspaces/${wid}/projects${qs({ q: filters.q?.trim().replace(/\s+/g, " ") || undefined, type: cleanOptionalUpperEnum(filters.entityType || undefined), status: cleanOptionalUpperEnum(filters.status), trash: filters.trash === true ? true : undefined })}`),
    create: (wid, input) => post(`/workspaces/${wid}/projects`, { ...input, entityType: cleanUpperEnum(input.entityType) }),
    get: (pid) => get(`/projects/${pid}`),
    update: (pid, body) =>
      patch(`/projects/${pid}`, {
        ...body,
        ...(body.entityType !== undefined ? { entityType: cleanOptionalUpperEnum(body.entityType) } : {}),
        ...(body.status !== undefined ? { status: cleanOptionalUpperEnum(body.status) } : {}),
      }),
    remove: (pid) => del(`/projects/${pid}`),
    restore: (pid) => post(`/projects/${pid}/restore`),
    duplicate: (pid) => post(`/projects/${pid}/duplicate`),
    saveBrief: (pid, brief) => put(`/projects/${pid}/brief`, { ...brief, languages: cleanLanguages(brief.languages), nameStyles: cleanStyles(brief.nameStyles) }),
    activity: (pid) => get(`/projects/${pid}/activity`),
  },

  names: {
    generate: (pid, input, key) => post(`/projects/${pid}/names/generate`, { ...input, referenceNameId: cleanOptionalUuid(input.referenceNameId) }, key),
    list: (pid, options) => get(`/projects/${pid}/names${options?.favorites || options?.rejected ? `?${[options.favorites ? "favorites=true" : "", options.rejected ? "rejected=true" : ""].filter(Boolean).join("&")}` : ""}`),
    update: (nid, body) => patch(`/names/${nid}`, body),
    check: async (nid) => (await post<{ checks: Awaited<ReturnType<ApiClient["names"]["check"]>> }>(`/names/${nid}/checks`)).checks,
    vote: (nid, value) => post(`/names/${nid}/votes`, { value }),
    choose: (pid, nameId) => post(`/projects/${pid}/chosen-name`, { nameId: cleanUuid(nameId) }),
    // Type d'entité canonique comme côté serveur (trim + majuscules).
    tryPublic: (input) => publicPost("/public/names/try", { ...input, entityType: input.entityType.trim().toUpperCase() as typeof input.entityType }),
  },

  logos: {
    // Type, style et moteur canoniques comme côté serveur (trim + majuscules).
    generate: (pid, input, key) =>
      post(`/projects/${pid}/logos/generate`, {
        ...input,
        type: input.type.trim().toUpperCase() as typeof input.type,
        style: input.style.trim().toUpperCase() as typeof input.style,
        engine: input.engine.trim().toUpperCase() as typeof input.engine,
        palette: cleanPalette(input.palette),
        referenceLogoId: cleanOptionalUuid(input.referenceLogoId),
      }, key),
    importLogo: (pid, input) => post(`/projects/${pid}/logos/import`, { ...input, palette: cleanPalette(input.palette) }),
    list: (pid, options) => get(`/projects/${pid}/logos${options?.favorites ? "?favorites=true" : ""}`),
    get: (lid) => get(`/logos/${lid}`),
    update: (lid, body) => patch(`/logos/${lid}`, body),
    versions: (lid) => get(`/logos/${lid}/versions`),
    saveVersion: (lid, input) => post(`/logos/${lid}/versions`, input),
    // Formats canoniques comme côté serveur : minuscules, doublons retirés.
    requestExport: (lid, input) =>
      post(`/logos/${lid}/export`, {
        ...input,
        formats: [...new Set(input.formats.map((f) => f.trim().toLowerCase()).filter(Boolean))] as typeof input.formats,
        sizes: input.sizes ? [...new Set(input.sizes.map(Number))] : undefined,
      }),
    variants: (lid, options) => post(`/logos/${lid}/variants`, { transparent: options?.transparent }),
  },

  slogans: {
    // Ton, type et langue canoniques comme côté serveur.
    generate: (pid, input, key) =>
      post(`/projects/${pid}/slogans/generate`, {
        ...input,
        tone: input.tone.trim().toUpperCase() as typeof input.tone,
        kind: input.kind.trim().toUpperCase() as typeof input.kind,
        language: input.language.trim().toLowerCase().split(/[-_]/)[0] as typeof input.language,
      }, key),
    list: (pid) => get(`/projects/${pid}/slogans`),
    update: (sid, body) => patch(`/slogans/${sid}`, body),
  },

  signatures: {
    list: (pid) => get(`/projects/${pid}/signatures`),
    // Clé de modèle canonique comme côté serveur : trimée, minuscules, espaces seuls = défaut.
    create: (pid, input) => post(`/projects/${pid}/signatures`, { ...input, kind: cleanUpperEnum(input.kind), templateId: input.templateId?.trim().toLowerCase() || undefined }),
    update: (sid, body) => patch(`/signatures/${sid}`, { ...body, templateId: body.templateId?.trim().toLowerCase() || undefined }),
    html: (sid) => get(`/signatures/${sid}/html`),
    fileUrl: (sid) => get(`/signatures/${sid}/file`),
    batch: (pid, csv, templateId) => post(`/projects/${pid}/signatures/batch`, { csv, templateId: templateId.trim().toLowerCase() || undefined }),
  },

  brandKits: {
    list: (pid) => get(`/projects/${pid}/brand-kits`),
    create: (pid) => post(`/projects/${pid}/brand-kits`),
    restore: (kid) => post(`/brand-kits/${kid}/restore`),
    generateGuide: (kid, key) => post(`/brand-kits/${kid}/guide`, {}, key),
    generateZip: (kid) => post(`/brand-kits/${kid}/zip`),
    share: (kid, input) =>
      post(`/brand-kits/${kid}/share`, {
        ...input,
        // Révocation : champs ignorés côté serveur, ne pas les envoyer.
        password: input.enabled ? input.password?.trim() || undefined : undefined,
        expiresAt: input.enabled ? input.expiresAt?.trim() || null : null,
      }),
    // Mot de passe en en-tête : il n'apparaît ni dans l'URL ni dans les journaux.
    publicKit: (token, password) =>
      request(`/public/kits/${encodeURIComponent(token.trim())}`, { auth: false, headers: password?.trim() ? { "X-Kit-Password": password.trim() } : {} }),
  },

  studio: {
    list: (pid, options) => get(`/projects/${pid}/studio-designs${options?.trash ? "?trash=true" : ""}`),
    create: (pid, input) => post(`/projects/${pid}/studio-designs`, { ...input, format: cleanEnum(input.format) }),
    get: (sdid) => get(`/studio-designs/${sdid}`),
    save: (sdid, patch) => put(`/studio-designs/${sdid}`, patch),
    duplicate: (sdid) => post(`/studio-designs/${sdid}/duplicate`),
    remove: (sdid) => del(`/studio-designs/${sdid}`),
    undelete: (sdid) => post(`/studio-designs/${sdid}/undelete`),
    setFavorite: (sdid, isFavorite) => patch(`/studio-designs/${sdid}/favorite`, { isFavorite }),
    versions: (sdid) => get(`/studio-designs/${sdid}/versions`),
    restoreVersion: (sdid, vid) => post(`/studio-designs/${sdid}/versions/${vid}/restore`),
    duplicateVersion: (sdid, vid) => post(`/studio-designs/${sdid}/versions/${vid}/duplicate`),
    translate: (pid, input) => post(`/projects/${pid}/studio-translate`, { texts: input.texts.map((text) => text.trim()), target: cleanOptionalLanguage(input.target) }),
    requestExport: (sdid, input, key) => post(`/studio-designs/${sdid}/export`, { ...input, format: cleanEnum(input.format) }, key),
    generateImages: (pid, input, key) => post(`/projects/${pid}/studio-images`, { ...input, style: cleanEnum(input.style), aspect: cleanEnum(input.aspect), format: cleanOptionalEnum(input.format), palette: cleanPalette(input.palette) }, key),
    cutout: (pid, input, key) => post(`/projects/${pid}/studio-cutout`, input, key),
    writing: (pid, input) => post(`/projects/${pid}/studio-writing`, { ...input, text: input.text.trim(), action: cleanEnum(input.action), language: cleanOptionalLanguage(input.language) }),
  },

  apparel: {
    templates: async () => (await get<ApparelTemplate[]>("/apparel/templates")).map(cleanTemplate),
    rulePresets: async () => {
      const data = await get<{ disclaimer: string; presets: RulePreset[] }>("/apparel/rule-presets");
      return { ...data, presets: data.presets.map((preset) => ({ ...preset, name: cleanLabel(preset.name) })) };
    },
    list: (pid) => get(`/projects/${pid}/apparel-designs`),
    create: (pid, input) => post(`/projects/${pid}/apparel-designs`, { ...input, templateId: cleanUuid(input.templateId), rulePresetId: cleanOptionalUuid(input.rulePresetId), technique: cleanUpperEnum(input.technique), garmentColor: cleanHex(input.garmentColor) }),
    get: (did) => get(`/apparel-designs/${did}`),
    update: (did, input) => patch(`/apparel-designs/${did}`, { ...input, rulePresetId: cleanOptionalUuid(input.rulePresetId), technique: cleanOptionalUpperEnum(input.technique), garmentColor: input.garmentColor ? cleanHex(input.garmentColor) : undefined }),
    remove: (did) => del(`/apparel-designs/${did}`),
    // Champs attendus seulement : les identifiants locaux de l'éditeur sont remplacés par l'API.
    saveElements: (did, elements) =>
      put(`/apparel-designs/${did}/elements`, {
        elements: elements.map(({ zoneKey, kind, content, widthMm, heightMm, offsetXMm, offsetYMm, rotationDeg, zIndex }, i) => ({ zoneKey: cleanEnum(zoneKey), kind: cleanUpperEnum(kind), content, widthMm, heightMm, offsetXMm, offsetYMm, rotationDeg, zIndex: cleanZIndex(zIndex, i) })),
      }),
    check: (did, input) => post(`/apparel-designs/${did}/check`, { printShopId: cleanOptionalUuid(input?.printShopId) }),
    importRoster: (did, csv, name) => post(`/apparel-designs/${did}/roster/import`, { csv, name }),
    proof: (did) => post(`/apparel-designs/${did}/proof`, {}),
    revokeProof: (did) => post(`/apparel-designs/${did}/proof`, { revoke: true }),
    publicProof: (token) => request(`/public/proofs/${encodeURIComponent(token.trim())}`, { auth: false }),
    approveProof: (token, approverName) => request(`/public/proofs/${encodeURIComponent(token.trim())}/approve`, { method: "POST", body: { approverName }, auth: false }),
  },

  websites: {
    get: async (pid) => (await get<{ website: Website | null }>(`/projects/${pid}/website`)).website,
    create: (pid) => post(`/projects/${pid}/website`),
    update: (webid, input) => patch(`/websites/${webid}`, { ...input, ...(input.slug === undefined ? {} : { slug: normalizeSiteSlug(input.slug) }), ...(input.logoId === undefined ? {} : { logoId: cleanOptionalUuid(input.logoId) }) }),
    brand: (webid) => get(`/websites/${webid}/brand`),
    publish: (webid) => post(`/websites/${webid}/publish`),
    unpublish: (webid) => post(`/websites/${webid}/unpublish`),
    remove: (webid) => del(`/websites/${webid}`),
    addMedia: (webid, input) => post(`/websites/${webid}/media`, input),
    removeMedia: (webid, mid) => del(`/websites/${webid}/media/${mid}`),
    messages: async (webid) => (await get<{ items: WebsiteMessage[] }>(`/websites/${webid}/messages`)).items,
    markMessage: (webid, msgid, read) => patch(`/websites/${webid}/messages/${msgid}`, { read }),
    removeMessage: (webid, msgid) => del(`/websites/${webid}/messages/${msgid}`),
    exportZip: (webid) => post(`/websites/${webid}/export`),
  },

  ai: {
    status: () => get("/ai/status"),
  },

  jobs: {
    get: async (jid) => {
      const job = await get<Omit<GenerationJob, "progress">>(`/jobs/${jid}`);
      return { ...job, progress: progressOf(job.status) };
    },
    cancel: (jid) => post(`/jobs/${jid}/cancel`),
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
      return get(`/projects/${pid}/jobs/recent-images${qs ? `?${qs}` : ""}`);
    },
    recentPrompts: (pid, limit) =>
      get(`/projects/${pid}/jobs/recent-prompts${limit ? `?limit=${limit}` : ""}`),
    imageStats: (pid) => get(`/projects/${pid}/jobs/image-stats`),
    imageDetail: (pid, assetId) => get(`/projects/${pid}/jobs/images/${assetId}`),
    imageContent: (pid, assetId) =>
      request<Blob>(`/projects/${pid}/jobs/images/${assetId}/content`, { blob: true }),
    exportImagesCsv: (pid) =>
      request<Blob>(`/projects/${pid}/jobs/images-export.csv`, { blob: true }),
    deleteImage: (pid, assetId) => del(`/projects/${pid}/jobs/images/${assetId}`),
    setFavorite: (pid, assetId, favorite) =>
      post(`/projects/${pid}/jobs/images/${assetId}/favorite`, { favorite }),
    setTitle: (pid, assetId, title) =>
      post(`/projects/${pid}/jobs/images/${assetId}/title`, { title }),
    subscribe: (jid, onEvent) => subscribeSse(`/jobs/${jid}/events`, onEvent),
  },

  comments: {
    list: (pid, filter) => get(`/projects/${pid}/comments${filter ? `?targetType=${cleanUpperEnum(filter.targetType)}&targetId=${cleanUuid(filter.targetId)}` : ""}`),
    create: (pid, input) => post(`/projects/${pid}/comments`, { ...input, targetType: cleanUpperEnum(input.targetType), targetId: cleanUuid(input.targetId), anchor: cleanCommentAnchor(input.anchor), parentId: cleanOptionalUuid(input.parentId) }),
    resolve: (cid, resolved) => patch(`/comments/${cid}`, { resolved }),
    remove: (cid) => del(`/comments/${cid}`),
  },

  notifications: {
    list: () => items("/notifications"),
    markRead: (id) => patch(`/notifications/${id}/read`, {}),
  },

  billing: {
    plans: async () => (await request<ApiPlan[]>("/plans", { auth: false })).map(toPlan).filter((plan): plan is Plan => plan !== null),
    credits: (wid) => get(`/workspaces/${wid}/credits`),
    ledger: (wid) => items(`/workspaces/${wid}/ledger`),
    // Phase 6 : paiements, codes promo, justificatifs et factures.
    checkout: unavailable,
    payment: unavailable,
    applyPromo: unavailable,
    sendAssociationProof: unavailable,
    cancelSubscription: unavailable,
    invoices: none,
  },

  library: {
    fonts: () => get("/library/fonts"),
    capabilities: () => get("/library/capabilities"),
    photos: ({ q, page, orientation, locale }) =>
      get(
        `/library/photos${qs({ q: cleanOptionalLabel(q), page, orientation: cleanOptionalEnum(orientation), locale: cleanOptionalLanguage(locale) })}`,
      ),
    photoFile: (id) => request<Blob>(`/library/photos/${encodeURIComponent(id)}/file`, { blob: true, headers: { Accept: "image/*" } }),
  },

  admin: {
    stats: () => get("/admin/stats"),
    users: (q) => items(`/admin/users${qs({ q })}`),
    updateUser: (uid, { suspended, reset2fa }) => patch(`/admin/users/${uid}`, { suspended, resetTwoFactor: reset2fa }),
    adjustCredits: (input) => post("/admin/credits/adjust", { ...input, workspaceId: cleanUuid(input.workspaceId) }),
    requestCredits: (input) => post("/admin/credits/requests", { ...input, workspaceId: cleanUuid(input.workspaceId) }),
    creditRequests: (status) => get(`/admin/credits/requests${qs({ status: cleanOptionalUpperEnum(status) })}`),
    decideCreditRequest: (id, approve, note) => patch(`/admin/credits/requests/${id}`, { approve, note }),
    payments: none,
    refund: unavailable,
    moderation: () => get("/admin/moderation"),
    review: (id, decision, note) => patch(`/admin/signatures/${id}/review`, { decision: cleanUpperEnum(decision), note: note || undefined }),
    auditLogs: () => items("/admin/audit-logs"),
  },
};
