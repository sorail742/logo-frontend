import { MAX_CUSTOM_FONT_BYTES, type CustomFont } from "./types";

// Polices personnalisées importées façon Canva, incluses sans mur payant.
// Mêmes bornes que le serveur (render/design-doc.ts) : 4 polices, 1,5 Mo,
// TTF/OTF/WOFF/WOFF2 vérifiés par signature d'octets puis chargés pour de vrai
// par FontFace avant d'être acceptés. Le serveur re-vérifie et rend les
// glyphes en tracés à l'export.

export const FONT_ACCEPT = ".ttf,.otf,.woff,.woff2,font/ttf,font/otf,font/woff,font/woff2";
export const CUSTOM_FONT_PREFIX = "custom:";
/** Métriques de ligne communes front/serveur pour une police importée. */
export const CUSTOM_FONT_ASCENT = 0.95;
export const CUSTOM_FONT_DESCENT = 0.25;

export function isCustomFontId(fontId: string): boolean {
  return /^custom:[\w-]{1,40}$/.test(fontId);
}

/** Famille CSS interne d'une police importée (jamais le nom affiché). */
export function customFontFamily(fontId: string): string {
  return `MarkaPerso-${fontId.slice(CUSTOM_FONT_PREFIX.length).replace(/[^\w-]/g, "")}`;
}

/** Format réel d'après les octets de tête, jamais d'après l'extension. */
export function detectFontFormat(bytes: Uint8Array): CustomFont["format"] | null {
  if (bytes.length < 4) return null;
  const magic = String.fromCharCode(bytes[0]!, bytes[1]!, bytes[2]!, bytes[3]!);
  if (magic === "wOFF") return "woff";
  if (magic === "wOF2") return "woff2";
  if (magic === "OTTO") return "otf";
  const version = (bytes[0]! << 24) | (bytes[1]! << 16) | (bytes[2]! << 8) | bytes[3]!;
  if (magic === "true" || magic === "typ1" || version === 0x00010000) return "ttf";
  return null;
}

const registered = new Map<string, string>();

/** Enregistre les polices du document dans le navigateur (idempotent). */
export async function registerCustomFonts(fonts: CustomFont[] | undefined): Promise<void> {
  if (typeof document === "undefined" || !fonts?.length || typeof FontFace === "undefined") return;
  await Promise.all(
    fonts.map(async (font) => {
      const family = customFontFamily(`${CUSTOM_FONT_PREFIX}${font.id}`);
      const fingerprint = `${font.src.length}:${font.src.slice(0, 64)}`;
      if (registered.get(family) === fingerprint) return;
      try {
        const face = new FontFace(family, `url(${font.src})`);
        await face.load();
        document.fonts.add(face);
        registered.set(family, fingerprint);
      } catch {
        // Police illisible dans ce navigateur : le repli sans-serif s'affiche,
        // le serveur refusera le document à la sauvegarde si elle est fausse.
      }
    }),
  );
}

/**
 * Fichier choisi par l'utilisateur en police du document : taille bornée,
 * signature vérifiée, chargement réel exigé. Erreurs codées : "size",
 * "format", "load" — à traduire par l'appelant.
 */
export async function fileToCustomFont(file: File, id: string): Promise<CustomFont> {
  if (file.size > MAX_CUSTOM_FONT_BYTES) throw new Error("size");
  const buffer = await file.arrayBuffer();
  const format = detectFontFormat(new Uint8Array(buffer.slice(0, 4)));
  if (!format) throw new Error("format");
  const bytes = new Uint8Array(buffer);
  let binary = "";
  for (let i = 0; i < bytes.length; i += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  }
  const src = `data:font/${format};base64,${btoa(binary)}`;
  const name = file.name.replace(/\.[^.]+$/, "").trim().slice(0, 80) || "Police importée";
  const font: CustomFont = { id, name, format, src };
  if (typeof FontFace !== "undefined") {
    try {
      const face = new FontFace(customFontFamily(`${CUSTOM_FONT_PREFIX}${id}`), `url(${src})`);
      await face.load();
      document.fonts.add(face);
      registered.set(customFontFamily(`${CUSTOM_FONT_PREFIX}${id}`), `${src.length}:${src.slice(0, 64)}`);
    } catch {
      throw new Error("load");
    }
  }
  return font;
}
