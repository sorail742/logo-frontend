import { MAX_AUDIO_BYTES, type AudioTrack, type DesignDoc } from "./types";

// Audio du Studio : voix off, musique et sons, inclus sans mur payant.
// Mêmes bornes que le serveur (render/design-doc.ts) : 6 pistes, 3 Mo par
// piste, types MP3/M4A/OGG/WebM/WAV, durée 0,1 à 600 s.

export const AUDIO_ACCEPT = "audio/mpeg,audio/mp4,audio/ogg,audio/webm,audio/wav,audio/x-wav,.mp3,.m4a,.ogg,.webm,.wav";
const AUDIO_TYPES = new Set(["audio/mpeg", "audio/mp4", "audio/ogg", "audio/webm", "audio/wav", "audio/x-wav"]);

/** Type audio accepté, paramètres de codec retirés (MediaRecorder). */
export function audioMime(type: string): string | null {
  const base = type.split(";")[0]!.trim().toLowerCase();
  return AUDIO_TYPES.has(base) ? base : null;
}

export function audioExtension(track: Pick<AudioTrack, "src">): string {
  const mime = /^data:audio\/([\w-]+)/.exec(track.src)?.[1];
  return { mpeg: "mp3", mp4: "m4a", ogg: "ogg", webm: "webm", wav: "wav", "x-wav": "wav" }[mime ?? ""] ?? "audio";
}

/** Durée lisible « 1:05 » pour les pistes et l'enregistrement. */
export function formatDuration(seconds: number): string {
  const total = Math.max(0, Math.round(seconds));
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, "0")}`;
}

/** Pistes jouées sur une page : sa voix off et les pistes de toute la création. */
export function tracksForPage(doc: DesignDoc, pageId: string | undefined): AudioTrack[] {
  return (doc.audio ?? []).filter((track) => !track.pageId || track.pageId === pageId);
}

/** Blob en data URL normalisée (type sans codec), refusée au-delà de la borne. */
export function blobToAudioDataUrl(blob: Blob): Promise<string> {
  const mime = audioMime(blob.type);
  if (!mime) return Promise.reject(new Error("type"));
  if (blob.size > MAX_AUDIO_BYTES) return Promise.reject(new Error("size"));
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("read"));
    reader.onload = () => {
      const raw = String(reader.result ?? "");
      const payload = raw.split(",")[1] ?? "";
      if (!payload) reject(new Error("read"));
      else resolve(`data:${mime};base64,${payload}`);
    };
    reader.readAsDataURL(blob);
  });
}

/**
 * Durée réelle d'un fichier audio, mesurée par le navigateur.
 * Les WebM d'enregistrement annoncent parfois l'infini : on cherche alors
 * la fin pour forcer le calcul, avec un délai borné.
 */
export function probeDuration(src: string): Promise<number> {
  return new Promise((resolve, reject) => {
    const audio = new Audio();
    const timer = setTimeout(() => reject(new Error("duration")), 8000);
    const done = (value: number) => {
      clearTimeout(timer);
      if (Number.isFinite(value) && value >= 0.1 && value <= 600) resolve(Math.round(value * 10) / 10);
      else reject(new Error("duration"));
    };
    audio.onerror = () => {
      clearTimeout(timer);
      reject(new Error("duration"));
    };
    audio.onloadedmetadata = () => {
      if (Number.isFinite(audio.duration)) done(audio.duration);
      else {
        audio.ontimeupdate = () => {
          audio.ontimeupdate = null;
          done(audio.duration);
        };
        audio.currentTime = Number.MAX_SAFE_INTEGER;
      }
    };
    audio.src = src;
  });
}

/**
 * Joue une piste en respectant volume, silence, boucle et rognage.
 * Retourne l'élément audio pour l'arrêter ; la lecture peut être refusée
 * par le navigateur (autoplay), à l'appelant de l'ignorer proprement.
 */
export function playTrack(track: AudioTrack): HTMLAudioElement {
  const audio = new Audio(track.src);
  audio.volume = Math.min(1, Math.max(0, track.volume));
  audio.muted = !!track.muted;
  audio.loop = !!track.loop;
  const start = track.startSec ?? 0;
  const end = track.endSec ?? track.durationSec;
  audio.addEventListener("loadedmetadata", () => {
    if (start > 0) audio.currentTime = start;
  });
  audio.addEventListener("timeupdate", () => {
    if (audio.currentTime >= end) {
      if (track.loop) audio.currentTime = start;
      else audio.pause();
    }
  });
  void audio.play().catch(() => undefined);
  return audio;
}
