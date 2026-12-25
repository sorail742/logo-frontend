// Import OBJ 3D façon Canva, inclus sans mur payant : le fichier .obj de
// l'utilisateur est lu sur son appareil, projeté en vue choisie et ombré en
// vert et ambre Marka, puis posé comme élément SVG déplaçable, redimensionnable
// et exporté comme les autres éléments. Aucune matière ni texture inventée :
// les couleurs de sommets du fichier sont reprises quand elles existent,
// sinon l'ombrage vient de la lumière sur les faces réelles du modèle.

export const MAX_OBJ_BYTES = 2_000_000;
const MAX_VERTICES = 30_000;
const MAX_TRIANGLES = 6_000;
const MAX_SVG_CHARS = 450_000;

export type ObjView = "front" | "threeQuarter" | "top";

export class ObjImportError extends Error {
  constructor(public code: "notObj" | "tooLarge" | "tooComplex" | "empty" | "unreadable") {
    super(code);
  }
}

export interface MeshVertex {
  x: number;
  y: number;
  z: number;
  color?: [number, number, number];
}

type Vertex = MeshVertex;

const VIEWS: Record<ObjView, { yaw: number; pitch: number }> = {
  front: { yaw: 0, pitch: 0 },
  threeQuarter: { yaw: -0.6, pitch: 0.42 },
  top: { yaw: -0.6, pitch: 1.25 },
};

const clamp01 = (v: number) => Math.min(1, Math.max(0, v));
const hex = (rgb: [number, number, number]) =>
  `#${rgb.map((c) => Math.round(clamp01(c) * 255).toString(16).padStart(2, "0")).join("")}`;

/** Analyse un OBJ borné et rend le SVG ombré, ses dimensions et ses comptes réels. */
export function importObj(
  text: string,
  view: ObjView,
): { svg: string; width: number; height: number; vertices: number; triangles: number } {
  if (text.length > MAX_OBJ_BYTES) throw new ObjImportError("tooLarge");
  const vertices: Vertex[] = [];
  const triangles: [number, number, number][] = [];
  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#")) continue;
    const parts = line.split(/\s+/);
    if (parts[0] === "v") {
      const nums = parts.slice(1).map(Number);
      if (nums.length < 3 || nums.slice(0, 3).some((n) => !Number.isFinite(n))) continue;
      if (vertices.length >= MAX_VERTICES) throw new ObjImportError("tooComplex");
      const color: [number, number, number] | undefined =
        nums.length >= 6 && nums.slice(3, 6).every(Number.isFinite)
          ? [clamp01(nums[3]!), clamp01(nums[4]!), clamp01(nums[5]!)]
          : undefined;
      vertices.push({ x: nums[0]!, y: nums[1]!, z: nums[2]!, ...(color ? { color } : {}) });
    } else if (parts[0] === "f") {
      const indices = parts.slice(1).map((token) => {
        const head = Number(token.split("/")[0]);
        if (!Number.isInteger(head) || head === 0) return -1;
        return head > 0 ? head - 1 : vertices.length + head;
      });
      if (indices.length < 3 || indices.some((i) => i < 0 || i >= vertices.length)) continue;
      // Éventail : un polygone convexe ou simple devient ses triangles réels.
      for (let i = 1; i + 1 < indices.length; i++) {
        if (triangles.length >= MAX_TRIANGLES) throw new ObjImportError("tooComplex");
        triangles.push([indices[0]!, indices[i]!, indices[i + 1]!]);
      }
    }
  }
  if (!vertices.length) throw new ObjImportError("notObj");
  if (!triangles.length) throw new ObjImportError("empty");
  return renderMesh(vertices, triangles, view);
}

/** Projette et ombre un maillage borné, partagé par l'import OBJ et la bibliothèque 3D Marka. */
export function renderMesh(
  vertices: MeshVertex[],
  triangles: [number, number, number][],
  view: ObjView,
  size = 800,
): { svg: string; width: number; height: number; vertices: number; triangles: number } {
  if (!vertices.length || !triangles.length) throw new ObjImportError("empty");

  // Centrage sur la boîte réelle du modèle, échelle uniforme.
  const min = { x: Infinity, y: Infinity, z: Infinity };
  const max = { x: -Infinity, y: -Infinity, z: -Infinity };
  for (const v of vertices) {
    min.x = Math.min(min.x, v.x); max.x = Math.max(max.x, v.x);
    min.y = Math.min(min.y, v.y); max.y = Math.max(max.y, v.y);
    min.z = Math.min(min.z, v.z); max.z = Math.max(max.z, v.z);
  }
  const center = { x: (min.x + max.x) / 2, y: (min.y + max.y) / 2, z: (min.z + max.z) / 2 };
  const span = Math.max(max.x - min.x, max.y - min.y, max.z - min.z);
  if (!(span > 0)) throw new ObjImportError("empty");

  const { yaw, pitch } = VIEWS[view];
  const cy = Math.cos(yaw), sy = Math.sin(yaw), cp = Math.cos(pitch), sp = Math.sin(pitch);
  // Rotation lacet puis tangage ; y OBJ vers le haut, y écran vers le bas.
  const projected = vertices.map((v) => {
    const x = (v.x - center.x) / span, y = (v.y - center.y) / span, z = (v.z - center.z) / span;
    const rx = x * cy + z * sy;
    const rz = -x * sy + z * cy;
    const ry = y * cp - rz * sp;
    const depth = y * sp + rz * cp;
    return { x: rx, y: -ry, depth };
  });

  const light: [number, number, number] = [-0.45, 0.75, 0.65];
  const lightLen = Math.hypot(...light);
  const faces = triangles.map(([a, b, c]) => {
    const pa = projected[a]!, pb = projected[b]!, pc = projected[c]!;
    // Normale écran depuis les sommets projetés et leur profondeur.
    const ux = pb.x - pa.x, uy = pb.y - pa.y, uz = pb.depth - pa.depth;
    const vx = pc.x - pa.x, vy = pc.y - pa.y, vz = pc.depth - pa.depth;
    let nx = uy * vz - uz * vy, ny = -(ux * vz - uz * vx), nz = ux * vy - uy * vx;
    const len = Math.hypot(nx, ny, nz) || 1;
    nx /= len; ny /= len; nz /= len;
    const facing = Math.abs(nz);
    const diffuse = Math.abs((nx * light[0] + ny * light[1] + nz * light[2]) / lightLen);
    const shade = 0.38 + 0.62 * diffuse;
    const colors = [vertices[a]!.color, vertices[b]!.color, vertices[c]!.color].filter(
      (col): col is [number, number, number] => Boolean(col),
    );
    const base: [number, number, number] = colors.length
      ? [0, 1, 2].map((i) => colors.reduce((sum, col) => sum + col[i]!, 0) / colors.length) as [number, number, number]
      : [0.05, 0.42, 0.36];
    // Touche ambre rare sur les faces rasantes, comme un reflet chaud.
    const rim = Math.max(0, 1 - facing * 2.2) * 0.35;
    const rgb: [number, number, number] = [
      base[0] * shade + rim * 0.95,
      base[1] * shade + rim * 0.62,
      base[2] * shade + rim * 0.1,
    ];
    return {
      points: [pa, pb, pc] as const,
      depth: (pa.depth + pb.depth + pc.depth) / 3,
      fill: hex(rgb),
    };
  });
  // Peintre : les faces lointaines d'abord, les proches par-dessus.
  faces.sort((a, b) => a.depth - b.depth);

  const xs = projected.map((p) => p.x), ys = projected.map((p) => p.y);
  const minX = Math.min(...xs), maxX = Math.max(...xs);
  const minY = Math.min(...ys), maxY = Math.max(...ys);
  const boxW = Math.max(maxX - minX, 0.01), boxH = Math.max(maxY - minY, 0.01);
  const pad = Math.max(6, Math.round(size * 0.03));
  const scale = Math.min((size - pad * 2) / boxW, (size - pad * 2) / boxH);
  const width = Math.round(boxW * scale + pad * 2);
  const height = Math.round(boxH * scale + pad * 2);
  const n = (v: number) => Math.round(v * 10) / 10;
  const polygons = faces
    .map((face) => {
      const pts = face.points
        .map((p) => `${n((p.x - minX) * scale + pad)},${n((p.y - minY) * scale + pad)}`)
        .join(" ");
      return `<polygon points="${pts}" fill="${face.fill}" stroke="${face.fill}" stroke-width="1" stroke-linejoin="round"/>`;
    })
    .join("");
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}">${polygons}</svg>`;
  if (svg.length > MAX_SVG_CHARS) throw new ObjImportError("tooComplex");
  return { svg, width, height, vertices: vertices.length, triangles: triangles.length };
}
