"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useFormatter, useTranslations } from "next-intl";
import {
  Activity,
  ArrowDownAZ,
  ArrowUpZA,
  ArrowRight,
  Brush,
  CalendarCheck,
  CalendarClock,
  CalendarX,
  CalendarDays,
  Check,
  CircleCheck,
  CircleHelp,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Coins,
  Download,
  DropletOff,
  Eraser,
  Feather,
  Flame,
  Gem,
  HardDrive,
  History,
  Hourglass,
  Images,
  Loader2,
  Maximize2,
  Minimize2,
  MoveHorizontal,
  MoveVertical,
  Image as ImageIcon,
  LayoutTemplate,
  Palette,
  Pencil,
  PencilOff,
  Plus,
  Presentation,
  RefreshCw,
  Search,
  X,
  Shapes,
  Square,
  RectangleHorizontal,
  RectangleVertical,
  ScrollText,
  StickyNote,
  FileX2,
  FileText,
  Crop,
  Frame,
  Ruler,
  SlidersHorizontal,
  Smartphone,
  Sparkles,
  Star,
  StarOff,
  Timer,
  Trash2,
  TrendingDown,
  TrendingUp,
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
import { Link } from "@/i18n/navigation";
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
  const [prompt, setPrompt] = useState("");
  const [formatId, setFormatId] = useState("post-square");
  const [styleId, setStyleId] = useState<ImageStyle>("auto");
  // Palette choisie : "auto" (logo), un préréglage, ou "custom" (reprise d'un lot).
  const [paletteId, setPaletteId] = useState("auto");
  const [customPalette, setCustomPalette] = useState<string[] | null>(null);
  const chosenPalette =
    paletteId === "custom"
      ? (customPalette ?? undefined)
      : PALETTES.find((p) => p.id === paletteId)?.colors;
  const restorePalette = useCallback((colors?: string[]) => {
    if (!colors || colors.length < 2) return;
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
  const [exportingCsv, setExportingCsv] = useState(false);
  // Aperçu plein écran d'une image générée (proposition ou historique).
  const [preview, setPreview] = useState<{
    image: TurnImage;
    idea: string;
    formatId: string;
    index: number;
  } | null>(null);
  const [favoritesOnly, setFavoritesOnly] = useState(false);
  // Lots jamais retenus (aucune image étoilée) : à trier ou nettoyer.
  const [noFavoriteOnly, setNoFavoriteOnly] = useState(false);
  // Renommage dans la visionneuse : null = pas en cours d'édition.
  const [titleDraft, setTitleDraft] = useState<string | null>(null);
  const [paletteOnly, setPaletteOnly] = useState(false);
  // Lots générés sans palette choisie : à reprendre avec une identité.
  const [noPaletteOnly, setNoPaletteOnly] = useState(false);
  // Lots générés avec un style précis (wax, bogolan…), hors automatique.
  const [styleOnly, setStyleOnly] = useState(false);
  // Lots en mode automatique, sans style précis : à reprendre avec un style.
  const [noStyleOnly, setNoStyleOnly] = useState(false);
  // Lots avec plusieurs variantes à comparer côte à côte.
  const [multipleOnly, setMultipleOnly] = useState(false);
  // Lots avec une seule image, à relancer en variantes.
  const [singleOnly, setSingleOnly] = useState(false);
  // Lots entièrement retenus : chaque image étoilée.
  const [allFavoritesOnly, setAllFavoritesOnly] = useState(false);
  // Lots partiellement étoilés : sélection à finir.
  const [partiallyFavoritesOnly, setPartiallyFavoritesOnly] = useState(false);
  // Palette exacte choisie en touchant les pastilles d'une carte.
  const [historyPalette, setHistoryPalette] = useState<string[] | null>(null);
  const [titledOnly, setTitledOnly] = useState(false);
  // Lots jamais renommés : à nommer ou nettoyer.
  const [noTitleOnly, setNoTitleOnly] = useState(false);
  // Lots entièrement organisés : chaque image renommée.
  const [allTitledOnly, setAllTitledOnly] = useState(false);
  // Lots partiellement renommés : organisation à finir.
  const [partiallyTitledOnly, setPartiallyTitledOnly] = useState(false);
  // Formats portrait/paysage seulement (story, bannière).
  const [nonSquareOnly, setNonSquareOnly] = useState(false);
  // Formats carré/paysage seulement (fil, bannière).
  const [nonPortraitOnly, setNonPortraitOnly] = useState(false);
  // Formats carré/portrait seulement (fil, story).
  const [nonLandscapeOnly, setNonLandscapeOnly] = useState(false);
  // Palettes riches seulement (4 couleurs valides ou plus).
  const [richPaletteOnly, setRichPaletteOnly] = useState(false);
  // Palettes sobres seulement (2 ou 3 couleurs valides).
  const [simplePaletteOnly, setSimplePaletteOnly] = useState(false);
  // Prompts détaillés seulement (brief de 80 caractères ou plus).
  const [detailedPromptOnly, setDetailedPromptOnly] = useState(false);
  // Prompts concis seulement (brief non vide de moins de 80 caractères).
  const [concisePromptOnly, setConcisePromptOnly] = useState(false);
  // Lots sans prompt seulement (description absente ou vide).
  const [withoutPromptOnly, setWithoutPromptOnly] = useState(false);
  // Lots avec prompt seulement (description réutilisable).
  const [withPromptOnly, setWithPromptOnly] = useState(false);
  // Lots avec format seulement (carré, portrait ou paysage connu).
  const [withAspectOnly, setWithAspectOnly] = useState(false);
  // Lots sans format seulement (absent ou inconnu, à préciser).
  const [withoutAspectOnly, setWithoutAspectOnly] = useState(false);
  // Lots avec dimensions seulement (taille réelle connue avant export).
  const [withDimensionsOnly, setWithDimensionsOnly] = useState(false);
  // Lots sans dimensions seulement (taille réelle inconnue, à vérifier).
  const [withoutDimensionsOnly, setWithoutDimensionsOnly] = useState(false);
  // Lots avec durée seulement (temps de génération connu).
  const [withDurationOnly, setWithDurationOnly] = useState(false);
  // Lots sans durée seulement (temps de génération inconnu).
  const [withoutDurationOnly, setWithoutDurationOnly] = useState(false);
  // Lots à l'origine connue seulement (IA réelle ou démonstration identifiée).
  const [withProviderOnly, setWithProviderOnly] = useState(false);
  // Lots à l'origine inconnue seulement (fournisseur absent ou non identifié).
  const [withoutProviderOnly, setWithoutProviderOnly] = useState(false);
  // Lots avec poids connu seulement (taille fichier réelle d'au moins une image).
  const [withSizeOnly, setWithSizeOnly] = useState(false);
  // Lots sans poids connu seulement (aucune taille fichier réelle exploitable).
  const [withoutSizeOnly, setWithoutSizeOnly] = useState(false);
  // Lots avec date de fin connue seulement (horodatage de fin réel).
  const [withFinishedAtOnly, setWithFinishedAtOnly] = useState(false);
  // Lots sans date de fin seulement (horodatage de fin absent ou invalide).
  const [withoutFinishedAtOnly, setWithoutFinishedAtOnly] = useState(false);
  // Lots avec date de début connue seulement (horodatage de début réel).
  const [withStartedAtOnly, setWithStartedAtOnly] = useState(false);
  // Lots sans date de début seulement (horodatage de début absent ou invalide).
  const [withoutStartedAtOnly, setWithoutStartedAtOnly] = useState(false);
  // Lots avec date de création connue seulement (horodatage de création réel).
  const [withCreatedAtOnly, setWithCreatedAtOnly] = useState(false);
  // Lots sans date de création seulement (horodatage de création absent ou invalide).
  const [withoutCreatedAtOnly, setWithoutCreatedAtOnly] = useState(false);
  // Lots au coût connu seulement (crédits entiers bornés, même règle que le back).
  const [withCostOnly, setWithCostOnly] = useState(false);
  const [historySort, setHistorySort] = useState<"recent" | "oldest" | "favorites" | "fastest" | "slowest" | "cheapest" | "priciest" | "largest" | "smallest" | "resolution" | "title" | "title-desc" | "most-images" | "fewest-images" | "most-favorites" | "fewest-favorites" | "most-titled" | "fewest-titled" | "low-resolution" | "most-colors" | "fewest-colors" | "widest" | "tallest" | "narrowest" | "shortest" | "most-square" | "least-square" | "longest-prompt" | "shortest-prompt">("recent");
  const [historyStyle, setHistoryStyle] = useState<"all" | ImageStyle>("all");
  const [historyAspect, setHistoryAspect] = useState<"all" | ImageAspect>("all");
  const [historyProvider, setHistoryProvider] = useState<"all" | "cloudflare-flux" | "mock">("all");
  const [historyPeriod, setHistoryPeriod] = useState<"all" | "today" | "week" | "month">("all");
  const [historyCost, setHistoryCost] = useState<"all" | "free" | "paid">("all");
  const [historySearch, setHistorySearch] = useState("");
  // Filtres secondaires (format, origine, période) repliés par défaut :
  // le main reste organisé, le compteur signale ce qui est actif.
  const [filtersOpen, setFiltersOpen] = useState(false);
  // Style et couleurs repliés par défaut : saisie épurée comme une
  // conversation, les choix restent accessibles en un toucher.
  const [optionsOpen, setOptionsOpen] = useState(false);
  const secondaryFilters =
    (historyAspect !== "all" ? 1 : 0) +
    (historyProvider !== "all" ? 1 : 0) +
    (historyPeriod !== "all" ? 1 : 0) +
    (historyCost !== "all" ? 1 : 0);
  const activeFilters =
    secondaryFilters +
    (historyStyle !== "all" ? 1 : 0) +
    (favoritesOnly ? 1 : 0) +
    (noFavoriteOnly ? 1 : 0) +
    (paletteOnly ? 1 : 0) +
    (noPaletteOnly ? 1 : 0) +
    (styleOnly ? 1 : 0) +
    (noStyleOnly ? 1 : 0) +
    (multipleOnly ? 1 : 0) +
    (singleOnly ? 1 : 0) +
    (allFavoritesOnly ? 1 : 0) +
    (partiallyFavoritesOnly ? 1 : 0) +
    (historyPalette ? 1 : 0) +
    (titledOnly ? 1 : 0) +
    (noTitleOnly ? 1 : 0) +
    (allTitledOnly ? 1 : 0) +
    (partiallyTitledOnly ? 1 : 0) +
    (nonSquareOnly ? 1 : 0) +
    (nonPortraitOnly ? 1 : 0) +
    (nonLandscapeOnly ? 1 : 0) +
    (richPaletteOnly ? 1 : 0) +
    (simplePaletteOnly ? 1 : 0) +
    (detailedPromptOnly ? 1 : 0) +
    (concisePromptOnly ? 1 : 0) +
    (withoutPromptOnly ? 1 : 0) +
    (withPromptOnly ? 1 : 0) +
    (withAspectOnly ? 1 : 0) +
    (withoutAspectOnly ? 1 : 0) +
    (withDimensionsOnly ? 1 : 0) +
    (withoutDimensionsOnly ? 1 : 0) +
    (withDurationOnly ? 1 : 0) +
    (withoutDurationOnly ? 1 : 0) +
    (withProviderOnly ? 1 : 0) +
    (withoutProviderOnly ? 1 : 0) +
    (withSizeOnly ? 1 : 0) +
    (withoutSizeOnly ? 1 : 0) +
    (withFinishedAtOnly ? 1 : 0) +
    (withoutFinishedAtOnly ? 1 : 0) +
    (withStartedAtOnly ? 1 : 0) +
    (withoutStartedAtOnly ? 1 : 0) +
    (withCreatedAtOnly ? 1 : 0) +
    (withoutCreatedAtOnly ? 1 : 0) +
    (withCostOnly ? 1 : 0) +
    (historySearch.trim() !== "" ? 1 : 0);
  const clearHistoryFilters = () => {
    setHistoryStyle("all");
    setHistoryAspect("all");
    setHistoryProvider("all");
    setHistoryPeriod("all");
    setHistoryCost("all");
    setFavoritesOnly(false);
    setNoFavoriteOnly(false);
    setPaletteOnly(false);
    setNoPaletteOnly(false);
    setStyleOnly(false);
    setNoStyleOnly(false);
    setMultipleOnly(false);
    setSingleOnly(false);
    setAllFavoritesOnly(false);
    setPartiallyFavoritesOnly(false);
    setHistoryPalette(null);
    setTitledOnly(false);
    setNoTitleOnly(false);
    setAllTitledOnly(false);
    setPartiallyTitledOnly(false);
    setNonSquareOnly(false);
    setNonPortraitOnly(false);
    setNonLandscapeOnly(false);
    setRichPaletteOnly(false);
    setSimplePaletteOnly(false);
    setDetailedPromptOnly(false);
    setConcisePromptOnly(false);
    setWithoutPromptOnly(false);
    setWithPromptOnly(false);
    setWithAspectOnly(false);
    setWithoutAspectOnly(false);
    setWithDimensionsOnly(false);
    setWithoutDimensionsOnly(false);
    setWithDurationOnly(false);
    setWithoutDurationOnly(false);
    setWithProviderOnly(false);
    setWithoutProviderOnly(false);
    setWithSizeOnly(false);
    setWithoutSizeOnly(false);
    setWithFinishedAtOnly(false);
    setWithoutFinishedAtOnly(false);
    setWithStartedAtOnly(false);
    setWithoutStartedAtOnly(false);
    setWithCreatedAtOnly(false);
    setWithoutCreatedAtOnly(false);
    setWithCostOnly(false);
    setHistorySearch("");
  };
  const [historyQuery, setHistoryQuery] = useState("");
  // Recherche différée : on ne relance pas l'historique à chaque frappe.
  useEffect(() => {
    const timer = setTimeout(() => setHistoryQuery(historySearch.trim()), 300);
    return () => clearTimeout(timer);
  }, [historySearch]);
  const endRef = useRef<HTMLDivElement>(null);

  const { data: projects } = useQuery({
    queryKey: qk.projects(workspace?.id ?? "none", {}),
    queryFn: () => api.projects.list(workspace!.id, {}),
    enabled: Boolean(workspace),
  });
  const latest = projects?.[0];
  const { data: history, isFetching: historyFetching } = useQuery({
    queryKey: qk.recentImages(latest?.id ?? "none", historyShown, historySort, historyStyle, historyQuery, favoritesOnly, historyAspect, historyProvider, historyPeriod, paletteOnly, historyCost, titledOnly, historyPalette ?? undefined, noFavoriteOnly, noTitleOnly, noPaletteOnly, styleOnly, noStyleOnly, multipleOnly, singleOnly, allFavoritesOnly, allTitledOnly, partiallyFavoritesOnly, partiallyTitledOnly, nonSquareOnly, nonPortraitOnly, nonLandscapeOnly, richPaletteOnly, simplePaletteOnly, detailedPromptOnly, concisePromptOnly, withoutPromptOnly, withPromptOnly, withAspectOnly, withoutAspectOnly, withDimensionsOnly, withoutDimensionsOnly, withDurationOnly, withoutDurationOnly, withProviderOnly, withoutProviderOnly, withSizeOnly, withoutSizeOnly, withFinishedAtOnly, withoutFinishedAtOnly, withStartedAtOnly, withoutStartedAtOnly, withCreatedAtOnly, withoutCreatedAtOnly, withCostOnly),
    queryFn: () =>
      api.jobs.recentImages(latest!.id, historyShown, historySort, historyStyle, historyQuery, favoritesOnly, historyAspect, historyProvider, historyPeriod, paletteOnly, historyCost, titledOnly, historyPalette ?? undefined, noFavoriteOnly, noTitleOnly, noPaletteOnly, styleOnly, noStyleOnly, multipleOnly, singleOnly, allFavoritesOnly, allTitledOnly, partiallyFavoritesOnly, partiallyTitledOnly, nonSquareOnly, nonPortraitOnly, nonLandscapeOnly, richPaletteOnly, simplePaletteOnly, detailedPromptOnly, concisePromptOnly, withoutPromptOnly, withPromptOnly, withAspectOnly, withoutAspectOnly, withDimensionsOnly, withoutDimensionsOnly, withDurationOnly, withoutDurationOnly, withProviderOnly, withoutProviderOnly, withSizeOnly, withoutSizeOnly, withFinishedAtOnly, withoutFinishedAtOnly, withStartedAtOnly, withoutStartedAtOnly, withCreatedAtOnly, withoutCreatedAtOnly, withCostOnly),
    enabled: Boolean(latest),
    placeholderData: (previous) => previous,
  });
  // Idées déjà générées : relance en un toucher, style et format restaurés.
  const { data: recentIdeas } = useQuery({
    queryKey: qk.recentPrompts(latest?.id ?? "none"),
    queryFn: () => api.jobs.recentPrompts(latest!.id),
    enabled: Boolean(latest),
  });
  // Compteurs réels du projet : générations, images présentes, favoris.
  const { data: imageStats } = useQuery({
    queryKey: qk.imageStats(latest?.id ?? "none"),
    queryFn: () => api.jobs.imageStats(latest!.id),
    enabled: Boolean(latest),
  });
  const { data: recent } = useQuery({
    queryKey: qk.studio(latest?.id ?? "none"),
    queryFn: () => api.studio.list(latest!.id),
    enabled: Boolean(latest),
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
    async (idea: string, turnFormatId: string, turnStyle: ImageStyle, turnPalette?: string[]) => {
      if (!latest) return;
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
          { prompt: idea, style: turnStyle, aspect, ...(turnPalette ? { palette: turnPalette } : {}) },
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
        });
        void queryClient.invalidateQueries({ queryKey: ["projects", latest.id, "recent-images"] });
        void queryClient.invalidateQueries({ queryKey: qk.recentPrompts(latest.id) });
        void queryClient.invalidateQueries({ queryKey: qk.imageStats(latest.id) });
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
        void queryClient.invalidateQueries({ queryKey: qk.imageStats(latest.id) });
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
        void queryClient.invalidateQueries({ queryKey: qk.imageStats(latest.id) });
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
        void queryClient.invalidateQueries({ queryKey: qk.imageStats(latest.id) });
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
        name: idea.trim().slice(0, 80) || t("send"),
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

  const submit = () => {
    const idea = prompt.trim();
    if (idea.length < 3 || !latest) return;
    setPrompt("");
    void startTurn(idea, formatId, styleId, chosenPalette);
  };

  const formatLabel = (id: string) => {
    const template = TEMPLATES.find((item) => item.format === id);
    return template ? t(`templates.${template.key}`) : id;
  };

  // Dimensions et poids réels de l'image, avant téléchargement ou Studio :
  // rien d'inventé, une valeur absente ou absurde n'affiche tout simplement pas.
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
            downloadBlob(blob, imageFileName(image.title || idea, index, image.mimeType));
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
        {imageMeta(image)}
        <div className="flex min-w-0 gap-2">
          <Button
            className="min-h-11 min-w-0 flex-1 shrink px-2"
            size="sm"
            disabled={openInStudio.isPending}
            onClick={() => openInStudio.mutate({ image, idea, turnFormatId })}
          >
            <span className="truncate">{t("openStudio")}</span>
            <ArrowRight className="shrink-0" />
          </Button>
          {downloadButton(image, idea, index)}
          {deleteButton(image)}
        </div>
      </figcaption>
    </figure>
  );

  return (
    <div className="relative mx-auto flex min-h-[calc(100svh-10rem)] w-full max-w-4xl flex-col overflow-x-clip">
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 -z-10 overflow-hidden">
        <div className="marka-aurora absolute -top-24 left-1/4 size-96 rounded-full bg-emerald-300/30 blur-3xl dark:bg-emerald-500/15" />
        <div className="marka-aurora absolute top-1/3 -right-16 size-80 rounded-full bg-amber-300/30 blur-3xl [animation-delay:-6s] dark:bg-amber-500/15" />
        <div className="marka-aurora absolute -bottom-24 left-0 size-72 rounded-full bg-teal-300/25 blur-3xl [animation-delay:-10s] dark:bg-teal-500/10" />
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

          <p className="mb-3 text-sm text-muted-foreground">{t("start")}</p>
          <div className="mb-4 flex gap-2 overflow-x-auto pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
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

          {imageStats && imageStats.generations + imageStats.failedGenerations > 0 && (
            <div className="marka-rise mb-4 [animation-delay:180ms]">
            <ul
              aria-label={t("statsLabel")}
              className="grid grid-cols-2 gap-2 sm:grid-cols-4"
            >
              {(
                [
                  { icon: Sparkles, value: imageStats.generations, label: t("statsGenerations", { count: imageStats.generations }), tone: "from-emerald-500 to-teal-600" },
                  { icon: ImageIcon, value: imageStats.images, label: t("statsImages", { count: imageStats.images }), tone: "from-amber-400 to-orange-500" },
                  { icon: Star, value: imageStats.favorites, label: t("statsFavorites", { count: imageStats.favorites }), tone: "from-emerald-600 to-emerald-800" },
                  { icon: Pencil, value: imageStats.titled, label: t("statsTitled", { count: imageStats.titled }), tone: "from-amber-500 to-amber-700" },
                ] as const
              ).map(({ icon: Icon, value, label, tone }) => (
                <li
                  key={label}
                  className="flex min-h-11 items-center gap-2.5 rounded-2xl border bg-card/80 px-3 py-2 shadow-sm backdrop-blur transition duration-300 hover:-translate-y-0.5 motion-reduce:transition-none"
                >
                  <span
                    aria-hidden="true"
                    className={cn(
                      "flex size-9 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br text-white shadow-md",
                      tone,
                    )}
                  >
                    <Icon className="size-4" />
                  </span>
                  <span className="min-w-0 leading-tight">
                    <span className="block text-base font-bold tabular-nums">{value}</span>
                    <span className="block truncate text-xs text-muted-foreground">{label}</span>
                  </span>
                </li>
              ))}
            </ul>
            <details className="group mt-2">
              <summary className="flex min-h-11 cursor-pointer list-none items-center gap-1.5 rounded-2xl px-2 text-sm font-medium text-muted-foreground transition hover:bg-muted focus-visible:ring-2 focus-visible:ring-primary focus-visible:outline-none [&::-webkit-details-marker]:hidden">
                <Activity className="size-4 text-primary" aria-hidden="true" />
                {t("activityToggle")}
                <ChevronDown className="size-4 transition duration-300 group-open:rotate-180 motion-reduce:transition-none" aria-hidden="true" />
              </summary>
            <p className="mt-2 flex min-h-11 flex-wrap items-center gap-x-2 gap-y-1 rounded-2xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs font-medium text-amber-900 dark:border-amber-900/60 dark:bg-amber-950/40 dark:text-amber-100">
              <Coins className="size-4 shrink-0 text-amber-600 dark:text-amber-300" aria-hidden="true" />
              <span>{t("statsFree", { count: imageStats.freeGenerations })}</span>
              <span aria-hidden="true">·</span>
              <span>{t("statsPaid", { count: imageStats.paidGenerations })}</span>
              <span aria-hidden="true">·</span>
              <span className="font-bold">{t("statsCreditsSpent", { count: imageStats.creditsSpent })}</span>
              <span aria-hidden="true">·</span>
              <span className="inline-flex items-center gap-1">
                <CalendarDays className="size-4 shrink-0 text-amber-600 dark:text-amber-300" aria-hidden="true" />
                {t("statsToday", { count: imageStats.generationsToday })}
              </span>
              <span aria-hidden="true">·</span>
              <span className="inline-flex items-center gap-1">
                <Sparkles className="size-4 shrink-0 text-emerald-600 dark:text-emerald-300" aria-hidden="true" />
                {t("statsAi", { count: imageStats.aiGenerations })}
              </span>
              <span aria-hidden="true">·</span>
              <span>{t("statsDemo", { count: imageStats.demoGenerations })}</span>
              <span aria-hidden="true">·</span>
              <span>{t("statsFailed", { count: imageStats.failedGenerations })}</span>
              {imageStats.successRatePercent !== null && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="inline-flex items-center gap-1 font-bold">
                    <CircleCheck className="size-4 shrink-0 text-emerald-600 dark:text-emerald-300" aria-hidden="true" />
                    {t("statsSuccessRate", { rate: imageStats.successRatePercent })}
                  </span>
                </>
              )}
              {imageStats.favoriteRatePercent != null && imageStats.favorites > 0 && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="inline-flex items-center gap-1">
                    <Star className="size-4 shrink-0 fill-amber-500 text-amber-500" aria-hidden="true" />
                    {t("statsFavoriteRate", { rate: imageStats.favoriteRatePercent })}
                  </span>
                </>
              )}
              {imageStats.storageBytes !== null && imageStats.storageBytes > 0 && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="inline-flex items-center gap-1">
                    <HardDrive className="size-4 shrink-0 text-amber-600 dark:text-amber-300" aria-hidden="true" />
                    {t("statsStorage", {
                      size: format.number(
                        imageStats.storageBytes >= 1_048_576
                          ? imageStats.storageBytes / 1_048_576
                          : imageStats.storageBytes / 1024,
                        {
                          style: "unit",
                          unit: imageStats.storageBytes >= 1_048_576 ? "megabyte" : "kilobyte",
                          unitDisplay: "short",
                          maximumFractionDigits: 1,
                        },
                      ),
                    })}
                  </span>
                </>
              )}
              {imageStats.averageDurationMs !== null && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="inline-flex items-center gap-1">
                    <Timer className="size-4 shrink-0 text-emerald-600 dark:text-emerald-300" aria-hidden="true" />
                    {t("statsAverageDuration", {
                      seconds: format.number(imageStats.averageDurationMs / 1000, {
                        maximumFractionDigits: 1,
                      }),
                    })}
                  </span>
                </>
              )}
              {imageStats.topStyle && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="inline-flex items-center gap-1">
                    <Palette className="size-4 shrink-0 text-emerald-600 dark:text-emerald-300" aria-hidden="true" />
                    {t("statsTopStyle", {
                      style: t(`styles.${imageStats.topStyle.style}`),
                      count: imageStats.topStyle.count,
                    })}
                  </span>
                </>
              )}
              {imageStats.topAspect && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="inline-flex items-center gap-1">
                    <Shapes className="size-4 shrink-0 text-amber-600 dark:text-amber-300" aria-hidden="true" />
                    {t("statsTopAspect", {
                      aspect: t(`aspects.${imageStats.topAspect.aspect}`),
                      count: imageStats.topAspect.count,
                    })}
                  </span>
                </>
              )}
              {imageStats.topPalette && (
                <>
                  <span aria-hidden="true">·</span>
                  <button
                    type="button"
                    onClick={() => restorePalette(imageStats.topPalette?.colors)}
                    aria-label={t("statsTopPaletteApply")}
                    title={t("statsTopPaletteApply")}
                    className="inline-flex min-h-11 items-center gap-1.5 rounded-full px-2 font-medium transition hover:bg-amber-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600 motion-reduce:transition-none dark:hover:bg-amber-900/50"
                  >
                    <PaletteDots colors={imageStats.topPalette.colors} />
                    {t("statsTopPalette", { count: imageStats.topPalette.count })}
                  </button>
                </>
              )}
              {imageStats.activityTrend &&
                imageStats.activityTrend.changePercent !== null && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="inline-flex items-center gap-1">
                      {imageStats.activityTrend.changePercent > 0 ? (
                        <TrendingUp className="size-4 shrink-0 text-emerald-600 dark:text-emerald-300" aria-hidden="true" />
                      ) : imageStats.activityTrend.changePercent < 0 ? (
                        <TrendingDown className="size-4 shrink-0 text-amber-600 dark:text-amber-300" aria-hidden="true" />
                      ) : (
                        <Activity className="size-4 shrink-0 text-emerald-600 dark:text-emerald-300" aria-hidden="true" />
                      )}
                      {imageStats.activityTrend.changePercent === 0
                        ? t("statsTrendFlat")
                        : t(
                            imageStats.activityTrend.changePercent > 0
                              ? "statsTrendUp"
                              : "statsTrendDown",
                            {
                              percent: format.number(
                                Math.abs(imageStats.activityTrend.changePercent),
                              ),
                            },
                          )}
                    </span>
                  </>
                )}
              {imageStats.activitySummary && imageStats.activitySummary.activeDays > 0 && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="inline-flex items-center gap-1">
                    <Flame className="size-4 shrink-0 text-amber-600 dark:text-amber-300" aria-hidden="true" />
                    {t("statsActiveDays", { count: imageStats.activitySummary.activeDays })}
                    {imageStats.activitySummary.bestDay &&
                      ` · ${t("statsBestDay", {
                        day: format.dateTime(
                          new Date(`${imageStats.activitySummary.bestDay.date}T00:00:00Z`),
                          { weekday: "long", timeZone: "UTC" },
                        ),
                        count: imageStats.activitySummary.bestDay.count,
                      })}`}
                    {(imageStats.activitySummary.currentStreak ?? 0) >= 2 &&
                      ` · ${t(
                        (imageStats.activitySummary.currentStreak ?? 0) >= 7
                          ? "statsStreakCapped"
                          : "statsStreak",
                        { count: imageStats.activitySummary.currentStreak ?? 0 },
                      )}`}
                  </span>
                </>
              )}
              {imageStats.lastGenerationAt && (
                <>
                  <span aria-hidden="true">·</span>
                  <time dateTime={imageStats.lastGenerationAt}>
                    {t("statsLastGeneration", {
                      date: format.dateTime(new Date(imageStats.lastGenerationAt), {
                        day: "numeric",
                        month: "short",
                        hour: "2-digit",
                        minute: "2-digit",
                      }),
                    })}
                  </time>
                </>
              )}
              {imageStats.firstGenerationAt &&
                imageStats.firstGenerationAt !== imageStats.lastGenerationAt && (
                  <>
                    <span aria-hidden="true">·</span>
                    <time dateTime={imageStats.firstGenerationAt}>
                      {t("statsFirstGeneration", {
                        date: format.dateTime(new Date(imageStats.firstGenerationAt), {
                          day: "numeric",
                          month: "short",
                          year: "numeric",
                        }),
                      })}
                    </time>
                  </>
                )}
            </p>
            {imageStats.activityLast7Days?.some((day) => day.count > 0) && (
              <figure
                aria-label={t("statsLast7DaysSummary", {
                  count: imageStats.activityLast7Days.reduce((sum, day) => sum + day.count, 0),
                })}
                className="mt-2 rounded-2xl border border-emerald-200 bg-emerald-50/70 px-3 py-2.5 dark:border-emerald-900/60 dark:bg-emerald-950/30"
              >
                <figcaption className="mb-2 flex items-center gap-1.5 text-xs font-semibold text-emerald-900 dark:text-emerald-100">
                  <Activity className="size-4 text-emerald-600 dark:text-emerald-300" aria-hidden="true" />
                  {t("statsLast7Days")}
                </figcaption>
                <div aria-hidden="true" className="flex items-end gap-2">
                  {imageStats.activityLast7Days.map((day, index, days) => {
                    const max = Math.max(...days.map((d) => d.count), 1);
                    const isToday = index === days.length - 1;
                    return (
                      <div key={day.date} className="flex min-w-0 flex-1 flex-col items-center gap-1">
                        <span className="text-[11px] font-bold tabular-nums text-emerald-900 dark:text-emerald-100">
                          {day.count}
                        </span>
                        <span className="flex h-14 w-full items-end">
                          <span
                            className={cn(
                              "w-full rounded-t-lg transition-[height] duration-500 motion-reduce:transition-none",
                              isToday
                                ? "bg-gradient-to-t from-amber-500 to-amber-300"
                                : "bg-gradient-to-t from-emerald-700 to-emerald-400",
                            )}
                            style={{ height: `${Math.max(8, Math.round((day.count / max) * 100))}%` }}
                          />
                        </span>
                        <span
                          className={cn(
                            "max-w-full truncate text-[11px] capitalize",
                            isToday
                              ? "font-bold text-amber-700 dark:text-amber-300"
                              : "text-muted-foreground",
                          )}
                        >
                          {format.dateTime(new Date(`${day.date}T00:00:00Z`), {
                            weekday: "short",
                            timeZone: "UTC",
                          })}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </figure>
            )}
            </details>
            </div>
          )}

          {recentIdeas && recentIdeas.length > 0 && (
            <div className="marka-rise mb-4 [animation-delay:220ms]">
              <p className="mb-2 flex items-center gap-1.5 text-sm font-medium text-emerald-900 dark:text-emerald-100">
                <History className="size-4 text-primary" aria-hidden="true" />
                {t("recentIdeas")}
              </p>
              <div className="flex flex-wrap gap-2" aria-label={t("recentIdeas")}>
                {recentIdeas.map((idea) => (
                  <button
                    key={idea.prompt}
                    type="button"
                    onClick={() => {
                      setPrompt(idea.prompt);
                      if (STYLES.some((s) => s.id === idea.style)) setStyleId(idea.style as ImageStyle);
                      setFormatId(ASPECT_FORMAT[lotAspect(idea)]);
                      restorePalette(idea.palette);
                    }}
                    title={t("recentIdeaCount", { count: idea.count })}
                    className="flex min-h-11 max-w-full items-center gap-2 rounded-full border border-emerald-500/40 bg-emerald-50 px-4 py-2 text-sm shadow-sm transition duration-300 hover:-translate-y-0.5 hover:border-primary/60 hover:text-primary focus-visible:ring-2 focus-visible:ring-primary focus-visible:outline-none motion-reduce:transition-none dark:bg-emerald-950/40"
                  >
                    <span
                      aria-hidden="true"
                      className={cn(
                        "size-2.5 shrink-0 rounded-full bg-gradient-to-br",
                        STYLES.find((s) => s.id === idea.style)?.tone ?? STYLES[0].tone,
                      )}
                    />
                    <span className="truncate">{idea.prompt}</span>
                    {idea.palette && idea.palette.length >= 2 && <PaletteDots colors={idea.palette} />}
                    {idea.count > 1 && (
                      <span className="shrink-0 rounded-full bg-amber-400/90 px-1.5 text-xs font-semibold text-white">
                        ×{idea.count}
                      </span>
                    )}
                  </button>
                ))}
              </div>
            </div>
          )}

          <div className="marka-rise mb-4 flex flex-wrap gap-2 [animation-delay:300ms]" aria-label={t("ideasTitle")}>
            {(t.raw("ideas") as string[]).map((idea) => (
              <button
                key={idea}
                type="button"
                onClick={() => setPrompt(idea)}
                className="min-h-11 rounded-full border bg-card/80 px-4 py-2 text-sm shadow-sm backdrop-blur transition duration-300 hover:-translate-y-0.5 hover:border-primary/50 hover:text-primary focus-visible:ring-2 focus-visible:ring-primary focus-visible:outline-none motion-reduce:transition-none"
              >
                {idea}
              </button>
            ))}
          </div>

          {history &&
            (history.some((lot) => lot.images.length > 0) ||
              historyStyle !== "all" ||
              historyAspect !== "all" ||
              historyProvider !== "all" ||
              historyPeriod !== "all" ||
              historyCost !== "all" ||
              paletteOnly ||
              noPaletteOnly ||
              styleOnly ||
              noStyleOnly ||
              multipleOnly ||
              singleOnly ||
              allFavoritesOnly ||
              partiallyFavoritesOnly ||
              historyPalette ||
              titledOnly ||
              noTitleOnly ||
              allTitledOnly ||
              partiallyTitledOnly ||
              nonSquareOnly ||
              nonPortraitOnly ||
              nonLandscapeOnly ||
              richPaletteOnly ||
              simplePaletteOnly ||
              detailedPromptOnly ||
              concisePromptOnly ||
              withoutPromptOnly ||
              withPromptOnly ||
              withAspectOnly ||
              withoutAspectOnly ||
              withDimensionsOnly ||
              withoutDimensionsOnly ||
              withDurationOnly ||
              withoutDurationOnly ||
              withProviderOnly ||
              withoutProviderOnly ||
              withSizeOnly ||
              withoutSizeOnly ||
              withFinishedAtOnly ||
              withoutFinishedAtOnly ||
              withStartedAtOnly ||
              withoutStartedAtOnly ||
              withCreatedAtOnly ||
              withoutCreatedAtOnly ||
              withCostOnly ||
              noFavoriteOnly ||
              historyQuery !== "") && (
            <section className="marka-rise mb-8 [animation-delay:450ms]">
              <div className="mb-3 flex flex-wrap items-center gap-3">
                                <h2 className="text-base font-semibold">{t("history")}</h2>
                <button
                  type="button"
                  disabled={exportingCsv || !latest}
                  onClick={async () => {
                    if (!latest) return;
                    setExportingCsv(true);
                    try {
                      const blob = await api.jobs.exportImagesCsv(latest.id);
                      downloadBlob(blob, "marka-images.csv");
                      toast.success(t("exportedCsv"));
                    } catch (error) {
                      onError(error);
                    } finally {
                      setExportingCsv(false);
                    }
                  }}
                  className="flex min-h-11 items-center gap-1.5 rounded-full border border-emerald-500/50 bg-emerald-50 px-4 text-sm font-medium text-emerald-800 shadow-sm transition duration-300 hover:-translate-y-0.5 hover:bg-emerald-100 focus-visible:ring-2 focus-visible:ring-primary focus-visible:outline-none motion-reduce:transition-none disabled:opacity-60 dark:bg-emerald-950/40 dark:text-emerald-200 dark:hover:bg-emerald-900/50"
                >
                  {exportingCsv ? (
                    <Loader2 className="size-4 animate-spin motion-reduce:animate-none" aria-hidden="true" />
                  ) : (
                    <Download className="size-4" aria-hidden="true" />
                  )}
                  {t("exportCsv")}
                </button>
                <button
                  type="button"
                  aria-pressed={favoritesOnly}
                  onClick={() => { setFavoritesOnly((value) => !value); setNoFavoriteOnly(false); setAllFavoritesOnly(false); setPartiallyFavoritesOnly(false); }}
                  className={cn(
                    "flex min-h-11 items-center gap-1.5 rounded-full border px-4 text-sm font-medium shadow-sm transition duration-300 hover:-translate-y-0.5 focus-visible:ring-2 focus-visible:ring-primary focus-visible:outline-none motion-reduce:transition-none",
                    favoritesOnly
                      ? "border-amber-400 bg-amber-400 text-white"
                      : "border-amber-500/50 bg-amber-50 text-amber-800 hover:bg-amber-100 dark:bg-amber-950/40 dark:text-amber-200",
                  )}
                >
                  <Star className={cn("size-4", favoritesOnly && "fill-current")} aria-hidden="true" />
                  {t("favoritesOnly")}
                </button>
                <button
                  type="button"
                  aria-pressed={noFavoriteOnly}
                  onClick={() => { setNoFavoriteOnly((value) => !value); setFavoritesOnly(false); setAllFavoritesOnly(false); setPartiallyFavoritesOnly(false); }}
                  className={cn(
                    "flex min-h-11 items-center gap-1.5 rounded-full border px-4 text-sm font-medium shadow-sm transition duration-300 hover:-translate-y-0.5 focus-visible:ring-2 focus-visible:ring-primary focus-visible:outline-none motion-reduce:transition-none",
                    noFavoriteOnly
                      ? "border-primary bg-primary text-primary-foreground"
                      : "border-emerald-500/50 bg-emerald-50 text-emerald-800 hover:bg-emerald-100 dark:bg-emerald-950/40 dark:text-emerald-200",
                  )}
                >
                  <StarOff className="size-4" aria-hidden="true" />
                  {t("noFavoriteOnly")}
                </button>
                <button
                  type="button"
                  aria-pressed={allFavoritesOnly}
                  onClick={() => { setAllFavoritesOnly((value) => !value); setFavoritesOnly(false); setNoFavoriteOnly(false); setPartiallyFavoritesOnly(false); }}
                  className={cn(
                    "flex min-h-11 items-center gap-1.5 rounded-full border px-4 text-sm font-medium shadow-sm transition duration-300 hover:-translate-y-0.5 focus-visible:ring-2 focus-visible:ring-primary focus-visible:outline-none motion-reduce:transition-none",
                    allFavoritesOnly
                      ? "border-amber-400 bg-amber-400 text-white"
                      : "border-amber-500/50 bg-amber-50 text-amber-800 hover:bg-amber-100 dark:bg-amber-950/40 dark:text-amber-200",
                  )}
                >
                  <Star className={cn("size-4", allFavoritesOnly && "fill-current")} aria-hidden="true" />
                  {t("allFavoritesOnly")}
                </button>
                <button
                  type="button"
                  aria-pressed={partiallyFavoritesOnly}
                  onClick={() => { setPartiallyFavoritesOnly((value) => !value); setFavoritesOnly(false); setNoFavoriteOnly(false); setAllFavoritesOnly(false); }}
                  className={cn(
                    "flex min-h-11 items-center gap-1.5 rounded-full border px-4 text-sm font-medium shadow-sm transition duration-300 hover:-translate-y-0.5 focus-visible:ring-2 focus-visible:ring-primary focus-visible:outline-none motion-reduce:transition-none",
                    partiallyFavoritesOnly
                      ? "border-primary bg-primary text-primary-foreground"
                      : "border-emerald-500/50 bg-emerald-50 text-emerald-800 hover:bg-emerald-100 dark:bg-emerald-950/40 dark:text-emerald-200",
                  )}
                >
                  <Star className="size-4" aria-hidden="true" />
                  {t("partiallyFavoritesOnly")}
                </button>
                <button
                  type="button"
                  aria-pressed={paletteOnly}
                  onClick={() => { setPaletteOnly((value) => !value); setNoPaletteOnly(false); }}
                  className={cn(
                    "flex min-h-11 items-center gap-1.5 rounded-full border px-4 text-sm font-medium shadow-sm transition duration-300 hover:-translate-y-0.5 focus-visible:ring-2 focus-visible:ring-primary focus-visible:outline-none motion-reduce:transition-none",
                    paletteOnly
                      ? "border-primary bg-primary text-primary-foreground"
                      : "border-emerald-500/50 bg-emerald-50 text-emerald-800 hover:bg-emerald-100 dark:bg-emerald-950/40 dark:text-emerald-200",
                  )}
                >
                  <Palette className="size-4" aria-hidden="true" />
                  {t("paletteOnly")}
                  <span className="flex -space-x-1" aria-hidden="true">
                    <span className="size-3 rounded-full border border-white/70 bg-emerald-500" />
                    <span className="size-3 rounded-full border border-white/70 bg-amber-400" />
                    <span className="size-3 rounded-full border border-white/70 bg-orange-500" />
                  </span>
                </button>
                <button
                  type="button"
                  aria-pressed={noPaletteOnly}
                  onClick={() => { setNoPaletteOnly((value) => !value); setPaletteOnly(false); setHistoryPalette(null); if (!noPaletteOnly) { setRichPaletteOnly(false); setSimplePaletteOnly(false); } }}
                  className={cn(
                    "flex min-h-11 items-center gap-1.5 rounded-full border px-4 text-sm font-medium shadow-sm transition duration-300 hover:-translate-y-0.5 focus-visible:ring-2 focus-visible:ring-primary focus-visible:outline-none motion-reduce:transition-none",
                    noPaletteOnly
                      ? "border-amber-400 bg-amber-400 text-white"
                      : "border-amber-500/50 bg-amber-50 text-amber-800 hover:bg-amber-100 dark:bg-amber-950/40 dark:text-amber-200",
                  )}
                >
                  <DropletOff className="size-4" aria-hidden="true" />
                  {t("noPaletteOnly")}
                </button>
                <button
                  type="button"
                  aria-pressed={styleOnly}
                  onClick={() => { setStyleOnly((value) => !value); setNoStyleOnly(false); if (historyStyle === "auto") setHistoryStyle("all"); }}
                  className={cn(
                    "flex min-h-11 items-center gap-1.5 rounded-full border px-4 text-sm font-medium shadow-sm transition duration-300 hover:-translate-y-0.5 focus-visible:ring-2 focus-visible:ring-primary focus-visible:outline-none motion-reduce:transition-none",
                    styleOnly
                      ? "border-primary bg-primary text-primary-foreground"
                      : "border-emerald-500/50 bg-emerald-50 text-emerald-800 hover:bg-emerald-100 dark:bg-emerald-950/40 dark:text-emerald-200",
                  )}
                >
                  <Brush className="size-4" aria-hidden="true" />
                  {t("styleOnly")}
                </button>
                <button
                  type="button"
                  aria-pressed={noStyleOnly}
                  onClick={() => { setNoStyleOnly((value) => !value); setStyleOnly(false); if (historyStyle !== "all" && historyStyle !== "auto") setHistoryStyle("all"); }}
                  className={cn(
                    "flex min-h-11 items-center gap-1.5 rounded-full border px-4 text-sm font-medium shadow-sm transition duration-300 hover:-translate-y-0.5 focus-visible:ring-2 focus-visible:ring-primary focus-visible:outline-none motion-reduce:transition-none",
                    noStyleOnly
                      ? "border-primary bg-primary text-primary-foreground"
                      : "border-amber-500/50 bg-amber-50 text-amber-800 hover:bg-amber-100 dark:bg-amber-950/40 dark:text-amber-200",
                  )}
                >
                  <Eraser className="size-4" aria-hidden="true" />
                  {t("noStyleOnly")}
                </button>
                <button
                  type="button"
                  aria-pressed={multipleOnly}
                  onClick={() => { setMultipleOnly((value) => !value); setSingleOnly(false); }}
                  className={cn(
                    "flex min-h-11 items-center gap-1.5 rounded-full border px-4 text-sm font-medium shadow-sm transition duration-300 hover:-translate-y-0.5 focus-visible:ring-2 focus-visible:ring-primary focus-visible:outline-none motion-reduce:transition-none",
                    multipleOnly
                      ? "border-primary bg-primary text-primary-foreground"
                      : "border-emerald-500/50 bg-emerald-50 text-emerald-800 hover:bg-emerald-100 dark:bg-emerald-950/40 dark:text-emerald-200",
                  )}
                >
                  <Images className="size-4" aria-hidden="true" />
                  {t("multipleOnly")}
                </button>
                <button
                  type="button"
                  aria-pressed={singleOnly}
                  onClick={() => { setSingleOnly((value) => !value); setMultipleOnly(false); }}
                  className={cn(
                    "flex min-h-11 items-center gap-1.5 rounded-full border px-4 text-sm font-medium shadow-sm transition duration-300 hover:-translate-y-0.5 focus-visible:ring-2 focus-visible:ring-primary focus-visible:outline-none motion-reduce:transition-none",
                    singleOnly
                      ? "border-primary bg-primary text-primary-foreground"
                      : "border-amber-500/50 bg-amber-50 text-amber-900 hover:bg-amber-100 dark:bg-amber-950/40 dark:text-amber-200",
                  )}
                >
                  <ImageIcon className="size-4" aria-hidden="true" />
                  {t("singleOnly")}
                </button>
                {historyPalette && (
                  <button
                    type="button"
                    onClick={() => setHistoryPalette(null)}
                    aria-label={t("clearPaletteFilter")}
                    className="flex min-h-11 items-center gap-2 rounded-full border border-primary bg-primary px-4 text-sm font-medium text-primary-foreground shadow-sm transition duration-300 hover:-translate-y-0.5 focus-visible:ring-2 focus-visible:ring-primary focus-visible:outline-none motion-reduce:transition-none"
                  >
                    <PaletteDots colors={historyPalette} />
                    {t("paletteFilterActive")}
                    <X className="size-4" aria-hidden="true" />
                  </button>
                )}
                <button
                  type="button"
                  aria-pressed={titledOnly}
                  onClick={() => { setTitledOnly((value) => !value); setNoTitleOnly(false); setAllTitledOnly(false); setPartiallyTitledOnly(false); }}
                  className={cn(
                    "flex min-h-11 items-center gap-1.5 rounded-full border px-4 text-sm font-medium shadow-sm transition duration-300 hover:-translate-y-0.5 focus-visible:ring-2 focus-visible:ring-primary focus-visible:outline-none motion-reduce:transition-none",
                    titledOnly
                      ? "border-amber-400 bg-amber-400 text-white"
                      : "border-amber-500/50 bg-amber-50 text-amber-800 hover:bg-amber-100 dark:bg-amber-950/40 dark:text-amber-200",
                  )}
                >
                  <Pencil className="size-4" aria-hidden="true" />
                  {t("titledOnly")}
                </button>
                <button
                  type="button"
                  aria-pressed={noTitleOnly}
                  onClick={() => { setNoTitleOnly((value) => !value); setTitledOnly(false); setAllTitledOnly(false); setPartiallyTitledOnly(false); }}
                  className={cn(
                    "flex min-h-11 items-center gap-1.5 rounded-full border px-4 text-sm font-medium shadow-sm transition duration-300 hover:-translate-y-0.5 focus-visible:ring-2 focus-visible:ring-primary focus-visible:outline-none motion-reduce:transition-none",
                    noTitleOnly
                      ? "border-primary bg-primary text-primary-foreground"
                      : "border-emerald-500/50 bg-emerald-50 text-emerald-800 hover:bg-emerald-100 dark:bg-emerald-950/40 dark:text-emerald-200",
                  )}
                >
                  <PencilOff className="size-4" aria-hidden="true" />
                  {t("noTitleOnly")}
                </button>
                <button
                  type="button"
                  aria-pressed={allTitledOnly}
                  onClick={() => { setAllTitledOnly((value) => !value); setTitledOnly(false); setNoTitleOnly(false); setPartiallyTitledOnly(false); }}
                  className={cn(
                    "flex min-h-11 items-center gap-1.5 rounded-full border px-4 text-sm font-medium shadow-sm transition duration-300 hover:-translate-y-0.5 focus-visible:ring-2 focus-visible:ring-primary focus-visible:outline-none motion-reduce:transition-none",
                    allTitledOnly
                      ? "border-amber-400 bg-amber-400 text-white"
                      : "border-amber-500/50 bg-amber-50 text-amber-800 hover:bg-amber-100 dark:bg-amber-950/40 dark:text-amber-200",
                  )}
                >
                  <Pencil className="size-4" aria-hidden="true" />
                  {t("allTitledOnly")}
                </button>
                <button
                  type="button"
                  aria-pressed={partiallyTitledOnly}
                  onClick={() => { setPartiallyTitledOnly((value) => !value); setTitledOnly(false); setNoTitleOnly(false); setAllTitledOnly(false); }}
                  className={cn(
                    "flex min-h-11 items-center gap-1.5 rounded-full border px-4 text-sm font-medium shadow-sm transition duration-300 hover:-translate-y-0.5 focus-visible:ring-2 focus-visible:ring-primary focus-visible:outline-none motion-reduce:transition-none",
                    partiallyTitledOnly
                      ? "border-primary bg-primary text-primary-foreground"
                      : "border-emerald-500/50 bg-emerald-50 text-emerald-800 hover:bg-emerald-100 dark:bg-emerald-950/40 dark:text-emerald-200",
                  )}
                >
                  <Pencil className="size-4" aria-hidden="true" />
                  {t("partiallyTitledOnly")}
                </button>
                <div
                  role="group"
                  aria-label={t("historySortLabel")}
                  className="flex flex-wrap justify-center rounded-3xl border border-emerald-500/40 bg-emerald-50 p-1 shadow-sm dark:bg-emerald-950/40"
                >
                  {(["recent", "oldest", "favorites", "fastest", "slowest", "cheapest", "priciest", "largest", "smallest", "resolution", "title", "title-desc", "most-images", "fewest-images", "most-favorites", "fewest-favorites", "most-titled", "fewest-titled", "low-resolution", "most-colors", "fewest-colors", "widest", "tallest", "narrowest", "shortest", "most-square", "least-square", "longest-prompt", "shortest-prompt"] as const).map((sort) => (
                    <button
                      key={sort}
                      type="button"
                      aria-pressed={historySort === sort}
                      onClick={() => setHistorySort(sort)}
                      className={cn(
                        "flex min-h-11 items-center gap-1.5 rounded-full px-4 text-sm font-medium transition duration-300 focus-visible:ring-2 focus-visible:ring-primary focus-visible:outline-none motion-reduce:transition-none",
                        historySort === sort
                          ? "bg-primary text-primary-foreground shadow-sm"
                          : "text-emerald-900 hover:bg-emerald-100 dark:text-emerald-100 dark:hover:bg-emerald-900/50",
                      )}
                    >
                      {sort === "oldest" && <History className="size-4 text-emerald-600 dark:text-emerald-300" aria-hidden="true" />}
                      {sort === "fastest" && <Timer className="size-4" aria-hidden="true" />}
                      {sort === "slowest" && <Hourglass className="size-4 text-amber-600 dark:text-amber-300" aria-hidden="true" />}
                      {sort === "cheapest" && <Coins className="size-4 text-amber-600 dark:text-amber-300" aria-hidden="true" />}
                      {sort === "priciest" && <Gem className="size-4 text-amber-600 dark:text-amber-300" aria-hidden="true" />}
                      {sort === "largest" && <HardDrive className="size-4 text-amber-600 dark:text-amber-300" aria-hidden="true" />}
                      {sort === "smallest" && <Feather className="size-4 text-emerald-600 dark:text-emerald-300" aria-hidden="true" />}
                      {sort === "resolution" && <Maximize2 className="size-4 text-emerald-600 dark:text-emerald-300" aria-hidden="true" />}
                      {sort === "title" && <ArrowDownAZ className="size-4 text-amber-600 dark:text-amber-300" aria-hidden="true" />}
                      {sort === "title-desc" && <ArrowUpZA className="size-4 text-emerald-600 dark:text-emerald-300" aria-hidden="true" />}
                      {sort === "most-images" && <Images className="size-4 text-amber-600 dark:text-amber-300" aria-hidden="true" />}
                      {sort === "fewest-images" && <ImageIcon className="size-4 text-emerald-600 dark:text-emerald-300" aria-hidden="true" />}
                      {sort === "most-favorites" && <Sparkles className="size-4 text-amber-600 dark:text-amber-300" aria-hidden="true" />}
                      {sort === "fewest-favorites" && <StarOff className="size-4 text-emerald-600 dark:text-emerald-300" aria-hidden="true" />}
                      {sort === "most-titled" && <Pencil className="size-4 text-emerald-600 dark:text-emerald-300" aria-hidden="true" />}
                      {sort === "fewest-titled" && <PencilOff className="size-4 text-amber-600 dark:text-amber-300" aria-hidden="true" />}
                      {sort === "low-resolution" && <Minimize2 className="size-4 text-amber-600 dark:text-amber-300" aria-hidden="true" />}
                      {sort === "most-colors" && <Palette className="size-4 text-emerald-600 dark:text-emerald-300" aria-hidden="true" />}
                      {sort === "fewest-colors" && <Palette className="size-4 text-amber-600 dark:text-amber-300" aria-hidden="true" />}
                      {sort === "widest" && <MoveHorizontal className="size-4 text-emerald-600 dark:text-emerald-300" aria-hidden="true" />}
                      {sort === "tallest" && <MoveVertical className="size-4 text-amber-600 dark:text-amber-300" aria-hidden="true" />}
                      {sort === "narrowest" && <MoveHorizontal className="size-4 text-amber-600 dark:text-amber-300" aria-hidden="true" />}
                      {sort === "shortest" && <MoveVertical className="size-4 text-emerald-600 dark:text-emerald-300" aria-hidden="true" />}
                      {sort === "most-square" && <Square className="size-4 text-amber-600 dark:text-amber-300" aria-hidden="true" />}
                      {sort === "least-square" && <RectangleHorizontal className="size-4 text-emerald-600 dark:text-emerald-300" aria-hidden="true" />}
                      {sort === "longest-prompt" && <ScrollText className="size-4 text-amber-600 dark:text-amber-300" aria-hidden="true" />}
                      {sort === "shortest-prompt" && <StickyNote className="size-4 text-emerald-600 dark:text-emerald-300" aria-hidden="true" />}
                      {sort === "favorites" && (
                        <Star
                          className={cn("size-4", historySort === sort && "fill-amber-300 text-amber-300")}
                          aria-hidden="true"
                        />
                      )}
                      {t(sort === "recent" ? "sortRecent" : sort === "oldest" ? "sortOldest" : sort === "favorites" ? "sortFavorites" : sort === "fastest" ? "sortFastest" : sort === "slowest" ? "sortSlowest" : sort === "cheapest" ? "sortCheapest" : sort === "priciest" ? "sortPriciest" : sort === "largest" ? "sortLargest" : sort === "smallest" ? "sortSmallest"  : sort === "resolution" ? "sortResolution" : sort === "title" ? "sortTitle" : sort === "title-desc" ? "sortTitleDesc" : sort === "most-images" ? "sortMostImages" : sort === "fewest-images" ? "sortFewestImages" : sort === "most-favorites" ? "sortMostFavorites" : sort === "fewest-favorites" ? "sortFewestFavorites" : sort === "most-titled" ? "sortMostTitled" : sort === "fewest-titled" ? "sortFewestTitled" : sort === "low-resolution" ? "sortLowResolution" : sort === "most-colors" ? "sortMostColors" : sort === "fewest-colors" ? "sortFewestColors" : sort === "widest" ? "sortWidest" : sort === "tallest" ? "sortTallest" : sort === "narrowest" ? "sortNarrowest" : sort === "shortest" ? "sortShortest" : sort === "most-square" ? "sortMostSquare" : sort === "longest-prompt" ? "sortLongestPrompt" : sort === "shortest-prompt" ? "sortShortestPrompt" : "sortLeastSquare")}
                    </button>
                  ))}
                </div>
                <button
                  type="button"
                  aria-expanded={filtersOpen}
                  aria-label={
                    secondaryFilters > 0
                      ? `${t("filters")} — ${t("filtersActive", { count: secondaryFilters })}`
                      : t("filters")
                  }
                  onClick={() => setFiltersOpen((value) => !value)}
                  className={cn(
                    "flex min-h-11 items-center gap-1.5 rounded-full border px-4 text-sm font-medium shadow-sm transition duration-300 hover:-translate-y-0.5 focus-visible:ring-2 focus-visible:ring-primary focus-visible:outline-none motion-reduce:transition-none",
                    secondaryFilters > 0
                      ? "border-primary bg-primary text-primary-foreground"
                      : "border-emerald-500/50 bg-emerald-50 text-emerald-800 hover:bg-emerald-100 dark:bg-emerald-950/40 dark:text-emerald-200",
                  )}
                >
                  <SlidersHorizontal className="size-4" aria-hidden="true" />
                  {t("filters")}
                  {secondaryFilters > 0 && (
                    <span className="flex size-5 items-center justify-center rounded-full bg-amber-400 text-xs font-bold text-amber-950">
                      {secondaryFilters}
                    </span>
                  )}
                  <ChevronDown
                    className={cn("size-4 transition duration-300 motion-reduce:transition-none", filtersOpen && "rotate-180")}
                    aria-hidden="true"
                  />
                </button>
                {activeFilters > 0 && (
                  <button
                    type="button"
                    onClick={clearHistoryFilters}
                    className="flex min-h-11 items-center gap-1.5 rounded-full border border-amber-500/50 bg-amber-50 px-4 text-sm font-medium text-amber-800 shadow-sm transition duration-300 hover:-translate-y-0.5 hover:bg-amber-100 focus-visible:ring-2 focus-visible:ring-primary focus-visible:outline-none motion-reduce:transition-none dark:bg-amber-950/40 dark:text-amber-200"
                  >
                    <X className="size-4" aria-hidden="true" />
                    {t("clearFilters")}
                  </button>
                )}
              </div>
              <div
                role="group"
                aria-label={t("historyStyleLabel")}
                className="mb-3 flex gap-2 overflow-x-auto pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
              >
                {(["all", ...STYLES.map((s) => s.id)] as const).map((style) => (
                  <button
                    key={style}
                    type="button"
                    aria-pressed={historyStyle === style}
                    onClick={() => { setHistoryStyle(style); if (style === "auto") setStyleOnly(false); if (style !== "all" && style !== "auto") setNoStyleOnly(false); }}
                    className={cn(
                      "flex min-h-11 shrink-0 items-center gap-1.5 rounded-full border px-4 text-sm font-medium shadow-sm transition duration-300 hover:-translate-y-0.5 focus-visible:ring-2 focus-visible:ring-primary focus-visible:outline-none motion-reduce:transition-none",
                      historyStyle === style
                        ? "border-primary bg-primary text-primary-foreground"
                        : "bg-card/80 hover:border-primary/50 hover:text-primary",
                    )}
                  >
                    {style !== "all" && (
                      <span
                        aria-hidden="true"
                        className={cn(
                          "size-2.5 rounded-full bg-gradient-to-br",
                          STYLES.find((s) => s.id === style)?.tone,
                        )}
                      />
                    )}
                    {style === "all" ? t("allStyles") : t(`styles.${style}`)}
                  </button>
                ))}
              </div>
              {filtersOpen && (
              <div className="marka-rise">
              <div
                role="group"
                aria-label={t("historyAspectLabel")}
                className="mb-3 flex gap-2 overflow-x-auto pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
              >
                {(["all", "square", "portrait", "landscape"] as const).map((aspect) => (
                  <button
                    key={aspect}
                    type="button"
                    aria-pressed={historyAspect === aspect}
                    onClick={() => { setHistoryAspect(aspect); if (aspect === "square") setNonSquareOnly(false); if (aspect === "portrait") setNonPortraitOnly(false); if (aspect === "landscape") setNonLandscapeOnly(false); }}
                    className={cn(
                      "flex min-h-11 shrink-0 items-center gap-2 rounded-full border px-4 text-sm font-medium shadow-sm transition duration-300 hover:-translate-y-0.5 focus-visible:ring-2 focus-visible:ring-primary focus-visible:outline-none motion-reduce:transition-none",
                      historyAspect === aspect
                        ? "border-amber-500 bg-amber-500 text-white"
                        : "border-amber-500/40 bg-card/80 hover:border-amber-500/70 hover:text-amber-700 dark:hover:text-amber-300",
                    )}
                  >
                    {aspect !== "all" && (
                      <span
                        aria-hidden="true"
                        className={cn(
                          "rounded-[3px] border-2",
                          historyAspect === aspect ? "border-white" : "border-amber-600 dark:border-amber-400",
                          aspect === "square" && "size-3.5",
                          aspect === "portrait" && "h-4 w-3",
                          aspect === "landscape" && "h-3 w-4",
                        )}
                      />
                    )}
                    {aspect === "all" ? t("allAspects") : t(`aspects.${aspect}`)}
                  </button>
                ))}
              </div>
              <div className="mb-3 flex flex-wrap gap-2">
                <button
                  type="button"
                  aria-pressed={nonSquareOnly}
                  onClick={() => { setNonSquareOnly((value) => !value); if (!nonSquareOnly && historyAspect === "square") setHistoryAspect("all"); }}
                  className={cn(
                    "flex min-h-11 items-center gap-1.5 rounded-full border px-4 text-sm font-medium shadow-sm transition duration-300 hover:-translate-y-0.5 focus-visible:ring-2 focus-visible:ring-primary focus-visible:outline-none motion-reduce:transition-none",
                    nonSquareOnly
                      ? "border-primary bg-primary text-primary-foreground"
                      : "border-amber-500/50 bg-amber-50 text-amber-800 hover:bg-amber-100 dark:bg-amber-950/40 dark:text-amber-200",
                  )}
                >
                  <RectangleHorizontal className="size-4" aria-hidden="true" />
                  {t("nonSquareOnly")}
                </button>
                <button
                  type="button"
                  aria-pressed={nonPortraitOnly}
                  onClick={() => { setNonPortraitOnly((value) => !value); if (!nonPortraitOnly && historyAspect === "portrait") setHistoryAspect("all"); }}
                  className={cn(
                    "flex min-h-11 items-center gap-1.5 rounded-full border px-4 text-sm font-medium shadow-sm transition duration-300 hover:-translate-y-0.5 focus-visible:ring-2 focus-visible:ring-primary focus-visible:outline-none motion-reduce:transition-none",
                    nonPortraitOnly
                      ? "border-primary bg-primary text-primary-foreground"
                      : "border-emerald-600/50 bg-emerald-50 text-emerald-800 hover:bg-emerald-100 dark:bg-emerald-950/40 dark:text-emerald-200",
                  )}
                >
                  <Square className="size-4" aria-hidden="true" />
                  {t("nonPortraitOnly")}
                </button>
                <button
                  type="button"
                  aria-pressed={nonLandscapeOnly}
                  onClick={() => { setNonLandscapeOnly((value) => !value); if (!nonLandscapeOnly && historyAspect === "landscape") setHistoryAspect("all"); }}
                  className={cn(
                    "flex min-h-11 items-center gap-1.5 rounded-full border px-4 text-sm font-medium shadow-sm transition duration-300 hover:-translate-y-0.5 focus-visible:ring-2 focus-visible:ring-primary focus-visible:outline-none motion-reduce:transition-none",
                    nonLandscapeOnly
                      ? "border-primary bg-primary text-primary-foreground"
                      : "border-amber-500/50 bg-amber-50 text-amber-800 hover:bg-amber-100 dark:bg-amber-950/40 dark:text-amber-200",
                  )}
                >
                  <RectangleVertical className="size-4" aria-hidden="true" />
                  {t("nonLandscapeOnly")}
                </button>
                <button
                  type="button"
                  aria-pressed={richPaletteOnly}
                  onClick={() => { setRichPaletteOnly((value) => !value); if (!richPaletteOnly) { setNoPaletteOnly(false); setSimplePaletteOnly(false); } }}
                  className={cn(
                    "flex min-h-11 items-center gap-1.5 rounded-full border px-4 text-sm font-medium shadow-sm transition duration-300 hover:-translate-y-0.5 focus-visible:ring-2 focus-visible:ring-primary focus-visible:outline-none motion-reduce:transition-none",
                    richPaletteOnly
                      ? "border-primary bg-primary text-primary-foreground"
                      : "border-emerald-600/50 bg-emerald-50 text-emerald-800 hover:bg-emerald-100 dark:bg-emerald-950/40 dark:text-emerald-200",
                  )}
                >
                  <Palette className="size-4" aria-hidden="true" />
                  {t("richPaletteOnly")}
                </button>
                <button
                  type="button"
                  aria-pressed={simplePaletteOnly}
                  onClick={() => { setSimplePaletteOnly((value) => !value); if (!simplePaletteOnly) { setNoPaletteOnly(false); setRichPaletteOnly(false); } }}
                  className={cn(
                    "flex min-h-11 items-center gap-1.5 rounded-full border px-4 text-sm font-medium shadow-sm transition duration-300 hover:-translate-y-0.5 focus-visible:ring-2 focus-visible:ring-primary focus-visible:outline-none motion-reduce:transition-none",
                    simplePaletteOnly
                      ? "border-primary bg-primary text-primary-foreground"
                      : "border-amber-500/50 bg-amber-50 text-amber-800 hover:bg-amber-100 dark:bg-amber-950/40 dark:text-amber-200",
                  )}
                >
                  <Palette className="size-4" aria-hidden="true" />
                  {t("simplePaletteOnly")}
                </button>
                <button
                  type="button"
                  aria-pressed={detailedPromptOnly}
                  onClick={() => { setDetailedPromptOnly((value) => !value); setConcisePromptOnly(false); setWithoutPromptOnly(false); setWithPromptOnly(false); }}
                  className={cn(
                    "flex min-h-11 items-center gap-1.5 rounded-full border px-4 text-sm font-medium shadow-sm transition duration-300 hover:-translate-y-0.5 focus-visible:ring-2 focus-visible:ring-primary focus-visible:outline-none motion-reduce:transition-none",
                    detailedPromptOnly
                      ? "border-primary bg-primary text-primary-foreground"
                      : "border-emerald-600/50 bg-emerald-50 text-emerald-800 hover:bg-emerald-100 dark:bg-emerald-950/40 dark:text-emerald-200",
                  )}
                >
                  <ScrollText className="size-4" aria-hidden="true" />
                  {t("detailedPromptOnly")}
                </button>
                <button
                  type="button"
                  aria-pressed={concisePromptOnly}
                  onClick={() => { setConcisePromptOnly((value) => !value); setDetailedPromptOnly(false); setWithoutPromptOnly(false); setWithPromptOnly(false); }}
                  className={cn(
                    "flex min-h-11 items-center gap-1.5 rounded-full border px-4 text-sm font-medium shadow-sm transition duration-300 hover:-translate-y-0.5 focus-visible:ring-2 focus-visible:ring-primary focus-visible:outline-none motion-reduce:transition-none",
                    concisePromptOnly
                      ? "border-primary bg-primary text-primary-foreground"
                      : "border-amber-500/50 bg-amber-50 text-amber-800 hover:bg-amber-100 dark:bg-amber-950/40 dark:text-amber-200",
                  )}
                >
                  <StickyNote className="size-4" aria-hidden="true" />
                  {t("concisePromptOnly")}
                </button>
                <button
                  type="button"
                  aria-pressed={withoutPromptOnly}
                  onClick={() => { setWithoutPromptOnly((value) => !value); setDetailedPromptOnly(false); setConcisePromptOnly(false); setWithPromptOnly(false); }}
                  className={cn(
                    "flex min-h-11 items-center gap-1.5 rounded-full border px-4 text-sm font-medium shadow-sm transition duration-300 hover:-translate-y-0.5 focus-visible:ring-2 focus-visible:ring-primary focus-visible:outline-none motion-reduce:transition-none",
                    withoutPromptOnly
                      ? "border-primary bg-primary text-primary-foreground"
                      : "border-emerald-600/40 bg-emerald-50 text-emerald-800 hover:bg-emerald-100 dark:bg-emerald-950/40 dark:text-emerald-200",
                  )}
                >
                  <FileX2 className="size-4" aria-hidden="true" />
                  {t("withoutPromptOnly")}
                </button>
                <button
                  type="button"
                  aria-pressed={withPromptOnly}
                  onClick={() => { setWithPromptOnly((value) => !value); setDetailedPromptOnly(false); setConcisePromptOnly(false); setWithoutPromptOnly(false); }}
                  className={cn(
                    "flex min-h-11 items-center gap-1.5 rounded-full border px-4 text-sm font-medium shadow-sm transition duration-300 hover:-translate-y-0.5 focus-visible:ring-2 focus-visible:ring-primary focus-visible:outline-none motion-reduce:transition-none",
                    withPromptOnly
                      ? "border-primary bg-primary text-primary-foreground"
                      : "border-amber-500/40 bg-amber-50 text-amber-800 hover:bg-amber-100 dark:bg-amber-950/40 dark:text-amber-200",
                  )}
                >
                  <FileText className="size-4" aria-hidden="true" />
                  {t("withPromptOnly")}
                </button>
                <button
                  type="button"
                  aria-pressed={withAspectOnly}
                  onClick={() => { setWithAspectOnly((value) => !value); setWithoutAspectOnly(false); }}
                  className={cn(
                    "flex min-h-11 items-center gap-1.5 rounded-full border px-4 text-sm font-medium shadow-sm transition duration-300 hover:-translate-y-0.5 focus-visible:ring-2 focus-visible:ring-primary focus-visible:outline-none motion-reduce:transition-none",
                    withAspectOnly
                      ? "border-primary bg-primary text-primary-foreground"
                      : "border-emerald-600/40 bg-emerald-50 text-emerald-800 hover:bg-emerald-100 dark:bg-emerald-950/40 dark:text-emerald-200",
                  )}
                >
                  <Crop className="size-4" aria-hidden="true" />
                  {t("withAspectOnly")}
                </button>
                <button
                  type="button"
                  aria-pressed={withoutAspectOnly}
                  onClick={() => { setWithoutAspectOnly((value) => !value); setWithAspectOnly(false); }}
                  className={cn(
                    "flex min-h-11 items-center gap-1.5 rounded-full border px-4 text-sm font-medium shadow-sm transition duration-300 hover:-translate-y-0.5 focus-visible:ring-2 focus-visible:ring-primary focus-visible:outline-none motion-reduce:transition-none",
                    withoutAspectOnly
                      ? "border-primary bg-primary text-primary-foreground"
                      : "border-amber-600/40 bg-amber-50 text-amber-800 hover:bg-amber-100 dark:bg-amber-950/40 dark:text-amber-200",
                  )}
                >
                  <Frame className="size-4" aria-hidden="true" />
                  {t("withoutAspectOnly")}
                </button>
                <button
                  type="button"
                  aria-pressed={withDimensionsOnly}
                  onClick={() => { setWithDimensionsOnly((value) => !value); setWithoutDimensionsOnly(false); }}
                  className={cn(
                    "flex min-h-11 items-center gap-1.5 rounded-full border px-4 text-sm font-medium shadow-sm transition duration-300 hover:-translate-y-0.5 focus-visible:ring-2 focus-visible:ring-primary focus-visible:outline-none motion-reduce:transition-none",
                    withDimensionsOnly
                      ? "border-primary bg-primary text-primary-foreground"
                      : "border-emerald-600/40 bg-emerald-50 text-emerald-800 hover:bg-emerald-100 dark:bg-emerald-950/40 dark:text-emerald-200",
                  )}
                >
                  <Ruler className="size-4" aria-hidden="true" />
                  {t("withDimensionsOnly")}
                </button>
                <button
                  type="button"
                  aria-pressed={withoutDimensionsOnly}
                  onClick={() => { setWithoutDimensionsOnly((value) => !value); setWithDimensionsOnly(false); }}
                  className={cn(
                    "flex min-h-11 items-center gap-1.5 rounded-full border px-4 text-sm font-medium shadow-sm transition duration-300 hover:-translate-y-0.5 focus-visible:ring-2 focus-visible:ring-primary focus-visible:outline-none motion-reduce:transition-none",
                    withoutDimensionsOnly
                      ? "border-amber-600 bg-amber-500 text-white"
                      : "border-amber-600/40 bg-amber-50 text-amber-800 hover:bg-amber-100 dark:bg-amber-950/40 dark:text-amber-200",
                  )}
                >
                  <Ruler className="size-4" aria-hidden="true" />
                  {t("withoutDimensionsOnly")}
                </button>
                <button
                  type="button"
                  aria-pressed={withDurationOnly}
                  onClick={() => { setWithDurationOnly((value) => !value); setWithoutDurationOnly(false); }}
                  className={cn(
                    "flex min-h-11 items-center gap-1.5 rounded-full border px-4 text-sm font-medium shadow-sm transition duration-300 hover:-translate-y-0.5 focus-visible:ring-2 focus-visible:ring-primary focus-visible:outline-none motion-reduce:transition-none",
                    withDurationOnly
                      ? "border-emerald-600 bg-emerald-600 text-white"
                      : "border-emerald-600/40 bg-emerald-50 text-emerald-800 hover:bg-emerald-100 dark:bg-emerald-950/40 dark:text-emerald-200",
                  )}
                >
                  <Timer className="size-4" aria-hidden="true" />
                  {t("withDurationOnly")}
                </button>
                <button
                  type="button"
                  aria-pressed={withoutDurationOnly}
                  onClick={() => { setWithoutDurationOnly((value) => !value); setWithDurationOnly(false); }}
                  className={cn(
                    "flex min-h-11 items-center gap-1.5 rounded-full border px-4 text-sm font-medium shadow-sm transition duration-300 hover:-translate-y-0.5 focus-visible:ring-2 focus-visible:ring-primary focus-visible:outline-none motion-reduce:transition-none",
                    withoutDurationOnly
                      ? "border-amber-600 bg-amber-600 text-white"
                      : "border-amber-600/40 bg-amber-50 text-amber-800 hover:bg-amber-100 dark:bg-amber-950/40 dark:text-amber-200",
                  )}
                >
                  <Timer className="size-4" aria-hidden="true" />
                  {t("withoutDurationOnly")}
                </button>
                <button
                  type="button"
                  aria-pressed={withProviderOnly}
                  onClick={() => { setWithProviderOnly((value) => !value); setWithoutProviderOnly(false); }}
                  className={cn(
                    "flex min-h-11 items-center gap-1.5 rounded-full border px-4 text-sm font-medium shadow-sm transition duration-300 hover:-translate-y-0.5 focus-visible:ring-2 focus-visible:ring-primary focus-visible:outline-none motion-reduce:transition-none",
                    withProviderOnly
                      ? "border-emerald-700 bg-emerald-700 text-white"
                      : "border-emerald-700/40 bg-emerald-50 text-emerald-800 hover:bg-emerald-100 dark:bg-emerald-950/40 dark:text-emerald-200",
                  )}
                >
                  <CircleCheck className="size-4" aria-hidden="true" />
                  {t("withProviderOnly")}
                </button>
                <button
                  type="button"
                  aria-pressed={withoutProviderOnly}
                  onClick={() => { setWithoutProviderOnly((value) => !value); setWithProviderOnly(false); }}
                  className={cn(
                    "flex min-h-11 items-center gap-1.5 rounded-full border px-4 text-sm font-medium shadow-sm transition duration-300 hover:-translate-y-0.5 focus-visible:ring-2 focus-visible:ring-primary focus-visible:outline-none motion-reduce:transition-none",
                    withoutProviderOnly
                      ? "border-amber-600 bg-amber-600 text-white"
                      : "border-amber-600/40 bg-amber-50 text-amber-800 hover:bg-amber-100 dark:bg-amber-950/40 dark:text-amber-200",
                  )}
                >
                  <CircleHelp className="size-4" aria-hidden="true" />
                  {t("withoutProviderOnly")}
                </button>
                <button
                  type="button"
                  aria-pressed={withSizeOnly}
                  onClick={() => { setWithSizeOnly((value) => !value); setWithoutSizeOnly(false); }}
                  className={cn(
                    "flex min-h-11 items-center gap-1.5 rounded-full border px-4 text-sm font-medium shadow-sm transition duration-300 hover:-translate-y-0.5 focus-visible:ring-2 focus-visible:ring-primary focus-visible:outline-none motion-reduce:transition-none",
                    withSizeOnly
                      ? "border-emerald-700 bg-emerald-700 text-white"
                      : "border-emerald-700/30 bg-emerald-50 text-emerald-800 hover:bg-emerald-100 dark:bg-emerald-950/40 dark:text-emerald-200",
                  )}
                >
                  <HardDrive className="size-4" aria-hidden="true" />
                  {t("withSizeOnly")}
                </button>
                <button
                  type="button"
                  aria-pressed={withoutSizeOnly}
                  onClick={() => { setWithoutSizeOnly((value) => !value); setWithSizeOnly(false); }}
                  className={cn(
                    "flex min-h-11 items-center gap-1.5 rounded-full border px-4 text-sm font-medium shadow-sm transition duration-300 hover:-translate-y-0.5 focus-visible:ring-2 focus-visible:ring-primary focus-visible:outline-none motion-reduce:transition-none",
                    withoutSizeOnly
                      ? "border-amber-600 bg-amber-600 text-white"
                      : "border-amber-600/40 bg-amber-50 text-amber-800 hover:bg-amber-100 dark:bg-amber-950/40 dark:text-amber-200",
                  )}
                >
                  <HardDrive className="size-4" aria-hidden="true" />
                  {t("withoutSizeOnly")}
                </button>
                <button
                  type="button"
                  aria-pressed={withFinishedAtOnly}
                  onClick={() => { setWithFinishedAtOnly((value) => !value); setWithoutFinishedAtOnly(false); }}
                  className={cn(
                    "flex min-h-11 items-center gap-1.5 rounded-full border px-4 text-sm font-medium shadow-sm transition duration-300 hover:-translate-y-0.5 focus-visible:ring-2 focus-visible:ring-primary focus-visible:outline-none motion-reduce:transition-none",
                    withFinishedAtOnly
                      ? "border-emerald-600 bg-emerald-600 text-white"
                      : "border-emerald-600/40 bg-emerald-50 text-emerald-800 hover:bg-emerald-100 dark:bg-emerald-950/40 dark:text-emerald-200",
                  )}
                >
                  <CalendarCheck className="size-4" aria-hidden="true" />
                  {t("withFinishedAtOnly")}
                </button>
                <button
                  type="button"
                  aria-pressed={withoutFinishedAtOnly}
                  onClick={() => { setWithoutFinishedAtOnly((value) => !value); setWithFinishedAtOnly(false); }}
                  className={cn(
                    "flex min-h-11 items-center gap-1.5 rounded-full border px-4 text-sm font-medium shadow-sm transition duration-300 hover:-translate-y-0.5 focus-visible:ring-2 focus-visible:ring-primary focus-visible:outline-none motion-reduce:transition-none",
                    withoutFinishedAtOnly
                      ? "border-amber-600 bg-amber-600 text-white"
                      : "border-amber-600/40 bg-amber-50 text-amber-800 hover:bg-amber-100 dark:bg-amber-950/40 dark:text-amber-200",
                  )}
                >
                  <CalendarX className="size-4" aria-hidden="true" />
                  {t("withoutFinishedAtOnly")}
                </button>
                <button
                  type="button"
                  aria-pressed={withStartedAtOnly}
                  onClick={() => { setWithStartedAtOnly((value) => !value); setWithoutStartedAtOnly(false); }}
                  className={cn(
                    "flex min-h-11 items-center gap-1.5 rounded-full border px-4 text-sm font-medium shadow-sm transition duration-300 hover:-translate-y-0.5 focus-visible:ring-2 focus-visible:ring-primary focus-visible:outline-none motion-reduce:transition-none",
                    withStartedAtOnly
                      ? "border-emerald-600 bg-emerald-600 text-white"
                      : "border-emerald-600/40 bg-emerald-50 text-emerald-800 hover:bg-emerald-100 dark:bg-emerald-950/40 dark:text-emerald-200",
                  )}
                >
                  <CalendarClock className="size-4" aria-hidden="true" />
                  {t("withStartedAtOnly")}
                </button>
                <button
                  type="button"
                  aria-pressed={withoutStartedAtOnly}
                  onClick={() => { setWithoutStartedAtOnly((value) => !value); setWithStartedAtOnly(false); }}
                  className={cn(
                    "flex min-h-11 items-center gap-1.5 rounded-full border px-4 text-sm font-medium shadow-sm transition duration-300 hover:-translate-y-0.5 focus-visible:ring-2 focus-visible:ring-primary focus-visible:outline-none motion-reduce:transition-none",
                    withoutStartedAtOnly
                      ? "border-amber-600 bg-amber-600 text-white"
                      : "border-amber-600/40 bg-amber-50 text-amber-800 hover:bg-amber-100 dark:bg-amber-950/40 dark:text-amber-200",
                  )}
                >
                  <CalendarX className="size-4" aria-hidden="true" />
                  {t("withoutStartedAtOnly")}
                </button>
                <button
                  type="button"
                  aria-pressed={withCreatedAtOnly}
                  onClick={() => { setWithCreatedAtOnly((value) => !value); setWithoutCreatedAtOnly(false); }}
                  className={cn(
                    "flex min-h-11 items-center gap-1.5 rounded-full border px-4 text-sm font-medium shadow-sm transition duration-300 hover:-translate-y-0.5 focus-visible:ring-2 focus-visible:ring-primary focus-visible:outline-none motion-reduce:transition-none",
                    withCreatedAtOnly
                      ? "border-emerald-700 bg-emerald-700 text-white"
                      : "border-emerald-700/40 bg-emerald-50 text-emerald-800 hover:bg-emerald-100 dark:bg-emerald-950/40 dark:text-emerald-200",
                  )}
                >
                  <CalendarClock className="size-4" aria-hidden="true" />
                  {t("withCreatedAtOnly")}
                </button>
                <button
                  type="button"
                  aria-pressed={withoutCreatedAtOnly}
                  onClick={() => { setWithoutCreatedAtOnly((value) => !value); setWithCreatedAtOnly(false); }}
                  className={cn(
                    "flex min-h-11 items-center gap-1.5 rounded-full border px-4 text-sm font-medium shadow-sm transition duration-300 hover:-translate-y-0.5 focus-visible:ring-2 focus-visible:ring-primary focus-visible:outline-none motion-reduce:transition-none",
                    withoutCreatedAtOnly
                      ? "border-amber-600 bg-amber-600 text-white"
                      : "border-amber-600/40 bg-amber-50 text-amber-800 hover:bg-amber-100 dark:bg-amber-950/40 dark:text-amber-200",
                  )}
                >
                  <CalendarX className="size-4" aria-hidden="true" />
                  {t("withoutCreatedAtOnly")}
                </button>
                <button
                  type="button"
                  aria-pressed={withCostOnly}
                  onClick={() => setWithCostOnly((value) => !value)}
                  className={cn(
                    "flex min-h-11 items-center gap-1.5 rounded-full border px-4 text-sm font-medium shadow-sm transition duration-300 hover:-translate-y-0.5 focus-visible:ring-2 focus-visible:ring-primary focus-visible:outline-none motion-reduce:transition-none",
                    withCostOnly
                      ? "border-emerald-700 bg-emerald-700 text-white"
                      : "border-emerald-700/40 bg-emerald-50 text-emerald-800 hover:bg-emerald-100 dark:bg-emerald-950/40 dark:text-emerald-200",
                  )}
                >
                  <Coins className="size-4" aria-hidden="true" />
                  {t("withCostOnly")}
                </button>
              </div>
              <div
                role="group"
                aria-label={t("historyProviderLabel")}
                className="mb-3 flex gap-2 overflow-x-auto pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
              >
                {(
                  [
                    ["all", "allProviders"],
                    ["cloudflare-flux", "providerReal"],
                    ["mock", "providerDemo"],
                  ] as const
                ).map(([provider, label]) => (
                  <button
                    key={provider}
                    type="button"
                    aria-pressed={historyProvider === provider}
                    onClick={() => setHistoryProvider(provider)}
                    className={cn(
                      "flex min-h-11 shrink-0 items-center gap-1.5 rounded-full border px-4 text-sm font-medium shadow-sm transition duration-300 hover:-translate-y-0.5 focus-visible:ring-2 focus-visible:ring-primary focus-visible:outline-none motion-reduce:transition-none",
                      historyProvider === provider
                        ? provider === "mock"
                          ? "border-amber-500 bg-amber-500 text-white"
                          : "border-primary bg-primary text-primary-foreground"
                        : "bg-card/80 hover:border-primary/50 hover:text-primary",
                    )}
                  >
                    {provider === "cloudflare-flux" && <Sparkles className="size-4" aria-hidden="true" />}
                    {provider === "mock" && <Shapes className="size-4" aria-hidden="true" />}
                    {t(label)}
                  </button>
                ))}
              </div>
              <div
                role="group"
                aria-label={t("historyPeriodLabel")}
                className="mb-3 flex gap-2 overflow-x-auto pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
              >
                {(
                  [
                    ["all", "allPeriods"],
                    ["today", "periodToday"],
                    ["week", "periodWeek"],
                    ["month", "periodMonth"],
                  ] as const
                ).map(([period, label]) => (
                  <button
                    key={period}
                    type="button"
                    aria-pressed={historyPeriod === period}
                    onClick={() => setHistoryPeriod(period)}
                    className={cn(
                      "flex min-h-11 shrink-0 items-center gap-1.5 rounded-full border px-4 text-sm font-medium shadow-sm transition duration-300 hover:-translate-y-0.5 focus-visible:ring-2 focus-visible:ring-primary focus-visible:outline-none motion-reduce:transition-none",
                      historyPeriod === period
                        ? "border-amber-500 bg-amber-500 text-white"
                        : "border-amber-500/40 bg-card/80 hover:border-amber-500/70 hover:text-amber-700 dark:hover:text-amber-300",
                    )}
                  >
                    {period !== "all" && <CalendarDays className="size-4" aria-hidden="true" />}
                    {t(label)}
                  </button>
                ))}
              </div>
              <div
                role="group"
                aria-label={t("historyCostLabel")}
                className="mb-3 flex gap-2 overflow-x-auto pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
              >
                {(
                  [
                    ["all", "allCosts"],
                    ["free", "costFree"],
                    ["paid", "costPaid"],
                  ] as const
                ).map(([cost, label]) => (
                  <button
                    key={cost}
                    type="button"
                    aria-pressed={historyCost === cost}
                    onClick={() => setHistoryCost(cost)}
                    className={cn(
                      "flex min-h-11 shrink-0 items-center gap-1.5 rounded-full border px-4 text-sm font-medium shadow-sm transition duration-300 hover:-translate-y-0.5 focus-visible:ring-2 focus-visible:ring-primary focus-visible:outline-none motion-reduce:transition-none",
                      historyCost === cost
                        ? cost === "paid"
                          ? "border-amber-500 bg-amber-500 text-white"
                          : "border-primary bg-primary text-primary-foreground"
                        : "bg-card/80 hover:border-primary/50 hover:text-primary",
                    )}
                  >
                    {cost !== "all" && <Coins className="size-4" aria-hidden="true" />}
                    {t(label)}
                  </button>
                ))}
              </div>
              </div>
              )}
              <div className="relative mb-3 max-w-md">
                <Search
                  className="pointer-events-none absolute top-1/2 left-4 size-4 -translate-y-1/2 text-primary"
                  aria-hidden="true"
                />
                <input
                  type="search"
                  value={historySearch}
                  onChange={(event) => setHistorySearch(event.target.value)}
                  placeholder={t("historySearch")}
                  aria-label={t("historySearchLabel")}
                  maxLength={80}
                  className="min-h-11 w-full rounded-full border border-emerald-500/40 bg-card/80 pr-12 pl-11 text-sm shadow-sm transition duration-300 outline-none placeholder:text-muted-foreground focus:border-primary focus:ring-2 focus:ring-primary/40 motion-reduce:transition-none [&::-webkit-search-cancel-button]:hidden"
                />
                {historySearch && (
                  <button
                    type="button"
                    aria-label={t("historySearchClear")}
                    title={t("historySearchClear")}
                    onClick={() => setHistorySearch("")}
                    className="absolute top-1/2 right-1 flex size-11 -translate-y-1/2 items-center justify-center rounded-full text-muted-foreground transition duration-300 hover:bg-amber-50 hover:text-amber-700 focus-visible:ring-2 focus-visible:ring-primary focus-visible:outline-none motion-reduce:transition-none dark:hover:bg-amber-950/40"
                  >
                    <X className="size-4" aria-hidden="true" />
                  </button>
                )}
              </div>
              {historyQuery !== "" && !historyPalette && history.every((lot) => lot.images.length === 0) && (
                <div className="marka-rise mb-3 rounded-2xl border border-amber-500/40 bg-gradient-to-br from-amber-50 to-emerald-50 p-5 text-center dark:from-amber-950/40 dark:to-emerald-950/40">
                  <Search className="mx-auto size-7 text-amber-600" aria-hidden="true" />
                  <p className="mx-auto mt-2 max-w-md text-sm text-muted-foreground">{t("noSearchImages")}</p>
                  <Button
                    type="button"
                    variant="outline"
                    className="mt-3 min-h-11 rounded-full"
                    onClick={() => setHistorySearch("")}
                  >
                    {t("showAll")}
                  </Button>
                </div>
              )}
              {historyQuery === "" && !historyPalette && !paletteOnly && !titledOnly && historyStyle !== "all" && historyAspect === "all" && historyProvider === "all" && historyPeriod === "all" && historyCost === "all" && history.every((lot) => lot.images.length === 0) && (
                <div className="marka-rise mb-3 rounded-2xl border border-emerald-500/40 bg-gradient-to-br from-emerald-50 to-amber-50 p-5 text-center dark:from-emerald-950/40 dark:to-amber-950/40">
                  <ImageIcon className="mx-auto size-7 text-primary" aria-hidden="true" />
                  <p className="mx-auto mt-2 max-w-md text-sm text-muted-foreground">{t("noStyleImages")}</p>
                  <Button
                    type="button"
                    variant="outline"
                    className="mt-3 min-h-11 rounded-full"
                    onClick={() => setHistoryStyle("all")}
                  >
                    {t("showAll")}
                  </Button>
                </div>
              )}
              {historyQuery === "" && !historyPalette && !paletteOnly && !titledOnly && historyAspect !== "all" && historyProvider === "all" && historyPeriod === "all" && historyCost === "all" && history.every((lot) => lot.images.length === 0) && (
                <div className="marka-rise mb-3 rounded-2xl border border-amber-500/40 bg-gradient-to-br from-amber-50 to-emerald-50 p-5 text-center dark:from-amber-950/40 dark:to-emerald-950/40">
                  <ImageIcon className="mx-auto size-7 text-amber-600" aria-hidden="true" />
                  <p className="mx-auto mt-2 max-w-md text-sm text-muted-foreground">{t("noAspectImages")}</p>
                  <Button
                    type="button"
                    variant="outline"
                    className="mt-3 min-h-11 rounded-full"
                    onClick={() => setHistoryAspect("all")}
                  >
                    {t("showAll")}
                  </Button>
                </div>
              )}
              {historyQuery === "" && !historyPalette && !paletteOnly && !titledOnly && historyProvider !== "all" && historyPeriod === "all" && historyCost === "all" && history.every((lot) => lot.images.length === 0) && (
                <div className="marka-rise mb-3 rounded-2xl border border-emerald-500/40 bg-gradient-to-br from-emerald-50 to-amber-50 p-5 text-center dark:from-emerald-950/40 dark:to-amber-950/40">
                  <Sparkles className="mx-auto size-7 text-primary" aria-hidden="true" />
                  <p className="mx-auto mt-2 max-w-md text-sm text-muted-foreground">{t("noProviderImages")}</p>
                  <Button
                    type="button"
                    variant="outline"
                    className="mt-3 min-h-11 rounded-full"
                    onClick={() => setHistoryProvider("all")}
                  >
                    {t("showAll")}
                  </Button>
                </div>
              )}
              {historyQuery === "" && !historyPalette && !paletteOnly && !titledOnly && historyPeriod !== "all" && historyCost === "all" && history.every((lot) => lot.images.length === 0) && (
                <div className="marka-rise mb-3 rounded-2xl border border-amber-500/40 bg-gradient-to-br from-amber-50 to-emerald-50 p-5 text-center dark:from-amber-950/40 dark:to-emerald-950/40">
                  <CalendarDays className="mx-auto size-7 text-amber-600" aria-hidden="true" />
                  <p className="mx-auto mt-2 max-w-md text-sm text-muted-foreground">{t("noPeriodImages")}</p>
                  <Button
                    type="button"
                    variant="outline"
                    className="mt-3 min-h-11 rounded-full"
                    onClick={() => setHistoryPeriod("all")}
                  >
                    {t("showAll")}
                  </Button>
                </div>
              )}
              {historyQuery === "" && !historyPalette && !paletteOnly && !titledOnly && historyCost !== "all" && history.every((lot) => lot.images.length === 0) && (
                <div className="marka-rise mb-3 rounded-2xl border border-emerald-500/40 bg-gradient-to-br from-emerald-50 to-amber-50 p-5 text-center dark:from-emerald-950/40 dark:to-amber-950/40">
                  <Coins className="mx-auto size-7 text-primary" aria-hidden="true" />
                  <p className="mx-auto mt-2 max-w-md text-sm text-muted-foreground">{t("noCostImages")}</p>
                  <Button
                    type="button"
                    variant="outline"
                    className="mt-3 min-h-11 rounded-full"
                    onClick={() => setHistoryCost("all")}
                  >
                    {t("showAll")}
                  </Button>
                </div>
              )}
              {historyQuery === "" && !historyPalette && paletteOnly && !titledOnly && historyPeriod === "all" && historyCost === "all" && history.every((lot) => lot.images.length === 0) && (
                <div className="marka-rise mb-3 rounded-2xl border border-emerald-500/40 bg-gradient-to-br from-emerald-50 to-amber-50 p-5 text-center dark:from-emerald-950/40 dark:to-amber-950/40">
                  <Palette className="mx-auto size-7 text-primary" aria-hidden="true" />
                  <p className="mx-auto mt-2 max-w-md text-sm text-muted-foreground">{t("noPaletteImages")}</p>
                  <Button
                    type="button"
                    variant="outline"
                    className="mt-3 min-h-11 rounded-full"
                    onClick={() => setPaletteOnly(false)}
                  >
                    {t("showAll")}
                  </Button>
                </div>
              )}
              {historyQuery === "" && !historyPalette && titledOnly && history.every((lot) => lot.images.length === 0) && (
                <div className="marka-rise mb-3 rounded-2xl border border-amber-500/40 bg-gradient-to-br from-amber-50 to-emerald-50 p-5 text-center dark:from-amber-950/40 dark:to-emerald-950/40">
                  <Pencil className="mx-auto size-7 text-amber-600" aria-hidden="true" />
                  <p className="mx-auto mt-2 max-w-md text-sm text-muted-foreground">{t("noTitledImages")}</p>
                  <Button
                    type="button"
                    variant="outline"
                    className="mt-3 min-h-11 rounded-full"
                    onClick={() => setTitledOnly(false)}
                  >
                    {t("showAll")}
                  </Button>
                </div>
              )}
              {noTitleOnly && history.every((lot) => lot.images.length === 0) && (
                <div className="marka-rise mb-3 rounded-2xl border border-emerald-500/40 bg-gradient-to-br from-emerald-50 to-amber-50 p-5 text-center dark:from-emerald-950/40 dark:to-amber-950/40">
                  <PencilOff className="mx-auto size-7 text-primary" aria-hidden="true" />
                  <p className="mx-auto mt-2 max-w-md text-sm text-muted-foreground">{t("noNoTitleImages")}</p>
                  <Button type="button" variant="outline" className="mt-3 min-h-11 rounded-full" onClick={() => setNoTitleOnly(false)}>
                    {t("showAll")}
                  </Button>
                </div>
              )}
              {allTitledOnly && history.every((lot) => lot.images.length === 0) && (
                <div className="marka-rise mb-3 rounded-2xl border border-amber-500/40 bg-gradient-to-br from-amber-50 to-emerald-50 p-5 text-center dark:from-amber-950/40 dark:to-emerald-950/40">
                  <Pencil className="mx-auto size-7 text-amber-600" aria-hidden="true" />
                  <p className="mx-auto mt-2 max-w-md text-sm text-muted-foreground">{t("noAllTitledImages")}</p>
                  <Button type="button" variant="outline" className="mt-3 min-h-11 rounded-full" onClick={() => setAllTitledOnly(false)}>
                    {t("showAll")}
                  </Button>
                </div>
              )}
              {partiallyTitledOnly && history.every((lot) => lot.images.length === 0) && (
                <div className="marka-rise mb-3 rounded-2xl border border-emerald-500/40 bg-gradient-to-br from-emerald-50 to-amber-50 p-5 text-center dark:from-emerald-950/40 dark:to-amber-950/40">
                  <Pencil className="mx-auto size-7 text-primary" aria-hidden="true" />
                  <p className="mx-auto mt-2 max-w-md text-sm text-muted-foreground">{t("noPartiallyTitledImages")}</p>
                  <Button type="button" variant="outline" className="mt-3 min-h-11 rounded-full" onClick={() => setPartiallyTitledOnly(false)}>
                    {t("showAll")}
                  </Button>
                </div>
              )}
              {withPromptOnly && history.every((lot) => lot.images.length === 0) && (
                <div className="marka-rise mb-3 rounded-2xl border border-amber-500/40 bg-gradient-to-br from-amber-50 to-emerald-50 p-5 text-center dark:from-amber-950/40 dark:to-emerald-950/40">
                  <FileText className="mx-auto size-7 text-amber-600" aria-hidden="true" />
                  <p className="mx-auto mt-2 max-w-md text-sm text-muted-foreground">{t("noWithPromptImages")}</p>
                  <Button type="button" variant="outline" className="mt-3 min-h-11 rounded-full" onClick={() => setWithPromptOnly(false)}>
                    {t("showAll")}
                  </Button>
                </div>
              )}
              {withoutDurationOnly && history.every((lot) => lot.images.length === 0) && (
                <div className="marka-rise mb-3 rounded-2xl border border-amber-600/40 bg-gradient-to-br from-amber-50 to-emerald-50 p-5 text-center dark:from-amber-950/40 dark:to-emerald-950/40">
                  <Timer className="mx-auto size-7 text-amber-600" aria-hidden="true" />
                  <p className="mx-auto mt-2 max-w-md text-sm text-muted-foreground">{t("noWithoutDurationImages")}</p>
                  <Button type="button" variant="outline" className="mt-3 min-h-11 rounded-full" onClick={() => setWithoutDurationOnly(false)}>
                    {t("showAll")}
                  </Button>
                </div>
              )}
              {withCreatedAtOnly && history.every((lot) => lot.images.length === 0) && (
                <div className="marka-rise mb-3 rounded-2xl border border-emerald-600/40 bg-gradient-to-br from-emerald-50 to-amber-50 p-5 text-center dark:from-emerald-950/40 dark:to-amber-950/40">
                  <CalendarClock className="mx-auto size-7 text-emerald-600" aria-hidden="true" />
                  <p className="mx-auto mt-2 max-w-md text-sm text-muted-foreground">{t("noWithCreatedAtImages")}</p>
                  <Button type="button" variant="outline" className="mt-3 min-h-11 rounded-full" onClick={() => setWithCreatedAtOnly(false)}>
                    {t("showAll")}
                  </Button>
                </div>
              )}
              {withoutCreatedAtOnly && history.every((lot) => lot.images.length === 0) && (
                <div className="marka-rise mb-3 rounded-2xl border border-amber-600/40 bg-gradient-to-br from-amber-50 to-emerald-50 p-5 text-center dark:from-amber-950/40 dark:to-emerald-950/40">
                  <CalendarX className="mx-auto size-7 text-amber-600" aria-hidden="true" />
                  <p className="mx-auto mt-2 max-w-md text-sm text-muted-foreground">{t("noWithoutCreatedAtImages")}</p>
                  <Button type="button" variant="outline" className="mt-3 min-h-11 rounded-full" onClick={() => setWithoutCreatedAtOnly(false)}>
                    {t("showAll")}
                  </Button>
                </div>
              )}
              {withCostOnly && history.every((lot) => lot.images.length === 0) && (
                <div className="marka-rise mb-3 rounded-2xl border border-emerald-700/40 bg-gradient-to-br from-emerald-50 to-amber-50 p-5 text-center dark:from-emerald-950/40 dark:to-amber-950/40">
                  <Coins className="mx-auto size-7 text-emerald-700 dark:text-emerald-300" aria-hidden="true" />
                  <p className="mx-auto mt-2 max-w-md text-sm text-muted-foreground">{t("noWithCostImages")}</p>
                  <Button type="button" variant="outline" className="mt-3 min-h-11 rounded-full" onClick={() => setWithCostOnly(false)}>
                    {t("showAll")}
                  </Button>
                </div>
              )}
              {withoutStartedAtOnly && history.every((lot) => lot.images.length === 0) && (
                <div className="marka-rise mb-3 rounded-2xl border border-amber-600/40 bg-gradient-to-br from-amber-50 to-emerald-50 p-5 text-center dark:from-amber-950/40 dark:to-emerald-950/40">
                  <CalendarX className="mx-auto size-7 text-amber-600" aria-hidden="true" />
                  <p className="mx-auto mt-2 max-w-md text-sm text-muted-foreground">{t("noWithoutStartedAtImages")}</p>
                  <Button type="button" variant="outline" className="mt-3 min-h-11 rounded-full" onClick={() => setWithoutStartedAtOnly(false)}>
                    {t("showAll")}
                  </Button>
                </div>
              )}
              {withStartedAtOnly && history.every((lot) => lot.images.length === 0) && (
                <div className="marka-rise mb-3 rounded-2xl border border-emerald-600/40 bg-gradient-to-br from-emerald-50 to-amber-50 p-5 text-center dark:from-emerald-950/40 dark:to-amber-950/40">
                  <CalendarClock className="mx-auto size-7 text-emerald-600" aria-hidden="true" />
                  <p className="mx-auto mt-2 max-w-md text-sm text-muted-foreground">{t("noWithStartedAtImages")}</p>
                  <Button type="button" variant="outline" className="mt-3 min-h-11 rounded-full" onClick={() => setWithStartedAtOnly(false)}>
                    {t("showAll")}
                  </Button>
                </div>
              )}
              {withoutFinishedAtOnly && history.every((lot) => lot.images.length === 0) && (
                <div className="marka-rise mb-3 rounded-2xl border border-amber-600/40 bg-gradient-to-br from-amber-50 to-emerald-50 p-5 text-center dark:from-amber-950/40 dark:to-emerald-950/40">
                  <CalendarX className="mx-auto size-7 text-amber-600" aria-hidden="true" />
                  <p className="mx-auto mt-2 max-w-md text-sm text-muted-foreground">{t("noWithoutFinishedAtImages")}</p>
                  <Button type="button" variant="outline" className="mt-3 min-h-11 rounded-full" onClick={() => setWithoutFinishedAtOnly(false)}>
                    {t("showAll")}
                  </Button>
                </div>
              )}
              {withFinishedAtOnly && history.every((lot) => lot.images.length === 0) && (
                <div className="marka-rise mb-3 rounded-2xl border border-emerald-600/40 bg-gradient-to-br from-emerald-50 to-amber-50 p-5 text-center dark:from-emerald-950/40 dark:to-amber-950/40">
                  <CalendarCheck className="mx-auto size-7 text-emerald-600" aria-hidden="true" />
                  <p className="mx-auto mt-2 max-w-md text-sm text-muted-foreground">{t("noWithFinishedAtImages")}</p>
                  <Button type="button" variant="outline" className="mt-3 min-h-11 rounded-full" onClick={() => setWithFinishedAtOnly(false)}>
                    {t("showAll")}
                  </Button>
                </div>
              )}
              {withoutSizeOnly && history.every((lot) => lot.images.length === 0) && (
                <div className="marka-rise mb-3 rounded-2xl border border-amber-600/40 bg-gradient-to-br from-amber-50 to-emerald-50 p-5 text-center dark:from-amber-950/40 dark:to-emerald-950/40">
                  <HardDrive className="mx-auto size-7 text-amber-600" aria-hidden="true" />
                  <p className="mx-auto mt-2 max-w-md text-sm text-muted-foreground">{t("noWithoutSizeImages")}</p>
                  <Button type="button" variant="outline" className="mt-3 min-h-11 rounded-full" onClick={() => setWithoutSizeOnly(false)}>
                    {t("showAll")}
                  </Button>
                </div>
              )}
              {withSizeOnly && history.every((lot) => lot.images.length === 0) && (
                <div className="marka-rise mb-3 rounded-2xl border border-emerald-600/40 bg-gradient-to-br from-emerald-50 to-amber-50 p-5 text-center dark:from-emerald-950/40 dark:to-amber-950/40">
                  <HardDrive className="mx-auto size-7 text-emerald-600" aria-hidden="true" />
                  <p className="mx-auto mt-2 max-w-md text-sm text-muted-foreground">{t("noWithSizeImages")}</p>
                  <Button type="button" variant="outline" className="mt-3 min-h-11 rounded-full" onClick={() => setWithSizeOnly(false)}>
                    {t("showAll")}
                  </Button>
                </div>
              )}
              {withoutProviderOnly && history.every((lot) => lot.images.length === 0) && (
                <div className="marka-rise mb-3 rounded-2xl border border-amber-600/40 bg-gradient-to-br from-amber-50 to-emerald-50 p-5 text-center dark:from-amber-950/40 dark:to-emerald-950/40">
                  <CircleHelp className="mx-auto size-7 text-amber-600" aria-hidden="true" />
                  <p className="mx-auto mt-2 max-w-md text-sm text-muted-foreground">{t("noWithoutProviderImages")}</p>
                  <Button type="button" variant="outline" className="mt-3 min-h-11 rounded-full" onClick={() => setWithoutProviderOnly(false)}>
                    {t("showAll")}
                  </Button>
                </div>
              )}
              {withProviderOnly && history.every((lot) => lot.images.length === 0) && (
                <div className="marka-rise mb-3 rounded-2xl border border-emerald-600/40 bg-gradient-to-br from-emerald-50 to-amber-50 p-5 text-center dark:from-emerald-950/40 dark:to-amber-950/40">
                  <CircleCheck className="mx-auto size-7 text-emerald-600" aria-hidden="true" />
                  <p className="mx-auto mt-2 max-w-md text-sm text-muted-foreground">{t("noWithProviderImages")}</p>
                  <Button type="button" variant="outline" className="mt-3 min-h-11 rounded-full" onClick={() => setWithProviderOnly(false)}>
                    {t("showAll")}
                  </Button>
                </div>
              )}
              {withDurationOnly && history.every((lot) => lot.images.length === 0) && (
                <div className="marka-rise mb-3 rounded-2xl border border-emerald-600/40 bg-gradient-to-br from-emerald-50 to-amber-50 p-5 text-center dark:from-emerald-950/40 dark:to-amber-950/40">
                  <Timer className="mx-auto size-7 text-emerald-600" aria-hidden="true" />
                  <p className="mx-auto mt-2 max-w-md text-sm text-muted-foreground">{t("noWithDurationImages")}</p>
                  <Button type="button" variant="outline" className="mt-3 min-h-11 rounded-full" onClick={() => setWithDurationOnly(false)}>
                    {t("showAll")}
                  </Button>
                </div>
              )}
              {withoutDimensionsOnly && history.every((lot) => lot.images.length === 0) && (
                <div className="marka-rise mb-3 rounded-2xl border border-amber-600/40 bg-gradient-to-br from-amber-50 to-emerald-50 p-5 text-center dark:from-amber-950/40 dark:to-emerald-950/40">
                  <Ruler className="mx-auto size-7 text-amber-600" aria-hidden="true" />
                  <p className="mx-auto mt-2 max-w-md text-sm text-muted-foreground">{t("noWithoutDimensionsImages")}</p>
                  <Button type="button" variant="outline" className="mt-3 min-h-11 rounded-full" onClick={() => setWithoutDimensionsOnly(false)}>
                    {t("showAll")}
                  </Button>
                </div>
              )}
              {withDimensionsOnly && history.every((lot) => lot.images.length === 0) && (
                <div className="marka-rise mb-3 rounded-2xl border border-emerald-600/40 bg-gradient-to-br from-emerald-50 to-amber-50 p-5 text-center dark:from-emerald-950/40 dark:to-amber-950/40">
                  <Ruler className="mx-auto size-7 text-emerald-600" aria-hidden="true" />
                  <p className="mx-auto mt-2 max-w-md text-sm text-muted-foreground">{t("noWithDimensionsImages")}</p>
                  <Button type="button" variant="outline" className="mt-3 min-h-11 rounded-full" onClick={() => setWithDimensionsOnly(false)}>
                    {t("showAll")}
                  </Button>
                </div>
              )}
              {withoutAspectOnly && history.every((lot) => lot.images.length === 0) && (
                <div className="marka-rise mb-3 rounded-2xl border border-amber-600/40 bg-gradient-to-br from-amber-50 to-emerald-50 p-5 text-center dark:from-amber-950/40 dark:to-emerald-950/40">
                  <Frame className="mx-auto size-7 text-amber-600" aria-hidden="true" />
                  <p className="mx-auto mt-2 max-w-md text-sm text-muted-foreground">{t("noWithoutAspectImages")}</p>
                  <Button type="button" variant="outline" className="mt-3 min-h-11 rounded-full" onClick={() => setWithoutAspectOnly(false)}>
                    {t("showAll")}
                  </Button>
                </div>
              )}
              {withAspectOnly && history.every((lot) => lot.images.length === 0) && (
                <div className="marka-rise mb-3 rounded-2xl border border-emerald-600/40 bg-gradient-to-br from-emerald-50 to-amber-50 p-5 text-center dark:from-emerald-950/40 dark:to-amber-950/40">
                  <Crop className="mx-auto size-7 text-emerald-600" aria-hidden="true" />
                  <p className="mx-auto mt-2 max-w-md text-sm text-muted-foreground">{t("noWithAspectImages")}</p>
                  <Button type="button" variant="outline" className="mt-3 min-h-11 rounded-full" onClick={() => setWithAspectOnly(false)}>
                    {t("showAll")}
                  </Button>
                </div>
              )}
              {withoutPromptOnly && history.every((lot) => lot.images.length === 0) && (
                <div className="marka-rise mb-3 rounded-2xl border border-emerald-600/40 bg-gradient-to-br from-emerald-50 to-amber-50 p-5 text-center dark:from-emerald-950/40 dark:to-amber-950/40">
                  <FileX2 className="mx-auto size-7 text-emerald-600" aria-hidden="true" />
                  <p className="mx-auto mt-2 max-w-md text-sm text-muted-foreground">{t("noWithoutPromptImages")}</p>
                  <Button type="button" variant="outline" className="mt-3 min-h-11 rounded-full" onClick={() => setWithoutPromptOnly(false)}>
                    {t("showAll")}
                  </Button>
                </div>
              )}
              {concisePromptOnly && history.every((lot) => lot.images.length === 0) && (
                <div className="marka-rise mb-3 rounded-2xl border border-amber-500/40 bg-gradient-to-br from-amber-50 to-emerald-50 p-5 text-center dark:from-amber-950/40 dark:to-emerald-950/40">
                  <StickyNote className="mx-auto size-7 text-amber-600" aria-hidden="true" />
                  <p className="mx-auto mt-2 max-w-md text-sm text-muted-foreground">{t("noConcisePromptImages")}</p>
                  <Button type="button" variant="outline" className="mt-3 min-h-11 rounded-full" onClick={() => setConcisePromptOnly(false)}>
                    {t("showAll")}
                  </Button>
                </div>
              )}
              {detailedPromptOnly && history.every((lot) => lot.images.length === 0) && (
                <div className="marka-rise mb-3 rounded-2xl border border-emerald-600/40 bg-gradient-to-br from-emerald-50 to-amber-50 p-5 text-center dark:from-emerald-950/40 dark:to-amber-950/40">
                  <ScrollText className="mx-auto size-7 text-emerald-600" aria-hidden="true" />
                  <p className="mx-auto mt-2 max-w-md text-sm text-muted-foreground">{t("noDetailedPromptImages")}</p>
                  <Button type="button" variant="outline" className="mt-3 min-h-11 rounded-full" onClick={() => setDetailedPromptOnly(false)}>
                    {t("showAll")}
                  </Button>
                </div>
              )}
              {simplePaletteOnly && history.every((lot) => lot.images.length === 0) && (
                <div className="marka-rise mb-3 rounded-2xl border border-amber-500/40 bg-gradient-to-br from-amber-50 to-emerald-50 p-5 text-center dark:from-amber-950/40 dark:to-emerald-950/40">
                  <Palette className="mx-auto size-7 text-amber-600" aria-hidden="true" />
                  <p className="mx-auto mt-2 max-w-md text-sm text-muted-foreground">{t("noSimplePaletteImages")}</p>
                  <Button type="button" variant="outline" className="mt-3 min-h-11 rounded-full" onClick={() => setSimplePaletteOnly(false)}>
                    {t("showAll")}
                  </Button>
                </div>
              )}
              {richPaletteOnly && history.every((lot) => lot.images.length === 0) && (
                <div className="marka-rise mb-3 rounded-2xl border border-emerald-600/40 bg-gradient-to-br from-emerald-50 to-amber-50 p-5 text-center dark:from-emerald-950/40 dark:to-amber-950/40">
                  <Palette className="mx-auto size-7 text-emerald-600" aria-hidden="true" />
                  <p className="mx-auto mt-2 max-w-md text-sm text-muted-foreground">{t("noRichPaletteImages")}</p>
                  <Button type="button" variant="outline" className="mt-3 min-h-11 rounded-full" onClick={() => setRichPaletteOnly(false)}>
                    {t("showAll")}
                  </Button>
                </div>
              )}
              {nonLandscapeOnly && history.every((lot) => lot.images.length === 0) && (
                <div className="marka-rise mb-3 rounded-2xl border border-amber-500/40 bg-gradient-to-br from-amber-50 to-emerald-50 p-5 text-center dark:from-amber-950/40 dark:to-emerald-950/40">
                  <RectangleVertical className="mx-auto size-7 text-amber-600" aria-hidden="true" />
                  <p className="mx-auto mt-2 max-w-md text-sm text-muted-foreground">{t("noNonLandscapeImages")}</p>
                  <Button type="button" variant="outline" className="mt-3 min-h-11 rounded-full" onClick={() => setNonLandscapeOnly(false)}>
                    {t("showAll")}
                  </Button>
                </div>
              )}
              {nonPortraitOnly && history.every((lot) => lot.images.length === 0) && (
                <div className="marka-rise mb-3 rounded-2xl border border-emerald-600/40 bg-gradient-to-br from-emerald-50 to-amber-50 p-5 text-center dark:from-emerald-950/40 dark:to-amber-950/40">
                  <Square className="mx-auto size-7 text-emerald-600" aria-hidden="true" />
                  <p className="mx-auto mt-2 max-w-md text-sm text-muted-foreground">{t("noNonPortraitImages")}</p>
                  <Button type="button" variant="outline" className="mt-3 min-h-11 rounded-full" onClick={() => setNonPortraitOnly(false)}>
                    {t("showAll")}
                  </Button>
                </div>
              )}
              {nonSquareOnly && history.every((lot) => lot.images.length === 0) && (
                <div className="marka-rise mb-3 rounded-2xl border border-amber-500/40 bg-gradient-to-br from-amber-50 to-emerald-50 p-5 text-center dark:from-amber-950/40 dark:to-emerald-950/40">
                  <RectangleHorizontal className="mx-auto size-7 text-amber-600" aria-hidden="true" />
                  <p className="mx-auto mt-2 max-w-md text-sm text-muted-foreground">{t("noNonSquareImages")}</p>
                  <Button type="button" variant="outline" className="mt-3 min-h-11 rounded-full" onClick={() => setNonSquareOnly(false)}>
                    {t("showAll")}
                  </Button>
                </div>
              )}
              {noPaletteOnly && history.every((lot) => lot.images.length === 0) && (
                <div className="marka-rise mb-3 rounded-2xl border border-amber-500/40 bg-gradient-to-br from-amber-50 to-emerald-50 p-5 text-center dark:from-amber-950/40 dark:to-emerald-950/40">
                  <DropletOff className="mx-auto size-7 text-amber-600" aria-hidden="true" />
                  <p className="mx-auto mt-2 max-w-md text-sm text-muted-foreground">{t("noNoPaletteImages")}</p>
                  <Button type="button" variant="outline" className="mt-3 min-h-11 rounded-full" onClick={() => setNoPaletteOnly(false)}>
                    {t("showAll")}
                  </Button>
                </div>
              )}
              {styleOnly && history.every((lot) => lot.images.length === 0) && (
                <div className="marka-rise mb-3 rounded-2xl border border-emerald-500/40 bg-gradient-to-br from-emerald-50 to-amber-50 p-5 text-center dark:from-emerald-950/40 dark:to-amber-950/40">
                  <Brush className="mx-auto size-7 text-primary" aria-hidden="true" />
                  <p className="mx-auto mt-2 max-w-md text-sm text-muted-foreground">{t("noStyleImages")}</p>
                  <Button type="button" variant="outline" className="mt-3 min-h-11 rounded-full" onClick={() => setStyleOnly(false)}>
                    {t("showAll")}
                  </Button>
                </div>
              )}
              {noStyleOnly && history.every((lot) => lot.images.length === 0) && (
                <div className="marka-rise mb-3 rounded-2xl border border-amber-500/40 bg-gradient-to-br from-amber-50 to-emerald-50 p-5 text-center dark:from-amber-950/40 dark:to-emerald-950/40">
                  <Eraser className="mx-auto size-7 text-primary" aria-hidden="true" />
                  <p className="mx-auto mt-2 max-w-md text-sm text-muted-foreground">{t("noNoStyleImages")}</p>
                  <Button type="button" variant="outline" className="mt-3 min-h-11 rounded-full" onClick={() => setNoStyleOnly(false)}>
                    {t("showAll")}
                  </Button>
                </div>
              )}
              {multipleOnly && history.every((lot) => lot.images.length === 0) && (
                <div className="marka-rise mb-3 rounded-2xl border border-emerald-500/40 bg-gradient-to-br from-emerald-50 to-amber-50 p-5 text-center dark:from-emerald-950/40 dark:to-amber-950/40">
                  <Images className="mx-auto size-7 text-primary" aria-hidden="true" />
                  <p className="mx-auto mt-2 max-w-md text-sm text-muted-foreground">{t("noMultipleImages")}</p>
                  <Button type="button" variant="outline" className="mt-3 min-h-11 rounded-full" onClick={() => setMultipleOnly(false)}>
                    {t("showAll")}
                  </Button>
                </div>
              )}
              {singleOnly && history.every((lot) => lot.images.length === 0) && (
                <div className="marka-rise mb-3 rounded-2xl border border-amber-500/40 bg-gradient-to-br from-amber-50 to-emerald-50 p-5 text-center dark:from-amber-950/40 dark:to-emerald-950/40">
                  <ImageIcon className="mx-auto size-7 text-amber-600 dark:text-amber-300" aria-hidden="true" />
                  <p className="mx-auto mt-2 max-w-md text-sm text-muted-foreground">{t("noSingleImages")}</p>
                  <Button type="button" variant="outline" className="mt-3 min-h-11 rounded-full" onClick={() => setSingleOnly(false)}>
                    {t("showAll")}
                  </Button>
                </div>
              )}
              {historyPalette && history.every((lot) => lot.images.length === 0) && (
                <div className="marka-rise mb-3 rounded-2xl border border-emerald-500/40 bg-gradient-to-br from-emerald-50 to-amber-50 p-5 text-center dark:from-emerald-950/40 dark:to-amber-950/40">
                  <Palette className="mx-auto size-7 text-primary" aria-hidden="true" />
                  <div className="mt-2 flex justify-center"><PaletteDots colors={historyPalette} /></div>
                  <p className="mx-auto mt-2 max-w-md text-sm text-muted-foreground">{t("noExactPaletteImages")}</p>
                  <Button
                    type="button"
                    variant="outline"
                    className="mt-3 min-h-11 rounded-full"
                    onClick={() => setHistoryPalette(null)}
                  >
                    {t("showAll")}
                  </Button>
                </div>
              )}
              <div className="grid grid-cols-2 gap-3 lg:grid-cols-4 [&>*]:min-w-0">
                {history
                  .flatMap((lot) => lot.images.map((image) => ({ lot, image })))
                  .filter(({ image }) => !favoritesOnly || image.favorite)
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
                        <div className="flex flex-wrap gap-1.5">
                          <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-50 px-2.5 py-1 text-xs font-medium text-amber-800 ring-1 ring-amber-500/30 dark:bg-amber-950/50 dark:text-amber-200">
                            <span
                              aria-hidden="true"
                              className={cn(
                                "rounded-[2px] border-2 border-current",
                                lotAspect(lot) === "portrait"
                                  ? "h-3 w-2"
                                  : lotAspect(lot) === "landscape"
                                    ? "h-2 w-3"
                                    : "size-2.5",
                              )}
                            />
                            {t(`aspects.${lotAspect(lot)}`)}
                          </span>
                          {lot.costCredits !== null && lot.costCredits !== undefined && (
                            <span
                              className={cn(
                                "inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium ring-1",
                                lot.costCredits === 0
                                  ? "bg-emerald-50 text-emerald-800 ring-emerald-500/30 dark:bg-emerald-950/50 dark:text-emerald-200"
                                  : "bg-amber-50 text-amber-800 ring-amber-500/30 dark:bg-amber-950/50 dark:text-amber-200",
                              )}
                            >
                              <Coins className="size-3.5" aria-hidden="true" />
                              {lot.costCredits === 0
                                ? t("previewCostFree")
                                : t("previewCost", { count: lot.costCredits })}
                            </span>
                          )}
                          {lot.durationMs !== null && lot.durationMs !== undefined && (
                            <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-medium text-emerald-800 ring-1 ring-emerald-500/30 dark:bg-emerald-950/50 dark:text-emerald-200">
                              <Timer className="size-3.5" aria-hidden="true" />
                              {t("previewDuration", {
                                seconds: Math.max(1, Math.round(lot.durationMs / 1000)),
                              })}
                            </span>
                          )}
                          {imageMeta(image)}
                        {lot.style && lot.style !== "auto" && STYLES.some((s) => s.id === lot.style) && (
                          <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-medium text-emerald-800 ring-1 ring-emerald-500/30 dark:bg-emerald-950/50 dark:text-emerald-200">
                            <span
                              aria-hidden="true"
                              className={cn(
                                "size-2.5 rounded-full bg-gradient-to-br",
                                STYLES.find((s) => s.id === lot.style)?.tone,
                              )}
                            />
                            {t(`styles.${lot.style}`)}
                          </span>
                        )}
                        {lot.palette && lot.palette.length >= 2 && (
                          <button
                            type="button"
                            onClick={() => setHistoryPalette(lot.palette ?? null)}
                            aria-label={t("filterByPalette")}
                            aria-pressed={
                              historyPalette !== null &&
                              historyPalette.length === lot.palette.length &&
                              historyPalette.every(
                                (color, i) => color.toLowerCase() === lot.palette?.[i]?.toLowerCase(),
                              )
                            }
                            className="inline-flex min-h-11 items-center gap-1.5 rounded-full bg-card px-3 py-1 text-xs font-medium ring-1 ring-border transition duration-300 hover:-translate-y-0.5 hover:ring-emerald-500/60 focus-visible:ring-2 focus-visible:ring-primary focus-visible:outline-none motion-reduce:transition-none"
                          >
                            <PaletteDots colors={lot.palette} />
                            {t("paletteUsed")}
                          </button>
                        )}
                        </div>
                        <div className="flex min-w-0 gap-2">
                          <Button
                            className="min-h-11 min-w-0 flex-1 shrink px-2"
                            size="sm"
                            variant="outline"
                            disabled={openInStudio.isPending}
                            onClick={() =>
                              openInStudio.mutate({ image, idea: lot.prompt, turnFormatId: ASPECT_FORMAT[lotAspect(lot)] })
                            }
                          >
                            <span className="truncate">{t("openStudio")}</span>
                            <ArrowRight className="shrink-0" />
                          </Button>
                          {downloadButton(image, lot.prompt, lot.images.indexOf(image))}
                          {deleteButton(image)}
                        </div>
                      </figcaption>
                    </figure>
                  ))}
              </div>
              {favoritesOnly &&
                history.flatMap((lot) => lot.images).every((image) => !image.favorite) && (
                  <div className="marka-rise mt-2 rounded-2xl border border-amber-500/40 bg-gradient-to-br from-amber-50 to-emerald-50 p-5 text-center dark:from-amber-950/40 dark:to-emerald-950/40">
                    <Star className="mx-auto size-7 text-amber-500" aria-hidden="true" />
                    <p className="mx-auto mt-2 max-w-md text-sm text-muted-foreground">{t("noFavorites")}</p>
                    <Button
                      type="button"
                      variant="outline"
                      className="mt-3 min-h-11 rounded-full"
                      onClick={() => setFavoritesOnly(false)}
                    >
                      {t("showAll")}
                    </Button>
                  </div>
                )}
              {noFavoriteOnly &&
                history.every((lot) => lot.images.length === 0) && (
                  <div className="marka-rise mt-2 rounded-2xl border border-emerald-500/40 bg-gradient-to-br from-emerald-50 to-amber-50 p-5 text-center dark:from-emerald-950/40 dark:to-amber-950/40">
                    <StarOff className="mx-auto size-7 text-primary" aria-hidden="true" />
                    <p className="mx-auto mt-2 max-w-md text-sm text-muted-foreground">{t("noNoFavoriteImages")}</p>
                    <Button
                      type="button"
                      variant="outline"
                      className="mt-3 min-h-11 rounded-full"
                      onClick={() => setNoFavoriteOnly(false)}
                    >
                      {t("showAll")}
                    </Button>
                  </div>
                )}
              {allFavoritesOnly &&
                history.every((lot) => lot.images.length === 0) && (
                  <div className="marka-rise mt-2 rounded-2xl border border-amber-500/40 bg-gradient-to-br from-amber-50 to-emerald-50 p-5 text-center dark:from-amber-950/40 dark:to-emerald-950/40">
                    <Star className="mx-auto size-7 text-amber-500" aria-hidden="true" />
                    <p className="mx-auto mt-2 max-w-md text-sm text-muted-foreground">{t("noAllFavoriteImages")}</p>
                    <Button type="button" variant="outline" className="mt-3 min-h-11 rounded-full" onClick={() => setAllFavoritesOnly(false)}>
                      {t("showAll")}
                    </Button>
                  </div>
                )}
              {partiallyFavoritesOnly &&
                history.every((lot) => lot.images.length === 0) && (
                  <div className="marka-rise mt-2 rounded-2xl border border-emerald-500/40 bg-gradient-to-br from-emerald-50 to-amber-50 p-5 text-center dark:from-emerald-950/40 dark:to-amber-950/40">
                    <Star className="mx-auto size-7 text-primary" aria-hidden="true" />
                    <p className="mx-auto mt-2 max-w-md text-sm text-muted-foreground">{t("noPartiallyFavoriteImages")}</p>
                    <Button type="button" variant="outline" className="mt-3 min-h-11 rounded-full" onClick={() => setPartiallyFavoritesOnly(false)}>
                      {t("showAll")}
                    </Button>
                  </div>
                )}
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

          {recent && recent.length > 0 && (
            <section className="marka-rise mb-8 [animation-delay:500ms]">
              <h2 className="mb-3 text-base font-semibold">{t("recent")}</h2>
              <div className="flex gap-3 overflow-x-auto pb-2 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
                {recent.slice(0, 8).map((d) => (
                  <Link
                    key={d.id}
                    href={`/studio/${d.id}`}
                    className="group w-36 shrink-0 overflow-hidden rounded-2xl border bg-card shadow-sm transition duration-300 hover:-translate-y-1 hover:shadow-md focus-visible:ring-2 focus-visible:ring-primary focus-visible:outline-none motion-reduce:transition-none"
                  >
                    <span className="flex aspect-[4/3] items-center justify-center bg-gradient-to-br from-emerald-100 to-amber-100 dark:from-emerald-950 dark:to-amber-950">
                      <LayoutTemplate className="size-8 text-primary transition duration-300 group-hover:scale-110" aria-hidden="true" />
                    </span>
                    <span className="block truncate px-3 py-2 text-sm font-medium">{d.name}</span>
                  </Link>
                ))}
              </div>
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
                      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4" aria-hidden="true">
                        {SKELETON_TONES.map((tone, i) => (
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
                        <AiProviderBadge provider={turn.provider} />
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
                      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4 [&>*]:min-w-0">
                        {turn.images.map((image, i) => imageCard(image, turn.idea, turn.formatId, i))}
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

      {/* Sélecteur de format compact, accessible au-dessus de la saisie dès
          que la conversation a commencé (les grands modèles servent avant). */}
      <div className="sticky bottom-4 z-20 mt-auto rounded-3xl border bg-background/95 p-2 shadow-xl backdrop-blur">
      {turns.length > 0 && (
        <div
          className="mb-2 flex gap-2 overflow-x-auto pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
          role="group"
          aria-label={t("formatLabel")}
        >
          {TEMPLATES.map(({ key, format, icon: Icon, tone }) => (
            <button
              key={key}
              type="button"
              onClick={() => setFormatId(format)}
              aria-pressed={formatId === format}
              className={cn(
                "flex min-h-11 shrink-0 items-center gap-2 rounded-full border px-3 py-2 text-sm shadow-sm transition duration-300 hover:-translate-y-0.5 focus-visible:ring-2 focus-visible:ring-primary focus-visible:outline-none motion-reduce:transition-none",
                formatId === format ? "border-primary/50 bg-primary/10 font-medium" : "bg-card",
              )}
            >
              <span className={cn("flex size-6 items-center justify-center rounded-lg bg-gradient-to-br text-white", tone)}>
                <Icon className="size-3.5" aria-hidden="true" />
              </span>
              {t(`templates.${key}`)}
            </button>
          ))}
        </div>
      )}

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
          onChange={(e) => setPrompt(e.target.value.slice(0, 300))}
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
            <span className="text-xs text-muted-foreground">{prompt.length}/300</span>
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
          <Button type="submit" size="lg" className="min-h-11" disabled={prompt.trim().length < 3 || !latest}>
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
                          if (event.key === "Enter" && titleDraft.trim()) {
                            setTitle.mutate({
                              assetId: preview.image.assetId!,
                              title: titleDraft.trim(),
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
                        disabled={!titleDraft.trim() || setTitle.isPending}
                        onClick={() =>
                          setTitle.mutate({
                            assetId: preview.image.assetId!,
                            title: titleDraft.trim(),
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
                  <span className="truncate">{t("openStudio")}</span>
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
  );
}
