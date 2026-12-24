"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useFormatter, useTranslations } from "next-intl";
import {
  ArrowRight,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Coins,
  Download,
  Loader2,
  Maximize2,
  Image as ImageIcon,
  LayoutTemplate,
  MessageSquarePlus,
  PanelLeft,
  Pencil,
  Plus,
  Presentation,
  RefreshCw,
  X,
  Shapes,
  SlidersHorizontal,
  Smartphone,
  Sparkles,
  Star,
  Timer,
  Trash2,
  Wallet,
  type LucideIcon,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { ButtonLink } from "@/components/common/button-link";
import { useApiErrorToast } from "@/hooks/use-api-error";
import { ApiError } from "@/lib/api";
import { toast } from "sonner";
import { waitForJob } from "@/hooks/use-job";
import { AiProviderBadge } from "@/components/common/ai-provider-badge";
import { useCredits, useWorkspace } from "@/hooks/use-workspace";
import { useRouter } from "@/i18n/navigation";
import { api } from "@/lib/api";
import { qk } from "@/lib/query-keys";
import type { ArtworkStyle } from "@/lib/render/artwork";
import { createDoc } from "@/lib/studio/doc";
import { getFormat } from "@/lib/studio/formats";
import { cn } from "@/lib/utils";
import { downloadBlob } from "@/lib/render/export";
import { useSessionStore } from "@/stores/session";

const TEMPLATES: { key: string; format: string; icon: LucideIcon; tone: string }[] = [
  { key: "slide", format: "slide", icon: Presentation, tone: "from-orange-500 to-amber-600" },
  { key: "post", format: "post-square", icon: ImageIcon, tone: "from-rose-500 to-pink-600" },
  { key: "story", format: "story", icon: Smartphone, tone: "from-violet-500 to-fuchsia-600" },
  { key: "logo", format: "logo-canvas", icon: Shapes, tone: "from-sky-500 to-cyan-600" },
  { key: "flyer", format: "flyer-a5", icon: LayoutTemplate, tone: "from-emerald-500 to-teal-600" },
  { key: "poster", format: "poster-a3", icon: LayoutTemplate, tone: "from-indigo-500 to-blue-600" },
  { key: "card", format: "business-card", icon: Wallet, tone: "from-amber-500 to-orange-600" },
  { key: "cover", format: "facebook-cover", icon: ImageIcon, tone: "from-blue-600 to-sky-500" },
];

type TurnImage = { assetId?: string; url: string; downloadUrl?: string; width: number; height: number; favorite?: boolean; title?: string | null; sizeBytes?: number | null; mimeType?: string | null };

type ImageStyle = "auto" | ArtworkStyle;

type ImageAspect = "square" | "portrait" | "landscape";

/** Format représentatif de chaque orientation, pour reprendre un lot d'historique. */
const ASPECT_FORMAT: Record<ImageAspect, string> = {
  square: "post-square",
  portrait: "story",
  landscape: "slide",
};

const lotAspect = (lot: { aspect?: string }): ImageAspect =>
  lot.aspect === "portrait" || lot.aspect === "landscape" ? lot.aspect : "square";

/** Nom de fichier parlant d'une image téléchargée : l'idée, assainie. */
const imageFileName = (idea: string, index: number, mimeType?: string | null) => {
  const ext = mimeType === "image/jpeg" ? "jpg" : mimeType === "image/webp" ? "webp" : "png";
  const slug = idea
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40)
    .replace(/-+$/, "");
  return slug ? `marka-${slug}-${index + 1}.${ext}` : `marka-image-${index + 1}.${ext}`;
};

/** Palettes proposées avant de générer ; « auto » = couleurs du logo du projet. */
const PALETTES: { id: string; colors: string[] }[] = [
  { id: "marka", colors: ["#0f6b5c", "#f2b705", "#14281d", "#f6fbf4"] },
  { id: "soleil", colors: ["#e4572e", "#f2a541", "#7a2e1d", "#fff3e2"] },
  { id: "ocean", colors: ["#0b5fa5", "#19b3a6", "#07304d", "#e8f6f5"] },
  { id: "terre", colors: ["#8a5a2b", "#c98f3d", "#3f2a16", "#f7ecd9"] },
  { id: "nuit", colors: ["#2b2d5c", "#7c5cff", "#10122b", "#eceaff"] },
];

/** Même normalisation que le serveur : minuscules, doublons retirés ;
 * moins de 2 couleurs distinctes = pas de palette imposée (logo du projet). */
const normalizePalette = (colors?: string[]): string[] | undefined => {
  if (!colors) return undefined;
  const distinct = [...new Set(colors.map((c) => c.toLowerCase()))];
  return distinct.length >= 2 ? distinct : undefined;
};

const samePalette = (a?: string[], b?: string[]) =>
  Boolean(a && b && a.length === b.length && a.every((c, i) => c.toLowerCase() === b[i].toLowerCase()));

/** Pastilles de couleurs d'une palette (historique, bulle, sélecteur). */
function PaletteDots({ colors }: { colors: string[] }) {
  return (
    <span aria-hidden="true" className="flex -space-x-1">
      {colors.slice(0, 4).map((color) => (
        <span
          key={color}
          className="size-3.5 rounded-full ring-2 ring-card"
          style={{ backgroundColor: color }}
        />
      ))}
    </span>
  );
}

/** Styles proposés avant de générer, chacun avec sa pastille colorée. */
const STYLES: { id: ImageStyle; tone: string }[] = [
  { id: "auto", tone: "from-primary to-amber-500" },
  { id: "abstract", tone: "from-violet-500 to-fuchsia-500" },
  { id: "gradient", tone: "from-sky-400 to-indigo-500" },
  { id: "geometric", tone: "from-emerald-500 to-teal-600" },
  { id: "waves", tone: "from-cyan-400 to-blue-600" },
  { id: "wax", tone: "from-orange-500 to-red-500" },
  { id: "bogolan", tone: "from-amber-700 to-yellow-600" },
  { id: "confetti", tone: "from-rose-500 to-amber-400" },
];

/** Un échange du fil : l'idée de l'utilisateur, puis la réponse de l'IA Marka. */
type Turn = {
  id: string;
  idea: string;
  formatId: string;
  style: ImageStyle;
  /** Couleurs demandées ; absent = couleurs du logo du projet. */
  palette?: string[];
  status: "pending" | "done" | "canceled" | "error";
  /** Cause lisible de l'échec : quota/crédits épuisés ≠ échec technique. */
  errorKind?: "credits" | "generic";
  jobId: string | null;
  images: TurnImage[];
  provider: string | null;
  /** Cause réelle du repli démonstration, quand le serveur la connaît. */
  demoReason?: "not-configured" | "provider-quota" | "provider-error" | null;
};

const SKELETON_TONES = [
  "from-emerald-200 to-teal-100 dark:from-emerald-900 dark:to-teal-950",
  "from-amber-200 to-orange-100 dark:from-amber-900 dark:to-orange-950",
  "from-teal-200 to-emerald-100 dark:from-teal-900 dark:to-emerald-950",
  "from-orange-200 to-amber-100 dark:from-orange-900 dark:to-amber-950",
];

export default function AiChatPage() {
  const t = useTranslations("app.aiChat");
  const format = useFormatter();
  const { workspace } = useWorkspace();
  const { data: credits } = useCredits();
  const freeLeft = credits?.freeToday?.STUDIO_IMAGES?.remaining;
  const router = useRouter();
  const onError = useApiErrorToast();
  const queryClient = useQueryClient();
  const user = useSessionStore((s) => s.user);
  // Prompt venu de la pilule de l'accueil (?prompt=…), borné comme la saisie.
  const [prompt, setPrompt] = useState(() =>
    typeof window === "undefined"
      ? ""
      : (new URLSearchParams(window.location.search).get("prompt") ?? "").trim().replace(/\s+/g, " ").slice(0, 300),
  );
  const [formatId, setFormatId] = useState("post-square");
  const [styleId, setStyleId] = useState<ImageStyle>("auto");
  // Palette choisie : "auto" (logo), un préréglage, ou "custom" (reprise d'un lot).
  const [paletteId, setPaletteId] = useState("auto");
  const [customPalette, setCustomPalette] = useState<string[] | null>(null);
  const chosenPalette =
    paletteId === "custom"
      ? (customPalette ?? undefined)
      : PALETTES.find((p) => p.id === paletteId)?.colors;
  const restorePalette = useCallback((rawColors?: string[]) => {
    const colors = normalizePalette(rawColors);
    if (!colors) return;
    const preset = PALETTES.find((p) => samePalette(p.colors, colors));
    if (preset) setPaletteId(preset.id);
    else {
      setCustomPalette(colors);
      setPaletteId("custom");
    }
  }, []);
  const [turns, setTurns] = useState<Turn[]>([]);
  const [historyShown, setHistoryShown] = useState(8);
  const [wakingTurnId, setWakingTurnId] = useState<string | null>(null);
  // Suppression en deux temps : premier clic arme, second confirme.
  const [confirmingDeleteId, setConfirmingDeleteId] = useState<string | null>(null);
  const [downloadingId, setDownloadingId] = useState<string | null>(null);
  // Aperçu plein écran d'une image générée (proposition ou historique).
  const [preview, setPreview] = useState<{
    image: TurnImage;
    idea: string;
    formatId: string;
    index: number;
  } | null>(null);
  // Renommage dans la visionneuse : null = pas en cours d'édition.
  const [titleDraft, setTitleDraft] = useState<string | null>(null);
  // Même normalisation que le serveur : blancs internes réduits, le titre
  // envoyé est exactement celui relu ensuite dans la grille.
  const normalizedTitle = (titleDraft ?? "").trim().replace(/\s+/g, " ");
  // Style et couleurs repliés par défaut : saisie épurée comme une
  // conversation, les choix restent accessibles en un toucher.
  const [optionsOpen, setOptionsOpen] = useState(false);
  // Petite sidebar historique interne à l'écran IA (comme ChatGPT/Canva),
  // repliable sur mobile ; la sidebar principale de l'app ne change pas.
  const [historyOpen, setHistoryOpen] = useState(false);
  const endRef = useRef<HTMLDivElement>(null);

  const { data: projects } = useQuery({
    queryKey: qk.projects(workspace?.id ?? "none", {}),
    queryFn: () => api.projects.list(workspace!.id, {}),
    enabled: Boolean(workspace),
  });
  const latest = projects?.[0];
  const { data: history, isFetching: historyFetching } = useQuery({
    queryKey: qk.recentImages(latest?.id ?? "none", historyShown),
    queryFn: () =>
      api.jobs.recentImages(latest!.id, historyShown),
    enabled: Boolean(latest),
    placeholderData: (previous) => previous,
  });
  // Diagnostic discret : si les images ne sont pas branchées côté serveur,
  // le fil l'explique au lieu du badge ambigu. Un échec ne bloque rien.
  const { data: aiStatus } = useQuery({
    queryKey: qk.aiStatus,
    queryFn: () => api.ai.status(),
    enabled: Boolean(workspace),
    staleTime: 5 * 60_000,
    retry: false,
  });

  // Détail frais de l'image en aperçu : l'URL signée des cartes expire
  // pendant que la page reste ouverte ; en cas d'échec, l'aperçu garde
  // l'image déjà affichée, sans bloquer.
  const { data: previewDetail, isFetching: previewFetching } = useQuery({
    queryKey: qk.imageDetail(latest?.id ?? "none", preview?.image.assetId ?? "none"),
    queryFn: () => api.jobs.imageDetail(latest!.id, preview!.image.assetId!),
    enabled: Boolean(latest && preview?.image.assetId),
    retry: false,
  });

  // Navigation dans la visionneuse : les voisines viennent du serveur
  // (tout le projet, pas seulement les cartes chargées) ; l'image courante
  // reste affichée pendant le chargement du détail suivant.
  const goPreview = useCallback((assetId: string | null | undefined) => {
    if (!assetId) return;
    setTitleDraft(null);
    setPreview((current) =>
      current ? { ...current, image: { ...current.image, assetId }, index: 0 } : current,
    );
  }, []);
  useEffect(() => {
    if (!preview || !previewDetail) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "ArrowLeft") goPreview(previewDetail.olderAssetId);
      if (event.key === "ArrowRight") goPreview(previewDetail.newerAssetId);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [goPreview, preview, previewDetail]);

  const patchTurn = useCallback((id: string, patch: Partial<Turn>) => {
    setTurns((prev) => prev.map((turn) => (turn.id === id ? { ...turn, ...patch } : turn)));
  }, []);

  const startTurn = useCallback(
    async (idea: string, turnFormatId: string, turnStyle: ImageStyle, rawPalette?: string[]) => {
      if (!latest) return;
      const turnPalette = normalizePalette(rawPalette);
      const turn: Turn = {
        id: crypto.randomUUID(),
        idea,
        formatId: turnFormatId,
        style: turnStyle,
        palette: turnPalette,
        status: "pending",
        jobId: null,
        images: [],
        provider: null,
      };
      setTurns((prev) => [...prev, turn]);
      // Le serveur gratuit s'endort entre deux visites : après quelques
      // secondes, rassurer plutôt que laisser un spinner muet.
      const wakingTimer = setTimeout(() => setWakingTurnId(turn.id), 6_000);
      try {
        const format = getFormat(turnFormatId) ?? getFormat("post-square")!;
        const aspect =
          format.width > format.height ? "landscape" : format.height > format.width ? "portrait" : "square";
        const { jobId } = await api.studio.generateImages(
          latest.id,
          { prompt: idea, style: turnStyle, aspect, format: turnFormatId, count: 1, ...(turnPalette ? { palette: turnPalette } : {}) },
          crypto.randomUUID(),
        );
        patchTurn(turn.id, { jobId });
        const job = await waitForJob(jobId, 120_000);
        if (job.status === "CANCELED") {
          patchTurn(turn.id, { status: "canceled", jobId: null });
          return;
        }
        if (job.status !== "SUCCEEDED" || !job.result?.images?.length) {
          throw new Error(job.error ?? t("failed"));
        }
        patchTurn(turn.id, {
          status: "done",
          jobId: null,
          images: job.result.images,
          provider: job.provider ?? (job.result.demo ? "mock" : "cloudflare-flux"),
          demoReason: job.result.demoReason ?? null,
        });
        void queryClient.invalidateQueries({ queryKey: ["projects", latest.id, "recent-images"] });
        void queryClient.invalidateQueries({ queryKey: qk.recentPrompts(latest.id) });
      } catch (error) {
        // Quota gratuit épuisé + solde à 0 : le fil l'explique clairement,
        // sans toast en double ni bouton « Autre proposition » trompeur.
        const credits = error instanceof ApiError && (error.code === "INSUFFICIENT_CREDITS" || error.status === 402);
        patchTurn(turn.id, { status: "error", jobId: null, errorKind: credits ? "credits" : "generic" });
        if (!credits) onError(error);
      } finally {
        clearTimeout(wakingTimer);
        setWakingTurnId((current) => (current === turn.id ? null : current));
        if (workspace) void queryClient.invalidateQueries({ queryKey: qk.credits(workspace.id) });
      }
    },
    [latest, onError, patchTurn, queryClient, t, workspace],
  );

  const cancel = useMutation({
    mutationFn: (jobId: string) => api.jobs.cancel(jobId),
    onError: (error) => {
      if (error instanceof ApiError && error.status === 409) toast.error(t("cancelTooLate"));
      else onError(error);
    },
  });

  // Le bouton armé se désarme tout seul : pas de suppression par inadvertance.
  useEffect(() => {
    if (!confirmingDeleteId) return;
    const timer = setTimeout(() => setConfirmingDeleteId(null), 4_000);
    return () => clearTimeout(timer);
  }, [confirmingDeleteId]);

  const deleteImage = useMutation({
    mutationFn: (assetId: string) => api.jobs.deleteImage(latest!.id, assetId),
    onSuccess: (_data, assetId) => {
      setConfirmingDeleteId(null);
      setTurns((prev) =>
        prev.map((turn) => ({ ...turn, images: turn.images.filter((img) => img.assetId !== assetId) })),
      );
      if (latest) {
        void queryClient.invalidateQueries({ queryKey: ["projects", latest.id, "recent-images"] });
      }
      toast.success(t("imageDeleted"));
    },
    onError,
  });

  const setFavorite = useMutation({
    mutationFn: ({ assetId, favorite }: { assetId: string; favorite: boolean }) =>
      api.jobs.setFavorite(latest!.id, assetId, favorite),
    onSuccess: (data) => {
      setTurns((prev) =>
        prev.map((turn) => ({
          ...turn,
          images: turn.images.map((img) =>
            img.assetId === data.id ? { ...img, favorite: data.favorite } : img,
          ),
        })),
      );
      if (latest) {
        void queryClient.invalidateQueries({ queryKey: ["projects", latest.id, "recent-images"] });
      }
    },
    onError,
  });

  // Titre personnalisé : s'affiche sur la carte et la visionneuse, et nomme
  // le fichier téléchargé. Le fil et l'historique se mettent à jour.
  const setTitle = useMutation({
    mutationFn: ({ assetId, title }: { assetId: string; title: string | null }) =>
      api.jobs.setTitle(latest!.id, assetId, title),
    onSuccess: (data) => {
      setTitleDraft(null);
      setTurns((prev) =>
        prev.map((turn) => ({
          ...turn,
          images: turn.images.map((img) =>
            img.assetId === data.id ? { ...img, title: data.title } : img,
          ),
        })),
      );
      setPreview((current) =>
        current && current.image.assetId === data.id
          ? { ...current, image: { ...current.image, title: data.title } }
          : current,
      );
      if (latest) {
        void queryClient.invalidateQueries({ queryKey: ["projects", latest.id, "recent-images"] });
        void queryClient.invalidateQueries({ queryKey: qk.imageDetail(latest.id, data.id) });
      }
      toast.success(t("titleSaved"));
    },
    onError,
  });

  const openInStudio = useMutation({
    mutationFn: async ({
      image,
      idea,
      turnFormatId,
    }: {
      image: TurnImage;
      idea: string;
      turnFormatId: string;
    }) => {
      const format = getFormat(turnFormatId) ?? getFormat("post-square")!;
      const design = await api.studio.create(latest!.id, {
        name: idea.trim().replace(/\s+/g, " ").slice(0, 80).trimEnd() || t("send"),
        format: format.id,
        doc: createDoc(format),
      });
      return { design, image, idea };
    },
    onSuccess: ({ design, image, idea }) => {
      // Référence par assetId : le Studio récupère les octets via l'API
      // authentifiée. L'URL signée en paramètre ne servait qu'en repli et
      // son fetch navigateur est bloqué par CORS (feuille blanche).
      const params = new URLSearchParams({ panneau: "ia", prompt: idea });
      if (image.assetId) params.set("imageAsset", image.assetId);
      else params.set("image", image.url);
      router.push(`/studio/${design.id}?${params.toString()}`);
    },
    onError,
  });

  // Comme les autres IA : le fil défile vers le nouvel échange, la saisie
  // reste épinglée en bas, les résultats ne passent jamais sous l'input.
  const lastTurn = turns[turns.length - 1];
  useEffect(() => {
    if (!lastTurn) return;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    endRef.current?.scrollIntoView({ behavior: reduced ? "auto" : "smooth", block: "end" });
  }, [lastTurn?.id, lastTurn?.status, lastTurn]);

  const newChat = () => {
    setTurns([]);
    setPrompt("");
    setOptionsOpen(false);
    setHistoryOpen(false);
  };

  type HistoryLot = NonNullable<typeof history>[number];
  const openConversation = (lot: HistoryLot) => {
    if (STYLES.some((s) => s.id === lot.style)) setStyleId(lot.style as ImageStyle);
    setFormatId(ASPECT_FORMAT[lotAspect(lot)]);
    restorePalette(lot.palette);
    setTurns([
      {
        id: lot.id,
        idea: lot.prompt,
        formatId: ASPECT_FORMAT[lotAspect(lot)],
        style: STYLES.some((s) => s.id === lot.style) ? (lot.style as ImageStyle) : "auto",
        palette: normalizePalette(lot.palette),
        status: "done",
        jobId: null,
        images: lot.images.slice(0, 1),
        provider: lot.provider ?? null,
      },
    ]);
    setHistoryOpen(false);
  };

  const isToday = (iso?: string | null) => {
    if (!iso || Number.isNaN(Date.parse(iso))) return false;
    const d = new Date(iso);
    const now = new Date();
    return d.getFullYear() === now.getFullYear() && d.getMonth() === now.getMonth() && d.getDate() === now.getDate();
  };
  const conversationLots = (history ?? []).filter((lot) => lot.images.length > 0);
  const todayLots = conversationLots.filter((lot) => isToday(lot.createdAt));
  const olderLots = conversationLots.filter((lot) => !isToday(lot.createdAt));

  // Même normalisation que le back : blancs réduits, idée relue = idée
  // envoyée. Le compteur et la limite de 300 portent sur cette forme,
  // pas sur les espaces bruts tapés ou collés.
  const normalizedPrompt = prompt.trim().replace(/\s+/g, " ");
  const submit = () => {
    const idea = normalizedPrompt;
    if (idea.length < 3 || idea.length > 300 || !latest) return;
    setPrompt("");
    void startTurn(idea, formatId, styleId, chosenPalette);
  };

  const formatLabel = (id: string) => {
    const template = TEMPLATES.find((item) => item.format === id);
    return template ? t(`templates.${template.key}`) : id;
  };

  // Dimensions et poids réels, seulement dans la visionneuse où l'on
  // inspecte l'image : pas de chip méta sous les cartes (objectif seulement).
  const imageMeta = (image: TurnImage) => {
    const dims =
      Number.isInteger(image.width) && image.width > 0 && Number.isInteger(image.height) && image.height > 0
        ? `${image.width} × ${image.height}`
        : null;
    const size =
      typeof image.sizeBytes === "number" && image.sizeBytes > 0
        ? format.number(image.sizeBytes / 1024, {
            style: "unit",
            unit: "kilobyte",
            maximumFractionDigits: image.sizeBytes >= 102_400 ? 0 : 1,
          })
        : null;
    const formatLabel =
      image.mimeType === "image/png"
        ? "PNG"
        : image.mimeType === "image/jpeg"
          ? "JPEG"
          : image.mimeType === "image/webp"
            ? "WebP"
            : null;
    const label = [formatLabel, dims, size].filter(Boolean).join(" · ");
    return label ? (
      <span className="inline-flex items-center rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-medium text-emerald-800 ring-1 ring-emerald-500/30 dark:bg-emerald-950/50 dark:text-emerald-200">
        {label}
      </span>
    ) : null;
  };

  const deleteButton = (image: TurnImage) => {
    if (!image.assetId) return null;
    const armed = confirmingDeleteId === image.assetId;
    const label = armed ? t("deleteImageConfirm") : t("deleteImage");
    return (
      <button
        type="button"
        aria-label={label}
        title={label}
        disabled={deleteImage.isPending}
        onClick={() => {
          if (armed) deleteImage.mutate(image.assetId!);
          else setConfirmingDeleteId(image.assetId!);
        }}
        className={cn(
          "flex size-11 shrink-0 items-center justify-center rounded-full border shadow-sm transition duration-300 hover:-translate-y-0.5 focus-visible:ring-2 focus-visible:ring-primary focus-visible:outline-none motion-reduce:transition-none disabled:opacity-60",
          armed
            ? "border-red-500 bg-red-600 text-white hover:bg-red-700"
            : "border-red-500/40 bg-red-50 text-red-700 hover:bg-red-100 dark:bg-red-950/40 dark:text-red-300 dark:hover:bg-red-900/50",
        )}
      >
        {deleteImage.isPending && armed ? (
          <Loader2 className="size-5 animate-spin motion-reduce:animate-none" aria-hidden="true" />
        ) : armed ? (
          <Check className="size-5" aria-hidden="true" />
        ) : (
          <Trash2 className="size-5" aria-hidden="true" />
        )}
      </button>
    );
  };

  // Étoile en surimpression : les meilleures propositions se retrouvent
  // dans l'historique, même après rechargement.
  const favoriteButton = (image: TurnImage) => {
    if (!image.assetId) return null;
    const label = image.favorite ? t("unfavorite") : t("favorite");
    return (
      <button
        type="button"
        aria-label={label}
        aria-pressed={Boolean(image.favorite)}
        title={label}
        disabled={setFavorite.isPending}
        onClick={() => setFavorite.mutate({ assetId: image.assetId!, favorite: !image.favorite })}
        className={cn(
          "absolute top-2 right-2 z-10 flex size-11 items-center justify-center rounded-full border shadow-md backdrop-blur transition duration-300 hover:scale-110 focus-visible:ring-2 focus-visible:ring-primary focus-visible:outline-none motion-reduce:transition-none disabled:opacity-60",
          image.favorite
            ? "border-amber-400 bg-amber-400 text-white"
            : "border-white/60 bg-white/85 text-amber-600 hover:bg-amber-50 dark:bg-black/50 dark:text-amber-300",
        )}
      >
        <Star className={cn("size-5", image.favorite && "fill-current")} aria-hidden="true" />
      </button>
    );
  };

  // Téléchargement par l'API authentifiée (octets + nom parlant), pas par
  // l'URL signée : le fichier enregistré porte l'idée, pas un nom aléatoire,
  // et un échec se dit en clair au lieu d'ouvrir un onglet mort.
  const downloadButton = (image: TurnImage, idea: string, index: number) => {
    const busy = Boolean(image.assetId) && downloadingId === image.assetId;
    return (
      <button
        type="button"
        aria-label={t("download")}
        title={t("download")}
        disabled={busy}
        onClick={async () => {
          if (!image.assetId || !latest) {
            const link = document.createElement("a");
            link.href = image.downloadUrl ?? image.url;
            link.download = imageFileName(image.title || idea, index, image.mimeType);
            link.click();
            return;
          }
          setDownloadingId(image.assetId);
          try {
            const blob = await api.jobs.imageContent(latest.id, image.assetId);
            // Un fichier vide n'est pas un téléchargement réussi : on le dit
            // au lieu d'enregistrer un fichier inutilisable.
            if (blob.size === 0) {
              toast.error(t("downloadFailed"));
              return;
            }
            downloadBlob(
              blob,
              imageFileName(image.title || idea, index, image.mimeType ?? blob.type),
            );
            toast.success(t("downloaded"));
          } catch (error) {
            onError(error);
          } finally {
            setDownloadingId(null);
          }
        }}
        className="flex size-11 shrink-0 items-center justify-center rounded-full border border-amber-500/50 bg-amber-50 text-amber-700 shadow-sm transition duration-300 hover:-translate-y-0.5 hover:bg-amber-100 focus-visible:ring-2 focus-visible:ring-primary focus-visible:outline-none motion-reduce:transition-none disabled:opacity-60 dark:bg-amber-950/40 dark:text-amber-300 dark:hover:bg-amber-900/50"
      >
        {busy ? (
          <Loader2 className="size-5 animate-spin motion-reduce:animate-none" aria-hidden="true" />
        ) : (
          <Download className="size-5" aria-hidden="true" />
        )}
      </button>
    );
  };

  // Agrandissement en surimpression : voir l'image en plein écran avant de
  // la télécharger ou de l'ouvrir dans le Studio, comme sur les grandes
  // plateformes de design.
  const previewButton = (image: TurnImage, idea: string, formatId: string, index: number) => (
    <button
      type="button"
      aria-label={t("preview")}
      title={t("preview")}
      onClick={() => { setTitleDraft(null); setPreview({ image, idea, formatId, index }); }}
      className="absolute top-2 left-2 z-10 flex size-11 items-center justify-center rounded-full border border-emerald-500/40 bg-white/85 text-emerald-700 shadow-md backdrop-blur transition duration-300 hover:scale-110 hover:bg-emerald-50 focus-visible:ring-2 focus-visible:ring-primary focus-visible:outline-none motion-reduce:transition-none dark:bg-black/50 dark:text-emerald-300 dark:hover:bg-emerald-950/60"
    >
      <Maximize2 className="size-5" aria-hidden="true" />
    </button>
  );

  const imageCard = (image: TurnImage, idea: string, turnFormatId: string, index: number) => (
    <figure
      key={image.url}
      className="marka-rise group relative min-w-0 overflow-hidden rounded-2xl border bg-card shadow-sm"
      style={{ animationDelay: `${index * 90}ms` }}
    >
      {/* eslint-disable-next-line @next/next/no-img-element -- image générée par l'API */}
      <img
        src={image.url}
        alt={image.title || idea}
        className="aspect-square w-full object-cover transition duration-300 group-hover:scale-105 motion-reduce:transition-none"
      />
      {previewButton(image, idea, turnFormatId, index)}
      {favoriteButton(image)}
      <figcaption className="space-y-2 p-2">
        {image.title && (
          <p className="truncate px-1 text-sm font-medium text-emerald-900 dark:text-emerald-100">
            {image.title}
          </p>
        )}
        <div className="flex min-w-0 gap-2">
          <Button
            className="min-h-11 min-w-0 flex-1 shrink px-2"
            size="sm"
            disabled={openInStudio.isPending}
            aria-label={t("openStudioFull")}
            onClick={() => openInStudio.mutate({ image, idea, turnFormatId })}
          >
            <span>{t("openStudio")}</span>
            <ArrowRight className="shrink-0" />
          </Button>
          {downloadButton(image, idea, index)}
          {deleteButton(image)}
        </div>
      </figcaption>
    </figure>
  );

  const conversationItem = (lot: HistoryLot) => (
    <div key={lot.id} className="group relative flex items-center gap-1">
      <button
        type="button"
        onClick={() => openConversation(lot)}
        aria-label={t("openConversation")}
        className="flex min-h-10 min-w-0 flex-1 items-center gap-1.5 rounded-lg px-1.5 py-1 text-left text-[13px] transition hover:bg-muted focus-visible:ring-2 focus-visible:ring-primary focus-visible:outline-none"
      >
        {lot.images[0] && (
          // eslint-disable-next-line @next/next/no-img-element -- miniature générée par l'API
          <img src={lot.images[0].url} alt="" loading="lazy" className="size-7 shrink-0 rounded-md object-cover" />
        )}
        <span className="min-w-0">
          <span className="block truncate font-medium">{lot.images[0]?.title || lot.prompt}</span>
          {lot.createdAt && !Number.isNaN(Date.parse(lot.createdAt)) && (
            <time dateTime={lot.createdAt} className="block text-[11px] text-muted-foreground">
              {format.dateTime(new Date(lot.createdAt), { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}
            </time>
          )}
        </span>
      </button>
      <button
        type="button"
        aria-label={confirmingDeleteId === `lot-${lot.id}` ? t("deleteImageConfirm") : t("deleteConversation")}
        className={cn(
          "flex size-9 shrink-0 items-center justify-center rounded-full transition focus-visible:ring-2 focus-visible:ring-primary focus-visible:outline-none",
          confirmingDeleteId === `lot-${lot.id}` ? "bg-red-600 text-white" : "text-muted-foreground hover:bg-muted hover:text-red-600",
        )}
        onClick={() => {
          if (confirmingDeleteId !== `lot-${lot.id}`) {
            setConfirmingDeleteId(`lot-${lot.id}`);
            return;
          }
          lot.images.forEach((img) => img.assetId && deleteImage.mutate(img.assetId));
          setTurns((prev) => prev.filter((turn) => turn.id !== lot.id));
        }}
      >
        <Trash2 className="size-4" aria-hidden="true" />
      </button>
    </div>
  );

  return (
    <div className="mx-auto flex min-h-[calc(100svh-10rem)] w-full max-w-6xl gap-3 overflow-x-clip">
      {/* Petite sidebar historique de l'IA, interne à cet écran. */}
      <aside
        aria-label={t("conversations")}
        className={cn(
          "w-48 shrink-0 flex-col gap-1.5 border-r pr-2 xl:w-52",
          historyOpen ? "flex" : "hidden",
          "lg:flex",
        )}
      >
        <Button type="button" variant="outline" className="min-h-10 justify-start rounded-full px-3 text-sm" onClick={newChat}>
          <MessageSquarePlus aria-hidden="true" />
          {t("newChat")}
        </Button>
        {turns.length > 0 && (
          <p className="truncate rounded-lg bg-primary/10 px-2 py-1.5 text-xs font-medium" aria-current="true">
            {t("currentChat")} · {turns[0].idea}
          </p>
        )}
        <div className="min-h-0 flex-1 space-y-3 overflow-y-auto pb-3">
          {todayLots.length > 0 && (
            <section>
              <h2 className="px-1.5 pb-0.5 text-[11px] font-semibold tracking-wide text-muted-foreground uppercase">{t("today")}</h2>
              {todayLots.map(conversationItem)}
            </section>
          )}
          {olderLots.length > 0 && (
            <section>
              <h2 className="px-1.5 pb-0.5 text-[11px] font-semibold tracking-wide text-muted-foreground uppercase">{t("older")}</h2>
              {olderLots.map(conversationItem)}
            </section>
          )}
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <div className="flex items-center gap-2 pt-2 lg:hidden">
          <button
            type="button"
            onClick={() => setHistoryOpen((open) => !open)}
            aria-expanded={historyOpen}
            aria-label={historyOpen ? t("hideHistory") : t("showHistory")}
            className="flex size-11 items-center justify-center rounded-full border bg-card shadow-sm focus-visible:ring-2 focus-visible:ring-primary focus-visible:outline-none"
          >
            <PanelLeft className="size-5" aria-hidden="true" />
          </button>
          <Button type="button" variant="outline" className="min-h-11 rounded-full" onClick={newChat}>
            <MessageSquarePlus aria-hidden="true" />
            {t("newChat")}
          </Button>
        </div>

      {turns.length === 0 ? (
        <>
          <div className="marka-rise flex flex-1 flex-col items-center justify-center py-10 text-center">
            <span className="marka-float flex size-16 items-center justify-center rounded-3xl bg-gradient-to-br from-primary via-emerald-600 to-amber-500 text-white shadow-xl shadow-primary/30">
              <Sparkles className="size-7" aria-hidden="true" />
            </span>
            <h1 className="marka-shine mt-5 bg-gradient-to-r from-emerald-800 via-primary to-amber-600 bg-clip-text text-4xl font-semibold tracking-tight text-balance text-transparent sm:text-5xl dark:from-emerald-300 dark:via-emerald-400 dark:to-amber-400">
              {t("hello", { name: user?.fullName.split(" ")[0] ?? "" })}
            </h1>
            <p className="mt-3 max-w-xl text-muted-foreground">{t("body")}</p>
            {!latest && projects && (
              <div className="mt-6 flex flex-col items-center gap-3">
                <p className="text-sm text-muted-foreground">{t("noProject")}</p>
                <ButtonLink href="/app/projets/nouveau" size="lg">
                  <Plus /> {t("newProject")}
                </ButtonLink>
              </div>
            )}
          </div>

          <div className="mb-6 flex justify-start gap-2 overflow-x-auto pb-1 sm:justify-center [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
            {TEMPLATES.map(({ key, format, icon: Icon, tone }, i) => (
              <button
                key={key}
                type="button"
                onClick={() => setFormatId(format)}
                aria-pressed={formatId === format}
                style={{ animationDelay: `${i * 70}ms` }}
                className={cn(
                  "marka-rise group flex w-24 shrink-0 flex-col items-center gap-2 rounded-2xl p-2 text-center transition duration-300 hover:-translate-y-1.5 focus-visible:ring-2 focus-visible:ring-primary focus-visible:outline-none motion-reduce:transition-none",
                  formatId === format ? "bg-primary/10 ring-1 ring-primary/40" : "hover:bg-muted",
                )}
              >
                <span
                  className={cn(
                    "flex size-12 items-center justify-center rounded-2xl bg-gradient-to-br text-white shadow-md transition duration-300 group-hover:scale-110 group-hover:rotate-3 motion-reduce:transition-none",
                    tone,
                  )}
                >
                  <Icon className="size-6" aria-hidden="true" />
                </span>
                <span className="text-xs leading-tight font-medium">{t(`templates.${key}`)}</span>
              </button>
            ))}
          </div>

          {history && history.some((lot) => lot.images.length > 0) && (
            <section className="marka-rise mb-8 [animation-delay:450ms]">
              <h2 className="mb-3 text-base font-semibold">{t("history")}</h2>
              <div className="grid grid-cols-2 gap-3 lg:grid-cols-4 [&>*]:min-w-0">
                {history
                  .flatMap((lot) => lot.images.map((image) => ({ lot, image })))
                  .slice(0, historyShown)
                  .map(({ lot, image }, i) => (
                    <figure
                      key={`${lot.id}-${image.url}`}
                      className="marka-rise group relative min-w-0 overflow-hidden rounded-2xl border bg-card shadow-sm transition duration-300 hover:-translate-y-1 hover:shadow-md motion-reduce:transition-none"
                      style={{ animationDelay: `${i * 70}ms` }}
                    >
                      <button
                        type="button"
                        onClick={() => {
                          setPrompt(lot.prompt);
                          if (STYLES.some((s) => s.id === lot.style)) setStyleId(lot.style as ImageStyle);
                          setFormatId(ASPECT_FORMAT[lotAspect(lot)]);
                          restorePalette(lot.palette);
                        }}
                        aria-label={t("reuse")}
                        className="block w-full focus-visible:ring-2 focus-visible:ring-primary focus-visible:outline-none"
                      >
                        {/* eslint-disable-next-line @next/next/no-img-element -- image générée par l'API */}
                        <img
                          src={image.url}
                          alt={image.title || lot.prompt}
                          loading="lazy"
                          className="aspect-square w-full object-cover transition duration-300 group-hover:scale-105 motion-reduce:transition-none"
                        />
                      </button>
                      {previewButton(image, lot.prompt, ASPECT_FORMAT[lotAspect(lot)], lot.images.indexOf(image))}
                      {favoriteButton(image)}
                      <figcaption className="space-y-2 p-2">
                        {image.title && (
                          <p className="truncate text-sm font-medium text-emerald-900 dark:text-emerald-100">
                            {image.title}
                          </p>
                        )}
                        <p className="line-clamp-2 min-h-10 text-xs text-muted-foreground">{lot.prompt}</p>
                        <div className="flex flex-wrap items-center gap-1.5">
                          <AiProviderBadge provider={lot.provider} />
                          {lot.createdAt && !Number.isNaN(Date.parse(lot.createdAt)) && (
                            <time
                              dateTime={lot.createdAt}
                              className="text-xs text-muted-foreground"
                            >
                              {format.dateTime(new Date(lot.createdAt), {
                                day: "numeric",
                                month: "short",
                                hour: "2-digit",
                                minute: "2-digit",
                              })}
                            </time>
                          )}
                        </div>
                        <div className="flex min-w-0 gap-2">
                          <Button
                            className="min-h-11 min-w-0 flex-1 shrink px-2"
                            size="sm"
                            variant="outline"
                            disabled={openInStudio.isPending}
                            aria-label={t("openStudioFull")}
                            onClick={() =>
                              openInStudio.mutate({ image, idea: lot.prompt, turnFormatId: ASPECT_FORMAT[lotAspect(lot)] })
                            }
                          >
                            <span>{t("openStudio")}</span>
                            <ArrowRight className="shrink-0" />
                          </Button>
                          {downloadButton(image, lot.prompt, lot.images.indexOf(image))}
                          {deleteButton(image)}
                        </div>
                      </figcaption>
                    </figure>
                  ))}
              </div>
              {historyShown < 24 &&
                (history.flatMap((lot) => lot.images).length > historyShown ||
                  history.length >= historyShown) && (
                  <div className="mt-4 flex justify-center">
                    <Button
                      type="button"
                      variant="outline"
                      className="min-h-11 rounded-full border-amber-500/50 bg-amber-50 px-5 text-amber-800 transition duration-300 hover:-translate-y-0.5 hover:bg-amber-100 motion-reduce:transition-none dark:bg-amber-950/40 dark:text-amber-200 dark:hover:bg-amber-900/50"
                      disabled={historyFetching}
                      onClick={() => setHistoryShown((shown) => Math.min(24, shown + 8))}
                    >
                      {historyFetching ? <Loader2 className="animate-spin motion-reduce:animate-none" /> : null}
                      {t("historyMore")}
                    </Button>
                  </div>
                )}
            </section>
          )}

        </>
      ) : (
        <section className="flex-1 space-y-8 py-6" aria-label={t("results")}>
          {turns.map((turn) => (
            <div key={turn.id} className="space-y-4">
              {/* Bulle utilisateur, alignée à droite comme les autres IA. */}
              <div className="marka-rise flex justify-end">
                <div className="max-w-[85%] rounded-3xl rounded-br-md bg-primary px-4 py-3 text-primary-foreground shadow-md shadow-primary/20 sm:max-w-[75%]">
                  <p className="sr-only">{t("you")}</p>
                  <p className="text-sm whitespace-pre-wrap">{turn.idea}</p>
                  <p className="mt-1 flex items-center gap-2 text-xs opacity-80">
                    <span>
                      {formatLabel(turn.formatId)} · {t(`styles.${turn.style}`)}
                    </span>
                    {turn.palette && <PaletteDots colors={turn.palette} />}
                  </p>
                </div>
              </div>

              {/* Réponse IA Marka, à gauche avec avatar. */}
              <div className="marka-rise flex gap-3">
                <span
                  aria-hidden="true"
                  className="flex size-10 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-primary via-emerald-600 to-amber-500 text-white shadow-md shadow-primary/30"
                >
                  <Sparkles className="size-5" />
                </span>
                <div className="min-w-0 flex-1">
                  {turn.status === "pending" && (
                    <div aria-busy="true">
                      <p className="mb-3 flex flex-wrap items-center gap-2 text-sm text-muted-foreground" role="status">
                        <Loader2 className="size-5 animate-spin text-primary motion-reduce:animate-none" aria-hidden="true" />
                        {wakingTurnId === turn.id ? t("waking") : t("generating")}
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          className="ml-auto min-h-11 rounded-full transition duration-300 hover:-translate-y-0.5 motion-reduce:transition-none"
                          disabled={!turn.jobId || cancel.isPending}
                          onClick={() => turn.jobId && cancel.mutate(turn.jobId)}
                        >
                          <X aria-hidden="true" />
                          {t("cancel")}
                        </Button>
                      </p>
                      <div className="max-w-md" aria-hidden="true">
                        {SKELETON_TONES.slice(0, 1).map((tone, i) => (
                          <div
                            key={tone}
                            style={{ animationDelay: `${i * 150}ms` }}
                            className={cn(
                              "aspect-square animate-pulse rounded-2xl border bg-gradient-to-br shadow-sm motion-reduce:animate-none",
                              tone,
                            )}
                          />
                        ))}
                      </div>
                    </div>
                  )}

                  {turn.status === "canceled" && (
                    <p
                      className="rounded-2xl border border-amber-300/60 bg-amber-50 px-4 py-3 text-sm text-amber-900 dark:border-amber-500/30 dark:bg-amber-950/40 dark:text-amber-200"
                      role="status"
                    >
                      {t("canceled")}
                    </p>
                  )}

                  {turn.status === "error" && (
                    <div className="flex flex-wrap items-center gap-3 rounded-2xl border border-amber-300/60 bg-amber-50 px-4 py-3 text-sm text-amber-900 dark:border-amber-500/30 dark:bg-amber-950/40 dark:text-amber-200" role="alert">
                      <span>{turn.errorKind === "credits" ? t("quotaReached") : t("failed")}</span>
                      {turn.errorKind === "credits" ? (
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          className="ml-auto min-h-11 rounded-full"
                          onClick={() => router.push("/app/facturation")}
                        >
                          <Coins aria-hidden="true" />
                          {t("topUp")}
                        </Button>
                      ) : (
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          className="ml-auto min-h-11 rounded-full"
                          onClick={() => void startTurn(turn.idea, turn.formatId, turn.style, turn.palette)}
                        >
                          <RefreshCw aria-hidden="true" />
                          {t("again")}
                        </Button>
                      )}
                    </div>
                  )}

                  {turn.status === "done" && (
                    <>
                      <div className="mb-3 flex flex-wrap items-center gap-3">
                        <h2 className="text-base font-semibold">{t("results")}</h2>
                        <AiProviderBadge provider={turn.provider} demoReason={turn.demoReason} />
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          className="ml-auto min-h-11 rounded-full transition duration-300 hover:-translate-y-0.5 motion-reduce:transition-none"
                          onClick={() => void startTurn(turn.idea, turn.formatId, turn.style, turn.palette)}
                        >
                          <RefreshCw aria-hidden="true" />
                          {t("again")}
                        </Button>
                      </div>
                      {aiStatus && !aiStatus.cloudflare.configured && turn.provider === "mock" && (
                        <p
                          className="mb-3 rounded-2xl border border-amber-300/60 bg-amber-50 px-4 py-3 text-sm text-amber-900 dark:border-amber-500/30 dark:bg-amber-950/40 dark:text-amber-200"
                          role="status"
                        >
                          {t("imagesNotConnected")}
                        </p>
                      )}
                      {/* Commentaire de l'IA, comme Canva : présente le design
                          créé et propose la suite, sans inventer de détails. */}
                      <p className="mb-3 max-w-2xl text-sm leading-relaxed text-muted-foreground">
                        {t("doneComment", { format: formatLabel(turn.formatId), idea: turn.idea })}
                      </p>
                      {/* Une seule image par demande, en grand, comme Canva. */}
                      <div className="max-w-md [&>*]:min-w-0">
                        {turn.images.slice(0, 1).map((image, i) => imageCard(image, turn.idea, turn.formatId, i))}
                      </div>
                    </>
                  )}
                </div>
              </div>
            </div>
          ))}
          <div ref={endRef} aria-hidden="true" />
        </section>
      )}

      <div aria-hidden="true" className="h-28 shrink-0 sm:h-24" />

      {/* Conversation commencée : plus aucun sélecteur, seulement le fil et
          la saisie, comme Canva/ChatGPT. Formats et style/couleurs vivent
          sur l'écran d'accueil, avant la première demande. */}
      <div className="sticky bottom-4 z-20 mt-auto rounded-3xl border bg-background p-2 shadow-xl">
      {turns.length === 0 && (
      <>
      <button
        type="button"
        onClick={() => setOptionsOpen((open) => !open)}
        aria-expanded={optionsOpen}
        className="mb-2 flex min-h-11 items-center gap-2 rounded-full px-3 py-2 text-sm font-medium text-muted-foreground transition duration-300 hover:bg-muted focus-visible:ring-2 focus-visible:ring-primary focus-visible:outline-none motion-reduce:transition-none"
      >
        <SlidersHorizontal className="size-4 text-primary" aria-hidden="true" />
        {t("optionsToggle")}
        <span className="font-normal">
          · {t(`styles.${styleId}`)} · {t(`palettes.${paletteId}`)}
        </span>
        <ChevronDown
          className={cn("size-4 transition duration-300 motion-reduce:transition-none", optionsOpen && "rotate-180")}
          aria-hidden="true"
        />
      </button>

      {optionsOpen && (
        <>
      {/* Style de l'image, choisi avant de générer (pastilles colorées). */}
      <div
        className="mb-2 flex gap-2 overflow-x-auto pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
        role="group"
        aria-label={t("styleLabel")}
      >
        {STYLES.map(({ id, tone }) => (
          <button
            key={id}
            type="button"
            onClick={() => setStyleId(id)}
            aria-pressed={styleId === id}
            className={cn(
              "flex min-h-11 shrink-0 items-center gap-2 rounded-full border px-3 py-2 text-sm shadow-sm transition duration-300 hover:-translate-y-0.5 focus-visible:ring-2 focus-visible:ring-primary focus-visible:outline-none motion-reduce:transition-none",
              styleId === id ? "border-primary/50 bg-primary/10 font-medium" : "bg-card",
            )}
          >
            <span aria-hidden="true" className={cn("size-4 rounded-full bg-gradient-to-br shadow-sm", tone)} />
            {t(`styles.${id}`)}
          </button>
        ))}
      </div>

      {/* Couleurs de l'image : logo du projet par défaut, ou palette choisie. */}
      <div
        className="mb-2 flex gap-2 overflow-x-auto pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
        role="group"
        aria-label={t("paletteLabel")}
      >
        <button
          type="button"
          onClick={() => setPaletteId("auto")}
          aria-pressed={paletteId === "auto"}
          className={cn(
            "flex min-h-11 shrink-0 items-center gap-2 rounded-full border px-3 py-2 text-sm shadow-sm transition duration-300 hover:-translate-y-0.5 focus-visible:ring-2 focus-visible:ring-primary focus-visible:outline-none motion-reduce:transition-none",
            paletteId === "auto" ? "border-primary/50 bg-primary/10 font-medium" : "bg-card",
          )}
        >
          <span aria-hidden="true" className="size-4 rounded-full bg-gradient-to-br from-primary to-amber-500 shadow-sm" />
          {t("palettes.auto")}
        </button>
        {PALETTES.map(({ id, colors }) => (
          <button
            key={id}
            type="button"
            onClick={() => setPaletteId(id)}
            aria-pressed={paletteId === id}
            className={cn(
              "flex min-h-11 shrink-0 items-center gap-2 rounded-full border px-3 py-2 text-sm shadow-sm transition duration-300 hover:-translate-y-0.5 focus-visible:ring-2 focus-visible:ring-primary focus-visible:outline-none motion-reduce:transition-none",
              paletteId === id ? "border-primary/50 bg-primary/10 font-medium" : "bg-card",
            )}
          >
            <PaletteDots colors={colors} />
            {t(`palettes.${id}`)}
          </button>
        ))}
        {customPalette && (
          <button
            type="button"
            onClick={() => setPaletteId("custom")}
            aria-pressed={paletteId === "custom"}
            className={cn(
              "flex min-h-11 shrink-0 items-center gap-2 rounded-full border px-3 py-2 text-sm shadow-sm transition duration-300 hover:-translate-y-0.5 focus-visible:ring-2 focus-visible:ring-primary focus-visible:outline-none motion-reduce:transition-none",
              paletteId === "custom" ? "border-primary/50 bg-primary/10 font-medium" : "bg-card",
            )}
          >
            <PaletteDots colors={customPalette} />
            {t("palettes.custom")}
          </button>
        )}
      </div>

        </>
      )}

      </>
      )}

      {/* Saisie épinglée en bas de l'écran, toujours visible. */}
      <form
        className="marka-rise rounded-3xl border bg-card p-3 shadow-lg ring-1 ring-primary/10 transition duration-300 focus-within:shadow-xl focus-within:ring-2 focus-within:ring-primary/50 [animation-delay:400ms]"
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
      >
        <label className="sr-only" htmlFor="ia-prompt">
          {t("placeholder")}
        </label>
        <textarea
          id="ia-prompt"
          value={prompt}
          onChange={(e) => setPrompt(e.target.value.slice(0, 2000))}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey) {
              e.preventDefault();
              submit();
            }
          }}
          placeholder={t("placeholder")}
          rows={2}
          className="w-full resize-none bg-transparent px-2 py-1 outline-none placeholder:text-muted-foreground"
        />
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="flex flex-wrap items-center gap-2 px-2">
            <span
                className={cn(
                  "text-xs tabular-nums transition-colors motion-reduce:transition-none",
                  normalizedPrompt.length > 300
                    ? "font-semibold text-red-600 dark:text-red-400"
                    : normalizedPrompt.length > 270
                      ? "font-medium text-amber-700 dark:text-amber-300"
                      : "text-muted-foreground",
                )}
              >
                {normalizedPrompt.length}/300
              </span>
            {credits && freeLeft !== undefined && (
              <span
                role="status"
                className={cn(
                  "inline-flex min-h-8 items-center gap-1.5 rounded-full px-3 py-1 text-xs font-medium transition duration-300 motion-reduce:transition-none",
                  freeLeft > 0
                    ? "bg-emerald-50 text-emerald-800 ring-1 ring-emerald-500/30 dark:bg-emerald-950/50 dark:text-emerald-200"
                    : "bg-amber-50 text-amber-900 ring-1 ring-amber-500/40 dark:bg-amber-950/50 dark:text-amber-200",
                )}
              >
                <Sparkles className="size-3.5" aria-hidden="true" />
                {t("freeLeft", { count: freeLeft })}
                <span aria-hidden="true">·</span>
                <Coins className="size-3.5" aria-hidden="true" />
                {t("balance", { count: credits.balance })}
              </span>
            )}
          </span>
          <Button type="submit" size="lg" className="min-h-11" disabled={normalizedPrompt.length < 3 || normalizedPrompt.length > 300 || !latest}>
            {t("send")}
            <ArrowRight />
          </Button>
        </div>
      </form>
      </div>

      {/* Aperçu plein écran : image en grand, idée et métadonnées du lot,
          actions Studio et téléchargement sans quitter le main. */}
      <Dialog
        open={Boolean(preview)}
        onOpenChange={(open) => {
          if (!open) {
            setPreview(null);
            setTitleDraft(null);
          }
        }}
      >
        <DialogContent className="max-h-[92svh] overflow-y-auto sm:max-w-3xl">
          {preview && (
            <>
              <DialogHeader>
                <DialogTitle className="pr-10 text-balance">
                  {(previewDetail?.id === preview.image.assetId ? previewDetail?.title : null) ||
                    preview.image.title ||
                    previewDetail?.prompt ||
                    preview.idea}
                </DialogTitle>
                <DialogDescription>{t("previewHint")}</DialogDescription>
                {preview.image.assetId &&
                  (titleDraft === null ? (
                    <button
                      type="button"
                      onClick={() =>
                        setTitleDraft(
                          (previewDetail?.id === preview.image.assetId
                            ? previewDetail?.title
                            : null) ??
                            preview.image.title ??
                            "",
                        )
                      }
                      className="inline-flex min-h-11 w-fit items-center gap-1.5 rounded-full border border-emerald-500/40 bg-emerald-50 px-3 py-1.5 text-sm font-medium text-emerald-800 shadow-sm transition duration-300 hover:-translate-y-0.5 hover:bg-emerald-100 focus-visible:ring-2 focus-visible:ring-primary focus-visible:outline-none motion-reduce:transition-none dark:bg-emerald-950/40 dark:text-emerald-200 dark:hover:bg-emerald-900/50"
                    >
                      <Pencil className="size-4" aria-hidden="true" />
                      {t("renameImage")}
                    </button>
                  ) : (
                    <div className="flex flex-wrap items-center gap-2">
                      <label className="sr-only" htmlFor="ia-image-title">
                        {t("renameImage")}
                      </label>
                      <input
                        id="ia-image-title"
                        value={titleDraft}
                        maxLength={60}
                        autoFocus
                        placeholder={t("imageTitlePlaceholder")}
                        onChange={(event) => setTitleDraft(event.target.value.slice(0, 60))}
                        onKeyDown={(event) => {
                          if (event.key === "Enter" && normalizedTitle) {
                            setTitle.mutate({
                              assetId: preview.image.assetId!,
                              title: normalizedTitle,
                            });
                          }
                          if (event.key === "Escape") setTitleDraft(null);
                        }}
                        className="min-h-11 min-w-0 flex-1 rounded-full border bg-card px-4 py-2 text-sm shadow-sm outline-none transition duration-300 focus:ring-2 focus:ring-primary/50 motion-reduce:transition-none"
                      />
                      <span className="text-xs text-muted-foreground">{titleDraft.length}/60</span>
                      <Button
                        type="button"
                        size="sm"
                        className="min-h-11 rounded-full"
                        disabled={!normalizedTitle || setTitle.isPending}
                        onClick={() =>
                          setTitle.mutate({
                            assetId: preview.image.assetId!,
                            title: normalizedTitle,
                          })
                        }
                      >
                        {setTitle.isPending ? (
                          <Loader2 className="animate-spin motion-reduce:animate-none" aria-hidden="true" />
                        ) : (
                          <Check aria-hidden="true" />
                        )}
                        {t("saveTitle")}
                      </Button>
                      {((previewDetail?.id === preview.image.assetId && previewDetail?.title) ||
                        preview.image.title) && (
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          className="min-h-11 rounded-full"
                          disabled={setTitle.isPending}
                          onClick={() =>
                            setTitle.mutate({ assetId: preview.image.assetId!, title: null })
                          }
                        >
                          {t("removeTitle")}
                        </Button>
                      )}
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        className="min-h-11 rounded-full"
                        onClick={() => setTitleDraft(null)}
                      >
                        {t("cancel")}
                      </Button>
                    </div>
                  ))}
              </DialogHeader>
              <figure className="relative overflow-hidden rounded-2xl border bg-gradient-to-br from-emerald-50 to-amber-50 dark:from-emerald-950/40 dark:to-amber-950/40">
                {/* eslint-disable-next-line @next/next/no-img-element -- image générée par l'API */}
                <img
                  src={previewDetail?.url ?? preview.image.url}
                  alt={previewDetail?.prompt || preview.idea}
                  className="mx-auto max-h-[62svh] w-full object-contain"
                />
                {previewFetching && (
                  <span
                    role="status"
                    className="absolute top-3 left-3 flex size-11 items-center justify-center rounded-full bg-white/85 text-emerald-700 shadow-md backdrop-blur dark:bg-black/50 dark:text-emerald-300"
                  >
                    <Loader2 className="size-5 animate-spin motion-reduce:animate-none" aria-hidden="true" />
                  </span>
                )}
                {previewDetail && previewDetail.total > 1 && (
                  <>
                    <button
                      type="button"
                      aria-label={t("previewOlder")}
                      disabled={!previewDetail.olderAssetId || previewFetching}
                      onClick={() => goPreview(previewDetail.olderAssetId)}
                      className="absolute top-1/2 left-3 flex size-11 -translate-y-1/2 items-center justify-center rounded-full bg-white/85 text-emerald-800 shadow-md backdrop-blur transition hover:bg-white focus-visible:ring-2 focus-visible:ring-emerald-600 focus-visible:outline-none disabled:opacity-40 motion-reduce:transition-none dark:bg-black/50 dark:text-emerald-200 dark:hover:bg-black/70"
                    >
                      <ChevronLeft className="size-6" aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      aria-label={t("previewNewer")}
                      disabled={!previewDetail.newerAssetId || previewFetching}
                      onClick={() => goPreview(previewDetail.newerAssetId)}
                      className="absolute top-1/2 right-3 flex size-11 -translate-y-1/2 items-center justify-center rounded-full bg-white/85 text-emerald-800 shadow-md backdrop-blur transition hover:bg-white focus-visible:ring-2 focus-visible:ring-emerald-600 focus-visible:outline-none disabled:opacity-40 motion-reduce:transition-none dark:bg-black/50 dark:text-emerald-200 dark:hover:bg-black/70"
                    >
                      <ChevronRight className="size-6" aria-hidden="true" />
                    </button>
                    <span className="absolute bottom-3 left-1/2 -translate-x-1/2 rounded-full bg-emerald-950/70 px-3 py-1 text-xs font-medium text-emerald-50 backdrop-blur">
                      {t("previewPosition", { position: previewDetail.position, total: previewDetail.total })}
                    </span>
                  </>
                )}
              </figure>
              {previewDetail && previewDetail.batch.length > 1 && (
                <div
                  role="group"
                  aria-label={t("previewBatch")}
                  className="flex gap-2 overflow-x-auto pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
                >
                  {previewDetail.batch.map((sibling, index) => {
                    const current = sibling.id === previewDetail.id;
                    return (
                      <button
                        key={sibling.id}
                        type="button"
                        aria-label={t("previewBatchItem", { index: index + 1, total: previewDetail.batch.length })}
                        aria-current={current || undefined}
                        disabled={previewFetching && !current}
                        onClick={() => !current && goPreview(sibling.id)}
                        className={cn(
                          "relative size-16 shrink-0 overflow-hidden rounded-xl border shadow-sm transition duration-300 hover:-translate-y-0.5 focus-visible:ring-2 focus-visible:ring-emerald-600 focus-visible:outline-none disabled:opacity-50 motion-reduce:transition-none",
                          current ? "ring-2 ring-emerald-600 ring-offset-2 ring-offset-background" : "opacity-80 hover:opacity-100",
                        )}
                      >
                        {/* eslint-disable-next-line @next/next/no-img-element -- miniature générée par l'API */}
                        <img src={sibling.url} alt="" className="size-full object-cover" />
                        {sibling.favorite && (
                          <span className="absolute right-1 bottom-1 flex size-5 items-center justify-center rounded-full bg-amber-500 text-white shadow">
                            <Star className="size-3 fill-current" aria-hidden="true" />
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              )}
              <div className="flex flex-wrap items-center gap-1.5">
                {previewDetail && <AiProviderBadge provider={previewDetail.provider} />}
                {previewDetail?.style && previewDetail.style !== "auto" && STYLES.some((s) => s.id === previewDetail.style) && (
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-medium text-emerald-800 ring-1 ring-emerald-500/30 dark:bg-emerald-950/50 dark:text-emerald-200">
                    <span
                      aria-hidden="true"
                      className={cn(
                        "size-2.5 rounded-full bg-gradient-to-br",
                        STYLES.find((s) => s.id === previewDetail.style)?.tone,
                      )}
                    />
                    {t(`styles.${previewDetail.style}`)}
                  </span>
                )}
                {previewDetail && (
                  <span className="inline-flex items-center rounded-full bg-amber-50 px-2.5 py-1 text-xs font-medium text-amber-800 ring-1 ring-amber-500/30 dark:bg-amber-950/50 dark:text-amber-200">
                    {t(`aspects.${previewDetail.aspect}`)}
                  </span>
                )}
                {previewDetail && previewDetail.palette.length >= 2 && (
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-card px-2.5 py-1 text-xs font-medium ring-1 ring-border">
                    <PaletteDots colors={previewDetail.palette} />
                    {t("paletteUsed")}
                  </span>
                )}
                {imageMeta({
                  ...preview.image,
                  width: previewDetail?.width ?? preview.image.width,
                  height: previewDetail?.height ?? preview.image.height,
                  sizeBytes: previewDetail?.sizeBytes ?? preview.image.sizeBytes,
                  mimeType: previewDetail?.mimeType ?? preview.image.mimeType,
                })}
                {previewDetail?.costCredits !== null && previewDetail?.costCredits !== undefined && (
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-50 px-2.5 py-1 text-xs font-medium text-amber-800 ring-1 ring-amber-500/30 dark:bg-amber-950/50 dark:text-amber-200">
                    <Coins className="size-3.5" aria-hidden="true" />
                    {previewDetail.costCredits === 0
                      ? t("previewCostFree")
                      : t("previewCost", { count: previewDetail.costCredits })}
                  </span>
                )}
                {previewDetail?.durationMs !== null && previewDetail?.durationMs !== undefined && (
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-medium text-emerald-800 ring-1 ring-emerald-500/30 dark:bg-emerald-950/50 dark:text-emerald-200">
                    <Timer className="size-3.5" aria-hidden="true" />
                    {t("previewDuration", { seconds: Math.max(1, Math.round(previewDetail.durationMs / 1000)) })}
                  </span>
                )}
                {previewDetail?.createdAt && !Number.isNaN(Date.parse(previewDetail.createdAt)) && (
                  <time dateTime={previewDetail.createdAt} className="text-xs text-muted-foreground">
                    {format.dateTime(new Date(previewDetail.createdAt), {
                      day: "numeric",
                      month: "short",
                      hour: "2-digit",
                      minute: "2-digit",
                    })}
                  </time>
                )}
              </div>
              <div className="flex min-w-0 gap-2">
                <Button
                  className="min-h-11 min-w-0 flex-1 shrink px-2"
                  disabled={openInStudio.isPending}
                  aria-label={t("openStudioFull")}
                  onClick={() =>
                    openInStudio.mutate({
                      image: {
                        ...preview.image,
                        url: previewDetail?.url ?? preview.image.url,
                        downloadUrl: previewDetail?.downloadUrl ?? preview.image.downloadUrl,
                      },
                      idea: previewDetail?.prompt || preview.idea,
                      turnFormatId: previewDetail ? ASPECT_FORMAT[previewDetail.aspect] : preview.formatId,
                    })
                  }
                >
                  <span>{t("openStudio")}</span>
                  <ArrowRight className="shrink-0" />
                </Button>
                {downloadButton(
                  {
                    ...preview.image,
                    url: previewDetail?.url ?? preview.image.url,
                    downloadUrl: previewDetail?.downloadUrl ?? preview.image.downloadUrl,
                    mimeType: previewDetail?.mimeType ?? preview.image.mimeType,
                    title:
                      previewDetail?.id === preview.image.assetId
                        ? previewDetail?.title
                        : preview.image.title,
                  },
                  previewDetail?.prompt || preview.idea,
                  preview.index,
                )}
              </div>
            </>
          )}
        </DialogContent>
      </Dialog>
      </div>
    </div>
  );
}
