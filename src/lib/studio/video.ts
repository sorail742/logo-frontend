import { MAX_CAPTION_CHARS, MAX_VIDEO_BYTES, type DesignDoc, type DesignPage, type PageCaption, type PageCaptionStyle, type PageTransition, type PageTransitionKind, type VideoElement } from "./types";

// Vidéo du Studio : clips importés et timeline des pages, inclus sans mur
// payant. Mêmes bornes que le serveur (render/design-doc.ts) : 4 clips,
// 6 Mo par clip, MP4 ou WebM, durée 0,1 à 600 s.

export const VIDEO_ACCEPT = "video/mp4,video/webm,.mp4,.webm";
const VIDEO_TYPES = new Set(["video/mp4", "video/webm"]);

export function videoMime(type: string): string | null {
  const base = type.split(";")[0]!.trim().toLowerCase();
  return VIDEO_TYPES.has(base) ? base : null;
}

export function videoExtension(el: Pick<VideoElement, "src">): string {
  return el.src.startsWith("data:video/webm") ? "webm" : "mp4";
}

/** Longueur utile d'un clip après rognage, en secondes. */
export function clipLength(el: Pick<VideoElement, "durationSec" | "startSec" | "endSec">): number {
  return Math.max(0.1, (el.endSec ?? el.durationSec) - (el.startSec ?? 0));
}

/** Tous les clips du document, avec leur page (0 = première). */
export function videosInDoc(doc: DesignDoc): { el: VideoElement; pageIndex: number }[] {
  return doc.pages.flatMap((page, pageIndex) =>
    page.elements.filter((el): el is VideoElement => el.type === "video").map((el) => ({ el, pageIndex })),
  );
}

/**
 * Durée d'une page dans la timeline : celle réglée, sinon le plus long clip
 * rogné de la page, sinon 5 s. Jamais inventée au-delà de ces règles.
 */
export function pageDuration(page: DesignPage): number {
  if (page.durationSec) return Math.min(120, Math.max(1, page.durationSec));
  const clips = page.elements.filter((el): el is VideoElement => el.type === "video" && !el.hidden);
  if (clips.length) return Math.min(120, Math.max(...clips.map(clipLength)));
  return 5;
}

/** Transitions proposées dans le panneau Vidéo, dans l'ordre d'affichage. */
export const PAGE_TRANSITION_KINDS: PageTransitionKind[] = ["fade", "slide", "zoom", "wipe", "morph"];

/** Transition réglée d'une page, bornée comme le serveur, ou null. */
export function pageTransition(page: DesignPage): PageTransition | null {
  if (!page.transition || !PAGE_TRANSITION_KINDS.includes(page.transition.kind)) return null;
  return {
    kind: page.transition.kind,
    durationSec: Math.min(2, Math.max(0.2, page.transition.durationSec || 0.6)),
  };
}

/** Vrai si une page choisie (hors première) porte une transition à jouer. */
export function hasPageTransition(doc: DesignDoc, pages: number[]): boolean {
  return pages.some((i, at) => at > 0 && doc.pages[i] && pageTransition(doc.pages[i]!));
}

/** Styles de sous-titre proposés dans le panneau Vidéo, dans l'ordre d'affichage. */
export const PAGE_CAPTION_STYLES: PageCaptionStyle[] = ["band", "light", "amber"];

/** Sous-titre réglé d'une page, borné comme le serveur, ou null si vide. */
export function pageCaption(page: DesignPage): PageCaption | null {
  const text = page.caption?.text?.replace(/\s+/g, " ").trim().slice(0, MAX_CAPTION_CHARS);
  if (!text) return null;
  return {
    text,
    style: PAGE_CAPTION_STYLES.includes(page.caption!.style) ? page.caption!.style : "band",
    size: page.caption!.size === "l" ? "l" : "m",
    ...(page.caption!.source === "dictation" || page.caption!.source === "manual"
      ? { source: page.caption!.source }
      : {}),
    ...(page.caption!.lang === "fr" || page.caption!.lang === "en" ? { lang: page.caption!.lang } : {}),
  };
}

/** Vrai si au moins une page choisie porte un sous-titre à incruster. */
export function hasPageCaption(doc: DesignDoc, pages: number[]): boolean {
  return pages.some((i) => doc.pages[i] && pageCaption(doc.pages[i]!));
}

export interface CaptionLayout {
  lines: string[];
  fontSize: number;
  lineHeight: number;
  x: number;
  y: number;
  width: number;
  height: number;
  padX: number;
  padY: number;
  radius: number;
  fill: string;
  fillOpacity: number;
  color: string;
}

/**
 * Géométrie du sous-titre incrusté, identique côté serveur (render/design.ts) :
 * bandeau bas centré, trois lignes au plus, texte réel jamais inventé.
 */
export function captionLayout(caption: PageCaption, pageWidth: number, pageHeight: number): CaptionLayout {
  const fontSize = Math.max(16, Math.min(pageWidth, pageHeight) * (caption.size === "l" ? 0.052 : 0.04));
  const lineHeight = fontSize * 1.3;
  const maxTextWidth = pageWidth * 0.82;
  const maxChars = Math.max(8, Math.floor(maxTextWidth / (fontSize * 0.52)));
  const lines: string[] = [];
  let line = "";
  for (const word of caption.text.split(" ")) {
    const candidate = line ? `${line} ${word}` : word;
    if (line && candidate.length > maxChars) {
      lines.push(line);
      line = word;
    } else {
      line = candidate;
    }
  }
  if (line) lines.push(line);
  const shown = lines.slice(0, 3);
  if (lines.length > 3) shown[2] = `${shown[2]!.slice(0, Math.max(1, maxChars - 1)).trimEnd()}…`;
  const padX = fontSize * 0.7;
  const padY = fontSize * 0.5;
  const textWidth = Math.min(maxTextWidth, Math.max(...shown.map((l) => l.length)) * fontSize * 0.52);
  const width = Math.min(pageWidth * 0.92, textWidth + padX * 2);
  const height = shown.length * lineHeight + padY * 2;
  const palette =
    caption.style === "light"
      ? { fill: "#ffffff", fillOpacity: 0.94, color: "#052e22" }
      : caption.style === "amber"
        ? { fill: "#f59e0b", fillOpacity: 0.97, color: "#052e22" }
        : { fill: "#052e22", fillOpacity: 0.88, color: "#ffffff" };
  return {
    lines: shown,
    fontSize,
    lineHeight,
    x: (pageWidth - width) / 2,
    y: pageHeight - height - pageHeight * 0.045,
    width,
    height,
    padX,
    padY,
    radius: fontSize * 0.45,
    ...palette,
  };
}

const srtTime = (seconds: number) => {
  const ms = Math.round(seconds * 1000);
  const pad = (value: number, size = 2) => String(value).padStart(size, "0");
  return `${pad(Math.floor(ms / 3_600_000))}:${pad(Math.floor(ms / 60_000) % 60)}:${pad(Math.floor(ms / 1000) % 60)},${pad(ms % 1000, 3)}`;
};

/**
 * Fichier de sous-titres SRT de la timeline : chaque page sous-titrée devient
 * un bloc calé sur sa durée réelle. Vide si aucune page n'a de sous-titre.
 */
export function captionsSrt(doc: DesignDoc, pages: number[]): string {
  const blocks: string[] = [];
  let at = 0;
  for (const i of pages) {
    const page = doc.pages[i]!;
    const duration = pageDuration(page);
    const caption = pageCaption(page);
    if (caption) blocks.push(`${blocks.length + 1}\n${srtTime(at)} --> ${srtTime(at + duration)}\n${caption.text}`);
    at += duration;
  }
  return blocks.length ? `${blocks.join("\n\n")}\n` : "";
}

export function totalDuration(doc: DesignDoc): number {
  return doc.pages.filter((page) => !page.hidden).reduce((sum, page) => sum + pageDuration(page), 0);
}

export interface ProbedVideo {
  src: string;
  poster?: string;
  naturalWidth: number;
  naturalHeight: number;
  durationSec: number;
}

/**
 * Importe un fichier vidéo : bornes vérifiées, durée et dimensions mesurées
 * par le navigateur, affiche JPEG capturée sur une image du clip (réduite,
 * pour les exports image et les vignettes). Rejette avec « size », « type »
 * ou « read » selon la cause.
 */
export function probeVideo(file: File): Promise<ProbedVideo> {
  const mime = videoMime(file.type) ?? (/\.(mp4|webm)$/i.test(file.name) ? (file.name.toLowerCase().endsWith(".webm") ? "video/webm" : "video/mp4") : null);
  if (!mime) return Promise.reject(new Error("type"));
  if (file.size > MAX_VIDEO_BYTES) return Promise.reject(new Error("size"));
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("read"));
    reader.onload = () => {
      const payload = String(reader.result ?? "").split(",")[1] ?? "";
      if (!payload) {
        reject(new Error("read"));
        return;
      }
      const src = `data:${mime};base64,${payload}`;
      const video = document.createElement("video");
      video.muted = true;
      video.playsInline = true;
      video.preload = "metadata";
      const timer = setTimeout(() => reject(new Error("read")), 15000);
      const fail = () => {
        clearTimeout(timer);
        reject(new Error("read"));
      };
      video.onerror = fail;
      video.onloadedmetadata = () => {
        const duration = video.duration;
        if (!Number.isFinite(duration) || duration < 0.1 || duration > 600 || !video.videoWidth || !video.videoHeight) {
          fail();
          return;
        }
        const done = (poster?: string) => {
          clearTimeout(timer);
          resolve({
            src,
            poster,
            naturalWidth: video.videoWidth,
            naturalHeight: video.videoHeight,
            durationSec: Math.round(duration * 10) / 10,
          });
        };
        // Affiche : une image un peu après le début, réduite à 640 px.
        video.onseeked = () => {
          try {
            const scale = Math.min(1, 640 / Math.max(video.videoWidth, video.videoHeight));
            const canvas = document.createElement("canvas");
            canvas.width = Math.max(2, Math.round(video.videoWidth * scale));
            canvas.height = Math.max(2, Math.round(video.videoHeight * scale));
            const ctx = canvas.getContext("2d");
            if (!ctx) {
              done();
              return;
            }
            ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
            const poster = canvas.toDataURL("image/jpeg", 0.8);
            done(poster.length <= 800_000 ? poster : undefined);
          } catch {
            done();
          }
        };
        video.onerror = () => done();
        video.currentTime = Math.min(0.5, duration / 4);
      };
      video.src = src;
    };
    reader.readAsDataURL(file);
  });
}

/**
 * Applique volume, silence, boucle et rognage à un élément vidéo du DOM et
 * lance la lecture. Si le navigateur refuse le son, relance en silence :
 * l'image bouge toujours, le son réglé revient au prochain geste.
 */
export function playClip(video: HTMLVideoElement, el: VideoElement, sound: boolean): void {
  const start = el.startSec ?? 0;
  const end = el.endSec ?? el.durationSec;
  video.volume = Math.min(1, Math.max(0, el.volume));
  video.muted = !sound || !!el.muted;
  video.loop = false;
  video.onloadedmetadata = () => {
    if (video.currentTime < start || video.currentTime >= end) video.currentTime = start;
  };
  video.ontimeupdate = () => {
    if (video.currentTime >= end) {
      if (el.loop) video.currentTime = start;
      else video.pause();
    }
  };
  if (video.readyState >= 1 && (video.currentTime < start || video.currentTime >= end)) video.currentTime = start;
  void video.play().catch(() => {
    video.muted = true;
    void video.play().catch(() => undefined);
  });
}
