import type { AudioKind } from "./types";

// Bibliothèque audio Marka, incluse sans mur payant : sons et musiques
// originaux synthétisés sur l'appareil (aucun fichier tiers, aucun droit à
// vérifier), encodés en WAV réel. La piste ajoutée est une piste ordinaire :
// présentation, rognage, boucle et exports ZIP la traitent comme les autres.
// Le serveur vérifie l'en-tête WAV et la durée réelle avant de l'accepter.

export interface LibrarySound {
  id: string;
  kind: Extract<AudioKind, "music" | "sound">;
  durationSec: number;
  loop?: boolean;
}

const RATE = 22050;

type Samples = Float32Array;

function tone(buf: Samples, freq: number, start: number, dur: number, gain: number, decay = 3) {
  const from = Math.floor(start * RATE);
  const count = Math.min(buf.length - from, Math.floor(dur * RATE));
  for (let i = 0; i < count; i += 1) {
    const t = i / RATE;
    const env = Math.min(1, t / 0.008) * Math.exp(-decay * t);
    buf[from + i] += gain * env * (Math.sin(2 * Math.PI * freq * t) + 0.35 * Math.sin(4 * Math.PI * freq * t));
  }
}

function sweep(buf: Samples, fromHz: number, toHz: number, start: number, dur: number, gain: number) {
  const from = Math.floor(start * RATE);
  const count = Math.min(buf.length - from, Math.floor(dur * RATE));
  let phase = 0;
  for (let i = 0; i < count; i += 1) {
    const t = i / RATE;
    phase += (2 * Math.PI * (fromHz + ((toHz - fromHz) * i) / count)) / RATE;
    const env = Math.sin((Math.PI * i) / count) ** 2;
    buf[from + i] += gain * env * Math.sin(phase) * Math.exp(-1.2 * t);
  }
}

/** Bruit déterministe (graine fixe) : même son à chaque génération. */
function noise(buf: Samples, start: number, dur: number, gain: number, seed: number, smooth: number) {
  const from = Math.floor(start * RATE);
  const count = Math.min(buf.length - from, Math.floor(dur * RATE));
  let state = seed >>> 0 || 1;
  let last = 0;
  for (let i = 0; i < count; i += 1) {
    state = (state * 1664525 + 1013904223) >>> 0;
    const white = state / 0xffffffff - 0.5;
    last += smooth * (white - last);
    const env = Math.min(1, i / (0.01 * RATE)) * Math.exp(-2.5 * (i / RATE));
    buf[from + i] += gain * env * last * 2;
  }
}

function drum(buf: Samples, start: number, gain: number) {
  sweep(buf, 160, 55, start, 0.35, gain);
  noise(buf, start, 0.08, gain * 0.25, 12345 + Math.floor(start * 100), 0.6);
}

const BUILDERS: Record<string, { meta: LibrarySound; build: (buf: Samples) => void }> = {
  jingle: {
    meta: { id: "jingle", kind: "music", durationSec: 3.2 },
    build(buf) {
      // Mélodie pentatonique originale, timbre marimba doux.
      [523.25, 659.25, 783.99, 1046.5, 783.99, 1046.5].forEach((f, i) => tone(buf, f, i * 0.32, 1.1, 0.5, 3.5));
      tone(buf, 261.63, 0, 2.6, 0.22, 1.2);
      tone(buf, 392, 0.64, 2.2, 0.18, 1.2);
    },
  },
  boutique: {
    meta: { id: "boutique", kind: "music", durationSec: 8, loop: true },
    build(buf) {
      // Boucle douce : arpèges de deux accords, retour sans couture audible.
      const chords = [
        [261.63, 329.63, 392, 523.25],
        [220, 261.63, 329.63, 440],
        [174.61, 220, 261.63, 349.23],
        [196, 246.94, 293.66, 392],
      ];
      chords.forEach((chord, bar) => {
        chord.forEach((f, i) => tone(buf, f, bar * 2 + i * 0.5, 1.6, 0.34, 1.8));
        tone(buf, chord[0]! / 2, bar * 2, 2, 0.2, 0.9);
      });
    },
  },
  marche: {
    meta: { id: "marche", kind: "music", durationSec: 8, loop: true },
    build(buf) {
      // Boucle rythmée : tambour, shaker et notes courtes.
      for (let beat = 0; beat < 16; beat += 1) {
        const at = beat * 0.5;
        if (beat % 2 === 0) drum(buf, at, 0.55);
        noise(buf, at + 0.25, 0.12, 0.16, 777 + beat, 0.9);
        if (beat % 4 === 2) tone(buf, 659.25, at, 0.4, 0.3, 5);
        if (beat % 8 === 6) tone(buf, 783.99, at, 0.4, 0.3, 5);
      }
    },
  },
  notification: {
    meta: { id: "notification", kind: "sound", durationSec: 1.2 },
    build(buf) {
      tone(buf, 880, 0, 0.7, 0.5, 4);
      tone(buf, 1318.5, 0.22, 0.9, 0.5, 4);
    },
  },
  cloche: {
    meta: { id: "cloche", kind: "sound", durationSec: 2.4 },
    build(buf) {
      [1567.98, 2093, 2637].forEach((f, i) => tone(buf, f, 0, 2.2, 0.34 / (i + 1), 2.2));
      tone(buf, 1567.98, 0.9, 1.4, 0.22, 2.6);
    },
  },
  pop: {
    meta: { id: "pop", kind: "sound", durationSec: 0.5 },
    build(buf) {
      sweep(buf, 420, 980, 0, 0.18, 0.6);
    },
  },
  balayage: {
    meta: { id: "balayage", kind: "sound", durationSec: 1.4 },
    build(buf) {
      noise(buf, 0, 1.3, 0.55, 4242, 0.08);
      sweep(buf, 300, 1200, 0.1, 1.1, 0.12);
    },
  },
  applaudissements: {
    meta: { id: "applaudissements", kind: "sound", durationSec: 3 },
    build(buf) {
      for (let i = 0; i < 42; i += 1) {
        noise(buf, (i * 0.065) % 2.6, 0.09, 0.3, 9000 + i * 131, 0.75);
      }
    },
  },
};

export const LIBRARY_SOUNDS: LibrarySound[] = Object.values(BUILDERS).map((entry) => entry.meta);

function encodeWav(buf: Samples): string {
  let peak = 0;
  for (const value of buf) peak = Math.max(peak, Math.abs(value));
  const scale = peak > 0 ? 0.89 / peak : 1;
  const bytes = new Uint8Array(44 + buf.length * 2);
  const view = new DataView(bytes.buffer);
  const writeText = (offset: number, text: string) => {
    for (let i = 0; i < text.length; i += 1) view.setUint8(offset + i, text.charCodeAt(i));
  };
  writeText(0, "RIFF");
  view.setUint32(4, 36 + buf.length * 2, true);
  writeText(8, "WAVEfmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, RATE, true);
  view.setUint32(28, RATE * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeText(36, "data");
  view.setUint32(40, buf.length * 2, true);
  buf.forEach((value, i) => view.setInt16(44 + i * 2, Math.round(Math.max(-1, Math.min(1, value * scale)) * 32767), true));
  let binary = "";
  for (let i = 0; i < bytes.length; i += 8192) binary += String.fromCharCode(...bytes.subarray(i, i + 8192));
  return `data:audio/wav;base64,${btoa(binary)}`;
}

const cache = new Map<string, string>();

/** WAV réel du son de bibliothèque, généré une fois puis gardé en mémoire. */
export function librarySoundSrc(id: string): string | null {
  const entry = BUILDERS[id];
  if (!entry) return null;
  const cached = cache.get(id);
  if (cached) return cached;
  const buf = new Float32Array(Math.round(entry.meta.durationSec * RATE));
  entry.build(buf);
  const src = encodeWav(buf);
  cache.set(id, src);
  return src;
}
