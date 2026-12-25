import { createImage, createShape, createText, newId, solid } from "./doc";
import type { BlendMode, DesignElement, DesignPage, ElementClip, Paint, PatternShape, TextElement } from "./types";

// Import PDF éditable façon Canva, inclus sans mur payant : chaque page du
// PDF devient une page Marka, les textes deviennent des éléments texte
// modifiables (position, taille, couleur, gras), les rectangles pleins des
// formes et les images intégrées des éléments image. Analyse locale dans le
// navigateur, aucun envoi du fichier. Les dégradés axiaux et radiaux (shadings
// et motifs de dégradé) deviennent de vrais dégradés Marka modifiables, sur les
// formes, le fond de page et les textes. Les transparences et modes de fusion
// (ExtGState ca, CA, BM) deviennent l'opacité et le mode de fusion réels des
// éléments, modifiables dans le Studio et rendus aux exports. Les motifs
// tuilés (PatternType 1, colorés ou non) deviennent de vraies peintures motif
// Marka répétées sur formes, fond et textes, matrice tournée, en miroir ou
// cisaillée décomposée en rotation, inclinaison et miroir de tuile. Les masques de transparence
// d'image (SMask), les masques explicites 1 bit et les masques de couleur
// (/Mask) sont composés en canal alpha réel dans un PNG, donc le
// détourage d'origine survit à l'import et aux exports. Les tracés libres
// de page (lignes et courbes de Bézier, remplis ou en trait, ouverts ou
// fermés) deviennent de vraies formes Marka modifiables, sommets en fraction
// de leur boîte. Les dégradés à fonction échantillonnée (FunctionType 0,
// table de couleurs du PDF) sont relus échantillon par échantillon et
// deviennent de vrais dégradés Marka modifiables, y compris quand le PDF
// donne une fonction par composante de couleur (tableau /Function de gris,
// RVB ou CMJN, chaque fonction relue comme les autres). Les dégradés à
// fonction calculée (type 4, mini langage PostScript du PDF) sont exécutés
// en bornes strictes, rupture de conditionnelle gardée en double arrêt.
// Les découpes (opérateurs W et W*, cercle, vague, forme libre) deviennent
// de vraies découpes d'élément Marka, en intersection quand elles se
// succèdent, règle pair-impair gardée, retirables dans l'inspecteur.
// Les images fax CCITT groupes 3 et 4 (pages scannées), les images grises
// 1 bit et les pochoirs ImageMask peints à la couleur courante deviennent
// de vraies images Marka, masques CCITT compris.
// Limites honnêtes : PDF chiffrés refusés, polices rapprochées de la
// bibliothèque Marka, images scannées sans texte non reconstruites.
// Les tracés composés (plusieurs sous-tracés peints ensemble) gardent leurs
// contre-formes : lettres creuses et anneaux restent creux, règle pair-impair
// (opérateurs étoilés) comme sens d'enroulement contraire (f, B, b), sur la page
// comme dans les motifs tuilés.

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
  /** Découpes actives en coordonnées document (opérateurs W/W*). */
  currentClips?: ElementClip[];
  background: Paint | null;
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
  // Découpe active : convertie en fraction de la boîte de l'élément
  // (rotation et miroir défaits), bornée comme le contrat des deux côtés.
  // Une découpe rectangulaire qui contient entièrement l'élément est sans
  // effet et n'est pas attachée (cas fréquent de la pleine page).
  const active = ctx.currentClips ?? [];
  if (active.length && el.width > 0 && el.height > 0) {
    const cx = el.x + el.width / 2;
    const cy = el.y + el.height / 2;
    const rad = (-(el.rotation || 0) * Math.PI) / 180;
    const cos = Math.cos(rad);
    const sin = Math.sin(rad);
    const corners: [number, number][] = [
      [el.x, el.y], [el.x + el.width, el.y],
      [el.x, el.y + el.height], [el.x + el.width, el.y + el.height],
    ].map(([px, py]): [number, number] => {
      const dx = px - cx;
      const dy = py - cy;
      const r = ((el.rotation || 0) * Math.PI) / 180;
      return [cx + dx * Math.cos(r) - dy * Math.sin(r), cy + dx * Math.sin(r) + dy * Math.cos(r)];
    });
    const clamp = (v: number) => Math.round(Math.max(-2, Math.min(3, v)) * 10000) / 10000;
    const clips: ElementClip[] = [];
    for (const clip of active.slice(-4)) {
      const rectPath = clip.paths.length === 1 && clip.paths[0].length === 4 &&
        new Set(clip.paths[0].map((pt) => Math.round(pt[0] * 100))).size === 2 &&
        new Set(clip.paths[0].map((pt) => Math.round(pt[1] * 100))).size === 2;
      if (rectPath) {
        const xs = clip.paths[0].map((pt) => pt[0]);
        const ys = clip.paths[0].map((pt) => pt[1]);
        if (corners.every(([px, py]) => px >= Math.min(...xs) - 0.5 && px <= Math.max(...xs) + 0.5 && py >= Math.min(...ys) - 0.5 && py <= Math.max(...ys) + 0.5)) continue;
      }
      if (clip.paths.length > 8) ctx.stats.skipped++;
      const paths = clip.paths.slice(0, 8).map((path) => {
        const sampled = path.length > 240
          ? Array.from({ length: 240 }, (_, i) => path[Math.round((i * (path.length - 1)) / 239)])
          : path;
        return sampled.map(([px, py]): [number, number] => {
          const dx = px - cx;
          const dy = py - cy;
          let fx = (dx * cos - dy * sin) / el.width + 0.5;
          let fy = (dx * sin + dy * cos) / el.height + 0.5;
          if (el.flipX) fx = 1 - fx;
          if (el.flipY) fy = 1 - fy;
          return [clamp(fx), clamp(fy)];
        });
      }).filter((path) => path.length >= 3);
      if (paths.length) clips.push({ paths, ...(clip.evenOdd ? { evenOdd: true } : {}) });
    }
    if (active.length > 4) ctx.stats.skipped += active.length - 4;
    if (clips.length) el.clips = clips;
  }
  ctx.elements.push(el);
}

/** Retire le prédicteur PNG/TIFF d'un flux image déjà décodé. */
function unpredict(obj: PdfObject, data: Uint8Array, height: number, rowBytes: number, bpp: number): Uint8Array {
  const predictor = Number(/\/Predictor\s+(\d+)/.exec(obj.dict)?.[1] ?? 1);
  if (predictor >= 10) {
    const rows: Uint8Array[] = [];
    let previous = new Uint8Array(rowBytes);
    for (let y = 0; y < height; y++) {
      const at = y * (rowBytes + 1);
      const filter = data[at] ?? 0;
      const row = new Uint8Array(data.subarray(at + 1, at + 1 + rowBytes));
      for (let x = 0; x < rowBytes; x++) {
        const left = x >= bpp ? row[x - bpp] : 0;
        const up = previous[x] ?? 0;
        const upLeft = x >= bpp ? previous[x - bpp] : 0;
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
    return new Uint8Array(rows.flatMap((row) => [...row]));
  }
  if (predictor === 2) {
    const out = new Uint8Array(data);
    for (let y = 0; y < height; y++)
      for (let x = bpp; x < rowBytes; x++) out[y * rowBytes + x] = (out[y * rowBytes + x] + out[y * rowBytes + x - bpp]) & 255;
    return out;
  }
  return data;
}

/**
 * Images fax CCITT (CCITTFaxDecode, groupes 3 et 4) : le format des pages
 * scannées et des documents administratifs. Décodage local complet, borné :
 * K négatif (groupe 4, deux dimensions), K nul (groupe 3 une dimension),
 * K positif (groupe 3 deux dimensions, étiquette après chaque fin de ligne),
 * fins de ligne et bits de remplissage, alignement d'octet, BlackIs1.
 * Le résultat est l'échantillon PDF 0 ou 1 de chaque pixel ; la couleur
 * vient ensuite du tableau Decode, comme pour toute image 1 bit.
 */
const MH_WHITE_TERM = [
  "00110101", "000111", "0111", "1000", "1011", "1100", "1110", "1111",
  "10011", "10100", "00111", "01000", "001000", "000011", "110100", "110101",
  "101010", "101011", "0100111", "0001100", "0001000", "0010111", "0000011", "0000100",
  "0101000", "0101011", "0010011", "0100100", "0011000", "00000010", "00000011", "00011010",
  "00011011", "00010010", "00010011", "00010100", "00010101", "00010110", "00010111", "00101000",
  "00101001", "00101010", "00101011", "00101100", "00101101", "00000100", "00000101", "00001010",
  "00001011", "01010010", "01010011", "01010100", "01010101", "00100100", "00100101", "01011000",
  "01011001", "01011010", "01011011", "01001010", "01001011", "00110010", "00110011", "00110100",
];
const MH_WHITE_MAKEUP: [number, string][] = [
  [64, "11011"], [128, "10010"], [192, "010111"], [256, "0110111"], [320, "00110110"],
  [384, "00110111"], [448, "01100100"], [512, "01100101"], [576, "01101000"], [640, "01100111"],
  [704, "011001100"], [768, "011001101"], [832, "011010010"], [896, "011010011"], [960, "011010100"],
  [1024, "011010101"], [1088, "011010110"], [1152, "011010111"], [1216, "011011000"], [1280, "011011001"],
  [1344, "011011010"], [1408, "011011011"], [1472, "010011000"], [1536, "010011001"], [1600, "010011010"],
  [1664, "011000"], [1728, "010011011"],
];
const MH_BLACK_TERM = [
  "0000110111", "010", "11", "10", "011", "0011", "0010", "00011",
  "000101", "000100", "0000100", "0000101", "0000111", "00000100", "00000111", "000011000",
  "0000010111", "0000011000", "0000001000", "00001100111", "00001101000", "00001101100", "00000110111", "00000101000",
  "00000010111", "00000011000", "000011001010", "000011001011", "000011001100", "000011001101", "000001101000", "000001101001",
  "000001101010", "000001101011", "000011010010", "000011010011", "000011010100", "000011010101", "000011010110", "000011010111",
  "000001101100", "000001101101", "000011011010", "000011011011", "000001010100", "000001010101", "000001010110", "000001010111",
  "000001100100", "000001100101", "000001010010", "000001010011", "000000100100", "000000110111", "000000111000", "000000100111",
  "000000101000", "000001011000", "000001011001", "000000101011", "000000101100", "000001011010", "000001100110", "000001100111",
];
const MH_BLACK_MAKEUP: [number, string][] = [
  [64, "0000001111"], [128, "000011001000"], [192, "000011001001"], [256, "000001011011"],
  [320, "000000110011"], [384, "000000110100"], [448, "000000110101"], [512, "0000001101100"],
  [576, "0000001101101"], [640, "0000001001010"], [704, "0000001001011"], [768, "0000001001100"],
  [832, "0000001001101"], [896, "0000001110010"], [960, "0000001110011"], [1024, "0000001110100"],
  [1088, "0000001110101"], [1152, "0000001110110"], [1216, "0000001110111"], [1280, "0000001010010"],
  [1344, "0000001010011"], [1408, "0000001010100"], [1472, "0000001010101"], [1536, "0000001011010"],
  [1600, "0000001011011"], [1664, "0000001100100"], [1728, "0000001100101"],
];
const MH_COMMON_MAKEUP: [number, string][] = [
  [1792, "00000001000"], [1856, "00000001100"], [1920, "00000001101"], [1984, "000000010010"],
  [2048, "000000010011"], [2112, "000000010100"], [2176, "000000010101"], [2240, "000000010110"],
  [2304, "000000010111"], [2368, "000000011100"], [2432, "000000011101"], [2496, "000000011110"],
  [2560, "000000011111"],
];

function mhTable(term: string[], makeup: [number, string][]): Map<number, number> {
  const table = new Map<number, number>();
  const add = (run: number, code: string) =>
    table.set((code.length << 13) | parseInt(code, 2), run);
  term.forEach((code, run) => add(run, code));
  for (const [run, code] of [...makeup, ...MH_COMMON_MAKEUP]) add(run, code);
  return table;
}
const MH_TABLES = [mhTable(MH_WHITE_TERM, MH_WHITE_MAKEUP), mhTable(MH_BLACK_TERM, MH_BLACK_MAKEUP)];

class BitReader {
  pos = 0;
  constructor(readonly data: Uint8Array) {}
  get done() {
    return this.pos >= this.data.length * 8;
  }
  bit(): number {
    if (this.done) return -1;
    const value = (this.data[this.pos >> 3] >> (7 - (this.pos % 8))) & 1;
    this.pos++;
    return value;
  }
  alignByte() {
    this.pos = Math.ceil(this.pos / 8) * 8;
  }
  /** Consomme une fin de ligne (remplissage de zéros puis 000000000001). */
  skipEndOfLine(): boolean {
    const saved = this.pos;
    let zeros = 0;
    while (zeros <= 64) {
      const bit = this.bit();
      if (bit === 0) zeros++;
      else if (bit === 1 && zeros >= 11) return true;
      else break;
    }
    this.pos = saved;
    return false;
  }
}

/** Une longueur de plage MH (composantes de prolongation puis terminale). */
function mhRun(reader: BitReader, black: boolean): number | null {
  const table = MH_TABLES[black ? 1 : 0];
  let total = 0;
  for (let parts = 0; parts < 8; parts++) {
    let code = 0;
    let run: number | undefined;
    for (let length = 1; length <= 13; length++) {
      const bit = reader.bit();
      if (bit < 0) return null;
      code = (code << 1) | bit;
      run = table.get((length << 13) | code);
      if (run !== undefined) break;
    }
    if (run === undefined) return null;
    total += run;
    if (run < 64) return total;
  }
  return null;
}

/** Ligne groupe 3 une dimension : plages alternées à partir du blanc. */
function ccittRow1d(reader: BitReader, width: number): Uint8Array | null {
  const row = new Uint8Array(width);
  let x = 0;
  let black = false;
  for (let guard = 0; x < width && guard <= width + 2; guard++) {
    const run = mhRun(reader, black);
    if (run === null || x + run > width) return null;
    if (black) row.fill(1, x, x + run);
    x += run;
    black = !black;
  }
  return x === width ? row : null;
}

/** Ligne deux dimensions (groupe 4 ou groupe 3 MR) contre la ligne de référence. */
function ccittRow2d(reader: BitReader, width: number, ref: Uint8Array): Uint8Array | null {
  const row = new Uint8Array(width);
  // Éléments changeants de la référence : positions où la couleur bascule.
  const changing: number[] = [];
  for (let x = 0; x < width; x++) {
    const before = x === 0 ? 0 : ref[x - 1];
    if (ref[x] !== before) changing.push(x);
  }
  let a0 = -1;
  let black = false;
  const fill = (to: number) => {
    if (black) row.fill(1, Math.max(a0, 0), Math.min(to, width));
  };
  for (let guard = 0; guard <= width + 2; guard++) {
    if (a0 >= width) return row;
    const b1 = changing.find((x) => x > a0 && (ref[x] === 1) !== black) ?? width;
    const b2 = changing.find((x) => x > b1) ?? width;
    // Codes deux dimensions, lus bit à bit : 1 vertical 0, 011/010 vertical
    // plus ou moins 1, 001 horizontal, 0001 passe, 000011/000010 plus ou
    // moins 2, 0000011/0000010 plus ou moins 3.
    let code = 0;
    let mode: string | null = null;
    for (let length = 1; length <= 7; length++) {
      const bit = reader.bit();
      if (bit < 0) return null;
      code = (code << 1) | bit;
      const key = `${length}:${code}`;
      mode = {
        "1:1": "v0", "3:3": "v1", "3:2": "v-1", "3:1": "h", "4:1": "pass",
        "6:3": "v2", "6:2": "v-2", "7:3": "v3", "7:2": "v-3",
      }[key] ?? null;
      if (mode) break;
      if (length === 7) return null;
    }
    if (mode === "pass") {
      if (b2 <= a0) return null;
      fill(b2);
      a0 = b2;
    } else if (mode === "h") {
      const first = mhRun(reader, black);
      const second = first === null ? null : mhRun(reader, !black);
      if (first === null || second === null) return null;
      const start = Math.max(a0, 0);
      if (start + first + second > width) return null;
      if (black) row.fill(1, start, start + first);
      else row.fill(1, start + first, start + first + second);
      a0 = start + first + second;
    } else if (mode) {
      const offset = Number(mode.slice(1));
      const a1 = b1 + offset;
      if (a1 < Math.max(a0, 0) || a1 > width) return null;
      fill(a1);
      a0 = a1;
      black = !black;
    } else return null;
  }
  return null;
}

interface OneBitImage {
  /** Échantillon PDF 0 ou 1 par pixel, ligne par ligne. */
  samples: Uint8Array;
  width: number;
  height: number;
}

/** Paramètres DecodeParms d'un flux CCITT, inline, référencés ou en tableau. */
function ccittParams(objects: Map<number, PdfObject>, obj: PdfObject): string {
  const ref = refOf(obj.dict, "DecodeParms") ?? refOf(obj.dict, "DP");
  if (ref) {
    const target = objects.get(ref)?.dict ?? "";
    const inner = /(\d+)\s+\d+\s+R/.exec(target);
    return inner && !target.includes("<<") ? objects.get(Number(inner[1]))?.dict ?? "" : target;
  }
  return subDict(objects, obj.dict, "DecodeParms") || subDict(objects, obj.dict, "DP");
}

/**
 * Décode un flux CCITTFaxDecode en échantillons 0/1. null si le flux est
 * hors bornes ou illisible : l'élément est alors compté ignoré, jamais
 * importé de travers. Une ligne endommagée en groupe 3 est resynchronisée
 * sur la fin de ligne suivante dans la limite DamagedRowsBeforeError
 * (défaut PDF 0, relevé à quelques lignes car les scanners réels en
 * produisent) ; au delà, refus honnête.
 */
async function ccittSamples(objects: Map<number, PdfObject>, obj: PdfObject): Promise<OneBitImage | null> {
  if (!obj.stream) return null;
  const width = Number(/\/Width\s+(\d+)/.exec(obj.dict)?.[1] ?? 0);
  const height = Number(/\/Height\s+(\d+)/.exec(obj.dict)?.[1] ?? 0);
  if (!width || !height || width > 6000 || height > 6000 || width * height > 24_000_000) return null;
  const params = ccittParams(objects, obj);
  const number = (key: string, fallback: number) => {
    const found = new RegExp(`/${key}\\s+(-?\\d+)`).exec(params);
    return found ? Number(found[1]) : fallback;
  };
  const flag = (key: string) => new RegExp(`/${key}\\s+true\\b`).test(params);
  const k = number("K", 0);
  const columns = number("Columns", 1728);
  if (columns < 1 || columns > 6000) return null;
  const blackIs1 = flag("BlackIs1");
  const byteAlign = flag("EncodedByteAlign");
  const damagedAllowed = Math.max(number("DamagedRowsBeforeError", 0), 3);
  let data: Uint8Array;
  try {
    data = await decodeStream(obj);
  } catch {
    return null;
  }
  const reader = new BitReader(data);
  const samples = new Uint8Array(width * height);
  let ref: Uint8Array = new Uint8Array(columns);
  let damaged = 0;
  for (let y = 0; y < height; y++) {
    if (byteAlign) reader.alignByte();
    let twoDimensional = k < 0;
    if (k >= 0) {
      const hadEol = reader.skipEndOfLine();
      if (k > 0) {
        // Étiquette après la fin de ligne : 1 ligne une dimension, 0 deux.
        // Sans fin de ligne, la première ligne est une dimension puis le
        // cycle K du groupe 3 s'applique.
        twoDimensional = hadEol ? reader.bit() === 0 : y % k !== 0;
      }
    }
    const row = twoDimensional
      ? ccittRow2d(reader, columns, ref)
      : ccittRow1d(reader, columns);
    if (!row) {
      damaged++;
      if (damaged > damagedAllowed || k < 0) return null;
      // Resynchronisation : chercher la prochaine fin de ligne.
      let resynced = false;
      for (let scan = 0; scan < 200_000 && !reader.done; scan++) {
        if (reader.skipEndOfLine()) {
          resynced = true;
          break;
        }
        reader.bit();
      }
      if (!resynced) return null;
      ref = new Uint8Array(columns);
      continue;
    }
    ref = row;
    for (let x = 0; x < width; x++) {
      const faxBlack = x < columns ? row[x] === 1 : false;
      samples[y * width + x] = faxBlack === blackIs1 ? 1 : 0;
    }
  }
  return { samples, width, height };
}

/** Image 1 bit brute (Flate ou non) en échantillons 0/1, prédicteur retiré. */
async function rawOneBitSamples(obj: PdfObject): Promise<OneBitImage | null> {
  const width = Number(/\/Width\s+(\d+)/.exec(obj.dict)?.[1] ?? 0);
  const height = Number(/\/Height\s+(\d+)/.exec(obj.dict)?.[1] ?? 0);
  if (!width || !height || width > 6000 || height > 6000 || width * height > 24_000_000) return null;
  const rowBytes = Math.ceil(width / 8);
  const raw = unpredict(obj, await decodeStream(obj), height, rowBytes, 1);
  if (raw.length < rowBytes * height) return null;
  const samples = new Uint8Array(width * height);
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++)
      samples[y * width + x] = (raw[y * rowBytes + (x >> 3)] >> (7 - (x % 8))) & 1;
  return { samples, width, height };
}

/** Échantillons 1 bit d'un objet image ou masque, CCITT ou bruts. */
async function oneBitSamples(objects: Map<number, PdfObject>, obj: PdfObject): Promise<OneBitImage | null> {
  return /\/CCITTFaxDecode\b/.test(obj.dict) ? ccittSamples(objects, obj) : rawOneBitSamples(obj);
}

interface AlphaMask {
  data: Uint8Array;
  width: number;
  height: number;
}

/**
 * Masque de transparence d'image (SMask) : image grise dont la luminance est
 * l'opacité. undefined sans masque, null si présent mais illisible (l'image
 * est alors comptée ignorée plutôt qu'importée opaque à tort).
 */
async function imageAlphaMask(objects: Map<number, PdfObject>, obj: PdfObject): Promise<AlphaMask | null | undefined> {
  const ref = refOf(obj.dict, "SMask");
  if (!ref) return undefined;
  const mask = objects.get(ref);
  if (!mask?.stream) return null;
  const width = Number(/\/Width\s+(\d+)/.exec(mask.dict)?.[1] ?? 0);
  const height = Number(/\/Height\s+(\d+)/.exec(mask.dict)?.[1] ?? 0);
  const bits = Number(/\/BitsPerComponent\s+(\d+)/.exec(mask.dict)?.[1] ?? 8);
  if (/\/CCITTFaxDecode\b/.test(mask.dict)) {
    const decoded = await ccittSamples(objects, mask);
    if (!decoded) return null;
    const decode = /\/Decode\s*\[\s*([\d.]+)\s+([\d.]+)\s*\]/.exec(mask.dict);
    const [from, to] = decode ? [Number(decode[1]), Number(decode[2])] : [0, 1];
    const data = new Uint8Array(decoded.samples.length);
    decoded.samples.forEach((sample, i) => {
      data[i] = Math.round(255 * Math.min(1, Math.max(0, from + sample * (to - from))));
    });
    return { data, width: decoded.width, height: decoded.height };
  }
  if (!width || !height || width > 6000 || height > 6000 || ![1, 2, 4, 8, 16].includes(bits)) return null;
  if (/\/DCTDecode|\/JPXDecode|\/JBIG2Decode/.test(mask.dict)) return null;
  const rowBytes = Math.ceil((width * bits) / 8);
  const raw = unpredict(mask, await decodeStream(mask), height, rowBytes, Math.max(1, Math.ceil(bits / 8)));
  if (raw.length < rowBytes * height) return null;
  const decode = /\/Decode\s*\[\s*([\d.]+)\s+([\d.]+)\s*\]/.exec(mask.dict);
  const invert = decode ? Number(decode[1]) > Number(decode[2]) : false;
  const max = (1 << bits) - 1;
  const data = new Uint8Array(width * height);
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) {
      let sample: number;
      if (bits === 8) sample = raw[y * rowBytes + x];
      else if (bits === 16) sample = (raw[(y * width + x) * 2] << 8) | raw[(y * width + x) * 2 + 1];
      else {
        const bitAt = x * bits;
        sample = (raw[y * rowBytes + (bitAt >> 3)] >> (8 - bits - (bitAt % 8))) & max;
      }
      const alpha = Math.round((sample / max) * 255);
      data[y * width + x] = invert ? 255 - alpha : alpha;
    }
  return { data, width, height };
}

/**
 * Masque explicite (/Mask vers un flux) : image 1 bit dont, avec le Decode
 * par défaut [0 1], l'échantillon 0 peint et 1 masque ; [1 0] inverse.
 * undefined sans masque de ce type, null si présent mais illisible.
 */
async function explicitMask(objects: Map<number, PdfObject>, obj: PdfObject): Promise<AlphaMask | null | undefined> {
  const ref = refOf(obj.dict, "Mask");
  if (!ref) return undefined;
  const mask = objects.get(ref);
  if (!mask) return null;
  if (!mask.stream) return undefined; // Tableau référencé : masque de couleur, ci dessous.
  const bits = Number(/\/BitsPerComponent\s+(\d+)/.exec(mask.dict)?.[1] ?? 1);
  if (/\/DCTDecode|\/JPXDecode|\/JBIG2Decode/.test(mask.dict)) return null;
  if (!/\/CCITTFaxDecode\b/.test(mask.dict) && bits !== 1) return null;
  const decoded = await oneBitSamples(objects, mask);
  if (!decoded) return null;
  const decode = /\/Decode\s*\[\s*([\d.]+)\s+([\d.]+)\s*\]/.exec(mask.dict);
  const paintSample = decode && Number(decode[1]) > Number(decode[2]) ? 1 : 0;
  const data = new Uint8Array(decoded.samples.length);
  decoded.samples.forEach((sample, i) => {
    data[i] = sample === paintSample ? 255 : 0;
  });
  return { data, width: decoded.width, height: decoded.height };
}

/**
 * Masque de couleur (/Mask tableau, inline ou référencé) : plages min max
 * par composante, sur les échantillons d'origine ; un pixel dont toutes les
 * composantes tombent dans les plages devient transparent.
 * undefined sans masque de ce type, null si présent mais hors bornes.
 */
function colorKeyMask(objects: Map<number, PdfObject>, obj: PdfObject): number[] | null | undefined {
  let text: string | null = null;
  const inline = /(?<!S)\/Mask\s*\[([^\]]*)\]/.exec(obj.dict);
  if (inline) text = inline[1];
  else {
    const ref = refOf(obj.dict, "Mask");
    const target = ref ? objects.get(ref) : undefined;
    if (target && !target.stream) text = /\[([^\]]*)\]/.exec(target.dict)?.[1] ?? null;
    else return undefined;
  }
  if (text === null) return null;
  const values = numbersOf(text);
  if (![2, 6, 8].includes(values.length)) return null;
  for (let i = 0; i < values.length; i += 2)
    if (!Number.isInteger(values[i]) || !Number.isInteger(values[i + 1]) ||
        values[i] < 0 || values[i + 1] > 255 || values[i] > values[i + 1]) return null;
  return values;
}

const inColorKey = (key: number[], samples: ArrayLike<number>) => {
  for (let c = 0; c * 2 < key.length; c++)
    if (samples[c] < key[c * 2] || samples[c] > key[c * 2 + 1]) return false;
  return true;
};

const maskAlphaAt = (mask: AlphaMask, x: number, y: number, width: number, height: number) =>
  mask.data[Math.min(mask.height - 1, Math.floor((y / height) * mask.height)) * mask.width +
    Math.min(mask.width - 1, Math.floor((x / width) * mask.width))];

/** Image brute (DeviceRGB / DeviceGray, 8 bits) convertie en JPEG borné, ou PNG si masque alpha. */
async function rawImageDataUrl(obj: PdfObject, masks: AlphaMask[] = [], colorKey?: number[]): Promise<{ src: string; width: number; height: number } | null> {
  const width = Number(/\/Width\s+(\d+)/.exec(obj.dict)?.[1] ?? 0);
  const height = Number(/\/Height\s+(\d+)/.exec(obj.dict)?.[1] ?? 0);
  const bits = Number(/\/BitsPerComponent\s+(\d+)/.exec(obj.dict)?.[1] ?? 8);
  if (!width || !height || width > 6000 || height > 6000 || bits !== 8) return null;
  const gray = /\/DeviceGray/.test(obj.dict);
  const cmyk = /\/DeviceCMYK/.test(obj.dict);
  if (!gray && !cmyk && !/\/DeviceRGB/.test(obj.dict)) return null;
  const components = gray ? 1 : cmyk ? 4 : 3;
  if (colorKey && colorKey.length !== components * 2) return null;
  const columns = Number(/\/Columns\s+(\d+)/.exec(obj.dict)?.[1] ?? width);
  const data = unpredict(obj, await decodeStream(obj), height, columns * components, components);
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
    let alpha = 255;
    for (const mask of masks) alpha = Math.min(alpha, maskAlphaAt(mask, i % width, Math.floor(i / width), width, height));
    if (colorKey && inColorKey(colorKey, data.subarray(at, at + components))) alpha = 0;
    if (gray) image.data.set([data[at], data[at], data[at], alpha], i * 4);
    else if (cmyk) {
      const k = data[at + 3] / 255;
      image.data.set([255 * (1 - data[at] / 255) * (1 - k), 255 * (1 - data[at + 1] / 255) * (1 - k), 255 * (1 - data[at + 2] / 255) * (1 - k), alpha], i * 4);
    } else image.data.set([data[at], data[at + 1], data[at + 2], alpha], i * 4);
  }
  fullCtx.putImageData(image, 0, 0);
  ctx2d.drawImage(full, 0, 0, canvas.width, canvas.height);
  return { src: masks.length || colorKey ? canvas.toDataURL("image/png") : canvas.toDataURL("image/jpeg", 0.85), width, height };
}

function base64(bytes: Uint8Array): string {
  let binary = "";
  for (let i = 0; i < bytes.length; i += 8192) binary += String.fromCharCode(...bytes.subarray(i, i + 8192));
  return btoa(binary);
}

/** JPEG du PDF composé avec son masque alpha, ressorti en PNG borné. */
async function jpegWithMaskDataUrl(stream: Uint8Array, masks: AlphaMask[], colorKey?: number[]): Promise<string | null> {
  const url = `data:image/jpeg;base64,${base64(stream)}`;
  const img = new Image();
  await new Promise<void>((resolve, reject) => {
    img.onload = () => resolve();
    img.onerror = () => reject(new Error("jpeg illisible"));
    img.src = url;
  });
  if (colorKey && colorKey.length === 8) return null; // JPEG CMJN décodé en RVB : plages inapplicables honnêtement.
  const width = img.naturalWidth;
  const height = img.naturalHeight;
  if (!width || !height || width > 6000 || height > 6000) return null;
  const canvas = document.createElement("canvas");
  const shrink = Math.min(1, 1600 / Math.max(width, height));
  canvas.width = Math.max(1, Math.round(width * shrink));
  canvas.height = Math.max(1, Math.round(height * shrink));
  const ctx2d = canvas.getContext("2d");
  if (!ctx2d) return null;
  ctx2d.drawImage(img, 0, 0, canvas.width, canvas.height);
  const image = ctx2d.getImageData(0, 0, canvas.width, canvas.height);
  for (let y = 0; y < canvas.height; y++)
    for (let x = 0; x < canvas.width; x++) {
      const at = (y * canvas.width + x) * 4;
      let alpha = 255;
      for (const mask of masks) alpha = Math.min(alpha, maskAlphaAt(mask, x, y, canvas.width, canvas.height));
      if (colorKey && inColorKey(colorKey, colorKey.length === 2 ? [image.data[at]] : image.data.subarray(at, at + 3))) alpha = 0;
      image.data[at + 3] = alpha;
    }
  ctx2d.putImageData(image, 0, 0);
  return canvas.toDataURL("image/png");
}

/**
 * Image 1 bit (CCITT ou brute) convertie en PNG borné : `rgba` donne la
 * couleur de chaque échantillon (gris selon Decode, ou couleur de
 * remplissage courante pour un pochoir ImageMask), les masques et le
 * masque de couleur composent l'alpha.
 */
function oneBitDataUrl(
  image: OneBitImage,
  rgba: (sample: number) => [number, number, number, number],
  masks: AlphaMask[] = [],
  colorKey?: number[],
): string | null {
  const { samples, width, height } = image;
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
  const pixels = fullCtx.createImageData(width, height);
  for (let i = 0; i < samples.length; i++) {
    const [r, g, b, baseAlpha] = rgba(samples[i]);
    let alpha = baseAlpha;
    for (const mask of masks)
      alpha = Math.min(alpha, maskAlphaAt(mask, i % width, Math.floor(i / width), width, height));
    if (colorKey && inColorKey(colorKey, [samples[i]])) alpha = 0;
    pixels.data.set([r, g, b, alpha], i * 4);
  }
  fullCtx.putImageData(pixels, 0, 0);
  ctx2d.drawImage(full, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL("image/png");
}

const hexRgb = (hex: string): [number, number, number] => [
  parseInt(hex.slice(1, 3), 16) || 0,
  parseInt(hex.slice(3, 5), 16) || 0,
  parseInt(hex.slice(5, 7), 16) || 0,
];

async function imageElement(ctx: PageContext, obj: PdfObject, ctm: Matrix, opacity = 1, blend?: BlendMode, fillColor = "#000000"): Promise<void> {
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
  const masks: AlphaMask[] = [];
  let colorKey: number[] | undefined;
  try {
    const found = await imageAlphaMask(ctx.objects, obj);
    const explicit = await explicitMask(ctx.objects, obj);
    const key = colorKeyMask(ctx.objects, obj);
    if (found === null || explicit === null || key === null) {
      ctx.stats.skipped++; // Masque présent mais illisible : pas d'image opaque à tort.
      return;
    }
    if (found) masks.push(found);
    if (explicit) masks.push(explicit);
    colorKey = key;
  } catch {
    ctx.stats.skipped++;
    return;
  }
  const hasAlpha = masks.length > 0 || Boolean(colorKey);
  const isMask = /\/ImageMask\s+true\b/.test(obj.dict);
  const bits = Number(/\/BitsPerComponent\s+(\d+)/.exec(obj.dict)?.[1] ?? 1);
  if (isMask || /\/CCITTFaxDecode\b/.test(obj.dict) || bits === 1) {
    try {
      const decoded = await oneBitSamples(ctx.objects, obj);
      if (decoded) {
        naturalWidth = decoded.width;
        naturalHeight = decoded.height;
        const decode = /\/Decode\s*\[\s*([\d.]+)\s+([\d.]+)\s*\]/.exec(obj.dict);
        const [from, to] = decode ? [Number(decode[1]), Number(decode[2])] : [0, 1];
        if (isMask) {
          // Pochoir : l'échantillon qui peint prend la couleur de
          // remplissage courante, l'autre reste transparent. Decode
          // [0 1] par défaut : 0 peint, 1 masque ; [1 0] inverse.
          const paintSample = from > to ? 1 : 0;
          const [r, g, b] = hexRgb(fillColor);
          src = oneBitDataUrl(decoded, (sample) =>
            sample === paintSample ? [r, g, b, 255] : [r, g, b, 0], masks);
        } else if (!/\/DeviceGray/.test(obj.dict) && /\/ColorSpace\b/.test(obj.dict)) {
          src = null; // 1 bit couleur indexée ou autre : comptée ignorée.
        } else {
          src = oneBitDataUrl(decoded, (sample) => {
            const gray = Math.round(255 * Math.min(1, Math.max(0, from + sample * (to - from))));
            return [gray, gray, gray, 255];
          }, masks, colorKey && colorKey.length === 2 ? colorKey : undefined);
          if (colorKey && colorKey.length !== 2) src = null;
        }
      }
    } catch {
      src = null;
    }
  } else if (/\/DCTDecode\b/.test(obj.dict) && obj.stream) {
    if (hasAlpha) {
      try {
        src = await jpegWithMaskDataUrl(obj.stream, masks, colorKey);
      } catch {
        src = null;
      }
    } else if (obj.stream.length <= MAX_IMAGE_DATA) src = `data:image/jpeg;base64,${base64(obj.stream)}`;
  } else {
    try {
      const raw = await rawImageDataUrl(obj, masks, colorKey);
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
    opacity, ...(blend && blend !== "normal" ? { blend } : {}),
  }));
}


/** Dégradé PDF (shading axial type 2 ou radial type 3) prêt pour Marka. */
interface Shading {
  kind: "linear" | "radial";
  coords: number[];
  stops: { offset: number; color: string }[];
  matrix: Matrix;
}

const numbersOf = (text: string) => text.trim().split(/\s+/).filter(Boolean).map(Number);
const arrayOf = (dict: string, key: string): number[] | null => {
  const found = new RegExp(`/${key}\\s*\\[([^\\]]*)\\]`).exec(dict);
  if (!found) return null;
  const values = numbersOf(found[1]);
  return values.length && values.every(Number.isFinite) ? values : null;
};

/** Couleur PDF selon le nombre de composantes : gris, RVB ou CMJN. */
function componentsColor(values: number[]): string {
  if (values.length >= 4) return cmykColor(values[0], values[1], values[2], values[3]);
  if (values.length === 3) return hexColor(values[0], values[1], values[2]);
  const gray = values[0] ?? 0;
  return hexColor(gray, gray, gray);
}

/**
 * Arrêts d'une fonction échantillonnée PDF (type 0) : la table de couleurs
 * du flux est relue échantillon par échantillon (1 à 32 bits, gris, RVB ou
 * CMJN), Encode et Decode respectés, puis évaluée en huit arrêts au plus
 * comme le contrat du document. Bornes strictes : taille, bits et longueur
 * du flux vérifiés avant toute lecture, rien d'inventé si la table est
 * incomplète.
 */
interface PdfFunction {
  /**
   * Valeurs des composantes en un point du dégradé, bornées 0 à 1.
   * `fromLeft` évalue juste avant une rupture de fonction cousue.
   */
  at: (t: number, fromLeft?: boolean) => number[];
  /** Positions où évaluer pour garder la forme de la fonction. */
  positions: number[];
  /** Ruptures franches (bornes de fonction cousue) à garder en double arrêt. */
  breaks?: number[];
}

async function sampledFunction(
  fn: PdfObject,
  dict: string,
): Promise<PdfFunction | null> {
  if (!fn.stream) return null;
  const size = arrayOf(dict, "Size")?.[0] ?? 0;
  const bits = Number(/\/BitsPerSample\s+(\d+)/.exec(dict)?.[1] ?? 0);
  if (!Number.isInteger(size) || size < 2 || size > 8192) return null;
  if (![1, 2, 4, 8, 16, 32].includes(bits)) return null;
  const range = arrayOf(dict, "Range");
  const decode = arrayOf(dict, "Decode") ?? range;
  if (!decode || decode.length % 2 !== 0) return null;
  const outputs = decode.length / 2;
  if (![1, 3, 4].includes(outputs)) return null;
  const domain = arrayOf(dict, "Domain") ?? [0, 1];
  const encode = arrayOf(dict, "Encode") ?? [0, size - 1];
  if (domain.length < 2 || encode.length < 2 || !(domain[1] > domain[0])) return null;
  let data: Uint8Array;
  try {
    data = await decodeStream(fn);
  } catch {
    return null;
  }
  const expectedBits = size * outputs * bits;
  if (data.length > 2_000_000 || data.length * 8 < expectedBits) return null;
  const maxRaw = 2 ** bits - 1;
  const sample = (index: number, component: number): number => {
    let bitAt = (index * outputs + component) * bits;
    let raw = 0;
    for (let i = 0; i < bits; i++, bitAt++)
      raw = raw * 2 + ((data[bitAt >> 3] >> (7 - (bitAt & 7))) & 1);
    const lo = decode[component * 2];
    const hi = decode[component * 2 + 1];
    let value = lo + (raw / maxRaw) * (hi - lo);
    if (range) value = Math.min(range[component * 2 + 1], Math.max(range[component * 2], value));
    return clamp01(value);
  };
  // Évaluation en un point du dégradé : domaine borné, Encode vers la
  // table, interpolation linéaire entre échantillons voisins (l'ordre 3
  // cubique est approché ainsi, dit au journal).
  const at = (t: number): number[] => {
    const x = Math.min(domain[1], Math.max(domain[0], t));
    let at = encode[0] + ((x - domain[0]) / (domain[1] - domain[0])) * (encode[1] - encode[0]);
    at = Math.min(size - 1, Math.max(0, at));
    const low = Math.floor(at);
    const high = Math.min(size - 1, low + 1);
    const frac = at - low;
    return Array.from({ length: outputs }, (_, c) =>
      sample(low, c) + (sample(high, c) - sample(low, c)) * frac);
  };
  const positions = size <= 8 && encode[1] !== encode[0]
    ? [0, 1, ...Array.from({ length: size }, (_, i) =>
        clamp01(domain[0] + ((i - encode[0]) / (encode[1] - encode[0])) * (domain[1] - domain[0])))]
    : Array.from({ length: 8 }, (_, i) => i / 7);
  return { at, positions };
}

/**
 * Entrées d'un tableau de dictionnaires PDF (références ou inline, dans
 * l'ordre) : fonctions cousues /Functions et tableau /Function par
 * composante. Une référence pendante refuse le tableau entier plutôt que
 * de décaler les composantes.
 */
function arrayParts(objects: Map<number, PdfObject>, dict: string, key: string): PdfObject[] | null {
  const listAt = dict.search(new RegExp(`/${key}(?![A-Za-z])`));
  if (listAt < 0) return null;
  const open = dict.indexOf("[", listAt);
  if (open < 0) return null;
  let bracket = 0;
  let close = -1;
  for (let i = open; i < dict.length; i++) {
    if (dict[i] === "[") bracket++;
    else if (dict[i] === "]" && --bracket === 0) { close = i; break; }
  }
  if (close < 0) return null;
  const inside = dict.slice(open + 1, close);
  const parts: PdfObject[] = [];
  let at = 0;
  while (at < inside.length) {
    if (inside.startsWith("<<", at)) {
      let level = 0;
      let end = at;
      for (; end < inside.length - 1; end++) {
        if (inside.startsWith("<<", end)) level++;
        else if (inside.startsWith(">>", end) && --level === 0) { end += 2; break; }
      }
      if (level !== 0) return null;
      parts.push({ dict: inside.slice(at, end) });
      at = end;
      continue;
    }
    const ref = /^(\d+)\s+\d+\s+R/.exec(inside.slice(at));
    if (ref) {
      const target = objects.get(Number(ref[1]));
      if (!target) return null;
      parts.push(target);
      at += ref[0].length;
      continue;
    }
    at++;
  }
  return parts;
}

type CalcToken = number | boolean | string | CalcToken[];

/** Programme d'une fonction calculée (type 4), jetons bornés et imbriqués. */
function parseCalcProgram(source: string): CalcToken[] | null {
  const tokens = source.replace(/%[^\r\n]*/g, " ").match(/\{|\}|[^\s{}]+/g) ?? [];
  if (tokens.length < 2 || tokens.length > 4096 || tokens[0] !== "{" || tokens[tokens.length - 1] !== "}")
    return null;
  let at = 0;
  const parseBlock = (depth: number): CalcToken[] | null => {
    if (depth > 16 || tokens[at++] !== "{") return null;
    const block: CalcToken[] = [];
    while (at < tokens.length && tokens[at] !== "}") {
      const token = tokens[at];
      if (token === "{") {
        const nested = parseBlock(depth + 1);
        if (!nested) return null;
        block.push(nested);
        continue;
      }
      at++;
      if (token === "true" || token === "false") block.push(token === "true");
      else if (/^[+-]?(\d+\.?\d*|\.\d+)$/.test(token)) block.push(Number(token));
      else if (/^[A-Za-z]+$/.test(token)) block.push(token);
      else return null;
    }
    if (tokens[at++] !== "}") return null;
    return block;
  };
  const program = parseBlock(0);
  return program && at === tokens.length ? program : null;
}

/**
 * Exécution bornée du mini langage PostScript des fonctions calculées PDF :
 * arithmétique, comparaisons, logique, conditionnelles et pile, rien
 * d'autre. Tout opérateur inconnu, dépassement ou valeur non finie refuse
 * la fonction entière plutôt que d'inventer une couleur.
 */
function runCalcProgram(program: CalcToken[], input: number): (number | boolean)[] | null {
  const stack: (number | boolean | CalcToken[])[] = [input];
  let steps = 0;
  const num = (): number | null => {
    const value = stack.pop();
    return typeof value === "number" && Number.isFinite(value) ? value : null;
  };
  const bool = (): boolean | null => {
    const value = stack.pop();
    return typeof value === "boolean" ? value : null;
  };
  const run = (block: CalcToken[], depth: number): boolean => {
    if (depth > 16) return false;
    for (const token of block) {
      if (++steps > 10000 || stack.length > 256) return false;
      if (typeof token !== "string") { stack.push(token); continue; }
      const binary = (op: (a: number, b: number) => number): boolean => {
        const b = num(); const a = num();
        if (a === null || b === null) return false;
        const value = op(a, b);
        if (!Number.isFinite(value)) return false;
        stack.push(value);
        return true;
      };
      const unary = (op: (a: number) => number): boolean => {
        const a = num();
        if (a === null) return false;
        const value = op(a);
        if (!Number.isFinite(value)) return false;
        stack.push(value);
        return true;
      };
      let ok = true;
      switch (token) {
        case "abs": ok = unary(Math.abs); break;
        case "add": ok = binary((a, b) => a + b); break;
        case "atan": ok = binary((a, b) => (Math.atan2(a, b) * 180 / Math.PI + 360) % 360); break;
        case "ceiling": ok = unary(Math.ceil); break;
        case "cos": ok = unary((a) => Math.cos(a * Math.PI / 180)); break;
        case "cvi": ok = unary(Math.trunc); break;
        case "cvr": ok = unary((a) => a); break;
        case "div": ok = binary((a, b) => (b === 0 ? NaN : a / b)); break;
        case "exp": ok = binary(Math.pow); break;
        case "floor": ok = unary(Math.floor); break;
        case "idiv": ok = binary((a, b) => (Math.trunc(b) === 0 ? NaN : Math.trunc(Math.trunc(a) / Math.trunc(b)))); break;
        case "ln": ok = unary((a) => (a > 0 ? Math.log(a) : NaN)); break;
        case "log": ok = unary((a) => (a > 0 ? Math.log10(a) : NaN)); break;
        case "mod": ok = binary((a, b) => (Math.trunc(b) === 0 ? NaN : Math.trunc(a) % Math.trunc(b))); break;
        case "mul": ok = binary((a, b) => a * b); break;
        case "neg": ok = unary((a) => -a); break;
        case "round": ok = unary(Math.round); break;
        case "sin": ok = unary((a) => Math.sin(a * Math.PI / 180)); break;
        case "sqrt": ok = unary((a) => (a >= 0 ? Math.sqrt(a) : NaN)); break;
        case "sub": ok = binary((a, b) => a - b); break;
        case "truncate": ok = unary(Math.trunc); break;
        case "eq": case "ne": {
          const b = stack.pop(); const a = stack.pop();
          if ((typeof a !== "number" && typeof a !== "boolean") || typeof a !== typeof b) ok = false;
          else stack.push(token === "eq" ? a === b : a !== b);
          break;
        }
        case "ge": case "gt": case "le": case "lt": {
          const b = num(); const a = num();
          if (a === null || b === null) ok = false;
          else stack.push(token === "ge" ? a >= b : token === "gt" ? a > b : token === "le" ? a <= b : a < b);
          break;
        }
        case "and": case "or": case "xor": {
          const b = stack.pop(); const a = stack.pop();
          if (typeof a === "boolean" && typeof b === "boolean")
            stack.push(token === "and" ? a && b : token === "or" ? a || b : a !== b);
          else if (typeof a === "number" && typeof b === "number")
            stack.push(token === "and" ? Math.trunc(a) & Math.trunc(b) : token === "or" ? Math.trunc(a) | Math.trunc(b) : Math.trunc(a) ^ Math.trunc(b));
          else ok = false;
          break;
        }
        case "bitshift": ok = binary((a, b) => (Math.trunc(b) >= 0 ? Math.trunc(a) << Math.trunc(b) : Math.trunc(a) >> -Math.trunc(b))); break;
        case "not": {
          const a = stack.pop();
          if (typeof a === "boolean") stack.push(!a);
          else if (typeof a === "number") stack.push(~Math.trunc(a));
          else ok = false;
          break;
        }
        case "true": stack.push(true); break;
        case "false": stack.push(false); break;
        case "if": {
          const proc = stack.pop(); const cond = bool();
          if (!Array.isArray(proc) || cond === null) ok = false;
          else if (cond) ok = run(proc, depth + 1);
          break;
        }
        case "ifelse": {
          const elseProc = stack.pop(); const thenProc = stack.pop(); const cond = bool();
          if (!Array.isArray(elseProc) || !Array.isArray(thenProc) || cond === null) ok = false;
          else ok = run(cond ? thenProc : elseProc, depth + 1);
          break;
        }
        case "copy": {
          const count = num();
          if (count === null || !Number.isInteger(count) || count < 0 || count > stack.length) ok = false;
          else stack.push(...stack.slice(stack.length - count));
          break;
        }
        case "dup": if (!stack.length) ok = false; else stack.push(stack[stack.length - 1]); break;
        case "exch": {
          if (stack.length < 2) ok = false;
          else { const top = stack[stack.length - 1]; stack[stack.length - 1] = stack[stack.length - 2]; stack[stack.length - 2] = top; }
          break;
        }
        case "index": {
          const count = num();
          if (count === null || !Number.isInteger(count) || count < 0 || count >= stack.length) ok = false;
          else stack.push(stack[stack.length - 1 - count]);
          break;
        }
        case "pop": if (!stack.length) ok = false; else stack.pop(); break;
        case "roll": {
          const shift = num(); const count = num();
          if (count === null || shift === null || !Number.isInteger(count) || !Number.isInteger(shift) || count < 0 || count > stack.length) ok = false;
          else if (count > 0) {
            const part = stack.splice(stack.length - count, count);
            const by = ((shift % count) + count) % count;
            stack.push(...part.slice(count - by), ...part.slice(0, count - by));
          }
          break;
        }
        default: ok = false;
      }
      if (!ok) return false;
    }
    return true;
  };
  if (!run(program, 0)) return null;
  const out: (number | boolean)[] = [];
  for (const value of stack) {
    if (typeof value !== "number" && typeof value !== "boolean") return null;
    out.push(value);
  }
  return out;
}

/**
 * Fonction calculée (type 4) : programme du flux exécuté en bornes strictes,
 * sorties bornées par /Range. Sondée en 33 points avant acceptation, une
 * rupture franche de conditionnelle devient un double arrêt comme les
 * fonctions cousues, au plus trois ruptures gardées.
 */
async function calculatedFunction(fn: PdfObject, dict: string): Promise<PdfFunction | null> {
  if (!fn.stream) return null;
  const range = arrayOf(dict, "Range");
  if (!range || range.length % 2 !== 0 || ![1, 3, 4].includes(range.length / 2)) return null;
  const outputs = range.length / 2;
  const domain = arrayOf(dict, "Domain") ?? [0, 1];
  if (domain.length !== 2 || !(domain[1] > domain[0])) return null;
  let data: Uint8Array;
  try {
    data = await decodeStream(fn);
  } catch {
    return null;
  }
  if (data.length > 65536) return null;
  const program = parseCalcProgram(latin1(data));
  if (!program) return null;
  const evaluate = (t: number): number[] | null => {
    const input = domain[0] + clamp01(t) * (domain[1] - domain[0]);
    const out = runCalcProgram(program, input);
    if (!out || out.length !== outputs || out.some((value) => typeof value !== "number")) return null;
    return (out as number[]).map((value, c) =>
      clamp01(Math.min(range[c * 2 + 1], Math.max(range[c * 2], value))));
  };
  const probes: number[][] = [];
  for (let i = 0; i <= 32; i++) {
    const value = evaluate(i / 32);
    if (!value) return null;
    probes.push(value);
  }
  const breaks: number[] = [];
  for (let i = 0; i < 32 && breaks.length < 3; i++) {
    const jump = Math.max(...probes[i].map((value, c) => Math.abs(value - probes[i + 1][c])));
    if (jump <= 0.35) continue;
    let low = i / 32;
    let high = (i + 1) / 32;
    for (let step = 0; step < 12; step++) {
      const mid = (low + high) / 2;
      const value = evaluate(mid);
      if (!value) return null;
      const nearLeft = Math.max(...value.map((v, c) => Math.abs(v - probes[i][c]))) <= jump / 2;
      if (nearLeft) low = mid; else high = mid;
    }
    breaks.push(Math.round(high * 10000) / 10000);
  }
  const uniform = Math.max(2, 8 - breaks.length * 2);
  return {
    at: (t, fromLeft) => evaluate(clamp01(t) - (fromLeft ? 0.000001 : 0)) ?? probes[0],
    positions: [...Array.from({ length: uniform }, (_, i) => i / (uniform - 1)), ...breaks],
    breaks,
  };
}

/**
 * Évaluateur d'une fonction PDF : échantillonnée (0), exponentielle (2),
 * cousue (3), calculée (4). Chaque fonction rend ses composantes en un
 * point ; le même évaluateur sert au dégradé simple et au tableau par
 * composante.
 */
async function functionEvaluator(
  objects: Map<number, PdfObject>,
  fn: PdfObject,
  depth: number,
): Promise<PdfFunction | null> {
  if (depth > 3) return null;
  const dict = fn.dict;
  const type = Number(/\/FunctionType\s+(\d+)/.exec(dict)?.[1] ?? -1);
  if (type === 0) return sampledFunction(fn, dict);
  if (type === 2) {
    const from = arrayOf(dict, "C0") ?? [0];
    const to = arrayOf(dict, "C1") ?? [1];
    if (from.length !== to.length || ![1, 3, 4].includes(from.length)) return null;
    const domain = arrayOf(dict, "Domain") ?? [0, 1];
    if (domain.length < 2 || !(domain[1] > domain[0])) return null;
    const parsed = Number(/\/N\s+([\d.]+)/.exec(dict)?.[1] ?? 1);
    const exponent = Number.isFinite(parsed) && parsed > 0 ? parsed : 1;
    return {
      at: (t) => {
        const x = Math.min(domain[1], Math.max(domain[0], t));
        const f = Math.pow((x - domain[0]) / (domain[1] - domain[0]), exponent);
        return from.map((value, c) => clamp01(value + (to[c] - value) * f));
      },
      positions: [
        clamp01(domain[0]),
        ...(Math.abs(exponent - 1) > 0.05 ? [0.5] : []),
        clamp01(domain[1]),
      ],
    };
  }
  if (type === 3) {
    const parts = arrayParts(objects, dict, "Functions");
    if (!parts?.length || parts.length > 8) return null;
    const subs: PdfFunction[] = [];
    for (const part of parts) {
      const sub = await functionEvaluator(objects, part, depth + 1);
      if (!sub) return null;
      subs.push(sub);
    }
    const bounds = arrayOf(dict, "Bounds") ?? [];
    const encode = arrayOf(dict, "Encode");
    const startOf = (index: number) => (index === 0 ? 0 : clamp01(bounds[index - 1] ?? index / parts.length));
    const endOf = (index: number) =>
      index === parts.length - 1 ? 1 : clamp01(bounds[index] ?? (index + 1) / parts.length);
    return {
      at: (t, fromLeft) => {
        const x = clamp01(t);
        let index = parts.length - 1;
        for (let i = 0; i < parts.length - 1; i++) {
          if (fromLeft ? x <= endOf(i) : x < endOf(i)) { index = i; break; }
        }
        const start = startOf(index);
        const end = endOf(index);
        const fraction = end > start ? (x - start) / (end - start) : 0;
        const local = encode && encode.length >= (index + 1) * 2
          ? encode[index * 2] + fraction * (encode[index * 2 + 1] - encode[index * 2])
          : fraction;
        return subs[index].at(local, fromLeft);
      },
      positions: subs.flatMap((sub, index) => {
        const start = startOf(index);
        const end = endOf(index);
        return sub.positions.map((position) => start + clamp01(position) * (end - start));
      }),
      breaks: [
        ...bounds.map(clamp01).filter((bound) => bound > 0 && bound < 1),
        ...subs.flatMap((sub, index) => {
          const start = startOf(index);
          const end = endOf(index);
          return (sub.breaks ?? []).map((bound) => start + bound * (end - start));
        }),
      ],
    };
  }
  if (type === 4) return calculatedFunction(fn, dict);
  return null;
}

/** Arrêts Marka depuis un évaluateur, positions dédupliquées et triées. */
function stopsOf(evaluator: PdfFunction, positions: number[]) {
  const offsets = [...new Set(positions.map((p) => Math.round(clamp01(p) * 10000) / 10000))]
    .sort((a, b) => a - b);
  const breaks = new Set((evaluator.breaks ?? []).map((p) => Math.round(clamp01(p) * 10000) / 10000));
  const stops: { offset: number; color: string }[] = [];
  for (const offset of offsets) {
    if (breaks.has(offset) && offset > 0 && offset < 1) {
      const left = componentsColor(evaluator.at(offset, true));
      const right = componentsColor(evaluator.at(offset));
      if (left !== right) stops.push({ offset, color: left });
    }
    stops.push({ offset, color: componentsColor(evaluator.at(offset)) });
  }
  return stops.length >= 2 ? stops : null;
}

async function functionStops(
  objects: Map<number, PdfObject>,
  fn: PdfObject,
  depth: number,
): Promise<{ offset: number; color: string }[] | null> {
  const evaluator = await functionEvaluator(objects, fn, depth);
  return evaluator ? stopsOf(evaluator, evaluator.positions) : null;
}

/**
 * Tableau de fonctions par composante (/Function [f1 f2 f3]) : chaque
 * fonction donne une seule composante (gris, RVB ou CMJN selon le nombre),
 * évaluée aux positions de toutes les fonctions pour garder chaque courbe.
 * Une fonction qui rend plusieurs composantes refuse le dégradé entier.
 */
async function componentFunctionStops(
  objects: Map<number, PdfObject>,
  parts: PdfObject[],
): Promise<{ offset: number; color: string }[] | null> {
  if (![1, 3, 4].includes(parts.length)) return null;
  const evaluators: PdfFunction[] = [];
  for (const part of parts) {
    const evaluator = await functionEvaluator(objects, part, 0);
    if (!evaluator || evaluator.at(0).length !== 1 || evaluator.at(1).length !== 1) return null;
    evaluators.push(evaluator);
  }
  const combined: PdfFunction = {
    at: (t, fromLeft) => evaluators.map((evaluator) => clamp01(evaluator.at(t, fromLeft)[0])),
    positions: [0, 1, ...evaluators.flatMap((evaluator) => evaluator.positions)],
    breaks: evaluators.flatMap((evaluator) => evaluator.breaks ?? []),
  };
  return stopsOf(combined, combined.positions);
}

/** Huit arrêts au plus, comme le contrat du document des deux côtés. */
function capStops(stops: { offset: number; color: string }[]) {
  const sorted = [...stops].sort((a, b) => a.offset - b.offset);
  const deduped = sorted.filter((stop, i) => i === 0 || Math.abs(stop.offset - sorted[i - 1].offset) > 0.001 || stop.color !== sorted[i - 1].color);
  if (deduped.length <= 8) return deduped;
  return Array.from({ length: 8 }, (_, i) => deduped[Math.round((i * (deduped.length - 1)) / 7)]);
}

async function parseShading(objects: Map<number, PdfObject>, dict: string): Promise<Shading | null> {
  const type = Number(/\/ShadingType\s+(\d+)/.exec(dict)?.[1] ?? 0);
  if (type !== 2 && type !== 3) return null;
  const coords = arrayOf(dict, "Coords") ?? (type === 2 ? [0, 0, 1, 0] : [0, 0, 0, 0, 0, 1]);
  // Tableau de fonctions par composante ou fonction unique, même lecture.
  let stops: { offset: number; color: string }[] | null = null;
  if (/\/Function\s*\[/.test(dict)) {
    const parts = arrayParts(objects, dict, "Function");
    stops = parts ? await componentFunctionStops(objects, parts) : null;
  } else {
    const functionRef = refOf(dict, "Function");
    const fn = functionRef ? objects.get(functionRef) : { dict: subDict(objects, dict, "Function") };
    stops = fn?.dict ? await functionStops(objects, fn, 0) : null;
  }
  if (!stops || stops.length < 2) return null;
  const matrixValues = arrayOf(dict, "Matrix");
  return {
    kind: type === 2 ? "linear" : "radial",
    coords,
    stops: capStops(stops),
    matrix: matrixValues?.length === 6 ? (matrixValues as Matrix) : IDENTITY,
  };
}

/** Entrées nommées d'un dictionnaire de ressources, référencées ou inline. */
function entriesOf(objects: Map<number, PdfObject>, dict: string): Map<string, string> {
  const entries = new Map<string, string>();
  for (const entry of dict.matchAll(/\/([^\s/<>[\]()]+)\s+(\d+)\s+\d+\s+R/g)) {
    const target = objects.get(Number(entry[2]));
    if (target) entries.set(entry[1], target.dict);
  }
  for (const entry of dict.matchAll(/\/([^\s/<>[\]()]+)\s*<</g)) {
    if (entries.has(entry[1])) continue;
    const open = dict.indexOf("<<", entry.index);
    let level = 0;
    for (let i = open; i < dict.length - 1; i++) {
      if (dict.startsWith("<<", i)) level++;
      else if (dict.startsWith(">>", i) && --level === 0) {
        entries.set(entry[1], dict.slice(open, i + 2));
        break;
      }
    }
  }
  return entries;
}

/** Dégradé Marka depuis un shading : direction réelle, repère page retourné. */
function shadingPaint(shading: Shading, ctm: Matrix): Paint {
  if (shading.kind === "radial") return { type: "radial", stops: shading.stops };
  const [x0, y0, x1, y1] = shading.coords;
  const combined = multiply(ctm, shading.matrix);
  const vx = combined[0] * (x1 - x0) + combined[2] * (y1 - y0);
  const vy = combined[1] * (x1 - x0) + combined[3] * (y1 - y0);
  const angle = ((Math.atan2(-vy, vx) * 180) / Math.PI + 360) % 360;
  return { type: "linear", angle: Math.round(angle * 10) / 10, stops: shading.stops };
}

interface ExtGState {
  /** Alpha du remplissage et du texte (ca), absent = inchangé. */
  alphaFill?: number;
  /** Alpha du contour (CA), absent = inchangé. */
  alphaStroke?: number;
  blend?: BlendMode;
}

const PDF_BLENDS: Record<string, BlendMode> = {
  Normal: "normal", Compatible: "normal", Multiply: "multiply", Screen: "screen",
  Overlay: "overlay", Darken: "darken", Lighten: "lighten", ColorDodge: "color-dodge",
  ColorBurn: "color-burn", HardLight: "hard-light", SoftLight: "soft-light",
  Difference: "difference", Exclusion: "exclusion", Hue: "hue",
  Saturation: "saturation", Color: "color", Luminosity: "luminosity",
};

function parseExtGState(dict: string): ExtGState {
  const state: ExtGState = {};
  const fill = /\/ca\s+([\d.]+)/.exec(dict);
  if (fill) state.alphaFill = clamp01(Number(fill[1]));
  const stroke = /\/CA\s+([\d.]+)/.exec(dict);
  if (stroke) state.alphaStroke = clamp01(Number(stroke[1]));
  const blend = /\/BM\s*(?:\[\s*)?\/([A-Za-z]+)/.exec(dict);
  if (blend && PDF_BLENDS[blend[1]]) state.blend = PDF_BLENDS[blend[1]];
  return state;
}

interface Resources {
  fonts: Map<string, FontInfo>;
  xobjects: Map<string, PdfObject>;
  shadings: Map<string, Shading>;
  patterns: Map<string, Shading>;
  tilingPatterns: Map<string, TilingPattern>;
  extGStates: Map<string, ExtGState>;
}

/** Motif tuilé PDF (PatternType 1) en unités PDF, y déjà retourné vers le bas. */
interface TilingPattern {
  tileWidth: number;
  tileHeight: number;
  /** Rotation écran en degrés, sens horaire, issue de la matrice PDF. */
  rotation: number;
  /** Matrice PDF en miroir (déterminant négatif). */
  flip: boolean;
  /** Inclinaison de la tuile (tangente, -20 à 20) issue du cisaillement PDF. */
  skew: number;
  shapes: PatternShape[];
  /** PaintType 2 : la couleur vient des opérandes de scn à l'usage. */
  uncolored: boolean;
}

/**
 * Tuile Marka bornée depuis un motif PDF, à l'échelle du document.
 * Axes presque parallèles : la tuile devient très fine dans un sens et
 * l'inclinaison très forte. Plutôt que d'écraser la tuile fine au plancher
 * du contrat, on la répète en supercellule exacte (formes recopiées aux
 * pas de la tuile, même inclinaison) jusqu'à une tuile d'au moins 1 px
 * dans chaque sens, dans le budget de formes et de sommets du contrat.
 */
function patternPaint(tile: TilingPattern, scale: number, tint: string | null): Paint {
  const factor = Math.max(scale, 2 / Math.max(tile.tileWidth, tile.tileHeight), 0.001);
  const r4 = (v: number) => Math.round(v * 10000) / 10000;
  const baseWidth = tile.tileWidth * factor;
  const baseHeight = tile.tileHeight * factor;
  let repeatX = baseWidth < 1 ? Math.min(64, Math.ceil(1 / baseWidth)) : 1;
  let repeatY = baseHeight < 1 ? Math.min(64, Math.ceil(1 / baseHeight)) : 1;
  while (repeatX * repeatY > 256) {
    if (repeatX >= repeatY) repeatX = Math.floor(repeatX / 2);
    else repeatY = Math.floor(repeatY / 2);
  }
  const copies = repeatX * repeatY;
  const baseShapes = copies > 1
    ? simplifyTile(tile.shapes, Math.max(1, Math.floor(256 / copies)), Math.max(4, Math.floor(4096 / copies)))
    : tile.shapes;
  const vertices = baseShapes.reduce(
    (sum, shape) => sum + 1 + (shape.points?.length ?? 0) + (shape.holes?.reduce((acc, hole) => acc + hole.length, 0) ?? 0),
    0,
  );
  // Budget impossible à tenir en supercellule : tuile simple, bornée comme avant.
  const useCopies = copies > 1 && baseShapes.length * copies <= 256 && vertices * copies <= 4096;
  const stepX = useCopies ? repeatX : 1;
  const stepY = useCopies ? repeatY : 1;
  const sourceShapes = useCopies ? baseShapes : tile.shapes;
  const shapes: PatternShape[] = [];
  for (let iy = 0; iy < stepY; iy++) {
    for (let ix = 0; ix < stepX; ix++) {
      for (const shape of sourceShapes) {
        shapes.push({
          ...shape,
          x: r4(shape.x * factor + ix * baseWidth),
          y: r4(shape.y * factor + iy * baseHeight),
          width: Math.max(0.01, r4(shape.width * factor)),
          height: Math.max(0.01, r4(shape.height * factor)),
          ...(shape.points ? { points: shape.points.map(([px, py]): [number, number] => [r4(px * factor), r4(py * factor)]) } : {}),
          ...(shape.holes ? { holes: shape.holes.map((hole) => hole.map(([px, py]): [number, number] => [r4(px * factor), r4(py * factor)])) } : {}),
          color: shape.color ?? (tile.uncolored ? tint : null),
          strokeColor: shape.strokeColor ?? (tile.uncolored && shape.strokeWidth ? tint : null),
          ...(shape.strokeWidth ? { strokeWidth: Math.max(0.01, r4(shape.strokeWidth * factor)) } : {}),
        });
      }
    }
  }
  return {
    type: "pattern",
    tileWidth: Math.min(1000, Math.max(0.1, r4(baseWidth * stepX))),
    tileHeight: Math.min(1000, Math.max(0.1, r4(baseHeight * stepY))),
    ...(tile.rotation ? { rotation: Math.round(tile.rotation * 100) / 100 } : {}),
    ...(tile.flip ? { flip: true } : {}),
    ...(tile.skew ? { skew: Math.round(tile.skew * 10000) / 10000 } : {}),
    shapes,
  };
}


/**
 * Tracé composé : plusieurs sous-tracés fermés peints par le même opérateur.
 * Un sous-tracé contenu dans un autre peut être une contre-forme (le creux
 * d'un O, d'un anneau) selon la règle de remplissage : pair-impair pour
 * les opérateurs étoilés, sens d'enroulement pour les autres. Renvoie, pour chaque sous-tracé
 * extérieur, les indices de ses contre-formes à rendre en trou pair-impair
 * (exactement les frontières où le remplissage bascule, îlots compris), et
 * les indices invisibles au remplissage (même sens sous règle d'enroulement).
 */
function compoundGroups(
  items: [number, number][][],
  evenOdd: boolean,
): { holesOf: Map<number, number[]>; invisible: Set<number>; nested: boolean } {
  const sample = (pts: [number, number][]) =>
    pts.length > 240 ? Array.from({ length: 240 }, (_, i) => pts[Math.round((i * (pts.length - 1)) / 239)]) : pts;
  const polys = items.map(sample);
  const area = polys.map((pts) => {
    let sum = 0;
    for (let i = 0; i < pts.length; i++) {
      const [x1, y1] = pts[i];
      const [x2, y2] = pts[(i + 1) % pts.length];
      sum += x1 * y2 - x2 * y1;
    }
    return sum / 2;
  });
  const inside = (pt: [number, number], poly: [number, number][]) => {
    let hit = false;
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
      const [xi, yi] = poly[i];
      const [xj, yj] = poly[j];
      if (yi > pt[1] !== yj > pt[1] && pt[0] < ((xj - xi) * (pt[1] - yi)) / (yj - yi) + xi) hit = !hit;
    }
    return hit;
  };
  const holesOf = new Map<number, number[]>();
  const invisible = new Set<number>();
  let nested = false;
  polys.forEach((pts, i) => {
    const ancestors = polys
      .map((poly, j) => j)
      .filter((j) => j !== i && Math.abs(area[j]) > Math.abs(area[i]) && inside(pts[0], polys[j]))
      .sort((a, b) => Math.abs(area[b]) - Math.abs(area[a]));
    if (!ancestors.length) return;
    nested = true;
    const winding = (list: number[]) => list.reduce((sum, j) => sum + Math.sign(area[j]), 0);
    const filledInside = evenOdd ? ancestors.length % 2 === 0 : winding([...ancestors, i]) !== 0;
    const filledOutside = evenOdd ? ancestors.length % 2 === 1 : winding(ancestors) !== 0;
    if (filledInside === filledOutside) {
      invisible.add(i);
      return;
    }
    const top = ancestors[0];
    holesOf.set(top, [...(holesOf.get(top) ?? []), i]);
  });
  return { holesOf, invisible, nested };
}

/**
 * Motif tuilé reconstruit : rectangles et tracés (courbes échantillonnées en
 * polygones) du flux de la tuile, couleurs et transparences reprises.
 * Matrices tournées, en miroir ou cisaillées décomposées en rotation,
 * inclinaison, échelles et miroir de la tuile ; axes presque parallèles
 * repris aussi, inclinaison forte bornée à 20 (environ 3 degrés entre
 * les axes), tuile fine répétée en supercellule exacte à l'échelle du
 * document ; en deçà, comptés ignorés. Tuile dense (plus de 256 formes ou
 * 4096 sommets au total, forme, points et contre-formes comptés, même
 * borne que le serveur) : simplifiée au lieu d'être perdue, points
 * rééchantillonnés puis plus petites formes écartées, ordre conservé.
 */
async function parseTilingPattern(objects: Map<number, PdfObject>, obj: PdfObject): Promise<TilingPattern | null> {
  if (!obj.stream) return null;
  const bbox = arrayOf(obj.dict, "BBox");
  if (!bbox || bbox.length < 4) return null;
  const matrixValues = arrayOf(obj.dict, "Matrix");
  const matrix = (matrixValues?.length === 6 ? matrixValues : IDENTITY) as Matrix;
  // Décomposition de la matrice : échelles des deux axes, rotation écran
  // (y PDF vers le haut, y écran vers le bas), miroir si déterminant négatif
  // et inclinaison si les axes ne sont pas orthogonaux (cisaillement). La
  // hauteur de tuile est corrigée par le sinus de l'angle des axes, de sorte
  // que rotation, inclinaison et miroir reproduisent la matrice exacte.
  const scaleX = Math.hypot(matrix[0], matrix[1]);
  const scaleY = Math.hypot(matrix[2], matrix[3]);
  if (!scaleX || !scaleY) return null;
  const ux = matrix[0] / scaleX;
  const uy = -matrix[1] / scaleX;
  const vx = matrix[2] / scaleY;
  const vy = -matrix[3] / scaleY;
  const sine = ux * vy - uy * vx;
  const perp = -sine;
  if (Math.abs(perp) < 0.05) return null;
  const skew = -(ux * vx + uy * vy) / perp;
  if (!Number.isFinite(skew) || Math.abs(skew) > 20) return null;
  const rawRotation = (Math.atan2(uy, ux) * 180) / Math.PI;
  const rotation = rawRotation === -180 ? 180 : rawRotation;
  const flip = perp < 0;
  const effectiveScaleY = scaleY * Math.abs(perp);
  const xStep = Number(/\/XStep\s+(-?[\d.]+)/.exec(obj.dict)?.[1] ?? 0);
  const yStep = Number(/\/YStep\s+(-?[\d.]+)/.exec(obj.dict)?.[1] ?? 0);
  const tileWidth = Math.abs((xStep || bbox[2] - bbox[0]) * scaleX);
  const tileHeight = Math.abs((yStep || bbox[3] - bbox[1]) * effectiveScaleY);
  if (!(tileWidth > 0) || !(tileHeight > 0) || tileWidth > 4000 || tileHeight > 4000) return null;
  const uncolored = /\/PaintType\s+2\b/.test(obj.dict);
  const extGStates = new Map<string, ExtGState>();
  for (const [name, dict] of entriesOf(objects, subDict(objects, subDict(objects, obj.dict, "Resources"), "ExtGState")))
    extGStates.set(name, parseExtGState(dict));

  let content: string;
  try {
    content = latin1(await decodeStream(obj));
  } catch {
    return null;
  }
  const shapes: PatternShape[] = [];
  let ctm: Matrix = IDENTITY;
  let fill: string | null = uncolored ? null : "#000000";
  let stroke: string | null = uncolored ? null : "#000000";
  let lineWidth = 1;
  let alphaFill = 1;
  let alphaStroke = 1;
  const stack: { ctm: Matrix; fill: string | null; stroke: string | null; lineWidth: number; alphaFill: number; alphaStroke: number }[] = [];
  let subpaths: [number, number][][] = [];
  let current: [number, number][] = [];
  // Bornes du contrat motif : dépassées, la tuile entière est refusée.
  let overflow = false;
  // Formes gardées dans l'espace de la tuile non tournée : la rotation,
  // l'inclinaison et le miroir sont portés par la peinture, pas par chaque forme.
  const point = (x: number, y: number): [number, number] => {
    const [px, py] = apply(ctm, x, y);
    return [(px - bbox[0]) * scaleX, (bbox[3] - py) * effectiveScaleY];
  };
  const paint = (mode: "fill" | "stroke" | "both", evenOdd = false) => {
    const all = [...subpaths, ...(current.length ? [current] : [])].filter((pts) => pts.length >= 2);
    // Contre-formes du motif : rattachées à leur forme en trou pair-impair,
    // au lieu d'être peintes pleines par-dessus.
    const groups = mode === "stroke" || all.length < 2
      ? { holesOf: new Map<number, number[]>(), invisible: new Set<number>(), nested: false }
      : compoundGroups(all, evenOdd);
    const holeIndices = new Set([...groups.holesOf.values()].flat());
    all.forEach((pts, index) => {
      if (holeIndices.has(index)) return;
      if (groups.invisible.has(index) && mode === "fill") return;
      const xs = pts.map((pt) => pt[0]);
      const ys = pts.map((pt) => pt[1]);
      const x = Math.min(...xs);
      const y = Math.min(...ys);
      const width = Math.max(...xs) - x;
      const height = Math.max(...ys) - y;
      if (width <= 0 && height <= 0) return;
      const sampled = pts.length > 24
        ? Array.from({ length: 24 }, (_, i) => pts[Math.round((i * (pts.length - 1)) / 23)])
        : pts;
      const isRect = sampled.length === 4 && sampled.every(([px, py]) =>
        (Math.abs(px - x) < 0.01 || Math.abs(px - x - width) < 0.01) &&
        (Math.abs(py - y) < 0.01 || Math.abs(py - y - height) < 0.01));
      const holes = (groups.holesOf.get(index) ?? []).slice(0, 8).map((holeIndex) => {
        const hole = all[holeIndex];
        const holeSampled = hole.length > 24
          ? Array.from({ length: 24 }, (_, i) => hole[Math.round((i * (hole.length - 1)) / 23)])
          : hole;
        return holeSampled.map(([px, py]): [number, number] => [px - x, py - y]);
      });
      const strokeOnly = groups.invisible.has(index);
      // Collecte bornée large : la simplification finale ramène la tuile
      // au contrat (256 formes, 4096 sommets) au lieu de la refuser.
      if (shapes.length >= 8192) {
        overflow = true;
        return;
      }
      shapes.push({
        kind: isRect ? "rect" : "polygon",
        x, y, width: Math.max(width, 0.1), height: Math.max(height, 0.1),
        ...(isRect ? {} : { points: sampled.map(([px, py]): [number, number] => [px - x, py - y]) }),
        ...(holes.length ? { holes } : {}),
        ...(evenOdd && mode !== "stroke" && !strokeOnly ? { evenOdd: true } : {}),
        color: mode === "stroke" || strokeOnly ? null : fill,
        opacity: mode === "stroke" || strokeOnly ? alphaStroke : alphaFill,
        ...(mode !== "fill" ? { strokeColor: stroke, strokeWidth: Math.max(0.1, lineWidth * scaleX) } : {}),
      });
    });
    subpaths = [];
    current = [];
  };
  for (const { operands, op } of tokenize(content)) {
    const values = operands.filter((o): o is number => typeof o === "number");
    switch (op) {
      case "q": stack.push({ ctm, fill, stroke, lineWidth, alphaFill, alphaStroke }); break;
      case "Q": { const saved = stack.pop(); if (saved) ({ ctm, fill, stroke, lineWidth, alphaFill, alphaStroke } = saved); break; }
      case "cm": if (values.length >= 6) ctm = multiply(ctm, values.slice(0, 6) as Matrix); break;
      case "rg": if (values.length >= 3) fill = hexColor(values[0], values[1], values[2]); break;
      case "RG": if (values.length >= 3) stroke = hexColor(values[0], values[1], values[2]); break;
      case "g": if (values.length >= 1) fill = hexColor(values[0], values[0], values[0]); break;
      case "G": if (values.length >= 1) stroke = hexColor(values[0], values[0], values[0]); break;
      case "k": if (values.length >= 4) fill = cmykColor(values[0], values[1], values[2], values[3]); break;
      case "K": if (values.length >= 4) stroke = cmykColor(values[0], values[1], values[2], values[3]); break;
      case "sc": case "scn": if (values.length) fill = componentsColor(values); break;
      case "SC": case "SCN": if (values.length) stroke = componentsColor(values); break;
      case "w": if (values.length >= 1) lineWidth = values[0]; break;
      case "gs": {
        const name = operands.find((o): o is { name: string } => typeof o === "object" && o !== null && "name" in o);
        const state = name ? extGStates.get(name.name) : undefined;
        if (state?.alphaFill !== undefined) alphaFill = state.alphaFill;
        if (state?.alphaStroke !== undefined) alphaStroke = state.alphaStroke;
        break;
      }
      case "re": {
        if (values.length < 4) break;
        const [x, y, w, h] = values;
        subpaths.push([point(x, y), point(x + w, y), point(x + w, y + h), point(x, y + h)]);
        break;
      }
      case "m": if (values.length >= 2) { if (current.length) subpaths.push(current); current = [point(values[0], values[1])]; } break;
      case "l": if (values.length >= 2) current.push(point(values[0], values[1])); break;
      case "c": case "v": case "y": {
        const from = current.at(-1);
        if (!from || values.length < 4) break;
        const p0 = from;
        const p1 = op === "v" ? p0 : point(values[0], values[1]);
        const p2 = op === "y" ? point(values[2], values[3]) : point(values[op === "v" ? 0 : 2], values[op === "v" ? 1 : 3]);
        const p3 = point(values.at(-2)!, values.at(-1)!);
        for (let i = 1; i <= 8; i++) {
          const t = i / 8;
          const mt = 1 - t;
          current.push([
            mt ** 3 * p0[0] + 3 * mt ** 2 * t * p1[0] + 3 * mt * t ** 2 * p2[0] + t ** 3 * p3[0],
            mt ** 3 * p0[1] + 3 * mt ** 2 * t * p1[1] + 3 * mt * t ** 2 * p2[1] + t ** 3 * p3[1],
          ]);
        }
        break;
      }
      case "h": if (current.length) { subpaths.push(current); current = []; } break;
      case "f": case "F": paint("fill"); break;
      case "f*": paint("fill", true); break;
      case "S": case "s": paint("stroke"); break;
      case "B": case "b": paint("both"); break;
      case "B*": case "b*": paint("both", true); break;
      case "n": subpaths = []; current = []; break;
      default: break;
    }
    if (overflow) return null;
  }
  if (!shapes.length) return null;
  return { tileWidth, tileHeight, rotation, flip, skew, shapes: simplifyTile(shapes), uncolored };
}

/**
 * Tuile dense ramenée au contrat motif (256 formes, 4096 sommets, même
 * borne que le serveur) sans perdre le motif entier : les plus grandes
 * formes d'abord si elles sont trop nombreuses, puis points et
 * contre-formes rééchantillonnés par paliers, enfin plus petites formes
 * écartées si le budget de sommets déborde encore. Ordre de peinture
 * conservé dans tous les cas.
 */
function simplifyTile(shapes: PatternShape[], maxShapes = 256, maxVertices = 4096): PatternShape[] {
  const area = (shape: PatternShape) =>
    shape.width * shape.height + (shape.strokeWidth ? Math.max(shape.width, shape.height) * shape.strokeWidth : 0);
  const verticesOf = (shape: PatternShape) =>
    1 + (shape.points?.length ?? 0) + (shape.holes?.reduce((sum, hole) => sum + hole.length, 0) ?? 0);
  const total = (list: PatternShape[]) => list.reduce((sum, shape) => sum + verticesOf(shape), 0);
  const keepLargest = (list: PatternShape[], max: number) => {
    if (list.length <= max) return list;
    const kept = new Set(
      list.map((shape, index) => ({ index, area: area(shape) }))
        .sort((a, b) => b.area - a.area)
        .slice(0, max)
        .map((entry) => entry.index),
    );
    return list.filter((_, index) => kept.has(index));
  };
  const resample = (pts: [number, number][], cap: number): [number, number][] =>
    pts.length <= cap ? pts : Array.from({ length: cap }, (_, i) => pts[Math.round((i * (pts.length - 1)) / (cap - 1))]);
  let result = keepLargest(shapes, maxShapes);
  for (const cap of [16, 12, 8, 6, 4]) {
    if (total(result) <= maxVertices) break;
    result = result.map((shape) => ({
      ...shape,
      ...(shape.points ? { points: resample(shape.points, cap) } : {}),
      ...(shape.holes ? { holes: shape.holes.map((hole) => resample(hole, cap)) } : {}),
    }));
  }
  while (result.length > 1 && total(result) > maxVertices) {
    let smallest = 0;
    result.forEach((shape, index) => { if (area(shape) < area(result[smallest])) smallest = index; });
    result = result.filter((_, index) => index !== smallest);
  }
  return result;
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
  const shadings = new Map<string, Shading>();
  for (const [name, dict] of entriesOf(objects, subDict(objects, resources, "Shading"))) {
    const shading = await parseShading(objects, dict);
    if (shading) shadings.set(name, shading);
  }
  const patterns = new Map<string, Shading>();
  const tilingPatterns = new Map<string, TilingPattern>();
  const patternDict = subDict(objects, resources, "Pattern");
  for (const [name, dict] of entriesOf(objects, patternDict)) {
    if (/\/PatternType\s+2\b/.test(dict)) {
      const shading = await parseShading(objects, subDict(objects, dict, "Shading"));
      if (!shading) continue;
      const matrixValues = arrayOf(dict, "Matrix");
      if (matrixValues?.length === 6) shading.matrix = multiply(matrixValues as Matrix, shading.matrix);
      patterns.set(name, shading);
    }
  }
  // Motifs tuilés : l'objet référencé porte le flux de la tuile.
  for (const entry of patternDict.matchAll(/\/([^\s/<>[\]()]+)\s+(\d+)\s+\d+\s+R/g)) {
    const target = objects.get(Number(entry[2]));
    if (!target || !/\/PatternType\s+1\b/.test(target.dict)) continue;
    const tile = await parseTilingPattern(objects, target);
    if (tile) tilingPatterns.set(entry[1], tile);
  }
  const extGStates = new Map<string, ExtGState>();
  for (const [name, dict] of entriesOf(objects, subDict(objects, resources, "ExtGState")))
    extGStates.set(name, parseExtGState(dict));
  return { fonts, xobjects, shadings, patterns, tilingPatterns, extGStates };
}

async function runContent(
  ctx: PageContext,
  content: string,
  resources: Resources,
  initialCtm: Matrix,
  depth: number,
  inherited: ExtGState = {},
): Promise<void> {
  let ctm = initialCtm;
  type ClipRect = { x: number; y: number; width: number; height: number };
  const stack: { ctm: Matrix; fill: string; fillPaint: Paint | null; clip: ClipRect | null; clipPaths: ElementClip[]; stroke: string; lineWidth: number; alphaFill: number; alphaStroke: number; blend: BlendMode }[] = [];
  let fill = "#000000";
  let fillPaint: Paint | null = null;
  let clip: ClipRect | null = null;
  // Découpes en coordonnées document, héritées du formulaire parent.
  let clipPaths: ElementClip[] = ctx.currentClips ?? [];
  let stroke = "#000000";
  let lineWidth = 1;
  let alphaFill = inherited.alphaFill ?? 1;
  let alphaStroke = inherited.alphaStroke ?? 1;
  let blend: BlendMode = inherited.blend ?? "normal";
  const blendPatch = () => (blend !== "normal" ? { blend } : {});
  let path: { x: number; y: number; width: number; height: number }[] = [];
  // Tracés libres (m, l, c, v, y, h) en coordonnées PDF, peints avec le
  // même opérateur que les rectangles du chemin courant.
  type Subpath = { pts: [number, number][]; closed: boolean };
  let subpaths: Subpath[] = [];
  let currentSub: Subpath | null = null;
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
      last?.type === "text" && !last.clips && !clipPaths.length &&
      Math.abs(last.y - (baseline - size * 0.85)) < size * 0.35 &&
      Math.abs(last.fontSize - size) < 1 &&
      last.fontId === font.fontId &&
      last.fontWeight === font.fontWeight &&
      !fillPaint && last.fill.type === "solid" && last.fill.color === fill &&
      Math.abs(last.opacity - alphaFill) < 0.001 && (last.blend ?? "normal") === blend &&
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
      fill: fillPaint ?? solid(fill),
      opacity: alphaFill,
      ...blendPatch(),
    }) satisfies TextElement);
  };

  const advance = (text: string, adjustment = 0) => {
    const width = text.length * fontSize * 0.52 + adjustment;
    textMatrix = multiply(textMatrix, [1, 0, 0, 1, width, 0]);
  };

  const paintPath = (mode: "fill" | "stroke" | "both", close = false, evenOdd = false) => {
    // Tracés libres : chaque sous-tracé devient une forme polygonale
    // modifiable (courbes échantillonnées, 240 sommets au plus, fractions
    // de la boîte pour rester redimensionnable dans le Studio). Peints
    // ensemble, les sous-tracés contenus deviennent les contre-formes de
    // leur forme (creux réel, pair-impair comme enroulement contraire),
    // rectangles du même chemin compris.
    const r4 = (v: number) => Math.round(Math.max(0, Math.min(1, v)) * 10000) / 10000;
    const sample240 = (pts: [number, number][]) => pts.length > 240
      ? Array.from({ length: 240 }, (_, i) => pts[Math.round((i * (pts.length - 1)) / 239)])
      : pts;
    type Item = {
      pts: [number, number][];
      rect?: { x: number; y: number; width: number; height: number };
      open: boolean;
    };
    const items: Item[] = [];
    for (const sub of [...subpaths, ...(currentSub ? [currentSub] : [])]) {
      if (sub.pts.length < 2) continue;
      const docPts = sub.pts.map(([px, py]): [number, number] => [toDocX(ctx, px), toDocY(ctx, py)]);
      const xs = docPts.map((pt) => pt[0]);
      const ys = docPts.map((pt) => pt[1]);
      if (Math.max(...xs) - Math.min(...xs) < 0.6 && Math.max(...ys) - Math.min(...ys) < 0.6) continue;
      items.push({ pts: docPts, open: !sub.closed && !close && mode !== "fill" });
    }
    const rectItems: Item[] = path.map((rect) => {
      const x = toDocX(ctx, rect.x);
      const y = toDocY(ctx, rect.y + rect.height);
      const width = rect.width * ctx.scale;
      const height = rect.height * ctx.scale;
      return {
        pts: [[x, y], [x + width, y], [x + width, y + height], [x, y + height]] as [number, number][],
        rect,
        open: false,
      };
    });
    const closedItems = [...items.filter((item) => !item.open), ...rectItems];
    const groups = mode === "stroke" || closedItems.length < 2
      ? { holesOf: new Map<number, number[]>(), invisible: new Set<number>(), nested: false }
      : compoundGroups(closedItems.map((item) => item.pts), evenOdd);

    const emit = (item: Item, holes: Item[], strokeOnly: boolean) => {
      const xs = item.pts.map((pt) => pt[0]);
      const ys = item.pts.map((pt) => pt[1]);
      const minX = Math.min(...xs);
      const minY = Math.min(...ys);
      const width = Math.max(...xs) - minX;
      const height = Math.max(...ys) - minY;
      const fraction = (pts: [number, number][]) => sample240(pts).map(([px, py]): [number, number] => [
        r4(width > 0 ? (px - minX) / width : 0),
        r4(height > 0 ? (py - minY) / height : 0),
      ]);
      ctx.stats.shapes++;
      pushElement(ctx, createShape(item.rect ? "rect" : "polygon", {
        x: Math.round(minX),
        y: Math.round(minY),
        width: Math.max(1, Math.round(width)),
        height: Math.max(1, Math.round(height)),
        sides: undefined,
        ...(item.rect ? {} : { points: fraction(item.pts) }),
        ...(item.open ? { open: true } : {}),
        ...(holes.length ? { holes: holes.slice(0, 24).map((hole) => fraction(hole.pts)) } : {}),
        ...(evenOdd && mode !== "stroke" && !strokeOnly && !item.open ? { evenOdd: true } : {}),
        fill: mode === "stroke" || strokeOnly ? { type: "none" } : (fillPaint ?? solid(fill)),
        stroke: mode === "fill" ? null : { color: stroke, width: Math.max(1, lineWidth * ctx.scale), dash: "solid" },
        opacity: mode === "stroke" || strokeOnly ? alphaStroke : alphaFill,
        ...blendPatch(),
      }));
      if (holes.length > 24) ctx.stats.skipped += holes.length - 24;
    };

    if (groups.nested) {
      const holeIndices = new Set([...groups.holesOf.values()].flat());
      closedItems.forEach((item, index) => {
        if (holeIndices.has(index)) return;
        if (groups.invisible.has(index)) {
          // Invisible au remplissage d'origine : seul son contour subsiste.
          if (mode === "both") emit(item, [], true);
          return;
        }
        if (item.rect && item.rect.width * ctx.scale < 1) return;
        emit(item, (groups.holesOf.get(index) ?? []).map((holeIndex) => closedItems[holeIndex]), false);
      });
      for (const item of items.filter((entry) => entry.open)) emit(item, [], false);
    } else {
      for (const item of items) emit(item, [], false);
      for (const rect of path) {
        const coversPage = rect.width > ctx.mediaW * 0.95 && rect.height > ctx.mediaH * 0.95;
        if (coversPage && !clipPaths.length && mode !== "stroke" && ctx.elements.length === 0 && alphaFill >= 0.999 && blend === "normal") {
          ctx.background = fillPaint ?? solid(fill);
          continue;
        }
        if (rect.width * ctx.scale < 1 || rect.height * ctx.scale < 0.6) continue;
        ctx.stats.shapes++;
        pushElement(ctx, createShape("rect", {
          x: Math.round(toDocX(ctx, rect.x)),
          y: Math.round(toDocY(ctx, rect.y + rect.height)),
          width: Math.round(rect.width * ctx.scale),
          height: Math.max(1, Math.round(rect.height * ctx.scale)),
          fill: mode === "stroke" ? { type: "none" } : (fillPaint ?? solid(fill)),
          stroke: mode === "fill" ? null : { color: stroke, width: Math.max(1, lineWidth * ctx.scale), dash: "solid" },
          // Un élément Marka porte une seule opacité : celle du remplissage,
          // ou celle du contour quand la forme n'est qu'un contour.
          opacity: mode === "stroke" ? alphaStroke : alphaFill,
          ...blendPatch(),
        }));
      }
    }
    subpaths = [];
    currentSub = null;
    path = [];
  };

  for (const { operands, op } of tokenize(content)) {
    const values = nums(operands);
    switch (op) {
      case "q": stack.push({ ctm, fill, fillPaint, clip, clipPaths, stroke, lineWidth, alphaFill, alphaStroke, blend }); break;
      case "Q": {
        const saved = stack.pop();
        if (saved) ({ ctm, fill, fillPaint, clip, clipPaths, stroke, lineWidth, alphaFill, alphaStroke, blend } = saved);
        ctx.currentClips = clipPaths;
        break;
      }
      case "gs": {
        const name = operands.find((o): o is { name: string } => typeof o === "object" && o !== null && "name" in o);
        const state = name ? resources.extGStates.get(name.name) : undefined;
        if (state) {
          if (state.alphaFill !== undefined) alphaFill = state.alphaFill;
          if (state.alphaStroke !== undefined) alphaStroke = state.alphaStroke;
          if (state.blend !== undefined) blend = state.blend;
        }
        break;
      }
      case "cm": if (values.length >= 6) ctm = multiply(ctm, values.slice(0, 6) as Matrix); break;
      case "rg": if (values.length >= 3) fillPaint = null; fill = hexColor(values[0], values[1], values[2]); break;
      case "RG": if (values.length >= 3) stroke = hexColor(values[0], values[1], values[2]); break;
      case "g": if (values.length >= 1) fillPaint = null; fill = hexColor(values[0], values[0], values[0]); break;
      case "G": if (values.length >= 1) stroke = hexColor(values[0], values[0], values[0]); break;
      case "k": if (values.length >= 4) fillPaint = null; fill = cmykColor(values[0], values[1], values[2], values[3]); break;
      case "K": if (values.length >= 4) stroke = cmykColor(values[0], values[1], values[2], values[3]); break;
      case "sc": case "scn": {
        const patternName = operands.find((o): o is { name: string } => typeof o === "object" && o !== null && "name" in o);
        const shading = patternName ? resources.patterns.get(patternName.name) : undefined;
        const tile = patternName ? resources.tilingPatterns.get(patternName.name) : undefined;
        if (shading) {
          fillPaint = shadingPaint(shading, ctm);
          fill = shading.stops[0].color;
        } else if (tile) {
          const tint = values.length ? componentsColor(values) : null;
          fillPaint = patternPaint(tile, ctx.scale, tint);
          fill = tile.shapes.find((shape) => shape.color)?.color ?? tint ?? fill;
        } else if (patternName) {
          ctx.stats.skipped++; // Motif ou dégradé illisible : compté, pas tu.
          fillPaint = null;
        } else if (values.length === 1) { fillPaint = null; fill = hexColor(values[0], values[0], values[0]); }
        else if (values.length === 3) { fillPaint = null; fill = hexColor(values[0], values[1], values[2]); }
        else if (values.length >= 4) { fillPaint = null; fill = cmykColor(values[0], values[1], values[2], values[3]); }
        break;
      }
      case "cs": case "CS":
        break; // L'espace motif est reconnu au nom passé à scn.
      case "W": case "W*": {
        // Chemins de découpe en coordonnées document : rectangles et
        // sous-tracés libres (courbes échantillonnées comme à la peinture).
        const docPaths: [number, number][][] = path.map((rect) => {
          const x = toDocX(ctx, rect.x);
          const y = toDocY(ctx, rect.y + rect.height);
          const w = rect.width * ctx.scale;
          const h = rect.height * ctx.scale;
          return [[x, y], [x + w, y], [x + w, y + h], [x, y + h]] as [number, number][];
        });
        for (const sub of [...subpaths, ...(currentSub ? [currentSub] : [])]) {
          if (sub.pts.length < 3) continue;
          docPaths.push(sub.pts.map(([px, py]): [number, number] => [toDocX(ctx, px), toDocY(ctx, py)]));
        }
        if (docPaths.length) {
          clipPaths = [...clipPaths, { paths: docPaths, ...(op === "W*" ? { evenOdd: true } : {}) }];
          ctx.currentClips = clipPaths;
        }
        const clipBoxes = [...path];
        for (const sub of [...subpaths, ...(currentSub ? [currentSub] : [])]) {
          if (sub.pts.length < 2) continue;
          const xs = sub.pts.map((pt) => pt[0]);
          const ys = sub.pts.map((pt) => pt[1]);
          clipBoxes.push({
            x: Math.min(...xs), y: Math.min(...ys),
            width: Math.max(...xs) - Math.min(...xs),
            height: Math.max(...ys) - Math.min(...ys),
          });
        }
        if (clipBoxes.length) {
          const x = Math.min(...clipBoxes.map((rect) => rect.x));
          const y = Math.min(...clipBoxes.map((rect) => rect.y));
          const box: ClipRect = {
            x, y,
            width: Math.max(...clipBoxes.map((rect) => rect.x + rect.width)) - x,
            height: Math.max(...clipBoxes.map((rect) => rect.y + rect.height)) - y,
          };
          if (clip) {
            const ix = Math.max(clip.x, box.x);
            const iy = Math.max(clip.y, box.y);
            clip = {
              x: ix, y: iy,
              width: Math.max(0, Math.min(clip.x + clip.width, box.x + box.width) - ix),
              height: Math.max(0, Math.min(clip.y + clip.height, box.y + box.height) - iy),
            };
          } else clip = box;
        }
        break;
      }
      case "sh": {
        const name = operands.find((o): o is { name: string } => typeof o === "object" && o !== null && "name" in o);
        const shading = name ? resources.shadings.get(name.name) : undefined;
        if (!shading) { ctx.stats.skipped++; break; }
        const rect = clip ?? { x: ctx.mediaX, y: ctx.mediaY, width: ctx.mediaW, height: ctx.mediaH };
        const paint = shadingPaint(shading, ctm);
        const coversPage = rect.width > ctx.mediaW * 0.95 && rect.height > ctx.mediaH * 0.95;
        if (coversPage && !clipPaths.length && ctx.elements.length === 0 && alphaFill >= 0.999 && blend === "normal") {
          ctx.background = paint;
          break;
        }
        if (rect.width * ctx.scale < 1 || rect.height * ctx.scale < 0.6) break;
        ctx.stats.shapes++;
        pushElement(ctx, createShape("rect", {
          x: Math.round(toDocX(ctx, rect.x)),
          y: Math.round(toDocY(ctx, rect.y + rect.height)),
          width: Math.round(rect.width * ctx.scale),
          height: Math.max(1, Math.round(rect.height * ctx.scale)),
          fill: paint,
          stroke: null,
          opacity: alphaFill,
          ...blendPatch(),
        }));
        break;
      }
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
      case "m": {
        if (values.length < 2) break;
        if (currentSub) subpaths.push(currentSub);
        currentSub = { pts: [apply(ctm, values[0], values[1])], closed: false };
        break;
      }
      case "l": {
        if (values.length < 2) break;
        if (!currentSub) currentSub = { pts: [], closed: false };
        if (currentSub.pts.length < 20000) currentSub.pts.push(apply(ctm, values[0], values[1]));
        break;
      }
      case "c": case "v": case "y": {
        const from = currentSub?.pts.at(-1);
        if (!currentSub || !from || values.length < 4) break;
        const p0 = from;
        const p1 = op === "v" ? p0 : apply(ctm, values[0], values[1]);
        const p2 = op === "y"
          ? apply(ctm, values[2], values[3])
          : apply(ctm, values[op === "v" ? 0 : 2], values[op === "v" ? 1 : 3]);
        const p3 = apply(ctm, values.at(-2)!, values.at(-1)!);
        // Échantillonnage selon la longueur du polygone de contrôle en
        // pixels document : fidèle sur les grandes courbes, borné partout.
        const control = [p0, p1, p2, p3].reduce(
          (sum, pt, i, all) => (i ? sum + Math.hypot(pt[0] - all[i - 1][0], pt[1] - all[i - 1][1]) : sum),
          0,
        ) * ctx.scale;
        const segments = Math.max(6, Math.min(32, Math.ceil(control / 24)));
        for (let i = 1; i <= segments && currentSub.pts.length < 20000; i++) {
          const t = i / segments;
          const mt = 1 - t;
          currentSub.pts.push([
            mt ** 3 * p0[0] + 3 * mt ** 2 * t * p1[0] + 3 * mt * t ** 2 * p2[0] + t ** 3 * p3[0],
            mt ** 3 * p0[1] + 3 * mt ** 2 * t * p1[1] + 3 * mt * t ** 2 * p2[1] + t ** 3 * p3[1],
          ]);
        }
        break;
      }
      case "h": {
        if (currentSub) {
          currentSub.closed = true;
          subpaths.push(currentSub);
          currentSub = null;
        }
        break;
      }
      case "f": case "F": paintPath("fill"); break;
      case "f*": paintPath("fill", false, true); break;
      case "S": paintPath("stroke"); break;
      case "s": paintPath("stroke", true); break;
      case "B": paintPath("both"); break;
      case "B*": paintPath("both", false, true); break;
      case "b": paintPath("both", true); break;
      case "b*": paintPath("both", true, true); break;
      case "n": path = []; subpaths = []; currentSub = null; break;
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
        if (/\/Subtype\s*\/Image\b/.test(xobj.dict)) await imageElement(ctx, xobj, ctm, alphaFill, blend, fill);
        else if (/\/Subtype\s*\/Form\b/.test(xobj.dict) && depth < 3 && xobj.stream) {
          const matrixValues = /\/Matrix\s*\[([^\]]*)\]/.exec(xobj.dict)?.[1].trim().split(/\s+/).map(Number);
          const formMatrix = matrixValues?.length === 6 && matrixValues.every(Number.isFinite) ? (matrixValues as Matrix) : IDENTITY;
          const formResources = await resourcesOf(ctx.objects, xobj.dict);
          const merged: Resources = {
            fonts: new Map([...resources.fonts, ...formResources.fonts]),
            xobjects: new Map([...resources.xobjects, ...formResources.xobjects]),
            shadings: new Map([...resources.shadings, ...formResources.shadings]),
            patterns: new Map([...resources.patterns, ...formResources.patterns]),
            tilingPatterns: new Map([...resources.tilingPatterns, ...formResources.tilingPatterns]),
            extGStates: new Map([...resources.extGStates, ...formResources.extGStates]),
          };
          await runContent(ctx, latin1(await decodeStream(xobj)), merged, multiply(ctm, formMatrix), depth + 1, { alphaFill, alphaStroke, blend });
          ctx.currentClips = clipPaths;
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
      background: ctx.background ?? solid("#ffffff"),
      elements: ctx.elements,
    });
  }
  if (!pages.some((page) => page.elements.length > 0)) throw new PdfImportError("empty");
  return { pages, skippedPages: found.length - wanted.length, ...stats };
}
