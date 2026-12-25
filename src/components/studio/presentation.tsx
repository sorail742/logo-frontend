"use client";

import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
} from "react";
import { useTranslations } from "next-intl";
import { ChevronLeft, ChevronRight, LayoutGrid, Maximize, Minimize, MonitorPlay, NotebookPen, Pause, Play, RotateCcw, Timer, X } from "lucide-react";
import { labelSvg } from "@/lib/render/svg";
import { playTrack, tracksForPage } from "@/lib/studio/audio";
import { pageDuration, playClip } from "@/lib/studio/video";
import { estimateVoiceSec, pageVoice, speakVoice, stopVoice } from "@/lib/studio/voice";
import { morphPage } from "@/lib/studio/morph";
import { renderPage } from "@/lib/studio/render";
import { ANIMATION_CSS } from "@/lib/studio/wave2";
import type { DesignDoc } from "@/lib/studio/types";
import { cn } from "@/lib/utils";
import { WidgetOverlay } from "./widget-overlay";

// Mode présentation : diapositives en plein écran sur fond noir, navigation au clavier, à la
// souris et au toucher, transitions (fondu, glissement, zoom), vue d'ensemble et écran noir,
// comme dans un logiciel de présentation. Les raccourcis de l'éditeur sont suspendus.

export type SlideTransition = "none" | "fade" | "slide" | "zoom" | "wipe" | "morph";
export const SLIDE_TRANSITIONS: SlideTransition[] = ["fade", "slide", "zoom", "wipe", "morph", "none"];

const PREFERENCE_KEY = "studio:presentation-transition";
const DURATION_MS = 520;
const EASING = "cubic-bezier(0.22, 0.7, 0.2, 1)";
const IDLE_MS = 2500;
const SWIPE_PX = 50;

const NEXT_KEYS = new Set(["ArrowRight", "ArrowDown", "PageDown", " ", "Enter", "n", "N"]);
const PREVIOUS_KEYS = new Set(["ArrowLeft", "ArrowUp", "PageUp", "Backspace", "p", "P"]);

/** Images clés d'entrée et de sortie d'une transition (sens : 1 = suivante, -1 = précédente). */
function frames(
  transition: SlideTransition,
  direction: number,
): { enter: Keyframe[]; exit: Keyframe[] } | null {
  switch (transition) {
    case "fade":
      return { enter: [{ opacity: 0 }, { opacity: 1 }], exit: [{ opacity: 1 }, { opacity: 0 }] };
    case "slide":
      return {
        enter: [{ transform: `translateX(${direction * 100}%)` }, { transform: "translateX(0)" }],
        exit: [{ transform: "translateX(0)" }, { transform: `translateX(${-direction * 100}%)` }],
      };
    case "wipe":
      return {
        enter: [{ clipPath: "inset(0 100% 0 0)" }, { clipPath: "inset(0 0% 0 0)" }],
        exit: [{ opacity: 1 }, { opacity: 1 }],
      };
    case "zoom":
      return {
        enter: [
          { opacity: 0, transform: `scale(${direction > 0 ? 1.08 : 0.92})` },
          { opacity: 1, transform: "scale(1)" },
        ],
        exit: [
          { opacity: 1, transform: "scale(1)" },
          { opacity: 0, transform: `scale(${direction > 0 ? 0.94 : 1.06})` },
        ],
      };
    default:
      return null;
  }
}

function readPreference(): SlideTransition {
  try {
    const saved = window.localStorage.getItem(PREFERENCE_KEY) as SlideTransition | null;
    return saved && SLIDE_TRANSITIONS.includes(saved) ? saved : "fade";
  } catch {
    return "fade";
  }
}

/** SVG d'une page ajusté à son cadre (proportions conservées). */
const fitted = (svg: string) => svg.replace(/ width="[\d.]+" height="[\d.]+"/, ' width="100%" height="100%"');

function Slide({ svg, label, className }: Readonly<{ svg: string; label: string; className?: string }>) {
  return (
    <div
      className={cn("absolute inset-0 bg-white [&>svg]:block", className)}
      dangerouslySetInnerHTML={{ __html: labelSvg(svg, label) }}
    />
  );
}

export function PresentationMode({
  doc,
  start = 0,
  projectName,
  onClose,
}: Readonly<{
  doc: DesignDoc;
  start?: number;
  /** Nom du projet pour le texte dynamique {{projet}}. */
  projectName?: string;
  onClose(): void;
}>) {
  const t = useTranslations("studio.presentation");
  const root = useRef<HTMLDialogElement>(null);
  const incoming = useRef<HTMLDivElement>(null);
  const outgoing = useRef<HTMLDivElement>(null);
  const typed = useRef("");
  const idle = useRef<ReturnType<typeof setTimeout> | null>(null);
  const swipe = useRef<{ x: number; y: number } | null>(null);
  // Pages masquées sautées ; si toutes le sont, la première reste présentable.
  const indices = useMemo(() => {
    const visible = doc.pages.map((page, i) => (page.hidden ? -1 : i)).filter((i) => i >= 0);
    return visible.length ? visible : [0];
  }, [doc]);
  const total = indices.length;
  const [index, setIndex] = useState(() => {
    const at = indices.indexOf(Math.min(Math.max(0, start), doc.pages.length - 1));
    return at >= 0 ? at : Math.max(0, indices.findIndex((i) => i > start));
  });
  const pageIndex = indices[index] ?? 0;
  const nextPageIndex = indices[index + 1];
  const [previous, setPrevious] = useState<{ index: number; direction: number } | null>(null);
  // Transition réellement jouée : celle réglée sur la page entrante si elle existe.
  const [played, setPlayed] = useState<{ kind: SlideTransition; durationMs: number }>({ kind: "fade", durationMs: DURATION_MS });
  const [transition, setTransition] = useState<SlideTransition>(readPreference);
  const [overview, setOverview] = useState(false);
  const [blank, setBlank] = useState<"black" | "white" | null>(null);
  const [controls, setControls] = useState(true);
  const [showNotes, setShowNotes] = useState(true);
  const [fullscreen, setFullscreen] = useState(false);
  const [presenter, setPresenter] = useState(false);
  const [autoplay, setAutoplay] = useState(false);
  const [autoplaySeconds, setAutoplaySeconds] = useState(5);
  const [elapsed, setElapsed] = useState(0);

  const slides = useMemo(() => indices.map((i) => fitted(renderPage(doc, i, { projectName, animate: true, liveVideo: true, captions: true }))), [doc, projectName, indices]);
  const label = (position: number) => doc.pages[indices[position] ?? 0]?.name ?? t("slide", { number: (indices[position] ?? 0) + 1 });

  const go = useCallback(
    (wantedIndex: number) => {
      const next = Math.min(Math.max(0, wantedIndex), total - 1);
      setBlank(null);
      setOverview(false);
      if (next === index) return;
      const direction = next > index ? 1 : -1;
      const incomingPage = doc.pages[indices[next] ?? 0];
      const outgoingPage = doc.pages[indices[index] ?? 0];
      if (direction < 0 && outgoingPage?.transition?.kind === "morph") {
        // Morph en arrière : les éléments repartent vers la page précédente.
        setPlayed({ kind: "morph", durationMs: Math.min(2000, Math.max(200, outgoingPage.transition.durationSec * 1000)) });
      } else if (direction > 0 && incomingPage?.transition) {
        setPlayed({ kind: incomingPage.transition.kind, durationMs: Math.min(2000, Math.max(200, incomingPage.transition.durationSec * 1000)) });
      } else if (direction > 0 && incomingPage?.transition === null) {
        setPlayed({ kind: "none", durationMs: DURATION_MS });
      } else {
        setPlayed({ kind: transition, durationMs: DURATION_MS });
      }
      setPrevious({ index, direction });
      setIndex(next);
    },
    [index, total, doc, indices, transition],
  );

  // Lecture automatique : avance selon la durée timeline de la page quand
  // elle est réglée ou porte un clip, sinon toutes les N secondes ; s'arrête
  // à la dernière page visible.
  useEffect(() => {
    if (!autoplay || overview || blank || index >= total - 1) return;
    const page = doc.pages[pageIndex];
    const voice = page ? pageVoice(page) : null;
    const timed = page && (page.durationSec || voice || page.elements.some((el) => el.type === "video" && !el.hidden));
    const seconds = timed && page ? Math.max(pageDuration(page), voice ? estimateVoiceSec(voice) + 0.5 : 0) : autoplaySeconds;
    const timer = setTimeout(() => {
      go(index + 1);
      if (index + 1 >= total - 1) setAutoplay(false);
    }, seconds * 1000);
    return () => clearTimeout(timer);
    // doc figé pendant la présentation ; la page pilote la durée.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoplay, autoplaySeconds, index, total, overview, blank, go, pageIndex]);

  // Audio de la page : voix off de la diapositive et musique de toute la
  // création, volume, rognage et boucle respectés ; tout s'arrête au
  // changement de page, en vue d'ensemble, écran masqué et à la fermeture.
  const pageId = doc.pages[pageIndex]?.id;
  useEffect(() => {
    if (overview || blank) return undefined;
    const players = tracksForPage(doc, pageId)
      .filter((track) => !track.muted)
      .map((track) => playTrack(track));
    return () => players.forEach((player) => player.pause());
    // doc figé pendant la présentation ; la page pilote la lecture.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pageId, overview, blank]);

  // Voix de synthèse de la page : lue par la voix de l'appareil à l'arrivée
  // sur la diapositive, arrêtée au changement de page, en vue d'ensemble,
  // écran masqué et à la fermeture.
  useEffect(() => {
    if (overview || blank) return undefined;
    const page = doc.pages[pageIndex];
    const voice = page ? pageVoice(page) : null;
    if (voice) speakVoice(voice);
    return () => stopVoice();
    // doc figé pendant la présentation ; la page pilote la lecture.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pageId, overview, blank]);

  // Clips vidéo de la page : lecture réelle avec volume, rognage et boucle
  // réglés ; tout s'arrête au changement de page, en vue d'ensemble, écran
  // masqué et à la fermeture. Le son refusé par le navigateur retombe en
  // lecture muette, l'image bouge toujours.
  useEffect(() => {
    if (overview || blank) return undefined;
    const page = doc.pages[pageIndex];
    if (!page) return undefined;
    const videos = Array.from(incoming.current?.querySelectorAll<HTMLVideoElement>("video[data-video-id]") ?? []);
    for (const video of videos) {
      const el = page.elements.find((item) => item.type === "video" && item.id === video.dataset.videoId);
      if (el && el.type === "video" && !el.hidden) playClip(video, el, true);
      else video.pause();
    }
    return () => videos.forEach((video) => video.pause());
    // doc figé pendant la présentation ; la page pilote la lecture.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pageId, overview, blank]);

  // Minuteur de présentation (vue présentateur).
  useEffect(() => {
    const timer = setInterval(() => setElapsed((value) => value + 1), 1000);
    return () => clearInterval(timer);
  }, []);
  const clock = `${String(Math.floor(elapsed / 60)).padStart(2, "0")}:${String(elapsed % 60).padStart(2, "0")}`;

  // Transition : la nouvelle diapositive entre, l'ancienne sort ; animations du navigateur.
  useLayoutEffect(() => {
    if (!previous) return undefined;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (played.kind === "morph" && !reduced && incoming.current) {
      // Morph réel : la page intermédiaire appariée est rendue image par
      // image, les éléments glissent de leur ancienne place à la nouvelle.
      const fromPage = doc.pages[indices[previous.index] ?? 0];
      const toPage = doc.pages[indices[index] ?? 0];
      const slideEl = incoming.current.firstElementChild as HTMLElement | null;
      if (fromPage && toPage && slideEl) {
        const finalHtml = slideEl.innerHTML;
        let raf = 0;
        const startedAt = performance.now();
        const step = (now: number) => {
          const progress = Math.min(1, (now - startedAt) / played.durationMs);
          const frameDoc = {
            ...doc,
            pages: doc.pages.map((p, i) => (i === (indices[index] ?? 0) ? morphPage(fromPage, toPage, progress) : p)),
          };
          slideEl.innerHTML = labelSvg(
            fitted(renderPage(frameDoc, indices[index] ?? 0, { projectName, captions: true })),
            toPage.name ?? "",
          );
          if (progress < 1) raf = requestAnimationFrame(step);
          else {
            slideEl.innerHTML = finalHtml;
            setPrevious(null);
          }
        };
        raf = requestAnimationFrame(step);
        return () => {
          cancelAnimationFrame(raf);
          slideEl.innerHTML = finalHtml;
        };
      }
    }
    const motion = reduced ? null : frames(played.kind, previous.direction);
    if (!motion || !incoming.current || !outgoing.current) {
      setPrevious(null);
      return undefined;
    }
    const options = { duration: played.durationMs, easing: EASING, fill: "both" as const };
    const enter = incoming.current.animate(motion.enter, options);
    outgoing.current.animate(motion.exit, options);
    enter.onfinish = () => setPrevious(null);
    return () => enter.cancel();
  }, [previous, played, doc, indices, index, projectName]);

  const toggleFullscreen = useCallback(() => {
    if (document.fullscreenElement) void document.exitFullscreen().catch(() => undefined);
    else void root.current?.requestFullscreen().catch(() => undefined);
  }, []);

  const close = useCallback(() => {
    if (document.fullscreenElement) void document.exitFullscreen().catch(() => undefined);
    onClose();
  }, [onClose]);

  // Plein écran dès l'ouverture (geste de l'utilisateur encore actif), suivi de son état.
  useEffect(() => {
    const onChange = () => setFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener("fullscreenchange", onChange);
    const dialog = root.current;
    if (dialog && !dialog.open) dialog.showModal();
    void dialog?.requestFullscreen?.().catch(() => undefined);
    return () => document.removeEventListener("fullscreenchange", onChange);
  }, []);

  // Barre d'outils masquée après quelques secondes sans mouvement.
  const wake = useCallback(() => {
    setControls(true);
    if (idle.current) clearTimeout(idle.current);
    idle.current = setTimeout(() => setControls(false), IDLE_MS);
  }, []);
  useEffect(() => {
    idle.current = setTimeout(() => setControls(false), IDLE_MS);
    return () => {
      if (idle.current) clearTimeout(idle.current);
    };
  }, []);

  // Clavier : capturé avant les raccourcis de l'éditeur, qui restent suspendus.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const eventTarget = event.target as HTMLElement | null;
      if (eventTarget?.closest("select")) return;
      event.stopImmediatePropagation();
      if (/^\d$/.test(event.key)) {
        typed.current = (typed.current + event.key).slice(-3);
        return;
      }
      if (event.key === "Enter" && typed.current) {
        event.preventDefault();
        const wanted = indices.indexOf(Number(typed.current) - 1);
        if (wanted >= 0) go(wanted);
        typed.current = "";
        return;
      }
      typed.current = "";
      if (handleKey(event.key)) event.preventDefault();
    };
    const handleKey = (key: string) => {
      if (NEXT_KEYS.has(key)) go(index + 1);
      else if (PREVIOUS_KEYS.has(key)) go(index - 1);
      else if (key === "Home") go(0);
      else if (key === "End") go(total - 1);
      else if (key === "Escape") {
        if (overview) setOverview(false);
        else close();
      } else if (key === "f" || key === "F") toggleFullscreen();
      else if (key === "g" || key === "G") setOverview((open) => !open);
      else if (key === "b" || key === "B" || key === ".") setBlank((b) => (b === "black" ? null : "black"));
      else if (key === "w" || key === "W" || key === ",") setBlank((b) => (b === "white" ? null : "white"));
      else return false;
      return true;
    };
    window.addEventListener("keydown", onKey, { capture: true });
    return () => window.removeEventListener("keydown", onKey, { capture: true });
  }, [go, index, total, overview, close, toggleFullscreen, indices]);

  /** Clic : tiers gauche = précédente, sinon suivante ; glissement horizontal au toucher. */
  const onPointerDown = (event: ReactPointerEvent) => {
    swipe.current = { x: event.clientX, y: event.clientY };
  };
  const onPointerUp = (event: ReactPointerEvent<HTMLDivElement>) => {
    const startPoint = swipe.current;
    swipe.current = null;
    if (!startPoint || event.button !== 0) return;
    const dx = event.clientX - startPoint.x;
    if (Math.abs(dx) > SWIPE_PX && Math.abs(dx) > Math.abs(event.clientY - startPoint.y)) {
      go(index + (dx < 0 ? 1 : -1));
      return;
    }
    const rect = event.currentTarget.getBoundingClientRect();
    go(index + (event.clientX - rect.left < rect.width / 3 ? -1 : 1));
  };

  const chooseTransition = (value: SlideTransition) => {
    setTransition(value);
    try {
      window.localStorage.setItem(PREFERENCE_KEY, value);
    } catch {
      // Préférence non conservée (stockage indisponible).
    }
  };

  const ratio = doc.width / doc.height;
  const frameStyle = {
    aspectRatio: `${doc.width} / ${doc.height}`,
    width: presenter ? `min(calc(100vw - 22rem), calc(100dvh * ${ratio}))` : `min(100vw, calc(100dvh * ${ratio}))`,
    marginRight: presenter ? "21rem" : undefined,
  };
  const button =
    "flex size-9 items-center justify-center rounded-full text-white/85 transition hover:bg-white/15 hover:text-white disabled:opacity-30";

  return (
    <dialog
      ref={root}
      className={cn(
        "fixed inset-0 m-0 flex size-full max-h-none max-w-none items-center justify-center border-0 bg-black p-0 outline-none select-none backdrop:bg-black",
        !controls && "cursor-none",
      )}
      aria-label={t("title")}
      onCancel={(event) => event.preventDefault()}
      onPointerMove={wake}
    >
      <style>{ANIMATION_CSS}</style>
      <div
        className="relative overflow-hidden"
        style={frameStyle}
        onPointerDown={onPointerDown}
        onPointerUp={onPointerUp}
        aria-live="polite"
      >
        {previous && (
          <div ref={outgoing} key={`out-${previous.index}`} className="pointer-events-none absolute inset-0">
            <Slide svg={slides[previous.index]!} label={label(previous.index)} />
          </div>
        )}
        <div ref={incoming} key={`in-${index}`} className="absolute inset-0">
          <Slide
            svg={slides[index]!}
            label={t("current", { label: label(index), number: index + 1, total })}
          />
        </div>
        {!blank && !overview && <WidgetOverlay doc={doc} pageIndex={pageIndex} />}
        {blank && (
          <div
            className={cn("absolute inset-0", blank === "black" ? "bg-black" : "bg-white")}
            aria-label={t("blank")}
          />
        )}
      </div>

      <div className="pointer-events-none absolute inset-x-0 bottom-0 h-1 bg-white/10">
        <div
          className="h-full bg-white/70 transition-[width] duration-500"
          style={{ width: `${((index + 1) / total) * 100}%` }}
        />
      </div>

      <div
        className={cn(
          "absolute bottom-4 left-1/2 flex -translate-x-1/2 items-center gap-1 rounded-full bg-neutral-900/85 px-2 py-1 text-sm text-white shadow-lg backdrop-blur transition-opacity duration-300",
          controls ? "opacity-100" : "pointer-events-none opacity-0",
        )}
        role="toolbar"
        aria-label={t("controls")}
      >
        <button
          type="button"
          className={button}
          onClick={() => go(index - 1)}
          disabled={index === 0}
          aria-label={t("previous")}
          title={`${t("previous")} (←)`}
        >
          <ChevronLeft className="size-5" />
        </button>
        <span className="min-w-16 text-center tabular-nums">
          {t("counter", { current: index + 1, total })}
        </span>
        <button
          type="button"
          className={button}
          onClick={() => go(index + 1)}
          disabled={index === total - 1}
          aria-label={t("next")}
          title={`${t("next")} (→)`}
        >
          <ChevronRight className="size-5" />
        </button>
        <span className="mx-1 h-5 w-px bg-white/20" />
        <label className="flex items-center gap-1.5 px-1 text-xs text-white/70">
          {t("transition")}
          <select
            value={transition}
            onChange={(e) => chooseTransition(e.target.value as SlideTransition)}
            className="h-7 rounded-md bg-white/10 px-1.5 text-xs text-white outline-none focus-visible:ring-2 focus-visible:ring-white/60"
          >
            {SLIDE_TRANSITIONS.map((value) => (
              <option key={value} value={value} className="text-black">
                {t(`transitions.${value}`)}
              </option>
            ))}
          </select>
        </label>
        <button
          type="button"
          className={button}
          onClick={() => setShowNotes((value) => !value)}
          aria-pressed={showNotes}
          aria-label={t("notes")}
          title={t("notes")}
        >
          <NotebookPen className="size-4" />
        </button>
        <button
          type="button"
          className={button}
          onClick={() => setOverview((open) => !open)}
          aria-pressed={overview}
          aria-label={t("overview")}
          title={`${t("overview")} (G)`}
        >
          <LayoutGrid className="size-4" />
        </button>
        <button
          type="button"
          className={cn(button, presenter && "bg-white/20 text-white")}
          onClick={() => setPresenter((value) => !value)}
          aria-pressed={presenter}
          aria-label={t("presenterView")}
          title={t("presenterView")}
        >
          <MonitorPlay className="size-4" />
        </button>
        <button
          type="button"
          className={cn(button, autoplay && "bg-white/20 text-white")}
          onClick={() => setAutoplay((value) => !value)}
          aria-pressed={autoplay}
          aria-label={autoplay ? t("autoplayPause") : t("autoplayPlay")}
          title={autoplay ? t("autoplayPause") : t("autoplayPlay")}
        >
          {autoplay ? <Pause className="size-4" /> : <Play className="size-4" />}
        </button>
        <label className="flex items-center gap-1 px-0.5 text-xs text-white/70">
          <span className="sr-only">{t("autoplayDuration")}</span>
          <select
            value={autoplaySeconds}
            onChange={(e) => setAutoplaySeconds(Number(e.target.value))}
            className="h-7 rounded-md bg-white/10 px-1.5 text-xs text-white outline-none focus-visible:ring-2 focus-visible:ring-white/60"
            aria-label={t("autoplayDuration")}
          >
            {[3, 5, 10, 15, 30].map((seconds) => (
              <option key={seconds} value={seconds} className="text-black">
                {seconds}s
              </option>
            ))}
          </select>
        </label>
        <button
          type="button"
          className={button}
          onClick={toggleFullscreen}
          aria-label={fullscreen ? t("exitFullscreen") : t("fullscreen")}
          title={`${fullscreen ? t("exitFullscreen") : t("fullscreen")} (F)`}
        >
          {fullscreen ? <Minimize className="size-4" /> : <Maximize className="size-4" />}
        </button>
        <button
          type="button"
          className={button}
          onClick={close}
          aria-label={t("exit")}
          title={`${t("exit")} (Échap)`}
        >
          <X className="size-4" />
        </button>
      </div>

      {presenter && !overview && (
        <aside className="absolute top-0 right-0 flex h-full w-[21rem] max-w-[85vw] flex-col gap-3 overflow-y-auto bg-neutral-900 p-4 text-left text-white" aria-label={t("presenterView")}>
          <div className="flex items-center justify-between gap-2">
            <h2 className="flex items-center gap-2 text-sm font-semibold">
              <MonitorPlay className="size-4 text-amber-400" aria-hidden="true" /> {t("presenterView")}
            </h2>
            <span className="flex items-center gap-1.5 rounded-full bg-white/10 px-2.5 py-1 text-xs tabular-nums">
              <Timer className="size-3.5" aria-hidden="true" /> {clock}
              <button type="button" onClick={() => setElapsed(0)} aria-label={t("timerReset")} title={t("timerReset")} className="rounded-full p-0.5 hover:bg-white/15">
                <RotateCcw className="size-3" />
              </button>
            </span>
          </div>
          <div className="grid gap-1.5">
            <p className="text-xs font-medium text-white/70">{t("currentSlide")} · {label(index)}</p>
            <div className="relative overflow-hidden rounded-lg" style={{ aspectRatio: `${doc.width} / ${doc.height}` }}>
              <Slide svg={slides[index]!} label={label(index)} />
            </div>
          </div>
          <div className="grid gap-1.5">
            <p className="text-xs font-medium text-white/70">{nextPageIndex === undefined ? t("noNextSlide") : `${t("nextSlide")} · ${label(index + 1)}`}</p>
            {nextPageIndex !== undefined && (
              <div className="relative overflow-hidden rounded-lg opacity-90" style={{ aspectRatio: `${doc.width} / ${doc.height}` }}>
                <Slide svg={slides[index + 1]!} label={label(index + 1)} />
              </div>
            )}
          </div>
          <div className="grid gap-1.5">
            <p className="text-xs font-medium text-white/70">{t("notes")}</p>
            <p className="rounded-lg bg-white/10 px-3 py-2.5 text-sm leading-relaxed whitespace-pre-wrap">{doc.pages[pageIndex]?.notes?.trim() || t("noNotes")}</p>
          </div>
          <p className="text-xs text-white/60">{t("counter", { current: index + 1, total })}</p>
        </aside>
      )}

      {showNotes && !presenter && !overview && doc.pages[pageIndex]?.notes?.trim() && (
        <aside
          className="absolute bottom-16 left-4 max-w-sm rounded-xl bg-neutral-900/85 px-3.5 py-2.5 text-left text-sm leading-relaxed whitespace-pre-wrap text-white shadow-lg backdrop-blur"
          aria-label={t("notes")}
        >
          {doc.pages[pageIndex]!.notes}
        </aside>
      )}

      {controls && index === 0 && !overview && (
        <p className="pointer-events-none absolute top-4 left-1/2 -translate-x-1/2 rounded-full bg-neutral-900/70 px-3 py-1 text-xs text-white/80">
          {t("hint")}
        </p>
      )}

      {overview && (
        <nav
          className="absolute inset-0 overflow-y-auto bg-neutral-950/95 p-6 sm:p-10"
          aria-label={t("overview")}
        >
          <ul className="mx-auto grid max-w-6xl grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">
            {slides.map((svg, i) => (
              <li key={doc.pages[indices[i]!]!.id}>
                <button
                  type="button"
                  aria-current={i === index ? "true" : undefined}
                  onClick={() => go(i)}
                  className={cn(
                    "group grid w-full gap-1.5 text-left text-xs text-white/70",
                    i === index && "text-white",
                  )}
                >
                  <span
                    className={cn(
                      "relative block overflow-hidden rounded-md ring-2 transition",
                      i === index ? "ring-white" : "ring-transparent group-hover:ring-white/50",
                    )}
                    style={{ aspectRatio: `${doc.width} / ${doc.height}` }}
                  >
                    <Slide svg={svg} label={label(i)} />
                  </span>
                  <span className="truncate">
                    {(indices[i] ?? i) + 1}. {label(i)}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </nav>
      )}
    </dialog>
  );
}
