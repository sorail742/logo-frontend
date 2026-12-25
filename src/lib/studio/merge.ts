import type { AudioTrack, CustomFont, DesignDoc, DesignElement, DesignPage } from "./types";

// Co-édition simultanée façon Canva, incluse sans mur payant : fusion à
// trois voies entre la dernière version synchronisée (base), nos
// modifications locales et la version enregistrée par un autre membre.
// La fusion descend jusqu'au champ : deux membres qui touchent le même
// élément sur des champs différents (texte d'un côté, position de l'autre)
// gardent les deux changements. Même champ modifié des deux côtés :
// la valeur locale reste, le conflit est compté et dit, jamais masqué.
// Une suppression face à une modification ne perd rien : l'élément modifié
// survit, compté comme conflit. Bornes du serveur respectées (pages,
// éléments, pistes, polices) : le surplus distant est écarté et compté.

export const MAX_MERGED_PAGES = 30;
export const MAX_MERGED_ELEMENTS = 300;
/** Mêmes bornes que le serveur (types.ts) : pistes audio et polices importées. */
export const MAX_MERGED_AUDIO = 6;
export const MAX_MERGED_FONTS = 4;

export interface MergeResult {
  doc: DesignDoc;
  /** Changements distants repris (ajouts, modifications, suppressions). */
  adopted: number;
  /** Conflits tranchés en faveur du local ou de la survie, à annoncer. */
  conflicts: number;
}

type Rec = Record<string, unknown>;

/** Sérialisation stable (clés triées) pour comparer deux valeurs du document. */
function stable(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(stable).join(",")}]`;
  if (value && typeof value === "object") {
    const entries = Object.entries(value as Rec)
      .filter(([, v]) => v !== undefined)
      .sort(([a], [b]) => (a < b ? -1 : 1));
    return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${stable(v)}`).join(",")}}`;
  }
  return JSON.stringify(value) ?? "null";
}

const same = (a: unknown, b: unknown) => stable(a) === stable(b);

interface Stats {
  adopted: number;
  conflicts: number;
}

/**
 * Fusion champ par champ d'un même objet présent des trois côtés.
 * Retourne aussi si un changement distant a été repris.
 */
function mergeFields<T extends Rec>(base: T, local: T, remote: T, stats: Stats, exclude: string[] = []): T {
  const out: Rec = {};
  const keys = new Set([...Object.keys(base), ...Object.keys(local), ...Object.keys(remote)]);
  let adoptedHere = false;
  for (const key of keys) {
    if (exclude.includes(key)) continue;
    const b = base[key];
    const l = local[key];
    const r = remote[key];
    let value: unknown;
    if (same(l, r)) value = l;
    else if (same(l, b)) {
      value = r;
      adoptedHere = true;
    } else if (same(r, b)) value = l;
    else {
      // Même champ modifié des deux côtés : le local reste, dit en clair.
      value = l;
      stats.conflicts += 1;
    }
    if (value !== undefined) out[key] = value;
  }
  if (adoptedHere) stats.adopted += 1;
  return out as T;
}

/**
 * Fusion d'une collection par identifiant (éléments, pages, pistes, polices).
 * Ordre local conservé ; les ajouts distants s'insèrent à leur place distante.
 */
function mergeCollection<T extends { id: string }>(
  base: T[],
  local: T[],
  remote: T[],
  stats: Stats,
  mergeItem: (b: T, l: T, r: T) => T,
  max: number,
): T[] {
  const baseById = new Map(base.map((item) => [item.id, item]));
  const localById = new Map(local.map((item) => [item.id, item]));
  const remoteById = new Map(remote.map((item) => [item.id, item]));
  const kept = new Map<string, T>();

  for (const item of local) {
    const b = baseById.get(item.id);
    const r = remoteById.get(item.id);
    if (!b) {
      kept.set(item.id, item); // ajout local
    } else if (!r) {
      // Supprimé à distance : repris seulement si nous ne l'avons pas touché.
      if (same(item, b)) stats.adopted += 1;
      else {
        kept.set(item.id, item);
        stats.conflicts += 1;
      }
    } else {
      kept.set(item.id, mergeItem(b, item, r));
    }
  }
  const remoteOnly: { item: T; index: number }[] = [];
  remote.forEach((item, index) => {
    if (localById.has(item.id)) return;
    const b = baseById.get(item.id);
    if (!b) {
      remoteOnly.push({ item, index }); // ajout distant
      stats.adopted += 1;
    } else if (!same(item, b)) {
      // Supprimé chez nous, modifié à distance : la modification survit.
      remoteOnly.push({ item, index });
      stats.conflicts += 1;
    }
    // Supprimé chez nous, inchangé à distance : la suppression tient.
  });

  const out = local.filter((item) => kept.has(item.id)).map((item) => kept.get(item.id)!);
  for (const { item, index } of remoteOnly) {
    out.splice(Math.min(index, out.length), 0, item);
  }
  if (out.length > max) {
    // Borne serveur : le surplus (ajouts distants en fin) est écarté et compté.
    stats.conflicts += out.length - max;
    out.length = max;
  }
  return out;
}

function mergePage(base: DesignPage, local: DesignPage, remote: DesignPage, stats: Stats): DesignPage {
  const fields = mergeFields(base as unknown as Rec, local as unknown as Rec, remote as unknown as Rec, stats, ["elements"]);
  const elements = mergeCollection<DesignElement>(
    base.elements,
    local.elements,
    remote.elements,
    stats,
    (b, l, r) => mergeFields(b as unknown as Rec, l as unknown as Rec, r as unknown as Rec, stats) as unknown as DesignElement,
    MAX_MERGED_ELEMENTS,
  );
  return { ...(fields as unknown as DesignPage), elements };
}

/**
 * Fusionne nos modifications locales avec la version distante, à partir de
 * la dernière version synchronisée commune. Ne perd ni un côté ni l'autre
 * en silence : `adopted` et `conflicts` disent exactement ce qui s'est passé.
 */
export function mergeDocs(base: DesignDoc, local: DesignDoc, remote: DesignDoc): MergeResult {
  const stats: Stats = { adopted: 0, conflicts: 0 };
  const fields = mergeFields(base as unknown as Rec, local as unknown as Rec, remote as unknown as Rec, stats, [
    "pages",
    "audio",
    "fonts",
    "label",
    "at",
  ]);
  const pages = mergeCollection<DesignPage>(base.pages, local.pages, remote.pages, stats, (b, l, r) => mergePage(b, l, r, stats), MAX_MERGED_PAGES);
  const audio = mergeCollection<AudioTrack>(
    base.audio ?? [],
    local.audio ?? [],
    remote.audio ?? [],
    stats,
    (b, l, r) => mergeFields(b as unknown as Rec, l as unknown as Rec, r as unknown as Rec, stats) as unknown as AudioTrack,
    MAX_MERGED_AUDIO,
  );
  const fonts = mergeCollection<CustomFont>(
    base.fonts ?? [],
    local.fonts ?? [],
    remote.fonts ?? [],
    stats,
    (b, l, r) => mergeFields(b as unknown as Rec, l as unknown as Rec, r as unknown as Rec, stats) as unknown as CustomFont,
    MAX_MERGED_FONTS,
  );
  const doc: DesignDoc = {
    ...(fields as unknown as DesignDoc),
    version: 1,
    pages: pages.length ? pages : local.pages,
    ...(audio.length || local.audio ? { audio } : {}),
    ...(fonts.length || local.fonts ? { fonts } : {}),
  };
  return { doc, adopted: stats.adopted, conflicts: stats.conflicts };
}
