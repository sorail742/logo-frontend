import { MAX_VIDEO_BYTES, type LibraryVideoId } from "./types";
import { pickVideoMime } from "./video-export";

// Bibliothèque vidéo Marka, incluse sans mur payant : fonds animés originaux
// dessinés et encodés sur l'appareil (aucun fichier tiers, aucun droit à
// vérifier, aucun texte inventé). Le clip ajouté est un clip ordinaire :
// canevas, présentation, rognage, boucle et exports le traitent comme les
// autres. Boucle sans couture : chaque scène est périodique sur sa durée.

export interface LibraryVideo {
  id: LibraryVideoId;
  durationSec: number;
}

export const LIBRARY_VIDEOS: LibraryVideo[] = [
  { id: "vagues", durationSec: 4 },
  { id: "confettis", durationSec: 4 },
  { id: "soleil", durationSec: 4 },
  { id: "rubans", durationSec: 4 },
  { id: "feuilles", durationSec: 4 },
  { id: "anneaux", durationSec: 4 },
];

export const LIBRARY_VIDEO_SIZE = 640;

const CREAM = "#fdfaf3";
const DEEP = "#052e22";
const GREEN = "#0b7a55";
const LIGHT = "#34c98e";
const AMBER = "#f59e0b";
const TAU = Math.PI * 2;

/** Nombre pseudo-aléatoire stable pour une graine donnée. */
function seeded(seed: number) {
  const x = Math.sin(seed * 127.1 + 311.7) * 43758.5453;
  return x - Math.floor(x);
}

function disc(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, color: string, alpha = 1) {
  ctx.globalAlpha = alpha;
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, TAU);
  ctx.fill();
  ctx.globalAlpha = 1;
}

/**
 * Dessine une scène de bibliothèque à l'instant t (0 à 1, périodique).
 * Même dessin pour l'aperçu du panneau, l'affiche et le clip encodé.
 */
export function drawLibraryScene(ctx: CanvasRenderingContext2D, width: number, height: number, id: LibraryVideoId, t: number) {
  const phase = ((t % 1) + 1) % 1;
  const angle = phase * TAU;
  ctx.fillStyle = CREAM;
  ctx.fillRect(0, 0, width, height);

  if (id === "vagues") {
    // Trois vagues vertes qui respirent, une touche ambre.
    const layers: [string, number, number][] = [
      [LIGHT, 0.62, 0.045],
      [GREEN, 0.72, 0.055],
      [DEEP, 0.84, 0.04],
    ];
    layers.forEach(([color, base, amp], layer) => {
      ctx.fillStyle = color;
      ctx.globalAlpha = 0.92;
      ctx.beginPath();
      ctx.moveTo(0, height);
      for (let x = 0; x <= width; x += 8) {
        const y = height * base + Math.sin((x / width) * TAU * 1.5 + angle + layer * 1.3) * height * amp;
        ctx.lineTo(x, y);
      }
      ctx.lineTo(width, height);
      ctx.closePath();
      ctx.fill();
    });
    ctx.globalAlpha = 1;
    disc(ctx, width * 0.78, height * (0.2 + 0.03 * Math.sin(angle)), width * 0.07, AMBER);
  } else if (id === "confettis") {
    // Confettis verts et ambre qui tombent et tournent, boucle par modulo.
    for (let i = 0; i < 70; i += 1) {
      const x = seeded(i + 1) * width;
      const fall = (seeded(i + 101) + phase) % 1;
      const y = fall * (height + 40) - 20;
      const size = width * (0.012 + seeded(i + 301) * 0.02);
      ctx.save();
      ctx.translate(x + Math.sin(angle * 2 + i) * 10, y);
      ctx.rotate(angle * (seeded(i + 401) > 0.5 ? 2 : 1) + i);
      ctx.fillStyle = i % 5 === 0 ? AMBER : i % 2 === 0 ? GREEN : LIGHT;
      ctx.globalAlpha = 0.9;
      if (i % 3 === 0) {
        ctx.beginPath();
        ctx.arc(0, 0, size / 2, 0, TAU);
        ctx.fill();
      } else {
        ctx.fillRect(-size / 2, -size / 4, size, size / 2);
      }
      ctx.restore();
    }
    ctx.globalAlpha = 1;
  } else if (id === "soleil") {
    // Soleil ambre levant sur collines vertes, rayons qui tournent lentement.
    const cx = width / 2;
    const cy = height * (0.58 - 0.1 * (0.5 - 0.5 * Math.cos(angle)));
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(angle / 4);
    ctx.fillStyle = AMBER;
    ctx.globalAlpha = 0.35;
    for (let i = 0; i < 12; i += 1) {
      ctx.rotate(TAU / 12);
      ctx.beginPath();
      ctx.moveTo(width * 0.16, -width * 0.02);
      ctx.lineTo(width * 0.34, 0);
      ctx.lineTo(width * 0.16, width * 0.02);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
    ctx.globalAlpha = 1;
    disc(ctx, cx, cy, width * 0.15, AMBER);
    ctx.fillStyle = GREEN;
    ctx.beginPath();
    ctx.ellipse(width * 0.18, height * 1.02, width * 0.62, height * 0.3, 0, 0, TAU);
    ctx.fill();
    ctx.fillStyle = DEEP;
    ctx.beginPath();
    ctx.ellipse(width * 0.88, height * 1.06, width * 0.58, height * 0.32, 0, 0, TAU);
    ctx.fill();
  } else if (id === "rubans") {
    // Rubans fluides qui traversent la page, vert dominant, un ruban ambre.
    const ribbons: [string, number, number][] = [
      [LIGHT, 0.34, 0.09],
      [GREEN, 0.5, 0.12],
      [AMBER, 0.64, 0.05],
      [DEEP, 0.78, 0.1],
    ];
    ribbons.forEach(([color, base, thick], layer) => {
      ctx.strokeStyle = color;
      ctx.lineWidth = height * thick;
      ctx.lineCap = "round";
      ctx.globalAlpha = 0.92;
      ctx.beginPath();
      for (let x = -20; x <= width + 20; x += 10) {
        const y = height * base + Math.sin((x / width) * TAU + angle * (layer % 2 === 0 ? 1 : -1) + layer) * height * 0.07;
        if (x === -20) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();
    });
    ctx.globalAlpha = 1;
  } else if (id === "feuilles") {
    // Feuilles dessinées qui flottent, fond crème propre.
    for (let i = 0; i < 26; i += 1) {
      const x = seeded(i + 11) * width + Math.sin(angle + i * 2.3) * width * 0.06;
      const y = seeded(i + 51) * height + Math.sin(angle * 2 + i * 1.7) * height * 0.03;
      const size = width * (0.05 + seeded(i + 91) * 0.06);
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(Math.sin(angle + i) * 0.7 + seeded(i + 131) * TAU);
      ctx.fillStyle = i % 6 === 0 ? AMBER : i % 2 === 0 ? GREEN : LIGHT;
      ctx.globalAlpha = 0.9;
      ctx.beginPath();
      ctx.moveTo(0, -size / 2);
      ctx.quadraticCurveTo(size / 2, 0, 0, size / 2);
      ctx.quadraticCurveTo(-size / 2, 0, 0, -size / 2);
      ctx.fill();
      ctx.strokeStyle = DEEP;
      ctx.globalAlpha = 0.35;
      ctx.lineWidth = Math.max(1, size * 0.04);
      ctx.beginPath();
      ctx.moveTo(0, -size / 2);
      ctx.lineTo(0, size / 2);
      ctx.stroke();
      ctx.restore();
    }
    ctx.globalAlpha = 1;
  } else {
    // Anneaux concentriques qui pulsent depuis le centre.
    const cx = width / 2;
    const cy = height / 2;
    for (let i = 7; i >= 0; i -= 1) {
      const pulse = 0.5 - 0.5 * Math.cos(angle + i * 0.55);
      const r = width * (0.08 + i * 0.075) * (1 + pulse * 0.05);
      ctx.strokeStyle = i === 2 ? AMBER : i % 2 === 0 ? GREEN : LIGHT;
      ctx.lineWidth = width * 0.035;
      ctx.globalAlpha = 0.95;
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, TAU);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
    disc(ctx, cx, cy, width * 0.055, DEEP);
  }
}

/** Affiche JPEG d'une scène, pour les exports image et les vignettes. */
export function libraryVideoPoster(id: LibraryVideoId): string | undefined {
  const canvas = document.createElement("canvas");
  canvas.width = LIBRARY_VIDEO_SIZE;
  canvas.height = LIBRARY_VIDEO_SIZE;
  const ctx = canvas.getContext("2d");
  if (!ctx) return undefined;
  drawLibraryScene(ctx, canvas.width, canvas.height, id, 0.25);
  const poster = canvas.toDataURL("image/jpeg", 0.82);
  return poster.length <= 800_000 ? poster : undefined;
}

/** Vrai si ce navigateur sait encoder un clip de bibliothèque. */
export function libraryVideoSupported(): boolean {
  return typeof document !== "undefined" && pickVideoMime() !== null && typeof HTMLCanvasElement !== "undefined" && "captureStream" in HTMLCanvasElement.prototype;
}

export interface RecordedLibraryVideo {
  src: string;
  poster?: string;
  naturalWidth: number;
  naturalHeight: number;
  durationSec: number;
}

/**
 * Encode une scène en vrai clip (MP4 ou WebM selon le navigateur), en temps
 * réel sur sa durée, borné comme un clip importé. Rejette avec
 * « unsupported », « size » ou « failed » selon la cause.
 */
export async function recordLibraryVideo(id: LibraryVideoId, onProgress?: (ratio: number) => void): Promise<RecordedLibraryVideo> {
  const scene = LIBRARY_VIDEOS.find((item) => item.id === id);
  const picked = pickVideoMime();
  if (!scene || !picked || !libraryVideoSupported()) throw new Error("unsupported");
  const canvas = document.createElement("canvas");
  canvas.width = LIBRARY_VIDEO_SIZE;
  canvas.height = LIBRARY_VIDEO_SIZE;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("failed");
  drawLibraryScene(ctx, canvas.width, canvas.height, id, 0);
  const stream = canvas.captureStream(30);
  const recorder = new MediaRecorder(stream, { mimeType: picked.mime, videoBitsPerSecond: 2_500_000 });
  const chunks: Blob[] = [];
  recorder.ondataavailable = (event) => {
    if (event.data.size) chunks.push(event.data);
  };
  const stopped = new Promise<void>((resolve) => {
    recorder.onstop = () => resolve();
  });
  const totalMs = scene.durationSec * 1000;
  const startedAt = performance.now();
  recorder.start(250);
  try {
    await new Promise<void>((resolve) => {
      const tick = () => {
        const elapsed = performance.now() - startedAt;
        onProgress?.(Math.min(1, elapsed / totalMs));
        drawLibraryScene(ctx, canvas.width, canvas.height, id, Math.min(1, elapsed / totalMs));
        if (elapsed >= totalMs) {
          resolve();
          return;
        }
        requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    });
  } finally {
    if (recorder.state !== "inactive") recorder.stop();
    await stopped;
    for (const track of stream.getTracks()) track.stop();
  }
  const blob = new Blob(chunks, { type: picked.mime.split(";")[0] });
  if (!blob.size) throw new Error("failed");
  if (blob.size > MAX_VIDEO_BYTES) throw new Error("size");
  const src = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("failed"));
    reader.onload = () => resolve(String(reader.result ?? ""));
    reader.readAsDataURL(blob);
  });
  if (!src.startsWith(`data:video/${picked.extension};base64,`)) throw new Error("failed");
  onProgress?.(1);
  return {
    src,
    poster: libraryVideoPoster(id),
    naturalWidth: LIBRARY_VIDEO_SIZE,
    naturalHeight: LIBRARY_VIDEO_SIZE,
    durationSec: scene.durationSec,
  };
}
