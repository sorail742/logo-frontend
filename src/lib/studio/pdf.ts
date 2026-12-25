import { createImage, createShape, createText, newId, solid } from "./doc";
import type { DesignElement, DesignPage, TextElement } from "./types";

// Import PDF éditable façon Canva, inclus sans mur payant : chaque page du
// PDF devient une page Marka, les textes deviennent des éléments texte
// modifiables (position, taille, couleur, gras), les rectangles pleins des
// formes et les images intégrées des éléments image. Analyse locale dans le
// navigateur, aucun envoi du fichier. Limites honnêtes : PDF chiffrés refusés,
// polices rapprochées de la bibliothèque Marka, dégradés, courbes complexes,
// transparences et images scannées sans texte ne sont pas reconstruits.

export const MAX_PDF_BYTES = 12_000_000;
export const MAX_PDF_PAGES = 30;
const MAX_ELEMENTS_PER_PAGE = 300;
const MAX_IMAGE_DATA = 2_800_000;
const MAX_TOTAL_IMAGE_DATA = 8_000_000;

export type PdfImportErrorCode = "notPdf" | "tooLarge" | "encrypted" | "empty" | "noRoom" | "unreadable";

export class PdfImportError extends Error {
  constructor(readonly code: PdfImportErrorCode) {
    super(code);
  }
}

export interface PdfImportResult {
  pages: DesignPage[];
  /** Pages du PDF non importées (plafond de pages de la création atteint). */
  skippedPages: number;
  texts: number;
  images: number;
  shapes: number;
  /** Éléments reconnus mais non reconstruits (courbes, images trop lourdes…). */
  skipped: number;
}

interface PdfObject {
  dict: string;
  stream?: Uint8Array;
}

type Matrix = [number, number, number, number, number, number];
const IDENTITY: Matrix = [1, 0, 0, 1, 0, 0];

/** Composition : applique `inner` puis `outer`. */
function multiply(outer: Matrix, inner: Matrix): Matrix {
  const [a1, b1, c1, d1, e1, f1] = outer;
  const [a2, b2, c2, d2, e2, f2] = inner;
  return [
    a1 * a2 + c1 * b2,
    b1 * a2 + d1 * b2,
    a1 * c2 + c1 * d2,
    b1 * c2 + d1 * d2,
    a1 * e2 + c1 * f2 + e1,
    b1 * e2 + d1 * f2 + f1,
  ];
}
const apply = (m: Matrix, x: number, y: number): [number, number] => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];

const latin1 = (bytes: Uint8Array) => {
  let out = "";
  for (let i = 0; i < bytes.length; i += 8192) out += String.fromCharCode(...bytes.subarray(i, i + 8192));
  return out;
};

async function inflate(bytes: Uint8Array): Promise<Uint8Array> {
  for (const format of ["deflate", "deflate-raw"] as const) {
    try {
      const stream = new Blob([bytes as BlobPart]).stream().pipeThrough(new DecompressionStream(format));
      return new Uint8Array(await new Response(stream).arrayBuffer());
    } catch {
      // Essai du format suivant.
    }
  }
  throw new PdfImportError("unreadable");
}

function ascii85(bytes: Uint8Array): Uint8Array {
  const text = latin1(bytes).replace(/\s/g, "").replace(/~>$/, "");
  const out: number[] = [];
  let group: number[] = [];
  for (const ch of text) {
    if (ch === "z" && group.length === 0) {
      out.push(0, 0, 0, 0);
      continue;
    }
    const value = ch.charCodeAt(0) - 33;
    if (value < 0 || value > 84) continue;
    group.push(value);
    if (group.length === 5) {
      let n = 0;
      for (const v of group) n = n * 85 + v;
      out.push((n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255);
      group = [];
    }
  }
  if (group.length > 1) {
    const padded = [...group, ...Array(5 - group.length).fill(84)];
    let n = 0;
    for (const v of padded) n = n * 85 + v;
    for (let i = 0; i < group.length - 1; i++) out.push((n >>> (24 - 8 * i)) & 255);
  }
  return new Uint8Array(out);
}

/** Décode le flux d'un objet selon son filtre (Flate, ASCII85, ASCIIHex). */
async function decodeStream(obj: PdfObject): Promise<Uint8Array> {
  if (!obj.stream) return new Uint8Array();
  let data = obj.stream;
  const filters = [...obj.dict.matchAll(/\/(FlateDecode|ASCII85Decode|ASCIIHexDecode|DCTDecode|JPXDecode|CCITTFaxDecode|JBIG2Decode)\b/g)].map((m) => m[1]);
  for (const filter of filters) {
    if (filter === "FlateDecode") data = await inflate(data);
    else if (filter === "ASCII85Decode") data = ascii85(data);
    else if (filter === "ASCIIHexDecode") {
      const hex = latin1(data).replace(/[^0-9a-fA-F]/g, "");
      data = new Uint8Array(hex.length >> 1);
      for (let i = 0; i < data.length; i++) data[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
    } else break; // DCT et autres : octets bruts, traités par l'appelant.
  }
  return data;
}

/** Objets indirects du fichier, plus ceux des flux d'objets compressés. */
async function parseObjects(bytes: Uint8Array): Promise<Map<number, PdfObject>> {
  const text = latin1(bytes);
  const objects = new Map<number, PdfObject>();
  const pattern = /(?:^|[\r\n])\s*(\d+)\s+(\d+)\s+obj\b/g;
  let match: RegExpExecArray | null;
  while ((match = pattern.exec(text))) {
    const id = Number(match[1]);
    const start = match.index + match[0].length;
    const end = text.indexOf("endobj", start);
    if (end < 0) break;
    const body = text.slice(start, end);
    const streamAt = body.indexOf("stream");
    if (streamAt >= 0) {
      let dataStart = start + streamAt + 6;
      if (text[dataStart] === "\r") dataStart++;
      if (text[dataStart] === "\n") dataStart++;
      const dict = body.slice(0, streamAt);
      const declared = /\/Length\s+(\d+)(?!\s+\d+\s+R)/.exec(dict);
      let dataEnd = text.lastIndexOf("endstream", end);
      if (declared) dataEnd = Math.min(dataEnd, dataStart + Number(declared[1]));
      while (dataEnd > dataStart && (text[dataEnd - 1] === "\n" || text[dataEnd - 1] === "\r") && !declared) dataEnd--;
      objects.set(id, { dict, stream: bytes.subarray(dataStart, Math.max(dataStart, dataEnd)) });
    } else {
      objects.set(id, { dict: body });
    }
    pattern.lastIndex = end + 6;
  }
  // Flux d'objets (PDF récents) : dictionnaires compressés à l'intérieur.
  for (const obj of [...objects.values()]) {
    if (!/\/Type\s*\/ObjStm\b/.test(obj.dict) || !obj.stream) continue;
    try {
      const data = await decodeStream(obj);
      const count = Number(/\/N\s+(\d+)/.exec(obj.dict)?.[1] ?? 0);
      const first = Number(/\/First\s+(\d+)/.exec(obj.dict)?.[1] ?? 0);
      const header = latin1(data.subarray(0, first)).trim().split(/\s+/).map(Number);
      for (let i = 0; i < count; i++) {
        const id = header[i * 2];
        const offset = first + (header[i * 2 + 1] ?? 0);
        const next = i + 1 < count ? first + (header[i * 2 + 3] ?? 0) : data.length;
        if (id && !objects.has(id)) objects.set(id, { dict: latin1(data.subarray(offset, next)) });
      }
    } catch {
      // Flux illisible : les autres objets restent utilisables.
    }
  }
  return objects;
}

const refOf = (dict: string, key: string): number | null => {
  const found = new RegExp(`/${key}\\s+(\\d+)\\s+\\d+\\s+R`).exec(dict);
  return found ? Number(found[1]) : null;
};

/** Dictionnaire inline ou référencé derrière une clé (Resources, Font…). */
function subDict(objects: Map<number, PdfObject>, dict: string, key: string): string {
  const ref = refOf(dict, key);
  if (ref) return objects.get(ref)?.dict ?? "";
  const at = dict.indexOf(`/${key}`);
  if (at < 0) return "";
  const open = dict.indexOf("<<", at);
  if (open < 0) return "";
  let depth = 0;
  for (let i = open; i < dict.length - 1; i++) {
    if (dict.startsWith("<<", i)) depth++;
    else if (dict.startsWith(">>", i) && --depth === 0) return dict.slice(open, i + 2);
  }
  return dict.slice(open);
}

interface FontInfo {
  base: string;
  toUnicode: Map<number, string> | null;
}

async function fontInfo(objects: Map<number, PdfObject>, dict: string): Promise<FontInfo> {
  const base = /\/BaseFont\s*\/([^\s/<>\[\]()]+)/.exec(dict)?.[1] ?? "";
  let toUnicode: Map<number, string> | null = null;
  const ref = refOf(dict, "ToUnicode");
  const cmapObj = ref ? objects.get(ref) : undefined;
  if (cmapObj?.stream) {
    try {
      const cmap = latin1(await decodeStream(cmapObj));
      toUnicode = new Map();
      const hexToText = (hex: string) => {
        let out = "";
        for (let i = 0; i + 4 <= hex.length; i += 4) out += String.fromCharCode(parseInt(hex.slice(i, i + 4), 16));
        return out;
      };
      for (const block of cmap.matchAll(/beginbfchar([\s\S]*?)endbfchar/g))
        for (const pair of block[1].matchAll(/<([0-9a-fA-F]+)>\s*<([0-9a-fA-F]+)>/g))
          toUnicode.set(parseInt(pair[1], 16), hexToText(pair[2]));
      for (const block of cmap.matchAll(/beginbfrange([\s\S]*?)endbfrange/g)) {
        for (const range of block[1].matchAll(/<([0-9a-fA-F]+)>\s*<([0-9a-fA-F]+)>\s*(<([0-9a-fA-F]+)>|\[([^\]]*)\])/g)) {
          const lo = parseInt(range[1], 16);
          const hi = parseInt(range[2], 16);
          if (hi - lo > 4096) continue;
          if (range[4]) {
            const start = parseInt(range[4].slice(-4), 16);
            const prefix = range[4].slice(0, -4);
            for (let code = lo; code <= hi; code++)
              toUnicode.set(code, hexToText(prefix + (start + code - lo).toString(16).padStart(4, "0")));
          } else if (range[5]) {
            const values = [...range[5].matchAll(/<([0-9a-fA-F]+)>/g)];
            values.forEach((value, i) => toUnicode!.set(lo + i, hexToText(value[1])));
          }
        }
      }
    } catch {
      toUnicode = null;
    }
  }
  return { base, toUnicode };
}

const WIN_ANSI: Record<number, string> = {
  0x80: "€", 0x82: "‚", 0x83: "ƒ", 0x84: "„", 0x85: "…", 0x86: "†", 0x87: "‡", 0x88: "ˆ",
  0x89: "‰", 0x8a: "Š", 0x8b: "‹", 0x8c: "Œ", 0x8e: "Ž", 0x91: "‘", 0x92: "’", 0x93: "“",
  0x94: "”", 0x95: "•", 0x96: "–", 0x97: "—", 0x98: "˜", 0x99: "™", 0x9a: "š", 0x9b: "›",
  0x9c: "œ", 0x9e: "ž", 0x9f: "Ÿ",
};

function decodeText(bytes: Uint8Array, font: FontInfo | undefined): string {
  if (font?.toUnicode?.size) {
    let out = "";
    for (let i = 0; i < bytes.length;) {
      const two = i + 1 < bytes.length ? (bytes[i] << 8) | bytes[i + 1] : -1;
      if (two >= 0 && font.toUnicode.has(two)) {
        out += font.toUnicode.get(two);
        i += 2;
      } else if (font.toUnicode.has(bytes[i])) {
        out += font.toUnicode.get(bytes[i]);
        i += 1;
      } else {
        i += two >= 0 && bytes[i] === 0 ? 2 : 1;
      }
    }
    if (out.trim()) return out;
  }
  if (bytes.length >= 2 && bytes[0] === 0xfe && bytes[1] === 0xff) {
    let out = "";
    for (let i = 2; i + 1 < bytes.length; i += 2) out += String.fromCharCode((bytes[i] << 8) | bytes[i + 1]);
    return out;
  }
  return [...bytes].map((b) => WIN_ANSI[b] ?? String.fromCharCode(b)).join("");
}

/** Police Marka la plus proche du nom d'origine ; le gras est conservé. */
function mapFont(base: string): { fontId: string; fontWeight: number } {
  const name = base.replace(/^[A-Z]{6}\+/, "").toLowerCase();
  const weight = /black|heavy/.test(name) ? 800 : /bold|semibold|demi/.test(name) ? 700 : /medium/.test(name) ? 600 : /light|thin/.test(name) ? 400 : 400;
  const families: [RegExp, string][] = [
    [/montserrat/, "montserrat"], [/poppins/, "poppins"], [/playfair/, "playfair"],
    [/lora/, "lora"], [/merriweather/, "merriweather"], [/oswald/, "oswald"],
    [/bebas/, "bebas-neue"], [/raleway/, "raleway"], [/nunito/, "nunito"],
    [/inter/, "inter"], [/roboto/, "public-sans"], [/times|georgia|garamond|serif/, "lora"],
    [/courier|mono/, "public-sans"], [/script|cursive|brush/, "dancing-script"],
    [/arial|helvetica|verdana|tahoma|calibri|segoe|sans/, "public-sans"],
  ];
  for (const [pattern, fontId] of families) if (pattern.test(name)) return { fontId, fontWeight: weight };
  return { fontId: "montserrat", fontWeight: weight };
}

const clamp01 = (v: number) => Math.max(0, Math.min(1, v));
const hexColor = (r: number, g: number, b: number) =>
  `#${[r, g, b].map((v) => Math.round(clamp01(v) * 255).toString(16).padStart(2, "0")).join("")}`;
const cmykColor = (c: number, m: number, y: number, k: number) =>
  hexColor((1 - clamp01(c)) * (1 - clamp01(k)), (1 - clamp01(m)) * (1 - clamp01(k)), (1 - clamp01(y)) * (1 - clamp01(k)));

type Operand = number | string | Uint8Array | Operand[] | { name: string };

/** Jetons d'un flux de contenu : nombres, noms, chaînes, tableaux, opérateurs. */
function tokenize(content: string): { operands: Operand[]; op: string }[] {
  const steps: { operands: Operand[]; op: string }[] = [];
  let operands: Operand[] = [];
  let i = 0;
  const readValue = (): Operand | null => {
    while (i < content.length && /[\s\0]/.test(content[i])) i++;
    if (i >= content.length) return null;
    const ch = content[i];
    if (ch === "%") {
      while (i < content.length && content[i] !== "\n") i++;
      return readValue();
    }
    if (ch === "(") {
      i++;
      const bytes: number[] = [];
      let depth = 1;
      while (i < content.length && depth > 0) {
        const c = content[i++];
        if (c === "\\") {
          const next = content[i++];
          const escapes: Record<string, number> = { n: 10, r: 13, t: 9, b: 8, f: 12, "(": 40, ")": 41, "\\": 92 };
          if (next in escapes) bytes.push(escapes[next]);
          else if (/[0-7]/.test(next)) {
            let octal = next;
            while (octal.length < 3 && /[0-7]/.test(content[i] ?? "")) octal += content[i++];
            bytes.push(parseInt(octal, 8) & 255);
          } else if (next !== "\n" && next !== "\r") bytes.push(next.charCodeAt(0) & 255);
        } else if (c === "(") {
          depth++;
          bytes.push(40);
        } else if (c === ")") {
          if (--depth > 0) bytes.push(41);
        } else bytes.push(c.charCodeAt(0) & 255);
      }
      return new Uint8Array(bytes);
    }
    if (ch === "<" && content[i + 1] !== "<") {
      const end = content.indexOf(">", i);
      const hex = content.slice(i + 1, end < 0 ? content.length : end).replace(/[^0-9a-fA-F]/g, "");
      i = end < 0 ? content.length : end + 1;
      const padded = hex.length % 2 ? `${hex}0` : hex;
      const bytes = new Uint8Array(padded.length / 2);
      for (let j = 0; j < bytes.length; j++) bytes[j] = parseInt(padded.slice(j * 2, j * 2 + 2), 16);
      return bytes;
    }
    if (ch === "[") {
      i++;
      const items: Operand[] = [];
      for (;;) {
        while (i < content.length && /\s/.test(content[i])) i++;
        if (i >= content.length || content[i] === "]") {
          i++;
          break;
        }
        const value = readValue();
        if (value === null) break;
        items.push(value);
      }
      return items;
    }
    if (ch === "/") {
      const start = ++i;
      while (i < content.length && !/[\s/<>\[\]()%]/.test(content[i])) i++;
      return { name: content.slice(start, i).replace(/#([0-9a-fA-F]{2})/g, (_, h: string) => String.fromCharCode(parseInt(h, 16))) };
    }
    const start = i;
    while (i < content.length && !/[\s/<>\[\]()%]/.test(content[i])) i++;
    const word = content.slice(start, i);
    if (!word) {
      i++;
      return readValue();
    }
    const num = Number(word);
    return Number.isFinite(num) && /^-?[\d.]+$/.test(word) ? num : word;
  };
  for (;;) {
    const value = readValue();
    if (value === null) break;
    if (typeof value === "string") {
      steps.push({ operands, op: value });
      operands = [];
      if (value === "ID") break; // Image inline : suite binaire non reconstruite.
    } else operands.push(value);
  }
  return steps;
}

interface PageContext {
  objects: Map<number, PdfObject>;
  scale: number;
  offsetX: number;
  offsetY: number;
  mediaX: number;
  mediaY: number;
  mediaW: number;
  mediaH: number;
  docW: number;
  docH: number;
  elements: DesignElement[];
  background: string | null;
  stats: { texts: number; images: number; shapes: number; skipped: number };
  imageBudget: { left: number };
}

const toDocX = (ctx: PageContext, x: number) => ctx.offsetX + (x - ctx.mediaX) * ctx.scale;
const toDocY = (ctx: PageContext, y: number) => ctx.offsetY + (ctx.mediaH - (y - ctx.mediaY)) * ctx.scale;

function pushElement(ctx: PageContext, el: DesignElement) {
  if (ctx.elements.length >= MAX_ELEMENTS_PER_PAGE) {
    ctx.stats.skipped++;
    return;
  }
  ctx.elements.push(el);
}

/** Image brute (DeviceRGB / DeviceGray, 8 bits) convertie en JPEG borné. */
async function rawImageDataUrl(obj: PdfObject): Promise<{ src: string; width: number; height: number } | null> {
  const width = Number(/\/Width\s+(\d+)/.exec(obj.dict)?.[1] ?? 0);
  const height = Number(/\/Height\s+(\d+)/.exec(obj.dict)?.[1] ?? 0);
  const bits = Number(/\/BitsPerComponent\s+(\d+)/.exec(obj.dict)?.[1] ?? 8);
  if (!width || !height || width > 6000 || height > 6000 || bits !== 8) return null;
  const gray = /\/DeviceGray/.test(obj.dict);
  const cmyk = /\/DeviceCMYK/.test(obj.dict);
  if (!gray && !cmyk && !/\/DeviceRGB/.test(obj.dict)) return null;
  const components = gray ? 1 : cmyk ? 4 : 3;
  let data = await decodeStream(obj);
  const predictor = Number(/\/Predictor\s+(\d+)/.exec(obj.dict)?.[1] ?? 1);
  const columns = Number(/\/Columns\s+(\d+)/.exec(obj.dict)?.[1] ?? width);
  const rowBytes = columns * components;
  if (predictor >= 10) {
    const rows: Uint8Array[] = [];
    let previous = new Uint8Array(rowBytes);
    for (let y = 0; y < height; y++) {
      const at = y * (rowBytes + 1);
      const filter = data[at] ?? 0;
      const row = new Uint8Array(data.subarray(at + 1, at + 1 + rowBytes));
      for (let x = 0; x < rowBytes; x++) {
        const left = x >= components ? row[x - components] : 0;
        const up = previous[x] ?? 0;
        const upLeft = x >= components ? previous[x - components] : 0;
        if (filter === 1) row[x] = (row[x] + left) & 255;
        else if (filter === 2) row[x] = (row[x] + up) & 255;
        else if (filter === 3) row[x] = (row[x] + ((left + up) >> 1)) & 255;
        else if (filter === 4) {
          const p = left + up - upLeft;
          const pa = Math.abs(p - left);
          const pb = Math.abs(p - up);
          const pc = Math.abs(p - upLeft);
          row[x] = (row[x] + (pa <= pb && pa <= pc ? left : pb <= pc ? up : upLeft)) & 255;
        }
      }
      rows.push(row);
      previous = row;
    }
    data = new Uint8Array(rows.flatMap((row) => [...row]));
  } else if (predictor === 2) {
    for (let y = 0; y < height; y++)
      for (let x = components; x < rowBytes; x++) data[y * rowBytes + x] = (data[y * rowBytes + x] + data[y * rowBytes + x - components]) & 255;
  }
  if (data.length < width * height * components) return null;
  const canvas = document.createElement("canvas");
  const shrink = Math.min(1, 1600 / Math.max(width, height));
  canvas.width = Math.max(1, Math.round(width * shrink));
  canvas.height = Math.max(1, Math.round(height * shrink));
  const full = document.createElement("canvas");
  full.width = width;
  full.height = height;
  const fullCtx = full.getContext("2d");
  const ctx2d = canvas.getContext("2d");
  if (!fullCtx || !ctx2d) return null;
  const image = fullCtx.createImageData(width, height);
  for (let i = 0; i < width * height; i++) {
    const at = i * components;
    if (gray) image.data.set([data[at], data[at], data[at], 255], i * 4);
    else if (cmyk) {
      const k = data[at + 3] / 255;
      image.data.set([255 * (1 - data[at] / 255) * (1 - k), 255 * (1 - data[at + 1] / 255) * (1 - k), 255 * (1 - data[at + 2] / 255) * (1 - k), 255], i * 4);
    } else image.data.set([data[at], data[at + 1], data[at + 2], 255], i * 4);
  }
  fullCtx.putImageData(image, 0, 0);
  ctx2d.drawImage(full, 0, 0, canvas.width, canvas.height);
  return { src: canvas.toDataURL("image/jpeg", 0.85), width, height };
}

function base64(bytes: Uint8Array): string {
  let binary = "";
  for (let i = 0; i < bytes.length; i += 8192) binary += String.fromCharCode(...bytes.subarray(i, i + 8192));
  return btoa(binary);
}

async function imageElement(ctx: PageContext, obj: PdfObject, ctm: Matrix): Promise<void> {
  const corners = [apply(ctm, 0, 0), apply(ctm, 1, 0), apply(ctm, 0, 1), apply(ctm, 1, 1)];
  const xs = corners.map(([x]) => toDocX(ctx, x));
  const ys = corners.map(([, y]) => toDocY(ctx, y));
  const x = Math.min(...xs);
  const y = Math.min(...ys);
  const width = Math.max(1, Math.max(...xs) - x);
  const height = Math.max(1, Math.max(...ys) - y);
  let src: string | null = null;
  let naturalWidth = Number(/\/Width\s+(\d+)/.exec(obj.dict)?.[1] ?? 0);
  let naturalHeight = Number(/\/Height\s+(\d+)/.exec(obj.dict)?.[1] ?? 0);
  if (/\/DCTDecode\b/.test(obj.dict) && obj.stream) {
    if (obj.stream.length <= MAX_IMAGE_DATA) src = `data:image/jpeg;base64,${base64(obj.stream)}`;
  } else {
    try {
      const raw = await rawImageDataUrl(obj);
      if (raw) {
        src = raw.src;
        naturalWidth = raw.width;
        naturalHeight = raw.height;
      }
    } catch {
      src = null;
    }
  }
  if (!src || src.length > MAX_IMAGE_DATA || src.length > ctx.imageBudget.left) {
    ctx.stats.skipped++;
    return;
  }
  ctx.imageBudget.left -= src.length;
  ctx.stats.images++;
  pushElement(ctx, createImage(src, naturalWidth || Math.round(width), naturalHeight || Math.round(height), {
    x: Math.round(x), y: Math.round(y), width: Math.round(width), height: Math.round(height), fit: "cover",
  }));
}

interface Resources {
  fonts: Map<string, FontInfo>;
  xobjects: Map<string, PdfObject>;
}

async function resourcesOf(objects: Map<number, PdfObject>, pageDict: string): Promise<Resources> {
  const resources = subDict(objects, pageDict, "Resources");
  const fonts = new Map<string, FontInfo>();
  const fontDict = subDict(objects, resources, "Font");
  for (const entry of fontDict.matchAll(/\/([^\s/<>\[\]()]+)\s+(\d+)\s+\d+\s+R/g)) {
    const fontObj = objects.get(Number(entry[2]));
    if (fontObj) fonts.set(entry[1], await fontInfo(objects, fontObj.dict));
  }
  const xobjects = new Map<string, PdfObject>();
  const xDict = subDict(objects, resources, "XObject");
  for (const entry of xDict.matchAll(/\/([^\s/<>\[\]()]+)\s+(\d+)\s+\d+\s+R/g)) {
    const xObj = objects.get(Number(entry[2]));
    if (xObj) xobjects.set(entry[1], xObj);
  }
  return { fonts, xobjects };
}

async function runContent(
  ctx: PageContext,
  content: string,
  resources: Resources,
  initialCtm: Matrix,
  depth: number,
): Promise<void> {
  let ctm = initialCtm;
  const stack: { ctm: Matrix; fill: string; stroke: string; lineWidth: number }[] = [];
  let fill = "#000000";
  let stroke = "#000000";
  let lineWidth = 1;
  let path: { x: number; y: number; width: number; height: number }[] = [];
  let fontName = "";
  let fontSize = 12;
  let textMatrix: Matrix = IDENTITY;
  let lineMatrix: Matrix = IDENTITY;
  let leading = 0;
  let charSpace = 0;
  let renderMode = 0;
  const nums = (operands: Operand[]) => operands.filter((o): o is number => typeof o === "number");

  const addText = (raw: string) => {
    const text = raw.replace(/\s+/g, " ").trim();
    if (!text || renderMode === 3) return;
    const combined = multiply(ctm, textMatrix);
    const [px, py] = apply(combined, 0, 0);
    const scaleY = Math.hypot(combined[1], combined[3]) || 1;
    const size = Math.max(4, fontSize * scaleY * ctx.scale);
    const font = mapFont(resources.fonts.get(fontName)?.base ?? "");
    const estimated = text.length * size * (font.fontWeight >= 700 ? 0.56 : 0.52) + charSpace * ctx.scale * text.length;
    const x = toDocX(ctx, px);
    const baseline = toDocY(ctx, py);
    const rotation = -Math.round((Math.atan2(combined[1], combined[0]) * 180) / Math.PI);
    // Fusionne les fragments d'une même ligne (même police, taille, couleur).
    const last = ctx.elements.at(-1);
    if (
      last?.type === "text" &&
      Math.abs(last.y - (baseline - size * 0.85)) < size * 0.35 &&
      Math.abs(last.fontSize - size) < 1 &&
      last.fontId === font.fontId &&
      last.fontWeight === font.fontWeight &&
      last.fill.type === "solid" && last.fill.color === fill &&
      x >= last.x + last.width * 0.4 &&
      x - (last.x + last.width) < size * 1.6
    ) {
      const gap = x - (last.x + last.width);
      last.text = `${last.text}${gap > size * 0.16 && !last.text.endsWith(" ") ? " " : ""}${text}`;
      last.width = Math.min(ctx.docW - last.x, x + estimated - last.x);
      return;
    }
    ctx.stats.texts++;
    pushElement(ctx, createText({
      text: text.slice(0, 5000),
      x: Math.round(x),
      y: Math.round(baseline - size * 0.85),
      width: Math.round(Math.max(size, Math.min(ctx.docW - x, estimated * 1.18 + size * 0.4))),
      height: Math.round(size * 1.3),
      rotation: Math.abs(rotation) > 0.5 && Math.abs(rotation) < 359.5 ? rotation : 0,
      fontId: font.fontId,
      fontWeight: font.fontWeight,
      fontSize: Math.round(size * 10) / 10,
      lineHeight: 1.2,
      fill: solid(fill),
    }) satisfies TextElement);
  };

  const advance = (text: string, adjustment = 0) => {
    const width = text.length * fontSize * 0.52 + adjustment;
    textMatrix = multiply(textMatrix, [1, 0, 0, 1, width, 0]);
  };

  const paintPath = (mode: "fill" | "stroke" | "both") => {
    for (const rect of path) {
      const coversPage = rect.width > ctx.mediaW * 0.95 && rect.height > ctx.mediaH * 0.95;
      if (coversPage && mode !== "stroke" && ctx.elements.length === 0) {
        ctx.background = fill;
        continue;
      }
      if (rect.width * ctx.scale < 1 || rect.height * ctx.scale < 0.6) continue;
      ctx.stats.shapes++;
      pushElement(ctx, createShape("rect", {
        x: Math.round(toDocX(ctx, rect.x)),
        y: Math.round(toDocY(ctx, rect.y + rect.height)),
        width: Math.round(rect.width * ctx.scale),
        height: Math.max(1, Math.round(rect.height * ctx.scale)),
        fill: mode === "stroke" ? { type: "none" } : solid(fill),
        stroke: mode === "fill" ? null : { color: stroke, width: Math.max(1, lineWidth * ctx.scale), dash: "solid" },
      }));
    }
    path = [];
  };

  for (const { operands, op } of tokenize(content)) {
    const values = nums(operands);
    switch (op) {
      case "q": stack.push({ ctm, fill, stroke, lineWidth }); break;
      case "Q": {
        const saved = stack.pop();
        if (saved) ({ ctm, fill, stroke, lineWidth } = saved);
        break;
      }
      case "cm": if (values.length >= 6) ctm = multiply(ctm, values.slice(0, 6) as Matrix); break;
      case "rg": if (values.length >= 3) fill = hexColor(values[0], values[1], values[2]); break;
      case "RG": if (values.length >= 3) stroke = hexColor(values[0], values[1], values[2]); break;
      case "g": if (values.length >= 1) fill = hexColor(values[0], values[0], values[0]); break;
      case "G": if (values.length >= 1) stroke = hexColor(values[0], values[0], values[0]); break;
      case "k": if (values.length >= 4) fill = cmykColor(values[0], values[1], values[2], values[3]); break;
      case "K": if (values.length >= 4) stroke = cmykColor(values[0], values[1], values[2], values[3]); break;
      case "sc": case "scn":
        if (values.length === 1) fill = hexColor(values[0], values[0], values[0]);
        else if (values.length === 3) fill = hexColor(values[0], values[1], values[2]);
        else if (values.length >= 4) fill = cmykColor(values[0], values[1], values[2], values[3]);
        break;
      case "SC": case "SCN":
        if (values.length === 1) stroke = hexColor(values[0], values[0], values[0]);
        else if (values.length === 3) stroke = hexColor(values[0], values[1], values[2]);
        else if (values.length >= 4) stroke = cmykColor(values[0], values[1], values[2], values[3]);
        break;
      case "w": if (values.length >= 1) lineWidth = values[0]; break;
      case "re": {
        if (values.length < 4) break;
        const [x, y, w, h] = values;
        const corners = [apply(ctm, x, y), apply(ctm, x + w, y), apply(ctm, x, y + h), apply(ctm, x + w, y + h)];
        const xs = corners.map(([cx]) => cx);
        const ys = corners.map(([, cy]) => cy);
        path.push({ x: Math.min(...xs), y: Math.min(...ys), width: Math.max(...xs) - Math.min(...xs), height: Math.max(...ys) - Math.min(...ys) });
        break;
      }
      case "m": case "l": case "c": case "v": case "y": case "h":
        if (op === "c" || op === "v" || op === "y") ctx.stats.skipped++;
        break;
      case "f": case "f*": case "F": paintPath("fill"); break;
      case "S": case "s": paintPath("stroke"); break;
      case "B": case "B*": case "b": case "b*": paintPath("both"); break;
      case "n": path = []; break;
      case "BT": textMatrix = IDENTITY; lineMatrix = IDENTITY; break;
      case "Tf": {
        const name = operands.find((o): o is { name: string } => typeof o === "object" && o !== null && "name" in o);
        if (name) fontName = name.name;
        if (values.length >= 1) fontSize = values.at(-1)!;
        break;
      }
      case "Td": case "TD": {
        if (values.length < 2) break;
        if (op === "TD") leading = -values[1];
        lineMatrix = multiply(lineMatrix, [1, 0, 0, 1, values[0], values[1]]);
        textMatrix = lineMatrix;
        break;
      }
      case "Tm":
        if (values.length >= 6) {
          textMatrix = values.slice(0, 6) as Matrix;
          lineMatrix = textMatrix;
        }
        break;
      case "TL": if (values.length >= 1) leading = values[0]; break;
      case "Tc": if (values.length >= 1) charSpace = values[0]; break;
      case "Tr": if (values.length >= 1) renderMode = values[0]; break;
      case "T*":
        lineMatrix = multiply(lineMatrix, [1, 0, 0, 1, 0, -leading]);
        textMatrix = lineMatrix;
        break;
      case "Tj": case "'": case '"': {
        if (op !== "Tj") {
          lineMatrix = multiply(lineMatrix, [1, 0, 0, 1, 0, -leading]);
          textMatrix = lineMatrix;
        }
        const bytes = operands.find((o): o is Uint8Array => o instanceof Uint8Array);
        if (bytes) {
          const text = decodeText(bytes, resources.fonts.get(fontName));
          addText(text);
          advance(text);
        }
        break;
      }
      case "TJ": {
        const array = operands.find((o): o is Operand[] => Array.isArray(o));
        if (!array) break;
        let text = "";
        let adjustment = 0;
        for (const item of array) {
          if (item instanceof Uint8Array) text += decodeText(item, resources.fonts.get(fontName));
          else if (typeof item === "number") {
            adjustment -= (item / 1000) * fontSize;
            if (item < -140 && text && !text.endsWith(" ")) text += " ";
          }
        }
        addText(text);
        advance(text, adjustment);
        break;
      }
      case "Do": {
        const name = operands.find((o): o is { name: string } => typeof o === "object" && o !== null && "name" in o);
        const xobj = name ? resources.xobjects.get(name.name) : undefined;
        if (!xobj) break;
        if (/\/Subtype\s*\/Image\b/.test(xobj.dict)) await imageElement(ctx, xobj, ctm);
        else if (/\/Subtype\s*\/Form\b/.test(xobj.dict) && depth < 3 && xobj.stream) {
          const matrixValues = /\/Matrix\s*\[([^\]]*)\]/.exec(xobj.dict)?.[1].trim().split(/\s+/).map(Number);
          const formMatrix = matrixValues?.length === 6 && matrixValues.every(Number.isFinite) ? (matrixValues as Matrix) : IDENTITY;
          const formResources = await resourcesOf(ctx.objects, xobj.dict);
          const merged: Resources = {
            fonts: new Map([...resources.fonts, ...formResources.fonts]),
            xobjects: new Map([...resources.xobjects, ...formResources.xobjects]),
          };
          await runContent(ctx, latin1(await decodeStream(xobj)), merged, multiply(ctm, formMatrix), depth + 1);
        } else ctx.stats.skipped++;
        break;
      }
      default:
        break;
    }
  }
}

interface PdfPageRef {
  dict: string;
  media: [number, number, number, number];
  resourcesDict: string;
}

/** Pages dans l'ordre de l'arbre /Pages, MediaBox et ressources hérités. */
function collectPages(objects: Map<number, PdfObject>): PdfPageRef[] {
  const pages: PdfPageRef[] = [];
  const visit = (dict: string, media: [number, number, number, number], resourcesDict: string, depth: number) => {
    if (depth > 12 || pages.length > MAX_PDF_PAGES * 2) return;
    const box = /\/MediaBox\s*\[([^\]]*)\]/.exec(dict)?.[1].trim().split(/\s+/).map(Number);
    const ownMedia = box?.length === 4 && box.every(Number.isFinite) ? (box as [number, number, number, number]) : media;
    const ownResources = /\/Resources\b/.test(dict) ? dict : resourcesDict;
    if (/\/Type\s*\/Page\b/.test(dict) && !/\/Type\s*\/Pages\b/.test(dict)) {
      pages.push({ dict, media: ownMedia, resourcesDict: ownResources });
      return;
    }
    const kids = /\/Kids\s*\[([^\]]*)\]/.exec(dict)?.[1] ?? "";
    for (const kid of kids.matchAll(/(\d+)\s+\d+\s+R/g)) {
      const child = objects.get(Number(kid[1]));
      if (child) visit(child.dict, ownMedia, ownResources, depth + 1);
    }
  };
  const catalog = [...objects.values()].find((obj) => /\/Type\s*\/Catalog\b/.test(obj.dict));
  const rootRef = catalog ? refOf(catalog.dict, "Pages") : null;
  const root = rootRef ? objects.get(rootRef) : undefined;
  if (root) visit(root.dict, [0, 0, 595, 842], root.dict, 0);
  if (!pages.length) {
    for (const obj of objects.values())
      if (/\/Type\s*\/Page\b/.test(obj.dict) && !/\/Type\s*\/Pages\b/.test(obj.dict)) {
        const box = /\/MediaBox\s*\[([^\]]*)\]/.exec(obj.dict)?.[1].trim().split(/\s+/).map(Number);
        pages.push({
          dict: obj.dict,
          media: box?.length === 4 && box.every(Number.isFinite) ? (box as [number, number, number, number]) : [0, 0, 595, 842],
          resourcesDict: obj.dict,
        });
      }
  }
  return pages;
}

/**
 * Importe un PDF en pages Marka éditables, ajustées à la taille de la
 * création courante. `maxPages` borne le nombre de pages ajoutées pour ne
 * jamais dépasser le plafond de la création ; le surplus est compté, pas tu.
 */
export async function importPdf(
  file: File,
  docWidth: number,
  docHeight: number,
  maxPages: number,
): Promise<PdfImportResult> {
  if (file.size > MAX_PDF_BYTES) throw new PdfImportError("tooLarge");
  if (maxPages < 1) throw new PdfImportError("noRoom");
  const bytes = new Uint8Array(await file.arrayBuffer());
  if (latin1(bytes.subarray(0, 1024)).indexOf("%PDF-") < 0) throw new PdfImportError("notPdf");
  if (/\/Encrypt\b/.test(latin1(bytes.subarray(Math.max(0, bytes.length - 200_000))))) throw new PdfImportError("encrypted");
  const objects = await parseObjects(bytes);
  const found = collectPages(objects);
  if (!found.length) throw new PdfImportError("empty");
  const wanted = found.slice(0, Math.min(maxPages, MAX_PDF_PAGES));
  const name = file.name.replace(/\.pdf$/i, "").slice(0, 160) || "PDF";
  const stats = { texts: 0, images: 0, shapes: 0, skipped: 0 };
  const imageBudget = { left: MAX_TOTAL_IMAGE_DATA };
  const pages: DesignPage[] = [];

  for (const [index, page] of wanted.entries()) {
    const [mediaX, mediaY, mediaRight, mediaTop] = page.media;
    const mediaW = Math.max(1, mediaRight - mediaX);
    const mediaH = Math.max(1, mediaTop - mediaY);
    const scale = Math.min(docWidth / mediaW, docHeight / mediaH);
    const ctx: PageContext = {
      objects,
      scale,
      offsetX: (docWidth - mediaW * scale) / 2,
      offsetY: (docHeight - mediaH * scale) / 2,
      mediaX,
      mediaY,
      mediaW,
      mediaH,
      docW: docWidth,
      docH: docHeight,
      elements: [],
      background: null,
      stats,
      imageBudget,
    };
    const resources = await resourcesOf(objects, page.resourcesDict);
    const contentsRef = refOf(page.dict, "Contents");
    const contentsArray = /\/Contents\s*\[([^\]]*)\]/.exec(page.dict)?.[1] ?? "";
    const contentRefs = contentsRef
      ? [contentsRef]
      : [...contentsArray.matchAll(/(\d+)\s+\d+\s+R/g)].map((m) => Number(m[1]));
    for (const ref of contentRefs) {
      const streamObj = objects.get(ref);
      if (streamObj?.stream) await runContent(ctx, latin1(await decodeStream(streamObj)), resources, IDENTITY, 0);
    }
    pages.push({
      id: newId(),
      name: `${name} · ${index + 1}`.slice(0, 120),
      source: { kind: "pdf", name, page: index + 1 },
      background: solid(ctx.background ?? "#ffffff"),
      elements: ctx.elements,
    });
  }
  if (!pages.some((page) => page.elements.length > 0)) throw new PdfImportError("empty");
  return { pages, skippedPages: found.length - wanted.length, ...stats };
}
