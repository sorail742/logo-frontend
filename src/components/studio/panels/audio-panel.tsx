"use client";

import { useEffect, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { AudioLines, Megaphone, Mic, Music, Pause, Play, Repeat, Square, Trash2, Upload, Volume2, VolumeX } from "lucide-react";
import { toast } from "sonner";
import { AUDIO_ACCEPT, blobToAudioDataUrl, formatDuration, playTrack, probeDuration } from "@/lib/studio/audio";
import { LIBRARY_SOUNDS, librarySoundSrc, type LibrarySound } from "@/lib/studio/audio-library";
import { mapPage, newId } from "@/lib/studio/doc";
import { MAX_AUDIO_TRACKS, MAX_VOICE_CHARS, type AudioKind, type AudioTrack, type PageVoice, type PageVoiceLang } from "@/lib/studio/types";
import { pageDuration } from "@/lib/studio/video";
import { estimateVoiceSec, pageVoice, speakVoice, stopVoice, voiceSupported } from "@/lib/studio/voice";
import { useStudio } from "@/stores/studio";
import { cn } from "@/lib/utils";
import { SliderField } from "../fields";

// Audio et voix off façon Canva, inclus sans mur payant : enregistrer sa voix
// sur la page courante, importer une musique ou un son, régler volume,
// rognage et boucle. Jouée en présentation, jointe aux exports ZIP.

const KINDS: AudioKind[] = ["voice", "music", "sound"];

export function AudioPanel() {
  const t = useTranslations("studio.audio");
  const doc = useStudio((s) => s.doc);
  const pageIndex = useStudio((s) => s.pageIndex);
  const change = useStudio((s) => s.change);
  const fileInput = useRef<HTMLInputElement>(null);
  const recorder = useRef<MediaRecorder | null>(null);
  const chunks = useRef<Blob[]>([]);
  const startedAt = useRef(0);
  const preview = useRef<{ id: string; audio: HTMLAudioElement } | null>(null);
  const [recording, setRecording] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const [playingId, setPlayingId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [speaking, setSpeaking] = useState(false);

  const tracks = doc?.audio ?? [];
  const page = doc?.pages[pageIndex];
  const full = tracks.length >= MAX_AUDIO_TRACKS;

  useEffect(() => {
    if (!recording) return undefined;
    const timer = setInterval(() => setElapsed((Date.now() - startedAt.current) / 1000), 250);
    return () => clearInterval(timer);
  }, [recording]);

  useEffect(
    () => () => {
      preview.current?.audio.pause();
      stopVoice();
      recorder.current?.stream.getTracks().forEach((track) => track.stop());
    },
    [],
  );

  if (!doc || !page) return null;

  const addTrack = (track: AudioTrack) => {
    change((current) => ({ ...current, audio: [...(current.audio ?? []), track].slice(0, MAX_AUDIO_TRACKS) }));
    toast.success(t("added"));
  };

  const patchTrack = (id: string, patch: Partial<AudioTrack>, merge = false) => {
    change(
      (current) => ({
        ...current,
        audio: (current.audio ?? []).map((track) => (track.id === id ? { ...track, ...patch } : track)),
      }),
      merge ? { merge: `audio-${id}` } : "push",
    );
  };

  const stopPreview = () => {
    preview.current?.audio.pause();
    preview.current = null;
    setPlayingId(null);
  };

  const togglePreview = (track: AudioTrack) => {
    if (playingId === track.id) {
      stopPreview();
      return;
    }
    stopPreview();
    const audio = playTrack(track);
    preview.current = { id: track.id, audio };
    setPlayingId(track.id);
    audio.addEventListener("ended", () => setPlayingId((id) => (id === track.id ? null : id)));
    audio.addEventListener("pause", () => {
      if (!audio.loop) setPlayingId((id) => (id === track.id ? null : id));
    });
  };

  const startRecording = async () => {
    if (full || recording) return;
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mimeType = ["audio/webm;codecs=opus", "audio/webm", "audio/mp4", "audio/ogg;codecs=opus"].find((type) =>
        MediaRecorder.isTypeSupported(type),
      );
      const media = new MediaRecorder(stream, mimeType ? { mimeType } : undefined);
      chunks.current = [];
      media.ondataavailable = (event) => {
        if (event.data.size) chunks.current.push(event.data);
      };
      media.onstop = () => {
        stream.getTracks().forEach((track) => track.stop());
        setRecording(false);
        const seconds = Math.max(0.1, Math.round(((Date.now() - startedAt.current) / 1000) * 10) / 10);
        const blob = new Blob(chunks.current, { type: media.mimeType || "audio/webm" });
        void (async () => {
          setBusy(true);
          try {
            const src = await blobToAudioDataUrl(blob);
            const durationSec = Math.min(600, Math.max(seconds, await probeDuration(src).catch(() => seconds)));
            addTrack({
              id: newId(),
              name: t("voiceName", { number: pageIndex + 1 }),
              kind: "voice",
              src,
              durationSec,
              volume: 1,
              pageId: page.id,
            });
          } catch {
            toast.error(t("failed"));
          } finally {
            setBusy(false);
          }
        })();
      };
      recorder.current = media;
      startedAt.current = Date.now();
      setElapsed(0);
      media.start();
      setRecording(true);
    } catch {
      toast.error(t("micDenied"));
    }
  };

  const toggleLibraryPreview = (sound: LibrarySound) => {
    const id = `library-${sound.id}`;
    if (playingId === id) {
      stopPreview();
      return;
    }
    const src = librarySoundSrc(sound.id);
    if (!src) return;
    stopPreview();
    const audio = new Audio(src);
    preview.current = { id, audio };
    setPlayingId(id);
    audio.addEventListener("ended", () => setPlayingId((current) => (current === id ? null : current)));
    void audio.play().catch(() => setPlayingId(null));
  };

  const addLibrarySound = (sound: LibrarySound) => {
    if (full) return;
    const src = librarySoundSrc(sound.id);
    if (!src) return;
    stopPreview();
    addTrack({
      id: newId(),
      name: t(`library.names.${sound.id}`),
      kind: sound.kind,
      src,
      durationSec: sound.durationSec,
      volume: sound.kind === "music" ? 0.7 : 0.9,
      loop: sound.loop || undefined,
    });
  };

  const importFile = async (file: File | undefined) => {
    if (!file || full) return;
    setBusy(true);
    try {
      const src = await blobToAudioDataUrl(file);
      const durationSec = await probeDuration(src);
      addTrack({
        id: newId(),
        name: file.name.replace(/\.[^.]+$/, "").slice(0, 120) || t("musicName"),
        kind: "music",
        src,
        durationSec,
        volume: 0.8,
      });
    } catch (error) {
      toast.error(error instanceof Error && error.message === "size" ? t("tooLarge") : t("failed"));
    } finally {
      setBusy(false);
    }
  };

  const voice = pageVoice(page);
  const voiceDraft: PageVoice = page.voice ?? { text: "", lang: "fr", rate: 1, pitch: 1 };
  const patchVoice = (patch: Partial<PageVoice>, merge = false) => {
    change(
      (current) =>
        mapPage(current, pageIndex, (p) => {
          const next = { ...(p.voice ?? { text: "", lang: "fr" as PageVoiceLang, rate: 1, pitch: 1 }), ...patch };
          return { ...p, voice: { ...next, text: next.text.slice(0, MAX_VOICE_CHARS) } };
        }),
      merge ? { merge: `page-voice-${page.id}` } : "push",
    );
  };
  const toggleSpeak = () => {
    if (speaking) {
      stopVoice();
      setSpeaking(false);
      return;
    }
    if (!voice) return;
    stopPreview();
    if (speakVoice(voice, () => setSpeaking(false))) setSpeaking(true);
    else toast.error(t("synth.unsupported"));
  };

  return (
    <div className="grid gap-4">
      <p className="text-sm leading-relaxed text-muted-foreground">{t("help")}</p>

      {recording ? (
        <button
          type="button"
          onClick={() => recorder.current?.stop()}
          className="flex min-h-14 items-center justify-center gap-3 rounded-2xl bg-red-600 px-5 text-base font-black text-white shadow-lg shadow-red-600/25 transition hover:bg-red-700"
        >
          <span className="size-3 animate-pulse rounded-full bg-white motion-reduce:animate-none" aria-hidden="true" />
          {t("stopRecording", { time: formatDuration(elapsed) })}
          <Square className="size-5" aria-hidden="true" />
        </button>
      ) : (
        <button
          type="button"
          disabled={full || busy}
          onClick={() => void startRecording()}
          className="flex min-h-14 items-center justify-center gap-3 rounded-2xl bg-primary px-5 text-base font-black text-primary-foreground shadow-lg shadow-primary/25 transition hover:brightness-110 disabled:opacity-50"
        >
          <Mic className="size-6" aria-hidden="true" />
          {t("record", { number: pageIndex + 1 })}
        </button>
      )}

      <button
        type="button"
        disabled={full || busy || recording}
        onClick={() => fileInput.current?.click()}
        className="flex min-h-14 items-center justify-center gap-3 rounded-2xl border-2 border-primary/30 bg-white px-5 text-base font-black text-primary transition hover:border-primary hover:bg-primary/5 disabled:opacity-50"
      >
        <Upload className="size-6" aria-hidden="true" />
        {t("import")}
      </button>
      <input
        ref={fileInput}
        type="file"
        accept={AUDIO_ACCEPT}
        className="sr-only"
        aria-label={t("import")}
        onChange={(event) => {
          void importFile(event.target.files?.[0]);
          event.target.value = "";
        }}
      />
      <p className="text-xs leading-relaxed text-muted-foreground">{full ? t("full", { max: MAX_AUDIO_TRACKS }) : t("limits", { max: MAX_AUDIO_TRACKS })}</p>

      <section className="grid gap-3 rounded-2xl border bg-white p-4 shadow-sm" aria-label={t("synth.title")}>
        <div>
          <h3 className="flex items-center gap-2 text-lg font-black">
            <Megaphone className="size-6 text-primary" aria-hidden="true" />
            {t("synth.title", { number: pageIndex + 1 })}
          </h3>
          <p className="mt-1 text-sm leading-relaxed text-muted-foreground">{t("synth.help")}</p>
        </div>
        <textarea
          value={voiceDraft.text}
          maxLength={MAX_VOICE_CHARS}
          rows={3}
          placeholder={t("synth.placeholder")}
          aria-label={t("synth.title", { number: pageIndex + 1 })}
          onChange={(event) => patchVoice({ text: event.target.value }, true)}
          className="min-h-14 w-full resize-y rounded-2xl border-2 border-primary/20 bg-[#fdfaf3] px-4 py-3 text-base font-semibold outline-none transition focus:border-primary"
        />
        {!voice && page.caption?.text?.trim() && (
          <button
            type="button"
            onClick={() => patchVoice({ text: page.caption!.text.slice(0, MAX_VOICE_CHARS) })}
            className="min-h-14 rounded-2xl border-2 border-primary/30 bg-white px-5 text-base font-black text-primary transition hover:border-primary hover:bg-[#fdfaf3]"
          >
            {t("synth.useCaption")}
          </button>
        )}
        <div className="grid grid-cols-2 gap-2" role="group" aria-label={t("synth.lang")}>
          {(["fr", "en"] as PageVoiceLang[]).map((lang) => (
            <button
              key={lang}
              type="button"
              aria-pressed={voiceDraft.lang === lang}
              onClick={() => patchVoice({ lang })}
              className={cn(
                "min-h-14 rounded-2xl border-2 px-3 text-base font-black transition",
                voiceDraft.lang === lang
                  ? "border-primary bg-primary text-primary-foreground shadow-md shadow-primary/25"
                  : "border-primary/20 bg-[#fdfaf3] hover:border-primary/60",
              )}
            >
              {t(`synth.langs.${lang}`)}
            </button>
          ))}
        </div>
        <SliderField
          label={t("synth.rate")}
          value={Math.round(voiceDraft.rate * 100)}
          min={50}
          max={150}
          format={(value) => `${value} %`}
          onChange={(value) => patchVoice({ rate: value / 100 }, true)}
        />
        <SliderField
          label={t("synth.pitch")}
          value={Math.round(voiceDraft.pitch * 100)}
          min={50}
          max={150}
          format={(value) => `${value} %`}
          onChange={(value) => patchVoice({ pitch: value / 100 }, true)}
        />
        {voice && (
          <p className="text-sm font-semibold text-muted-foreground" role="status">
            {t("synth.estimate", { seconds: estimateVoiceSec(voice).toFixed(1), page: pageDuration(page).toFixed(1) })}
            {estimateVoiceSec(voice) > pageDuration(page) ? ` ${t("synth.tooLong")}` : ""}
          </p>
        )}
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            disabled={!voice}
            onClick={toggleSpeak}
            className="flex min-h-14 flex-1 items-center justify-center gap-3 rounded-2xl bg-primary px-5 text-base font-black text-primary-foreground shadow-lg shadow-primary/25 transition hover:brightness-110 disabled:opacity-50"
          >
            {speaking ? <Square className="size-6" aria-hidden="true" /> : <Play className="size-6" aria-hidden="true" />}
            {speaking ? t("synth.stop") : t("synth.listen")}
          </button>
          {voice && (
            <button
              type="button"
              onClick={() => {
                stopVoice();
                setSpeaking(false);
                change((current) => mapPage(current, pageIndex, (p) => ({ ...p, voice: undefined })));
              }}
              className="min-h-14 rounded-2xl border-2 border-primary/30 bg-white px-5 text-base font-black text-primary transition hover:border-primary hover:bg-[#fdfaf3]"
            >
              {t("synth.remove")}
            </button>
          )}
        </div>
        {!voiceSupported() && <p className="text-sm font-semibold text-amber-700">{t("synth.unsupported")}</p>}
      </section>

      <section className="grid gap-3 rounded-2xl border bg-white p-4 shadow-sm" aria-label={t("library.title")}>
        <div>
          <h3 className="text-lg font-black">{t("library.title")}</h3>
          <p className="mt-1 text-sm leading-relaxed text-muted-foreground">{t("library.help")}</p>
        </div>
        <ul className="grid gap-2">
          {LIBRARY_SOUNDS.map((sound) => {
            const name = t(`library.names.${sound.id}`);
            const playing = playingId === `library-${sound.id}`;
            return (
              <li key={sound.id} className="flex flex-wrap items-center gap-3 rounded-2xl bg-[#fdfaf3] p-2">
                <button
                  type="button"
                  onClick={() => toggleLibraryPreview(sound)}
                  aria-label={playing ? t("pause") : t("play", { name })}
                  className="grid size-14 shrink-0 place-items-center rounded-full bg-primary text-primary-foreground shadow-md shadow-primary/25 transition hover:brightness-110"
                >
                  {playing ? <Pause className="size-6" aria-hidden="true" /> : <Play className="size-6" aria-hidden="true" />}
                </button>
                <div className="min-w-0 flex-1">
                  <p className="text-base font-black">{name}</p>
                  <p className="text-xs font-semibold text-muted-foreground">
                    {t(`kinds.${sound.kind}`)} · {formatDuration(sound.durationSec)}
                    {sound.loop ? ` · ${t("library.loop")}` : ""}
                  </p>
                </div>
                <button
                  type="button"
                  disabled={full}
                  onClick={() => addLibrarySound(sound)}
                  className="min-h-14 shrink-0 rounded-full border-2 border-primary/30 bg-white px-5 text-base font-black text-primary transition hover:border-primary hover:bg-primary/5 disabled:opacity-50"
                >
                  {t("library.add")}
                </button>
              </li>
            );
          })}
        </ul>
      </section>

      {tracks.length === 0 ? (
        <div className="grid place-items-center gap-2 rounded-2xl border-2 border-dashed border-primary/25 bg-[#fdfaf3] px-4 py-10 text-center">
          <AudioLines className="size-10 text-primary" aria-hidden="true" />
          <p className="text-base font-black">{t("empty")}</p>
          <p className="text-sm text-muted-foreground">{t("emptyHelp")}</p>
        </div>
      ) : (
        <ul className="grid gap-3">
          {tracks.map((track) => {
            const trackPage = track.pageId ? doc.pages.findIndex((p) => p.id === track.pageId) : -1;
            const playing = playingId === track.id;
            return (
              <li key={track.id} className="grid gap-3 rounded-2xl border bg-white p-4 shadow-sm">
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    onClick={() => togglePreview(track)}
                    aria-label={playing ? t("pause") : t("play", { name: track.name })}
                    className="grid size-14 shrink-0 place-items-center rounded-full bg-primary text-primary-foreground shadow-md shadow-primary/25 transition hover:brightness-110"
                  >
                    {playing ? <Pause className="size-6" aria-hidden="true" /> : <Play className="size-6" aria-hidden="true" />}
                  </button>
                  <div className="min-w-0 flex-1">
                    <input
                      value={track.name}
                      maxLength={120}
                      aria-label={t("name")}
                      onChange={(event) => patchTrack(track.id, { name: event.target.value }, true)}
                      className="h-11 w-full min-w-0 rounded-xl border bg-white px-3 text-base font-bold outline-none focus:border-primary"
                    />
                    <p className="mt-1 flex items-center gap-1.5 text-xs font-semibold text-muted-foreground">
                      {track.kind === "music" ? <Music className="size-3.5" aria-hidden="true" /> : <Mic className="size-3.5" aria-hidden="true" />}
                      {t(`kinds.${track.kind}`)} · {formatDuration(track.durationSec)} ·{" "}
                      {trackPage >= 0 ? t("onPage", { number: trackPage + 1 }) : t("everywhere")}
                    </p>
                  </div>
                  <button
                    type="button"
                    aria-label={t("delete", { name: track.name })}
                    title={t("delete", { name: track.name })}
                    onClick={() => {
                      stopPreview();
                      change((current) => ({ ...current, audio: (current.audio ?? []).filter((item) => item.id !== track.id) }));
                      toast.success(t("deleted"));
                    }}
                    className="grid size-11 shrink-0 place-items-center rounded-full text-muted-foreground transition hover:bg-red-50 hover:text-red-600"
                  >
                    <Trash2 className="size-5" aria-hidden="true" />
                  </button>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <label className="grid gap-1 text-xs font-bold text-muted-foreground">
                    {t("kind")}
                    <select
                      value={track.kind}
                      onChange={(event) => patchTrack(track.id, { kind: event.target.value as AudioKind })}
                      className="h-11 rounded-xl border bg-white px-2 text-sm font-semibold text-foreground"
                    >
                      {KINDS.map((kind) => (
                        <option key={kind} value={kind}>
                          {t(`kinds.${kind}`)}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="grid gap-1 text-xs font-bold text-muted-foreground">
                    {t("scope")}
                    <select
                      value={track.pageId ?? ""}
                      onChange={(event) => patchTrack(track.id, { pageId: event.target.value || undefined })}
                      className="h-11 rounded-xl border bg-white px-2 text-sm font-semibold text-foreground"
                    >
                      <option value="">{t("everywhere")}</option>
                      {doc.pages.map((p, i) => (
                        <option key={p.id} value={p.id}>
                          {t("onPage", { number: i + 1 })}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>

                <SliderField
                  label={t("volume")}
                  value={Math.round(track.volume * 100)}
                  min={0}
                  max={100}
                  format={(value) => `${value} %`}
                  onChange={(value) => patchTrack(track.id, { volume: value / 100 }, true)}
                />
                <SliderField
                  label={t("start")}
                  value={track.startSec ?? 0}
                  min={0}
                  max={Math.max(0, track.durationSec - 0.1)}
                  step={0.1}
                  format={(value) => formatDuration(value)}
                  onChange={(value) =>
                    patchTrack(
                      track.id,
                      { startSec: value || undefined, endSec: track.endSec && track.endSec <= value ? undefined : track.endSec },
                      true,
                    )
                  }
                />
                <SliderField
                  label={t("end")}
                  value={track.endSec ?? track.durationSec}
                  min={Math.min(track.durationSec, (track.startSec ?? 0) + 0.1)}
                  max={track.durationSec}
                  step={0.1}
                  format={(value) => formatDuration(value)}
                  onChange={(value) => patchTrack(track.id, { endSec: value >= track.durationSec ? undefined : value }, true)}
                />

                <div className="flex gap-2">
                  <button
                    type="button"
                    aria-pressed={!!track.muted}
                    onClick={() => patchTrack(track.id, { muted: !track.muted })}
                    className={cn(
                      "flex min-h-11 flex-1 items-center justify-center gap-2 rounded-full border px-3 text-sm font-black transition",
                      track.muted ? "border-amber-500 bg-amber-50 text-amber-700" : "bg-white text-muted-foreground hover:border-primary hover:text-primary",
                    )}
                  >
                    {track.muted ? <VolumeX className="size-4" aria-hidden="true" /> : <Volume2 className="size-4" aria-hidden="true" />}
                    {t("mute")}
                  </button>
                  <button
                    type="button"
                    aria-pressed={!!track.loop}
                    onClick={() => patchTrack(track.id, { loop: !track.loop })}
                    className={cn(
                      "flex min-h-11 flex-1 items-center justify-center gap-2 rounded-full border px-3 text-sm font-black transition",
                      track.loop ? "border-primary bg-primary/10 text-primary" : "bg-white text-muted-foreground hover:border-primary hover:text-primary",
                    )}
                  >
                    <Repeat className="size-4" aria-hidden="true" />
                    {t("loop")}
                  </button>
                </div>
              </li>
            );
          })}
        </ul>
      )}
      <p className="text-xs leading-relaxed text-muted-foreground">{t("rights")}</p>
    </div>
  );
}
