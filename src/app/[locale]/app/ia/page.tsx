"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslations } from "next-intl";
import {
  ArrowRight,
  Check,
  Coins,
  Download,
  Loader2,
  Image as ImageIcon,
  LayoutTemplate,
  Plus,
  Presentation,
  RefreshCw,
  X,
  Shapes,
  Smartphone,
  Sparkles,
  Star,
  Trash2,
  Wallet,
  type LucideIcon,
} from "lucide-react";
import { Button } from "@/components/ui/button";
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

type TurnImage = { assetId?: string; url: string; downloadUrl?: string; width: number; height: number; favorite?: boolean };

type ImageStyle = "auto" | ArtworkStyle;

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
  const [turns, setTurns] = useState<Turn[]>([]);
  const [historyShown, setHistoryShown] = useState(8);
  const [wakingTurnId, setWakingTurnId] = useState<string | null>(null);
  // Suppression en deux temps : premier clic arme, second confirme.
  const [confirmingDeleteId, setConfirmingDeleteId] = useState<string | null>(null);
  const [favoritesOnly, setFavoritesOnly] = useState(false);
  const endRef = useRef<HTMLDivElement>(null);

  const { data: projects } = useQuery({
    queryKey: qk.projects(workspace?.id ?? "none", {}),
    queryFn: () => api.projects.list(workspace!.id, {}),
    enabled: Boolean(workspace),
  });
  const latest = projects?.[0];
  const { data: history, isFetching: historyFetching } = useQuery({
    queryKey: qk.recentImages(latest?.id ?? "none", historyShown),
    queryFn: () => api.jobs.recentImages(latest!.id, historyShown),
    enabled: Boolean(latest),
    placeholderData: (previous) => previous,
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

  const patchTurn = useCallback((id: string, patch: Partial<Turn>) => {
    setTurns((prev) => prev.map((turn) => (turn.id === id ? { ...turn, ...patch } : turn)));
  }, []);

  const startTurn = useCallback(
    async (idea: string, turnFormatId: string, turnStyle: ImageStyle) => {
      if (!latest) return;
      const turn: Turn = {
        id: crypto.randomUUID(),
        idea,
        formatId: turnFormatId,
        style: turnStyle,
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
          { prompt: idea, style: turnStyle, aspect },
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
    void startTurn(idea, formatId, styleId);
  };

  const formatLabel = (id: string) => {
    const template = TEMPLATES.find((item) => item.format === id);
    return template ? t(`templates.${template.key}`) : id;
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

  const imageCard = (image: TurnImage, idea: string, turnFormatId: string, index: number) => (
    <figure
      key={image.url}
      className="marka-rise group relative min-w-0 overflow-hidden rounded-2xl border bg-card shadow-sm"
      style={{ animationDelay: `${index * 90}ms` }}
    >
      {/* eslint-disable-next-line @next/next/no-img-element -- image générée par l'API */}
      <img
        src={image.url}
        alt={idea}
        className="aspect-square w-full object-cover transition duration-300 group-hover:scale-105 motion-reduce:transition-none"
      />
      {favoriteButton(image)}
      <figcaption className="flex min-w-0 gap-2 p-2">
        <Button
          className="min-h-11 min-w-0 flex-1 shrink px-2"
          size="sm"
          disabled={openInStudio.isPending}
          onClick={() => openInStudio.mutate({ image, idea, turnFormatId })}
        >
          <span className="truncate">{t("openStudio")}</span>
          <ArrowRight className="shrink-0" />
        </Button>
        <a
          href={image.downloadUrl ?? image.url}
          download
          aria-label={t("download")}
          title={t("download")}
          className="flex size-11 shrink-0 items-center justify-center rounded-full border border-amber-500/50 bg-amber-50 text-amber-700 shadow-sm transition duration-300 hover:-translate-y-0.5 hover:bg-amber-100 focus-visible:ring-2 focus-visible:ring-primary focus-visible:outline-none motion-reduce:transition-none dark:bg-amber-950/40 dark:text-amber-300 dark:hover:bg-amber-900/50"
        >
          <Download className="size-5" aria-hidden="true" />
        </a>
        {deleteButton(image)}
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

          {history && history.some((lot) => lot.images.length > 0) && (
            <section className="marka-rise mb-8 [animation-delay:450ms]">
              <div className="mb-3 flex flex-wrap items-center gap-3">
                <h2 className="text-base font-semibold">{t("history")}</h2>
                <button
                  type="button"
                  aria-pressed={favoritesOnly}
                  onClick={() => setFavoritesOnly((value) => !value)}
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
              </div>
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
                        }}
                        aria-label={t("reuse")}
                        className="block w-full focus-visible:ring-2 focus-visible:ring-primary focus-visible:outline-none"
                      >
                        {/* eslint-disable-next-line @next/next/no-img-element -- image générée par l'API */}
                        <img
                          src={image.url}
                          alt={lot.prompt}
                          loading="lazy"
                          className="aspect-square w-full object-cover transition duration-300 group-hover:scale-105 motion-reduce:transition-none"
                        />
                      </button>
                      {favoriteButton(image)}
                      <figcaption className="space-y-2 p-2">
                        <p className="line-clamp-2 min-h-10 text-xs text-muted-foreground">{lot.prompt}</p>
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
                        <div className="flex min-w-0 gap-2">
                          <Button
                            className="min-h-11 min-w-0 flex-1 shrink px-2"
                            size="sm"
                            variant="outline"
                            disabled={openInStudio.isPending}
                            onClick={() =>
                              openInStudio.mutate({ image, idea: lot.prompt, turnFormatId: formatId })
                            }
                          >
                            <span className="truncate">{t("openStudio")}</span>
                            <ArrowRight className="shrink-0" />
                          </Button>
                          <a
                            href={image.downloadUrl ?? image.url}
                            download
                            aria-label={t("download")}
                            title={t("download")}
                            className="flex size-11 shrink-0 items-center justify-center rounded-full border border-amber-500/50 bg-amber-50 text-amber-700 shadow-sm transition duration-300 hover:-translate-y-0.5 hover:bg-amber-100 focus-visible:ring-2 focus-visible:ring-primary focus-visible:outline-none motion-reduce:transition-none dark:bg-amber-950/40 dark:text-amber-300 dark:hover:bg-amber-900/50"
                          >
                            <Download className="size-5" aria-hidden="true" />
                          </a>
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
                  <p className="mt-1 text-xs opacity-80">
                    {formatLabel(turn.formatId)} · {t(`styles.${turn.style}`)}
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
                          onClick={() => void startTurn(turn.idea, turn.formatId, turn.style)}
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
                          onClick={() => void startTurn(turn.idea, turn.formatId, turn.style)}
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

      <div aria-hidden="true" className="h-64 shrink-0 sm:h-56" />

      {/* Sélecteur de format compact, accessible au-dessus de la saisie dès
          que la conversation a commencé (les grands modèles servent avant). */}
      <div className="sticky bottom-4 z-20 mt-auto">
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
                formatId === format ? "border-primary/50 bg-primary/10 font-medium" : "bg-card/80 backdrop-blur",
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
              styleId === id ? "border-primary/50 bg-primary/10 font-medium" : "bg-card/80 backdrop-blur",
            )}
          >
            <span aria-hidden="true" className={cn("size-4 rounded-full bg-gradient-to-br shadow-sm", tone)} />
            {t(`styles.${id}`)}
          </button>
        ))}
      </div>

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
    </div>
  );
}
