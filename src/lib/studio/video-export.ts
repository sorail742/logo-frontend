import { resolveFontVars, svgToStandalone } from "@/lib/render/export";
import { hasPageAnimation, transitionProgress } from "./gif";
import { morphPage } from "./morph";
import { renderPage } from "./render";
import type { DesignDoc } from "./types";
import { pageDuration, pageTransition } from "./video";

// Export vidéo monté de la création, façon Canva et inclus sans mur payant :
// les pages choisies défilent selon leur durée de timeline, animations
// d'éléments, transitions et sous-titres incrustés, pistes audio mixées
// (volume, muet, boucle, rognage, portée page ou création). Encodage par le
// navigateur (MediaRecorder) : MP4 quand il le sait, sinon WebM, dit en
// clair dans le dialogue. Aucune dépendance, aucun binaire, rien inventé :
// un clip vidéo importé et un GIF importé montrent leur première image,
// comme dans le GIF composé, et le dialogue le dit.

/** Durée totale maximale d'un export vidéo monté, en secondes. */
export const VIDEO_EXPORT_MAX_SECONDS = 60;
/** Côtés les plus longs proposés, en pixels (dimensions toujours paires). */
export const VIDEO_EXPORT_SIDES = [720, 1080] as const;

export interface VideoExportPlan {
  width: number;
  height: number;
  /** Durée réelle de chaque page choisie, dans l'ordre d'export. */
  pageSeconds: number[];
  totalSeconds: number;
  /** Pistes audio réellement mixées (non muettes, portée incluse). */
  audioTracks: number;
  /** Vrai si la durée totale dépasse la borne d'export. */
  tooLong: boolean;
}

/** Plan borné de l'export vidéo, mêmes règles que le serveur. */
export function planVideoExport(doc: DesignDoc, pages: number[], maxSide: number): VideoExportPlan {
  const side = Math.min(1080, Math.max(240, Math.round(maxSide) || 720));
  const scale = Math.min(1, side / Math.max(doc.width, doc.height));
  const even = (value: number) => Math.max(2, Math.round(value / 2) * 2);
  const pageSeconds = pages.map((index) => pageDuration(doc.pages[index]!));
  const totalSeconds = pageSeconds.reduce((sum, seconds) => sum + seconds, 0);
  const pageIds = new Set(pages.map((index) => doc.pages[index]?.id));
  const audioTracks = (doc.audio ?? []).filter(
    (track) => !track.muted && track.volume > 0 && (!track.pageId || pageIds.has(track.pageId)),
  ).length;
  return {
    width: even(doc.width * scale),
    height: even(doc.height * scale),
    pageSeconds,
    totalSeconds: Math.round(totalSeconds * 10) / 10,
    audioTracks,
    tooLong: totalSeconds > VIDEO_EXPORT_MAX_SECONDS,
  };
}

/** Type vidéo que ce navigateur sait réellement encoder, ou null. */
export function pickVideoMime(): { mime: string; extension: "mp4" | "webm" } | null {
  if (typeof MediaRecorder === "undefined") return null;
  const candidates: { mime: string; extension: "mp4" | "webm" }[] = [
    { mime: "video/mp4;codecs=avc1.640028,mp4a.40.2", extension: "mp4" },
    { mime: "video/mp4;codecs=avc1,mp4a.40.2", extension: "mp4" },
    { mime: "video/mp4", extension: "mp4" },
    { mime: "video/webm;codecs=vp9,opus", extension: "webm" },
    { mime: "video/webm;codecs=vp8,opus", extension: "webm" },
    { mime: "video/webm", extension: "webm" },
  ];
  return candidates.find((candidate) => MediaRecorder.isTypeSupported(candidate.mime)) ?? null;
}

export interface VideoExportResult {
  blob: Blob;
  extension: "mp4" | "webm";
  durationSec: number;
}

/**
 * Enregistre la création en vidéo montée, en temps réel (la durée du fichier
 * est la durée de la timeline). onProgress reçoit 0 à 1.
 */
export async function recordVideoExport(
  doc: DesignDoc,
  pages: number[],
  options: { maxSide: number; projectName?: string; onProgress?: (ratio: number) => void },
): Promise<VideoExportResult> {
  const picked = pickVideoMime();
  if (!picked) throw new Error("VIDEO_UNSUPPORTED");
  const plan = planVideoExport(doc, pages, options.maxSide);
  if (plan.tooLong) throw new Error("VIDEO_TOO_LONG");
  const { width, height } = plan;

  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, width, height);

  // Images de page : page fixe mise en cache, page animée rendue à chaque pas.
  let fontDefs = "";
  const stillCache = new Map<number, ImageBitmap>();
  const renderFrame = async (
    pageIndex: number,
    tMs: number,
    frameDoc: DesignDoc = doc,
  ): Promise<{ bitmap: ImageBitmap; cached: boolean }> => {
    const still = frameDoc === doc && !hasPageAnimation(doc, [pageIndex]);
    const cached = still ? stillCache.get(pageIndex) : undefined;
    if (cached) return { bitmap: cached, cached: true };
    const svg = renderPage(frameDoc, pageIndex, {
      projectName: options.projectName,
      frameTimeMs: tMs,
      outputWidth: width,
      captions: true,
    });
    let standalone: string;
    if (!fontDefs) {
      standalone = await svgToStandalone(svg);
      fontDefs = standalone.match(/<defs><style>[\s\S]*?<\/style><\/defs>/)?.[0] ?? "";
    } else {
      standalone = resolveFontVars(svg).replace(/(<svg[^>]*>)/, `$1${fontDefs}`);
    }
    const bitmap = await createImageBitmap(new Blob([standalone], { type: "image/svg+xml" }));
    if (still) stillCache.set(pageIndex, bitmap);
    return { bitmap, cached: still };
  };

  // Première image dessinée avant de démarrer : jamais de noir au début.
  const first = await renderFrame(pages[0]!, 0);
  ctx.drawImage(first.bitmap, 0, 0, width, height);
  if (!first.cached) first.bitmap.close();

  // Mixage audio : pistes décodées puis programmées à leur portée réelle.
  const pageStart = new Map<string, { start: number; seconds: number }>();
  plan.pageSeconds.forEach((seconds, at) => {
    const start = plan.pageSeconds.slice(0, at).reduce((sum, value) => sum + value, 0);
    pageStart.set(doc.pages[pages[at]!]!.id, { start, seconds });
  });
  const tracks = (doc.audio ?? []).filter(
    (track) => !track.muted && track.volume > 0 && (!track.pageId || pageStart.has(track.pageId)),
  );
  let audioCtx: AudioContext | null = null;
  const stream = canvas.captureStream(30);
  if (tracks.length) {
    audioCtx = new AudioContext();
    const destination = audioCtx.createMediaStreamDestination();
    for (const track of tracks) {
      try {
        const bytes = await (await fetch(track.src)).arrayBuffer();
        const buffer = await audioCtx.decodeAudioData(bytes);
        const from = Math.max(0, track.startSec ?? 0);
        const to = Math.min(buffer.duration, track.endSec ?? track.durationSec ?? buffer.duration);
        if (to <= from) continue;
        const scope = track.pageId ? pageStart.get(track.pageId)! : { start: 0, seconds: plan.totalSeconds };
        const gain = audioCtx.createGain();
        gain.gain.value = Math.min(1, Math.max(0, track.volume));
        gain.connect(destination);
        const clipSeconds = to - from;
        const repeats = track.loop ? Math.max(1, Math.ceil(scope.seconds / clipSeconds)) : 1;
        for (let repeat = 0; repeat < repeats; repeat++) {
          const at = scope.start + repeat * clipSeconds;
          if (at >= scope.start + scope.seconds) break;
          const source = audioCtx.createBufferSource();
          source.buffer = buffer;
          source.connect(gain);
          source.start(audioCtx.currentTime + 0.05 + at, from, Math.min(clipSeconds, scope.start + scope.seconds - at));
        }
      } catch {
        // Piste illisible : elle ne bloque pas la vidéo, les autres jouent.
      }
    }
    for (const audioTrack of destination.stream.getAudioTracks()) stream.addTrack(audioTrack);
  }

  const recorder = new MediaRecorder(stream, {
    mimeType: picked.mime,
    videoBitsPerSecond: width * height > 720 * 720 ? 8_000_000 : 5_000_000,
    audioBitsPerSecond: 128_000,
  });
  const chunks: Blob[] = [];
  recorder.ondataavailable = (event) => {
    if (event.data.size) chunks.push(event.data);
  };
  const stopped = new Promise<void>((resolve) => {
    recorder.onstop = () => resolve();
  });

  const totalMs = plan.totalSeconds * 1000;
  const startedAt = performance.now();
  recorder.start(250);
  try {
    let drawing = false;
    await new Promise<void>((resolve) => {
      const tick = () => {
        const elapsed = performance.now() - startedAt;
        options.onProgress?.(Math.min(1, elapsed / totalMs));
        if (elapsed >= totalMs) {
          resolve();
          return;
        }
        if (!drawing) {
          drawing = true;
          void (async () => {
            try {
              let rest = elapsed / 1000;
              let at = 0;
              while (at < pages.length - 1 && rest >= plan.pageSeconds[at]!) {
                rest -= plan.pageSeconds[at]!;
                at++;
              }
              const pageIndex = pages[at]!;
              const transition = at > 0 ? pageTransition(doc.pages[pageIndex]!) : null;
              const progress = transition ? transitionProgress(transition, rest * 1000, plan.pageSeconds[at]!) : 1;
              // Morph : page intermédiaire appariée rendue pour de vrai.
              const frameDoc =
                transition?.kind === "morph" && progress < 1
                  ? {
                      ...doc,
                      pages: doc.pages.map((p, i) =>
                        i === pageIndex ? morphPage(doc.pages[pages[at - 1]!]!, p, progress) : p,
                      ),
                    }
                  : doc;
              const rendered = await renderFrame(pageIndex, rest * 1000, frameDoc);
              const frame = rendered.bitmap;
              ctx.globalAlpha = 1;
              ctx.fillStyle = "#ffffff";
              ctx.fillRect(0, 0, width, height);
              if (transition && transition.kind !== "morph" && progress < 1) {
                const previousRendered = await renderFrame(pages[at - 1]!, plan.pageSeconds[at - 1]! * 1000 - 1);
                ctx.drawImage(previousRendered.bitmap, 0, 0, width, height);
                if (!previousRendered.cached) previousRendered.bitmap.close();
                const eased = progress < 0.5 ? 4 * progress ** 3 : 1 - (-2 * progress + 2) ** 3 / 2;
                if (transition.kind === "fade") {
                  ctx.globalAlpha = eased;
                  ctx.drawImage(frame, 0, 0, width, height);
                } else if (transition.kind === "slide") {
                  ctx.drawImage(frame, Math.round((1 - eased) * width), 0, width, height);
                } else if (transition.kind === "zoom") {
                  const scale = 1.08 - 0.08 * eased;
                  ctx.globalAlpha = eased;
                  ctx.drawImage(frame, (width - width * scale) / 2, (height - height * scale) / 2, width * scale, height * scale);
                } else {
                  ctx.save();
                  ctx.beginPath();
                  ctx.rect(0, 0, width * eased, height);
                  ctx.clip();
                  ctx.drawImage(frame, 0, 0, width, height);
                  ctx.restore();
                }
                ctx.globalAlpha = 1;
              } else {
                ctx.drawImage(frame, 0, 0, width, height);
              }
              if (!rendered.cached) frame.close();
            } catch {
              // Image ratée : la précédente reste, la vidéo continue.
            } finally {
              drawing = false;
            }
          })();
        }
        requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    });
  } finally {
    if (recorder.state !== "inactive") recorder.stop();
    await stopped;
    for (const track of stream.getTracks()) track.stop();
    if (audioCtx) await audioCtx.close().catch(() => undefined);
    for (const bitmap of stillCache.values()) bitmap.close();
  }

  const blob = new Blob(chunks, { type: picked.mime.split(";")[0] });
  if (!blob.size) throw new Error("VIDEO_EMPTY");
  options.onProgress?.(1);
  return { blob, extension: picked.extension, durationSec: plan.totalSeconds };
}
