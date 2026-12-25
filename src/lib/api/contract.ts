import type {
  AdminStats,
  AdminUser,
  AppNotification,
  AuditEntry,
  AvailabilityCheck,
  BrandKit,
  Brief,
  Comment,
  CreditRequest,
  CommentAnchor,
  EntityType,
  GenerationJob,
  RecentImageJob,
  ImageDetail,
  ImageStats,
  RecentPrompt,
  Invitation,
  Invoice,
  JobEvent,
  LedgerEntry,
  LibraryCapabilities,
  LibraryFont,
  PhotoOrientation,
  PhotoPage,
  Logo,
  LogoEngine,
  LogoSpec,
  LogoStyle,
  LogoType,
  LogoVersion,
  Member,
  ModerationItem,
  NameSuggestion,
  Payment,
  PaymentProvider,
  Plan,
  PlanCode,
  PlatformRole,
  Project,
  ProjectStatus,
  PublicKit,
  Signature,
  SignatureKind,
  Slogan,
  SloganKind,
  SloganTone,
  User,
  Website,
  WebsiteBrand,
  WebsiteMedia,
  WebsiteMessage,
  Workspace,
  WorkspaceRole,
} from "@/lib/types";
import type { ArtworkStyle } from "@/lib/render/artwork";
import type { SiteContent } from "@/lib/render/site";
import type { DesignDoc, StudioDesign, StudioDesignSummary, StudioWebState } from "@/lib/studio/types";
import type {
  ApparelCheck,
  ApparelDesign,
  ApparelDesignInput,
  ApparelDesignSummary,
  ApparelElement,
  ApparelRoster,
  ApparelStatus,
  ApparelTemplate,
  PublicProof,
  RosterSummary,
  RulePreset,
} from "@/lib/apparel/types";
import type { JerseyInput, JerseyLayout } from "@/lib/apparel/jersey";

// Contrat du client API : une méthode par route REST (§13). Deux implémentations :
// http.ts (API NestJS réelle) et mock/ (simulation locale).

/** Membre présent dans une création Studio (collaboration temps réel, incluse sans mur payant). */
export interface StudioPresencePeer {
  userId: string;
  sessionId: string;
  name: string;
  color: string;
  pageIndex: number;
  cursor: { x: number; y: number } | null;
  selectionCount: number;
  updatedAt: number;
}

export type StudioPresenceEvent =
  | { kind: "roster"; peers: StudioPresencePeer[] }
  | { kind: "peer"; peer: StudioPresencePeer }
  | { kind: "leave"; userId: string; sessionId: string }
  | { kind: "saved"; userId: string; sessionId: string | null; name: string; updatedAt: number };

export interface StudioPresenceInput {
  sessionId: string;
  pageIndex: number;
  cursor: { x: number; y: number } | null;
  selectionCount: number;
}

export interface Session {
  accessToken: string;
  user: User;
}

/**
 * Modules susceptibles de ne pas être servis par l'API : en mode http, ceux des phases 4 à 6
 * (signatures, kit, collaboration, paiements) arrivent progressivement.
 */
export type ApiFeature =
  | "slogans"
  | "signatures"
  | "brandKits"
  | "comments"
  | "payments"
  | "moderation"
  | "smsLogin"
  | "googleLogin"
  /** Exports du Studio produits par le serveur : PDF d'impression, SVG au texte vectorisé. */
  | "studioExport";

export interface JobAccepted {
  jobId: string;
}

export interface ProjectFilters {
  q?: string;
  entityType?: EntityType | "";
  status?: ProjectStatus | "";
  trash?: boolean;
}

export interface NameGenerationInput {
  feedback?: string;
  referenceNameId?: string;
}

export interface PublicNameTryInput {
  entityType: EntityType;
  sector: string;
  keywords: string[];
}

export interface LogoGenerationInput {
  type: LogoType;
  style: LogoStyle;
  engine: Exclude<LogoEngine, "UPLOAD">;
  palette?: string[];
  feedback?: string;
  referenceLogoId?: string;
}

export interface SloganGenerationInput {
  tone: SloganTone;
  maxWords: number;
  language: "fr" | "en";
  kind: SloganKind;
}

export interface StudioDesignInput {
  name: string;
  /** Identifiant du format (src/lib/studio/formats.ts) ou « custom ». */
  format: string;
  doc: DesignDoc;
  /** Aperçu PNG (data URL, ~400 px). */
  thumbnail?: string;
}

export interface StudioImagesInput {
  /** Description libre (donnée, jamais instruction pour le fournisseur). */
  prompt: string;
  style: "auto" | ArtworkStyle;
  aspect: "square" | "portrait" | "landscape";
  /** Format du design (main IA) : le brief s'y adapte, flyer = vraie affiche. */
  format?: string;
  /** Nombre d'images : 1 = main IA façon Canva, absent = lot Studio. */
  count?: number;
  /** Couleurs #rrggbb ; par défaut, celles du logo favori. */
  palette?: string[];
}

export type StudioWritingAction = "rewrite" | "shorten" | "lengthen" | "title";

export interface StudioWritingResult {
  text: string;
  /** groq = IA réelle ; local = repli déterministe étiqueté. */
  provider: "groq" | "local";
  demo: boolean;
}

export interface StudioExportInput {
  format: "pdf" | "svg" | "gif";
  /** Indices des pages ; toutes par défaut. */
  pages?: number[];
  /** Traits de coupe (formats imprimés). */
  cropMarks?: boolean;
  includeNotes?: boolean;
  /** Qualité JPG côté serveur, de 40 à 100. */
  quality?: number;
  /** GIF serveur : durée par page en secondes (0,5 à 4) et côté le plus long (240 à 720). */
  gifSeconds?: number;
  gifSide?: number;
}

/** Plan serveur borné de l'export vidéo monté (durées réelles de la timeline). */
export interface StudioVideoPlan {
  width: number;
  height: number;
  pageSeconds: number[];
  totalSeconds: number;
  audioTracks: number;
  tooLong: boolean;
}

export interface StudioDesignVersion {
  id: string;
  createdAt: string;
  name: string;
  pageCount: number;
}

export interface StudioTranslateResult {
  texts: string[];
  provider: string;
  demo: boolean;
}

/** Déclinaison d'un logo produite par le serveur (texte vectorisé). */
export interface LogoVariantFile {
  id: string;
  file: string;
  dark: boolean;
  svg: string;
}

export interface CheckoutInput {
  planCode: PlanCode;
  interval?: "month" | "year";
  provider: PaymentProvider;
  phone?: string;
  promoCode?: string;
}

export interface CheckoutResult {
  paymentId: string;
  status: "PENDING" | "SUCCEEDED" | "FAILED";
  /** URL de redirection (carte) ou instructions (mobile money : valider sur le téléphone). */
  redirectUrl?: string;
  instructions?: string;
}

/** Réseaux du planificateur de publications (inclus, sans mur payant). */
export type PlannerChannel = "FACEBOOK" | "INSTAGRAM" | "WHATSAPP" | "TIKTOK" | "PINTEREST" | "LINKEDIN" | "X";
export type PlannerStatus = "PLANNED" | "PUBLISHED" | "CANCELLED";

/** Publication planifiée : création du Studio, réseau, date, légende prête à coller. */
export interface ScheduledPost {
  id: string;
  projectId: string;
  designId: string;
  designName: string;
  designFormat: string;
  thumbnail: string | null;
  channel: PlannerChannel;
  caption: string;
  scheduledAt: string;
  status: PlannerStatus;
  publishedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface ScheduledPostInput {
  designId: string;
  channel: PlannerChannel;
  caption?: string;
  scheduledAt: string;
}

export interface ApiClient {
  readonly mode: "http" | "mock";
  /** Vrai si le module est disponible avec cette implémentation. */
  isAvailable(feature: ApiFeature): boolean;

  auth: {
    register(input: { fullName: string; email: string; password: string }): Promise<Session>;
    /** `totpCode` : code TOTP ou code de secours, exigé si la double authentification est active. */
    login(input: { email: string; password: string; totpCode?: string }): Promise<Session>;
    refresh(): Promise<Session | null>;
    logout(): Promise<void>;
    /** Connexion avec l'ID token de Google Identity Services. */
    google(idToken: string, totpCode?: string): Promise<Session>;
    verifyEmail(token: string): Promise<void>;
    requestOtp(phone: string): Promise<void>;
    verifyOtp(phone: string, code: string): Promise<Session>;
    forgotPassword(email: string): Promise<void>;
    resetPassword(token: string, password: string): Promise<void>;
    setup2fa(): Promise<{ otpauthUrl: string; secret: string }>;
    verify2fa(code: string): Promise<{ backupCodes: string[] }>;
  };

  me: {
    get(): Promise<User>;
    update(patch: Partial<Pick<User, "fullName" | "locale" | "country" | "avatarUrl">>): Promise<User>;
    remove(): Promise<void>;
    exportData(): Promise<{ url: string }>;
  };

  workspaces: {
    list(): Promise<Workspace[]>;
    create(input: { name: string }): Promise<Workspace>;
    update(wid: string, patch: { name?: string; viewerDownloads?: boolean }): Promise<Workspace>;
    /** Espace d'organisation : confirmé par son nom exact (propriétaire, ou admin). */
    remove(wid: string, confirm: string): Promise<void>;
    members(wid: string): Promise<Member[]>;
    invitations(wid: string): Promise<Invitation[]>;
    invite(wid: string, input: { email?: string; role: WorkspaceRole; asLink?: boolean }): Promise<Invitation>;
    updateMember(wid: string, uid: string, role: WorkspaceRole): Promise<void>;
    removeMember(wid: string, uid: string): Promise<void>;
    acceptInvitation(token: string): Promise<Workspace>;
  };

  projects: {
    list(wid: string, filters?: ProjectFilters): Promise<Project[]>;
    create(wid: string, input: { title: string; entityType: EntityType; existingName?: string }): Promise<Project>;
    get(pid: string): Promise<Project>;
    update(pid: string, patch: Partial<Pick<Project, "title" | "status" | "entityType">>): Promise<Project>;
    remove(pid: string): Promise<void>;
    restore(pid: string): Promise<Project>;
    duplicate(pid: string): Promise<Project>;
    saveBrief(pid: string, brief: Brief): Promise<Project>;
    activity(pid: string): Promise<{ id: string; actor: string; action: string; createdAt: string }[]>;
  };

  names: {
    generate(pid: string, input: NameGenerationInput, idempotencyKey: string): Promise<JobAccepted>;
    list(pid: string, options?: { favorites?: boolean; rejected?: boolean }): Promise<NameSuggestion[]>;
    update(nid: string, patch: { isFavorite?: boolean; isRejected?: boolean }): Promise<NameSuggestion>;
    check(nid: string): Promise<AvailabilityCheck[]>;
    vote(nid: string, value: -1 | 1): Promise<NameSuggestion>;
    choose(pid: string, nid: string): Promise<Project>;
    tryPublic(input: PublicNameTryInput): Promise<{ names: Pick<NameSuggestion, "value" | "meaning" | "style">[]; remaining: number }>;
  };

  logos: {
    generate(pid: string, input: LogoGenerationInput, idempotencyKey: string): Promise<JobAccepted>;
    importLogo(pid: string, input: { svg?: string; pngDataUrl?: string; palette: string[] }): Promise<Logo>;
    list(pid: string, options?: { favorites?: boolean }): Promise<Logo[]>;
    get(lid: string): Promise<Logo>;
    update(lid: string, patch: { isFavorite?: boolean }): Promise<Logo>;
    versions(lid: string): Promise<LogoVersion[]>;
    saveVersion(lid: string, input: { spec: LogoSpec; label?: string }): Promise<LogoVersion>;
    /** Export serveur de la dernière version enregistrée (ZIP), suivi comme une tâche. */
    requestExport(
      lid: string,
      input: { formats: ("svg" | "pdf" | "png" | "jpg")[]; sizes?: number[]; iconPack: boolean; social?: boolean },
    ): Promise<JobAccepted & { restricted?: boolean }>;
    /**
     * Déclinaisons (couleur, noir, blanc, icône, dispositions) de la dernière version ;
     * `transparent` : version blanche sans fond, pour la poser sur une création.
     */
    variants(lid: string, options?: { transparent?: boolean }): Promise<{ versionId: string; variants: LogoVariantFile[] }>;
  };

  slogans: {
    generate(pid: string, input: SloganGenerationInput, idempotencyKey: string): Promise<JobAccepted>;
    list(pid: string): Promise<Slogan[]>;
    update(sid: string, patch: { isFavorite?: boolean; isChosen?: boolean; text?: string }): Promise<Slogan>;
  };

  signatures: {
    list(pid: string): Promise<Signature[]>;
    create(pid: string, input: { kind: SignatureKind; templateId?: string; data: Signature["data"]; attested?: boolean }): Promise<Signature>;
    update(sid: string, patch: { templateId?: string; data?: Signature["data"]; attested?: boolean }): Promise<Signature>;
    html(sid: string): Promise<{ html: string; text: string }>;
    fileUrl(sid: string): Promise<{ url: string; expiresAt: string }>;
    batch(pid: string, csv: string, templateId: string): Promise<{ count: number; jobId: string }>;
  };

  brandKits: {
    list(pid: string): Promise<BrandKit[]>;
    create(pid: string): Promise<BrandKit>;
    /** Recopie une version sous un nouveau numéro, qui devient la version courante (KIT-06). */
    restore(kid: string): Promise<BrandKit>;
    generateGuide(kid: string, idempotencyKey: string): Promise<JobAccepted>;
    /** `restricted` : offre gratuite, archive réduite à des PNG 512 px filigranés. */
    generateZip(kid: string): Promise<JobAccepted & { restricted?: boolean }>;
    share(kid: string, input: { enabled: boolean; password?: string; expiresAt?: string | null }): Promise<BrandKit>;
    publicKit(token: string, password?: string): Promise<PublicKit>;
  };

  studio: {
    list(pid: string, options?: { trash?: boolean }): Promise<StudioDesignSummary[]>;
    create(pid: string, input: StudioDesignInput): Promise<StudioDesign>;
    get(sdid: string): Promise<StudioDesign>;
    /**
     * Sauvegarde (automatique) : nom, document, aperçu. `baseUpdatedAt` est
     * la version sur laquelle nos modifications reposent : si un autre
     * membre a enregistré entre-temps, le serveur répond 409 au lieu
     * d'écraser son travail, et l'éditeur fusionne les deux versions.
     */
    save(sdid: string, patch: Partial<Pick<StudioDesignInput, "name" | "doc" | "thumbnail">> & { sessionId?: string; baseUpdatedAt?: string }): Promise<StudioDesignSummary>;
    /** Présence temps réel : signale page, curseur et sélection, reçoit soi-même et les autres présents. */
    presence(sdid: string, input: StudioPresenceInput): Promise<{ me: StudioPresencePeer; peers: StudioPresencePeer[] }>;
    leavePresence(sdid: string, sessionId: string): Promise<void>;
    /** Flux présence (SSE) : roster, curseurs, départs, sauvegardes des autres. Retourne la coupure. */
    presenceEvents(sdid: string, onEvent: (event: StudioPresenceEvent) => void): () => void;
    duplicate(sdid: string): Promise<StudioDesign>;
    /** Suppression douce : la création part à la corbeille. */
    remove(sdid: string): Promise<void>;
    undelete(sdid: string): Promise<StudioDesignSummary>;
    setFavorite(sdid: string, isFavorite: boolean): Promise<StudioDesignSummary>;
    versions(sdid: string): Promise<StudioDesignVersion[]>;
    restoreVersion(sdid: string, vid: string): Promise<StudioDesign>;
    duplicateVersion(sdid: string, vid: string): Promise<StudioDesignSummary>;
    translate(pid: string, input: { texts: string[]; target: "fr" | "en" }): Promise<StudioTranslateResult>;
    /** PDF d'impression ou SVG vectorisé produit par le worker (lien dans le résultat de la tâche). */
    requestExport(sdid: string, input: StudioExportInput, idempotencyKey: string): Promise<JobAccepted>;
    /** Plan borné de l'export vidéo monté, relu sur le document enregistré. */
    videoPlan(sdid: string, pages: number[], maxSide: number): Promise<StudioVideoPlan>;
    /** Lot de 4 images (1 crédit), produit par le worker ; URL dans le résultat de la tâche. */
    generateImages(pid: string, input: StudioImagesInput, idempotencyKey: string): Promise<JobAccepted>;
    /** Détourage par IA (1 crédit) : masque PNG en niveaux de gris, blanc = sujet conservé. */
    cutout(pid: string, input: { image: string }, idempotencyKey: string): Promise<{ mask: string; costCredits: number }>;
    /** « Écriture magique » : réécrire, raccourcir, allonger, titrer (Groq ou repli local étiqueté). */
    writing(pid: string, input: { text: string; action: StudioWritingAction; language?: "fr" | "en" }): Promise<StudioWritingResult>;
    /** Site web depuis le Studio : état, publication, dépublication (inclus). */
    webStatus(sdid: string): Promise<StudioWebState>;
    publishWeb(sdid: string): Promise<StudioWebState>;
    unpublishWeb(sdid: string): Promise<StudioWebState>;
    setWebPassword(sdid: string, password: string | null): Promise<StudioWebState>;
    setWebDomain(sdid: string, domain: string | null): Promise<StudioWebState>;
    verifyWebDomain(sdid: string): Promise<StudioWebState>;
  };

  planner: {
    list(pid: string): Promise<ScheduledPost[]>;
    create(pid: string, input: ScheduledPostInput): Promise<ScheduledPost>;
    update(id: string, patch: Partial<Omit<ScheduledPostInput, "designId">> & { status?: PlannerStatus }): Promise<ScheduledPost>;
    remove(id: string): Promise<void>;
  };

  /** Textile (Module 5) : t-shirts, polos, maillots ; BAT validé par le client sans compte. */
  apparel: {
    templates(): Promise<ApparelTemplate[]>;
    rulePresets(): Promise<{ disclaimer: string; presets: RulePreset[] }>;
    list(pid: string): Promise<ApparelDesignSummary[]>;
    create(pid: string, input: ApparelDesignInput): Promise<ApparelDesign>;
    get(did: string): Promise<ApparelDesign>;
    /** Toute modification après l'envoi du BAT le révoque (nouvelle validation nécessaire). */
    update(did: string, patch: Partial<Omit<ApparelDesignInput, "templateId">>): Promise<ApparelDesign>;
    remove(did: string): Promise<void>;
    /** Remplace tous les éléments (sauvegarde automatique de l'éditeur). */
    saveElements(did: string, elements: ApparelElement[]): Promise<ApparelDesign>;
    /** Contrôle complet : zones, technique, règlement sportif, effectif. */
    check(did: string, input?: { printShopId?: string }): Promise<ApparelCheck>;
    /** Effectif importé d'un CSV (nom, nom_imprime, numero, taille, poste, quantite). */
    importRoster(did: string, csv: string, name?: string): Promise<{ roster: ApparelRoster; summary: RosterSummary }>;
    /** Lien de BAT à envoyer au client (422 tant que des erreurs subsistent). */
    proof(did: string): Promise<{ token: string; url: string }>;
    revokeProof(did: string): Promise<{ revoked: true }>;
    publicProof(token: string): Promise<PublicProof>;
    approveProof(token: string, approverName: string): Promise<{ status: ApparelStatus; approvedAt: string | null }>;
    /** Planche maillots : validation et mise en page noms/numéros (tailles réelles, miroir presse). */
    jerseySheet(pid: string, input: JerseyInput): Promise<JerseyLayout>;
  };

  websites: {
    /** Site du projet, ou null s'il n'a pas encore été créé. */
    get(pid: string): Promise<Website | null>;
    /** Site de départ tiré du projet (nom, brief, slogan, logo, signature e-mail). 400 NO_LOGO sans logo. */
    create(pid: string): Promise<Website>;
    /** Sauvegarde (automatique) : contenu, adresse publique, logo affiché. */
    update(webid: string, patch: { content?: SiteContent; slug?: string; logoId?: string | null }): Promise<Website>;
    /** Logo et symbole pour l'aperçu de l'éditeur. */
    brand(webid: string): Promise<WebsiteBrand>;
    /** Publication ou republication des modifications. */
    publish(webid: string): Promise<Website>;
    unpublish(webid: string): Promise<Website>;
    remove(webid: string): Promise<void>;
    addMedia(webid: string, input: { dataUrl: string; alt?: string }): Promise<Pick<WebsiteMedia, "id" | "url" | "alt">>;
    /** Retire aussi l'image des sections qui l'utilisent. */
    removeMedia(webid: string, mid: string): Promise<Website>;
    messages(webid: string): Promise<WebsiteMessage[]>;
    markMessage(webid: string, msgid: string, read: boolean): Promise<WebsiteMessage>;
    removeMessage(webid: string, msgid: string): Promise<void>;
    /** Archive autonome du site (offres payantes) : URL signée de téléchargement. */
    exportZip(webid: string): Promise<{ url: string }>;
  };

  ai: {
    /** Diagnostic de configuration IA : booléens seulement, aucun secret. */
    status(): Promise<{
      provider: "groq" | "mock";
      groq: { configured: boolean };
      cloudflare: { configured: boolean };
    }>;
  };

  jobs: {
    get(jid: string): Promise<GenerationJob>;
    /** Annule une génération encore en file (remboursement automatique). */
    cancel(jid: string): Promise<{ id: string; status: string }>;
    /** Images générées récemment dans ce projet (historique du main IA). */
    recentImages(pid: string, limit?: number, sort?: "recent" | "oldest" | "favorites" | "fastest" | "slowest" | "cheapest" | "priciest" | "largest" | "smallest" | "resolution" | "title" | "title-desc" | "most-images" | "fewest-images" | "most-favorites" | "fewest-favorites" | "most-titled" | "fewest-titled" | "low-resolution" | "most-colors" | "fewest-colors" | "widest" | "tallest" | "narrowest" | "shortest" | "most-square" | "least-square" | "longest-prompt" | "shortest-prompt", style?: string, q?: string, favorite?: boolean, aspect?: string, provider?: string, period?: string, withPalette?: boolean, cost?: string, withTitle?: boolean, palette?: string[], withoutFavorite?: boolean, withoutTitle?: boolean, withoutPalette?: boolean, withStyle?: boolean, withoutStyle?: boolean, multipleImages?: boolean, singleImage?: boolean, allFavorites?: boolean, allTitled?: boolean, partiallyFavorites?: boolean, partiallyTitled?: boolean, nonSquare?: boolean, nonPortrait?: boolean, nonLandscape?: boolean, richPalette?: boolean, simplePalette?: boolean, detailedPrompt?: boolean, concisePrompt?: boolean, withoutPrompt?: boolean, withPrompt?: boolean, withAspect?: boolean, withoutAspect?: boolean, withDimensions?: boolean, withoutDimensions?: boolean, withDuration?: boolean, withoutDuration?: boolean, withProvider?: boolean, withoutProvider?: boolean, withSize?: boolean, withoutSize?: boolean, withFinishedAt?: boolean, withoutFinishedAt?: boolean, withStartedAt?: boolean, withoutStartedAt?: boolean, withCreatedAt?: boolean, withoutCreatedAt?: boolean, withCost?: boolean, withoutCost?: boolean, incoherentDates?: boolean, coherentDates?: boolean, withMimeType?: boolean): Promise<RecentImageJob[]>;
    /** Idées déjà générées dans ce projet, dédupliquées (relance en un toucher). */
    recentPrompts(pid: string, limit?: number): Promise<RecentPrompt[]>;
    /** Compteurs réels du projet : générations, images présentes, favoris. */
    imageStats(pid: string): Promise<ImageStats>;
    /** Détail d'une image générée pour l'aperçu plein écran (URL signée fraîche). */
    imageDetail(pid: string, assetId: string): Promise<ImageDetail>;
    /** Octets d'une image générée via l'API authentifiée (jamais de fetch d'URL signée : CORS). */
    imageContent(pid: string, assetId: string): Promise<Blob>;
    /** Export CSV de l'historique d'images du projet (métadonnées seulement). */
    exportImagesCsv(pid: string): Promise<Blob>;
    /** Supprime une image générée du projet (historique et propositions). */
    deleteImage(pid: string, assetId: string): Promise<{ id: string; deleted: true }>;
    /** Étoile persistée sur une image générée (favoris de l'historique). */
    setFavorite(pid: string, assetId: string, favorite: boolean): Promise<{ id: string; favorite: boolean }>;
    /** Titre personnalisé d'une image générée (null pour le retirer). */
    setTitle(pid: string, assetId: string, title: string | null): Promise<{ id: string; title: string | null }>;
    /** Abonnement au flux SSE de la tâche ; renvoie une fonction de désabonnement. */
    subscribe(jid: string, onEvent: (event: JobEvent) => void): () => void;
  };

  comments: {
    list(pid: string, filter?: { targetType: Comment["targetType"]; targetId: string }): Promise<Comment[]>;
    create(
      pid: string,
      input: { targetType: Comment["targetType"]; targetId: string; body: string; anchor?: CommentAnchor; parentId?: string },
    ): Promise<Comment>;
    /** Fil résolu ou rouvert (premier message) : son auteur, un éditeur ou un propriétaire. */
    resolve(cid: string, resolved: boolean): Promise<Comment>;
    /** Par son auteur ou un propriétaire de l'espace. */
    remove(cid: string): Promise<void>;
  };

  notifications: {
    list(): Promise<AppNotification[]>;
    markRead(id: string): Promise<void>;
    /** Tout marquer comme lu, nombre réel de notifications passées en lues. */
    markAllRead(): Promise<{ updated: number }>;
  };

  billing: {
    plans(): Promise<Plan[]>;
    credits(wid: string): Promise<{
      balance: number;
      planCode: PlanCode;
      renewsAt: string | null;
      /** Générations gratuites du jour par type, comptées comme le débit côté serveur. */
      freeToday: Partial<Record<"NAMES" | "LOGOS" | "STUDIO_IMAGES", { quota: number; used: number; remaining: number }>>;
      /** Recharge du quota gratuit, prochain minuit UTC dit par le serveur. */
      freeResetsAt: string | null;
    }>;
    ledger(wid: string): Promise<LedgerEntry[]>;
    checkout(wid: string, input: CheckoutInput, idempotencyKey: string): Promise<CheckoutResult>;
    payment(paymentId: string): Promise<Payment>;
    applyPromo(wid: string, code: string): Promise<{ credits: number }>;
    sendAssociationProof(wid: string, file: File): Promise<void>;
    cancelSubscription(wid: string): Promise<void>;
    invoices(wid: string): Promise<Invoice[]>;
  };

  library: {
    fonts(): Promise<LibraryFont[]>;
    capabilities(): Promise<LibraryCapabilities>;
    /** Banque de photos : 501 NOT_AVAILABLE si elle n'est pas activée. */
    photos(input: { q?: string; page?: number; orientation?: PhotoOrientation; locale?: string }): Promise<PhotoPage>;
    photoFile(id: string): Promise<Blob>;
  };

  admin: {
    stats(): Promise<AdminStats>;
    users(input?: { q?: string; role?: PlatformRole; suspended?: boolean }): Promise<AdminUser[]>;
    updateUser(uid: string, patch: { suspended?: boolean; reset2fa?: boolean }): Promise<AdminUser>;
    adjustCredits(input: { workspaceId: string; delta: number; reason: string }): Promise<void>;
    /** Support : propose un ajustement, appliqué après validation d'un admin. */
    requestCredits(input: { workspaceId: string; delta: number; reason: string }): Promise<CreditRequest>;
    creditRequests(status?: CreditRequest["status"]): Promise<CreditRequest[]>;
    decideCreditRequest(id: string, approve: boolean, note?: string): Promise<CreditRequest>;
    payments(): Promise<Payment[]>;
    refund(paymentId: string): Promise<void>;
    moderation(): Promise<ModerationItem[]>;
    review(id: string, decision: "APPROVE" | "REJECT", note: string): Promise<void>;
    auditLogs(): Promise<AuditEntry[]>;
  };
}
