"use client";

import { useEffect, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { Clapperboard, Film, Mic, Plus, Square, Trash2, Upload } from "lucide-react";
import { toast } from "sonner";
import { formatDuration } from "@/lib/studio/audio";
import { createVideo, mapPage } from "@/lib/studio/doc";
import { morphPairCount } from "@/lib/studio/morph";
import { MAX_CAPTION_CHARS, MAX_VIDEO_CLIPS, type LibraryVideoId, type PageCaptionStyle, type PageTransitionKind, type VideoElement } from "@/lib/studio/types";
import { LIBRARY_VIDEOS, drawLibraryScene, libraryVideoSupported, recordLibraryVideo, type LibraryVideo } from "@/lib/studio/video-library";
import { PAGE_CAPTION_STYLES, PAGE_TRANSITION_KINDS, VIDEO_ACCEPT, clipLength, pageCaption, pageDuration, pageTransition, probeVideo, totalDuration, videosInDoc } from "@/lib/studio/video";
import { DICTATION_LOCALES, appendDictation, dictationSupported, speechRecognitionCtor, type DictationLang, type SpeechRecognitionLike } from "@/lib/studio/dictation";
import { useStudio } from "@/stores/studio";
import { cn } from "@/lib/utils";
import { SliderField } from "../fields";
import { addCentered, pageUnit } from "../placement";

// Vidéo et timeline façon Canva, incluses sans mur payant : importer un clip
// MP4 ou WebM sur la page, ajouter un fond animé de la bibliothèque Marka
// (original, encodé sur l'appareil), le régler dans l'inspecteur (rognage,
// volume, boucle), et régler la durée de chaque page sur la timeline. La
// présentation lit les clips et avance selon ces durées.

/** Aperçu vivant d'une scène de bibliothèque, figé si mouvement réduit. */
function LibraryPreview({ id, label }: { id: LibraryVideoId; label: string }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const el = canvas.current;
    const ctx = el?.getContext("2d");
    if (!el || !ctx) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      drawLibraryScene(ctx, el.width, el.height, id, 0.25);
      return;
    }
    let frame = 0;
    const startedAt = performance.now();
    const tick = () => {
      drawLibraryScene(ctx, el.width, el.height, id, ((performance.now() - startedAt) / 4000) % 1);
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [id]);
  return <canvas ref={canvas} width={320} height={320} role="img" aria-label={label} className="aspect-square w-full rounded-t-2xl object-cover" />;
}

export function VideoPanel() {
  const t = useTranslations("studio.video");
  const doc = useStudio((s) => s.doc);
  const pageIndex = useStudio((s) => s.pageIndex);
  const change = useStudio((s) => s.change);
  const fileInput = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const recognition = useRef<SpeechRecognitionLike | null>(null);
  const [listeningPage, setListeningPage] = useState<number | null>(null);
  const listening = listeningPage !== null && listeningPage === pageIndex;
  const [interim, setInterim] = useState("");
  const [dictLang, setDictLang] = useState<DictationLang>("fr");
  const [dictError, setDictError] = useState<string | null>(null);
  const canDictate = dictationSupported();
  const [makingId, setMakingId] = useState<LibraryVideoId | null>(null);
  const canMakeLibrary = libraryVideoSupported();

  useEffect(() => {
    recognition.current?.abort();
    recognition.current = null;
  }, [pageIndex]);

  useEffect(
    () => () => {
      recognition.current?.abort();
      recognition.current = null;
    },
    [],
  );

  if (!doc) return null;
  const clips = videosInDoc(doc);
  const full = clips.length >= MAX_VIDEO_CLIPS;
  const page = doc.pages[pageIndex]!;
  const total = totalDuration(doc);

  const importFile = async (file: File | undefined) => {
    if (!file || full) return;
    setBusy(true);
    try {
      const probed = await probeVideo(file);
      const max = pageUnit() * 0.72;
      const scale = Math.min(1, max / Math.max(probed.naturalWidth, probed.naturalHeight));
      const el = createVideo(probed, {
        name: file.name.replace(/\.[^.]+$/, "").slice(0, 120) || t("clipName"),
        width: Math.round(probed.naturalWidth * scale),
        height: Math.round(probed.naturalHeight * scale),
      });
      addCentered([el]);
      toast.success(t("added"));
    } catch (error) {
      const message = error instanceof Error ? error.message : "";
      toast.error(message === "size" ? t("tooLarge") : message === "type" ? t("badType") : t("failed"));
    } finally {
      setBusy(false);
    }
  };

  const addLibraryVideo = async (scene: LibraryVideo) => {
    if (full || makingId) return;
    setMakingId(scene.id);
    try {
      const recorded = await recordLibraryVideo(scene.id);
      const side = Math.round(pageUnit() * 0.72);
      const el = createVideo(recorded, {
        name: t(`library.names.${scene.id}`),
        width: side,
        height: side,
        volume: 0,
        muted: true,
        loop: true,
        libraryId: scene.id,
      });
      addCentered([el]);
      toast.success(t("added"));
    } catch (error) {
      const message = error instanceof Error ? error.message : "";
      toast.error(message === "unsupported" ? t("library.unsupported") : message === "size" ? t("tooLarge") : t("library.failed"));
    } finally {
      setMakingId(null);
    }
  };

  const removeClip = (el: VideoElement, atPage: number) => {
    change((current) =>
      mapPage(current, atPage, (p) => ({ ...p, elements: p.elements.filter((item) => item.id !== el.id) })),
    );
    toast.success(t("deleted"));
  };

  const openClip = (el: VideoElement, atPage: number) => {
    const state = useStudio.getState();
    if (atPage !== pageIndex) state.setPage(atPage);
    state.select([el.id]);
  };

  const stopDictation = () => {
    recognition.current?.stop();
  };

  const startDictation = () => {
    const Ctor = speechRecognitionCtor();
    if (!Ctor) {
      setDictError(t("dictationUnsupported"));
      return;
    }
    setDictError(null);
    setInterim("");
    const rec = new Ctor();
    rec.lang = DICTATION_LOCALES[dictLang];
    rec.continuous = true;
    rec.interimResults = true;
    rec.maxAlternatives = 1;
    const atPage = pageIndex;
    rec.onresult = (event) => {
      let heard = "";
      for (let i = event.resultIndex; i < event.results.length; i += 1) {
        const result = event.results[i]!;
        const transcript = result[0]?.transcript ?? "";
        if (result.isFinal) {
          if (transcript.trim()) {
            change(
              (current) =>
                mapPage(current, atPage, (pg) => ({
                  ...pg,
                  caption: {
                    text: appendDictation(pg.caption?.text ?? "", transcript),
                    style: pg.caption?.style ?? "band",
                    size: pg.caption?.size ?? "m",
                    source: "dictation" as const,
                    lang: dictLang,
                  },
                })),
              { merge: `page-caption-dictation-${atPage}` },
            );
          }
        } else {
          heard += transcript;
        }
      }
      setInterim(heard.trim());
    };
    rec.onerror = (event) => {
      setListeningPage(null);
      setInterim("");
      setDictError(
        event.error === "not-allowed" || event.error === "service-not-allowed"
          ? t("dictationDenied")
          : event.error === "no-speech"
            ? t("dictationNoSpeech")
            : t("dictationFailed"),
      );
    };
    rec.onend = () => {
      setListeningPage(null);
      setInterim("");
      if (recognition.current === rec) recognition.current = null;
    };
    recognition.current = rec;
    try {
      rec.start();
      setListeningPage(atPage);
    } catch {
      setDictError(t("dictationFailed"));
    }
  };

  return (
    <div className="grid gap-4">
      <p className="text-sm leading-relaxed text-muted-foreground">{t("help")}</p>

      <button
        type="button"
        disabled={full || busy}
        onClick={() => fileInput.current?.click()}
        className="flex min-h-14 items-center justify-center gap-3 rounded-2xl bg-primary px-5 text-base font-black text-primary-foreground shadow-lg shadow-primary/25 transition hover:brightness-110 disabled:opacity-50"
      >
        <Upload className="size-6" aria-hidden="true" />
        {busy ? t("importing") : t("import")}
      </button>
      <input
        ref={fileInput}
        type="file"
        accept={VIDEO_ACCEPT}
        className="sr-only"
        aria-label={t("import")}
        onChange={(event) => {
          void importFile(event.target.files?.[0]);
          event.target.value = "";
        }}
      />
      <p className="text-xs leading-relaxed text-muted-foreground">{full ? t("full", { max: MAX_VIDEO_CLIPS }) : t("limits", { max: MAX_VIDEO_CLIPS })}</p>

      <section aria-label={t("library.title")} className="grid gap-3 rounded-2xl border bg-white p-4 shadow-sm">
        <div>
          <h3 className="text-lg font-black">{t("library.title")}</h3>
          <p className="mt-1 text-sm leading-relaxed text-muted-foreground">{t("library.help")}</p>
        </div>
        {!canMakeLibrary && <p className="text-sm font-semibold leading-relaxed text-[#b45309]">{t("library.unsupported")}</p>}
        <ul className="grid grid-cols-2 gap-3">
          {LIBRARY_VIDEOS.map((scene) => {
            const name = t(`library.names.${scene.id}`);
            const making = makingId === scene.id;
            return (
              <li key={scene.id} className="min-w-0 overflow-hidden rounded-2xl border bg-[#fdfaf3] shadow-sm">
                <LibraryPreview id={scene.id} label={name} />
                <div className="grid gap-2 p-3">
                  <p className="truncate text-base font-black">{name}</p>
                  <p className="text-xs font-semibold text-muted-foreground">
                    {formatDuration(scene.durationSec)} · {t("loop")}
                  </p>
                  <button
                    type="button"
                    disabled={full || !canMakeLibrary || makingId !== null}
                    onClick={() => void addLibraryVideo(scene)}
                    className="flex min-h-14 items-center justify-center gap-2 rounded-2xl bg-primary px-3 text-base font-black text-primary-foreground shadow-lg shadow-primary/25 transition hover:brightness-110 disabled:opacity-50"
                  >
                    <Plus className="size-5 shrink-0" aria-hidden="true" />
                    {making ? t("library.making") : t("library.add")}
                  </button>
                </div>
              </li>
            );
          })}
        </ul>
        <p className="text-xs leading-relaxed text-muted-foreground">{t("library.note")}</p>
      </section>

      {clips.length === 0 ? (
        <div className="grid place-items-center gap-2 rounded-2xl border-2 border-dashed border-primary/25 bg-[#fdfaf3] px-4 py-10 text-center">
          <Clapperboard className="size-10 text-primary" aria-hidden="true" />
          <p className="text-base font-black">{t("empty")}</p>
          <p className="text-sm text-muted-foreground">{t("emptyHelp")}</p>
        </div>
      ) : (
        <ul className="grid gap-3">
          {clips.map(({ el, pageIndex: atPage }) => (
            <li key={el.id} className="flex items-center gap-3 rounded-2xl border bg-white p-3 shadow-sm">
              <button
                type="button"
                onClick={() => openClip(el, atPage)}
                className="flex min-w-0 flex-1 items-center gap-3 text-left"
                aria-label={t("open", { name: el.name ?? t("clipName") })}
              >
                {el.poster ? (
                  // Affiche capturée du clip, image de données locale.
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={el.poster} alt="" className="h-14 w-20 shrink-0 rounded-xl object-cover shadow-sm" />
                ) : (
                  <span className="grid h-14 w-20 shrink-0 place-items-center rounded-xl bg-[#052e22] text-white">
                    <Film className="size-6" aria-hidden="true" />
                  </span>
                )}
                <span className="min-w-0">
                  <span className="block truncate text-base font-black">{el.name ?? t("clipName")}</span>
                  <span className="block text-xs font-semibold text-muted-foreground">
                    {t("onPage", { number: atPage + 1 })} · {formatDuration(clipLength(el))}
                    {el.libraryId ? ` · ${t("library.badge")}` : ""}
                    {el.muted ? ` · ${t("mute")}` : ""}
                    {el.loop ? ` · ${t("loop")}` : ""}
                  </span>
                </span>
              </button>
              <button
                type="button"
                aria-label={t("delete", { name: el.name ?? t("clipName") })}
                title={t("delete", { name: el.name ?? t("clipName") })}
                onClick={() => removeClip(el, atPage)}
                className="grid size-11 shrink-0 place-items-center rounded-full text-muted-foreground transition hover:bg-red-50 hover:text-red-600"
              >
                <Trash2 className="size-5" aria-hidden="true" />
              </button>
            </li>
          ))}
        </ul>
      )}

      <section aria-label={t("timeline")} className="grid gap-3 rounded-2xl border bg-white p-4 shadow-sm">
        <div className="flex items-baseline justify-between gap-3">
          <h3 className="text-base font-black">{t("timeline")}</h3>
          <p className="text-sm font-bold text-primary">{t("total", { time: formatDuration(total) })}</p>
        </div>
        <div className="flex gap-1.5 overflow-x-auto pb-1" role="list" aria-label={t("timeline")}>
          {doc.pages.map((p, i) => {
            const seconds = pageDuration(p);
            const hasClip = p.elements.some((el) => el.type === "video" && !el.hidden);
            return (
              <button
                key={p.id}
                type="button"
                role="listitem"
                onClick={() => useStudio.getState().setPage(i)}
                aria-current={i === pageIndex ? "true" : undefined}
                aria-label={t("timelinePage", { number: i + 1, time: formatDuration(seconds) })}
                style={{ flexGrow: Math.max(1, seconds), flexBasis: 56 }}
                className={cn(
                  "grid min-h-14 shrink-0 content-center gap-0.5 rounded-xl border-2 px-2 text-center transition",
                  i === pageIndex
                    ? "border-primary bg-primary text-primary-foreground shadow-md shadow-primary/25"
                    : "border-primary/20 bg-[#fdfaf3] text-foreground hover:border-primary/60",
                  p.hidden && "opacity-45",
                )}
              >
                <span className="flex items-center justify-center gap-1 text-sm font-black">
                  {hasClip && <Film className="size-3.5" aria-hidden="true" />}
                  {i + 1}
                </span>
                <span className={cn("text-xs font-bold", i === pageIndex ? "text-primary-foreground/85" : "text-muted-foreground")}>
                  {formatDuration(seconds)}
                </span>
              </button>
            );
          })}
        </div>
        <SliderField
          label={t("pageDuration", { number: pageIndex + 1 })}
          value={pageDuration(page)}
          min={1}
          max={60}
          step={0.5}
          format={(value) => formatDuration(value)}
          onChange={(value) =>
            change(
              (current) => mapPage(current, pageIndex, (p) => ({ ...p, durationSec: value })),
              { merge: `page-duration-${page.id}` },
            )
          }
        />
        <p className="text-xs leading-relaxed text-muted-foreground">{t("timelineHelp")}</p>

        <div className="grid gap-3 border-t border-primary/10 pt-4">
          <h4 className="text-base font-black">{t("transitionTitle", { number: pageIndex + 1 })}</h4>
          <div className="grid grid-cols-2 gap-2" role="group" aria-label={t("transitionTitle", { number: pageIndex + 1 })}>
            <button
              type="button"
              aria-pressed={page.transition === null}
              onClick={() => change((current) => mapPage(current, pageIndex, (p) => ({ ...p, transition: null })))}
              className={cn(
                "min-h-14 rounded-2xl border-2 px-3 text-base font-black transition",
                page.transition === null ? "border-primary bg-primary text-primary-foreground shadow-md shadow-primary/25" : "border-primary/20 bg-[#fdfaf3] hover:border-primary/60",
              )}
            >
              {t("transitions.none")}
            </button>
            {PAGE_TRANSITION_KINDS.map((kind: PageTransitionKind) => (
              <button
                key={kind}
                type="button"
                aria-pressed={pageTransition(page)?.kind === kind}
                onClick={() =>
                  change((current) =>
                    mapPage(current, pageIndex, (p) => ({
                      ...p,
                      transition: { kind, durationSec: pageTransition(p)?.durationSec ?? 0.6 },
                    })),
                  )
                }
                className={cn(
                  "min-h-14 rounded-2xl border-2 px-3 text-base font-black transition",
                  pageTransition(page)?.kind === kind
                    ? "border-primary bg-primary text-primary-foreground shadow-md shadow-primary/25"
                    : "border-primary/20 bg-[#fdfaf3] hover:border-primary/60",
                )}
              >
                {t(`transitions.${kind}`)}
              </button>
            ))}
          </div>
          {pageTransition(page) && (
            <SliderField
              label={t("transitionDuration")}
              value={pageTransition(page)!.durationSec}
              min={0.2}
              max={2}
              step={0.1}
              format={(value) => `${value.toFixed(1).replace(".", ",")} s`}
              onChange={(value) =>
                change(
                  (current) =>
                    mapPage(current, pageIndex, (p) => ({
                      ...p,
                      transition: { kind: pageTransition(p)?.kind ?? "fade", durationSec: value },
                    })),
                  { merge: `page-transition-${page.id}` },
                )
              }
            />
          )}
          {pageTransition(page) && doc.pages.length > 1 && (
            <button
              type="button"
              onClick={() =>
                change((current) => ({
                  ...current,
                  pages: current.pages.map((p, i) => (i === 0 ? p : { ...p, transition: pageTransition(page) })),
                }))
              }
              className="min-h-14 rounded-2xl border-2 border-primary/30 bg-white px-5 text-base font-black text-primary transition hover:border-primary hover:bg-[#fdfaf3]"
            >
              {t("transitionApplyAll")}
            </button>
          )}
          {pageTransition(page)?.kind === "morph" && (
            <p className="rounded-2xl bg-[#fdfaf3] px-4 py-3 text-sm leading-relaxed">
              {pageIndex === 0
                ? t("morphFirst")
                : t("morphHelp", { count: morphPairCount(doc.pages[pageIndex - 1]!, page) })}
            </p>
          )}
          <p className="text-xs leading-relaxed text-muted-foreground">{t("transitionHelp")}</p>
        </div>

        <div className="grid gap-3 border-t border-primary/10 pt-4">
          <h4 className="text-base font-black">{t("captionTitle", { number: pageIndex + 1 })}</h4>
          <textarea
            value={page.caption?.text ?? ""}
            maxLength={MAX_CAPTION_CHARS}
            rows={2}
            placeholder={t("captionPlaceholder")}
            aria-label={t("captionTitle", { number: pageIndex + 1 })}
            onChange={(event) =>
              change(
                (current) =>
                  mapPage(current, pageIndex, (p) => ({
                    ...p,
                    caption: event.target.value
                      ? { text: event.target.value.slice(0, MAX_CAPTION_CHARS), style: p.caption?.style ?? "band", size: p.caption?.size ?? "m", source: "manual" as const }
                      : undefined,
                  })),
                { merge: `page-caption-${page.id}` },
              )
            }
            className="min-h-14 w-full resize-y rounded-2xl border-2 border-primary/20 bg-[#fdfaf3] px-4 py-3 text-base font-semibold outline-none transition focus:border-primary"
          />
          <div className="grid gap-2 rounded-2xl border-2 border-primary/10 bg-white p-3">
            <div className="grid grid-cols-2 gap-2" role="group" aria-label={t("dictationLang")}>
              {(["fr", "en"] as const).map((lang) => (
                <button
                  key={lang}
                  type="button"
                  disabled={listening}
                  aria-pressed={dictLang === lang}
                  onClick={() => setDictLang(lang)}
                  className={cn(
                    "min-h-14 rounded-2xl border-2 px-3 text-base font-black transition disabled:opacity-50",
                    dictLang === lang
                      ? "border-primary bg-primary text-primary-foreground shadow-md shadow-primary/25"
                      : "border-primary/20 bg-[#fdfaf3] hover:border-primary/60",
                  )}
                >
                  {t(`dictationLangs.${lang}`)}
                </button>
              ))}
            </div>
            <button
              type="button"
              disabled={!canDictate}
              aria-pressed={listening}
              onClick={() => (listening ? stopDictation() : startDictation())}
              className={cn(
                "flex min-h-14 items-center justify-center gap-3 rounded-2xl px-5 text-base font-black shadow-lg transition disabled:opacity-50",
                listening
                  ? "bg-[#b45309] text-white shadow-[#b45309]/25"
                  : "bg-primary text-primary-foreground shadow-primary/25 hover:brightness-110",
              )}
            >
              {listening ? <Square className="size-6" aria-hidden="true" /> : <Mic className="size-6" aria-hidden="true" />}
              {listening ? t("dictationStop") : t("dictationStart")}
            </button>
            {listening && (
              <p role="status" className="text-sm font-semibold leading-relaxed text-[#052e22]">
                {interim || t("dictationListening")}
              </p>
            )}
            {!canDictate && <p className="text-xs leading-relaxed text-muted-foreground">{t("dictationUnsupported")}</p>}
            {dictError && (
              <p role="alert" className="text-sm font-semibold leading-relaxed text-[#b45309]">
                {dictError}
              </p>
            )}
            {page.caption?.source === "dictation" && (
              <p className="text-xs leading-relaxed text-muted-foreground">{t("dictationDone")}</p>
            )}
            <p className="text-xs leading-relaxed text-muted-foreground">{t("dictationHelp")}</p>
          </div>
          <div className="grid grid-cols-3 gap-2" role="group" aria-label={t("captionStyle")}>
            {PAGE_CAPTION_STYLES.map((style: PageCaptionStyle) => (
              <button
                key={style}
                type="button"
                aria-pressed={(page.caption?.style ?? "band") === style}
                onClick={() =>
                  change((current) =>
                    mapPage(current, pageIndex, (p) => ({
                      ...p,
                      caption: { ...p.caption, text: p.caption?.text ?? "", style, size: p.caption?.size ?? "m" },
                    })),
                  )
                }
                className={cn(
                  "min-h-14 rounded-2xl border-2 px-2 text-base font-black transition",
                  (page.caption?.style ?? "band") === style
                    ? "border-primary bg-primary text-primary-foreground shadow-md shadow-primary/25"
                    : "border-primary/20 bg-[#fdfaf3] hover:border-primary/60",
                )}
              >
                {t(`captionStyles.${style}`)}
              </button>
            ))}
          </div>
          <div className="grid grid-cols-2 gap-2" role="group" aria-label={t("captionSize")}>
            {(["m", "l"] as const).map((size) => (
              <button
                key={size}
                type="button"
                aria-pressed={(page.caption?.size ?? "m") === size}
                onClick={() =>
                  change((current) =>
                    mapPage(current, pageIndex, (p) => ({
                      ...p,
                      caption: { ...p.caption, text: p.caption?.text ?? "", style: p.caption?.style ?? "band", size },
                    })),
                  )
                }
                className={cn(
                  "min-h-14 rounded-2xl border-2 px-3 text-base font-black transition",
                  (page.caption?.size ?? "m") === size
                    ? "border-primary bg-primary text-primary-foreground shadow-md shadow-primary/25"
                    : "border-primary/20 bg-[#fdfaf3] hover:border-primary/60",
                )}
              >
                {t(`captionSizes.${size}`)}
              </button>
            ))}
          </div>
          {pageCaption(page) && (
            <button
              type="button"
              onClick={() => change((current) => mapPage(current, pageIndex, (p) => ({ ...p, caption: undefined })))}
              className="min-h-14 rounded-2xl border-2 border-primary/30 bg-white px-5 text-base font-black text-primary transition hover:border-primary hover:bg-[#fdfaf3]"
            >
              {t("captionRemove")}
            </button>
          )}
          <p className="text-xs leading-relaxed text-muted-foreground">{t("captionHelp")}</p>
        </div>
      </section>

      <p className="text-xs leading-relaxed text-muted-foreground">{t("rights")}</p>
    </div>
  );
}
