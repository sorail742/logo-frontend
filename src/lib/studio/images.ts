// Préparation des photos importées dans le navigateur : réduites (2 400 px au plus sur le grand
// côté, assez pour un A4 à 200 dpi), en JPEG si elles sont opaques, en PNG si elles ont de la
// transparence, et sous la limite de poids d'une image du document (4 Mo, comme l'API).

import type { DesignDoc, ImageElement } from "./types";

const MAX_SIDE = 2400;
/** Même borne que le serveur pour un GIF conservé tel quel (MAX_IMAGE_BYTES). */
const MAX_GIF_BYTES = 4_000_000;
const MAX_BYTES = 4 * 1024 * 1024;
/**
 * Bornes d'entrée, avant décodage : la photo bibliothèque la plus lourde
 * servie par l'API fait 15 Mio et une image générée bien moins ; au-delà de
 * 25 Mio (ou 64 mégapixels une fois décodée — un PNG minuscule peut annoncer
 * des dimensions démesurées), décoder gèlerait l'onglet pour une image de
 * toute façon réduite à 2 400 px. Refus clair plutôt qu'écran figé.
 */
const MAX_INPUT_BYTES = 25 * 1024 * 1024;
const MAX_PIXELS = 64_000_000;

export interface PreparedImage {
  src: string;
  naturalWidth: number;
  naturalHeight: number;
}

async function decode(file: Blob): Promise<HTMLImageElement> {
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.decoding = "async";
    await new Promise<void>((resolve, reject) => {
      img.onload = () => resolve();
      img.onerror = () => reject(new Error("Image illisible"));
      img.src = url;
    });
    return img;
  } finally {
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
}

function hasTransparency(ctx: CanvasRenderingContext2D, width: number, height: number) {
  const { data } = ctx.getImageData(0, 0, width, height);
  for (let i = 3; i < data.length; i += 16) if (data[i]! < 250) return true;
  return false;
}

const bytesOf = (dataUrl: string) => Math.ceil(((dataUrl.length - dataUrl.indexOf(",") - 1) * 3) / 4);

/**
 * Nombre d'images d'un GIF (parcours borné des blocs) : 0 si ce n'est pas un
 * vrai GIF, 1 si fixe, 2 et plus si animé. Même règle que le serveur
 * (render/design-doc.ts).
 */
export function gifFrameCount(bytes: Uint8Array): number {
  if (bytes.length < 14) return 0;
  const signature = String.fromCharCode(...bytes.subarray(0, 6));
  if (signature !== "GIF87a" && signature !== "GIF89a") return 0;
  let offset = 13;
  const packed = bytes[10]!;
  if (packed & 0x80) offset += 3 * 2 ** ((packed & 0x07) + 1);
  let frames = 0;
  const skipSubBlocks = (): boolean => {
    for (;;) {
      if (offset >= bytes.length) return false;
      const size = bytes[offset++]!;
      if (size === 0) return true;
      offset += size;
      if (offset > bytes.length) return false;
    }
  };
  while (offset < bytes.length) {
    const marker = bytes[offset++]!;
    if (marker === 0x3b) break;
    if (marker === 0x21) {
      offset++;
      if (!skipSubBlocks()) return 0;
    } else if (marker === 0x2c) {
      if (offset + 9 > bytes.length) return 0;
      const localPacked = bytes[offset + 8]!;
      offset += 9;
      if (localPacked & 0x80) offset += 3 * 2 ** ((localPacked & 0x07) + 1);
      offset++;
      if (!skipSubBlocks()) return 0;
      frames++;
      if (frames > 10_000) return frames;
    } else {
      return 0;
    }
  }
  return frames;
}

/** Vrai si la data URL est un GIF réellement animé (2 images ou plus). */
export function isAnimatedGifDataUrl(src: string): boolean {
  if (!src.startsWith("data:image/gif;base64,")) return false;
  try {
    const binary = atob(src.slice(src.indexOf(",") + 1));
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
    return gifFrameCount(bytes) >= 2;
  } catch {
    return false;
  }
}

/** GIF animés des pages données, visibles seulement (export fixe : joints tels quels). */
export function animatedGifsInDoc(
  doc: DesignDoc,
  pages: number[],
): { el: ImageElement; pageIndex: number }[] {
  const wanted = new Set(pages);
  return doc.pages.flatMap((page, pageIndex) =>
    wanted.has(pageIndex)
      ? page.elements
          .filter(
            (el): el is ImageElement =>
              el.type === "image" && !el.hidden && isAnimatedGifDataUrl(el.src),
          )
          .map((el) => ({ el, pageIndex }))
      : [],
  );
}

function dataUrlOf(file: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as string);
    reader.onerror = () => reject(new Error("Image illisible"));
    reader.readAsDataURL(file);
  });
}

/** `maxSide` : côté maximal (impression textile à 300 dpi : davantage que pour une page). */
export async function prepareImage(
  file: Blob,
  options: { maxSide?: number; preserveAnimation?: boolean } = {},
): Promise<PreparedImage> {
  if (!file.size || file.size > MAX_INPUT_BYTES) throw new Error("Image trop lourde");
  const img = await decode(file);
  // GIF animé façon Canva, inclus sans mur payant : conservé tel quel (il
  // bouge au canevas, en présentation et dans le SVG exporté) tant qu'il
  // reste borné comme le serveur. Trop lourd ou trop grand : première image
  // réduite comme une photo, jamais un refus sec.
  if (
    options.preserveAnimation &&
    file.type === "image/gif" &&
    file.size <= MAX_GIF_BYTES &&
    Math.max(img.naturalWidth, img.naturalHeight) <= (options.maxSide ?? MAX_SIDE) &&
    gifFrameCount(new Uint8Array(await file.arrayBuffer())) >= 2
  ) {
    return { src: await dataUrlOf(file), naturalWidth: img.naturalWidth, naturalHeight: img.naturalHeight };
  }
  if (!img.naturalWidth || !img.naturalHeight || img.naturalWidth * img.naturalHeight > MAX_PIXELS)
    throw new Error("Image trop lourde");
  let scale = Math.min(1, (options.maxSide ?? MAX_SIDE) / Math.max(img.naturalWidth, img.naturalHeight));
  for (let attempt = 0; attempt < 6; attempt++) {
    const width = Math.max(1, Math.round(img.naturalWidth * scale));
    const height = Math.max(1, Math.round(img.naturalHeight * scale));
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d", { willReadFrequently: true })!;
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(img, 0, 0, width, height);
    const alpha = file.type !== "image/jpeg" && hasTransparency(ctx, width, height);
    const src = alpha ? canvas.toDataURL("image/png") : canvas.toDataURL("image/jpeg", 0.86);
    if (bytesOf(src) <= MAX_BYTES) return { src, naturalWidth: width, naturalHeight: height };
    scale *= 0.75;
  }
  throw new Error("Image trop lourde");
}

/** Images d'un presse-papiers ou d'un dépôt. */
export function imageFiles(list: FileList | DataTransferItemList | File[]) {
  const files: File[] = [];
  for (const item of Array.from(list as ArrayLike<File | DataTransferItem>)) {
    const file = item instanceof File ? item : item.kind === "file" ? item.getAsFile() : null;
    if (file && /^image\/(png|jpeg|webp|gif|avif)$/.test(file.type)) files.push(file);
  }
  return files;
}
