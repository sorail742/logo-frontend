// Bibliothèque d'objets 3D Marka, incluse sans mur payant : chez Canva les
// éléments 3D photo sont largement verrouillés Pro. Ici, huit objets
// originaux sont générés sur l'appareil par maillages paramétriques propres
// (aucun fichier tiers, aucune image copiée), ombrés en vert et ambre Marka
// par le même moteur que l'import OBJ, puis posés comme éléments SVG
// déplaçables, redimensionnables, annulables et exportés partout.

import { renderMesh, type MeshVertex, type ObjView } from "./obj3d";

export type Library3dId =
  | "sphere"
  | "ring"
  | "cone"
  | "cylinder"
  | "pyramid"
  | "star"
  | "heart"
  | "gem";

export const LIBRARY_3D_IDS: Library3dId[] = [
  "sphere",
  "ring",
  "cone",
  "cylinder",
  "pyramid",
  "star",
  "heart",
  "gem",
];

type Rgb = [number, number, number];
const GREEN: Rgb = [0.05, 0.45, 0.35];
const DEEP: Rgb = [0.04, 0.34, 0.27];
const AMBER: Rgb = [0.9, 0.55, 0.05];
const CREAM: Rgb = [0.93, 0.85, 0.68];

interface Mesh {
  vertices: MeshVertex[];
  triangles: [number, number, number][];
}

function builder(color: Rgb) {
  const vertices: MeshVertex[] = [];
  const triangles: [number, number, number][] = [];
  const add = (x: number, y: number, z: number, c: Rgb = color) => {
    vertices.push({ x, y, z, color: c });
    return vertices.length - 1;
  };
  const quad = (a: number, b: number, c: number, d: number) => {
    triangles.push([a, b, c], [a, c, d]);
  };
  return { vertices, triangles, add, quad };
}

/** Surface de révolution ou paramétrique échantillonnée en grille bornée. */
function grid(
  color: Rgb,
  nu: number,
  nv: number,
  point: (u: number, v: number) => [number, number, number],
): Mesh {
  const b = builder(color);
  const rows: number[][] = [];
  for (let j = 0; j <= nv; j++) {
    const row: number[] = [];
    for (let i = 0; i <= nu; i++) row.push(b.add(...point(i / nu, j / nv)));
    rows.push(row);
  }
  for (let j = 0; j < nv; j++)
    for (let i = 0; i < nu; i++)
      b.quad(rows[j]![i]!, rows[j]![i + 1]!, rows[j + 1]![i + 1]!, rows[j + 1]![i]!);
  return b;
}

const TAU = Math.PI * 2;

function sphere(): Mesh {
  return grid(GREEN, 22, 14, (u, v) => {
    const theta = u * TAU;
    const phi = v * Math.PI;
    return [
      Math.sin(phi) * Math.cos(theta),
      Math.cos(phi),
      Math.sin(phi) * Math.sin(theta),
    ];
  });
}

function ring(): Mesh {
  return grid(AMBER, 28, 12, (u, v) => {
    const theta = u * TAU;
    const phi = v * TAU;
    const r = 0.72 + 0.3 * Math.cos(phi);
    return [r * Math.cos(theta), r * Math.sin(theta), 0.3 * Math.sin(phi)];
  });
}

function cone(): Mesh {
  const b = builder(GREEN);
  const n = 36;
  const apex = b.add(0, 1, 0);
  const center = b.add(0, -0.85, 0, DEEP);
  const rim: number[] = [];
  for (let i = 0; i <= n; i++) {
    const a = (i / n) * TAU;
    rim.push(b.add(0.85 * Math.cos(a), -0.85, 0.85 * Math.sin(a)));
  }
  for (let i = 0; i < n; i++) {
    b.triangles.push([rim[i]!, rim[i + 1]!, apex]);
    b.triangles.push([rim[i + 1]!, rim[i]!, center]);
  }
  return b;
}

function cylinder(): Mesh {
  const b = builder(CREAM);
  const n = 36;
  const topC = b.add(0, 0.9, 0);
  const botC = b.add(0, -0.9, 0, DEEP);
  const top: number[] = [];
  const bot: number[] = [];
  for (let i = 0; i <= n; i++) {
    const a = (i / n) * TAU;
    top.push(b.add(0.72 * Math.cos(a), 0.9, 0.72 * Math.sin(a)));
    bot.push(b.add(0.72 * Math.cos(a), -0.9, 0.72 * Math.sin(a), DEEP));
  }
  for (let i = 0; i < n; i++) {
    b.quad(bot[i]!, bot[i + 1]!, top[i + 1]!, top[i]!);
    b.triangles.push([top[i]!, top[i + 1]!, topC]);
    b.triangles.push([bot[i + 1]!, bot[i]!, botC]);
  }
  return b;
}

function pyramid(): Mesh {
  const b = builder(DEEP);
  const apex = b.add(0, 1, 0, AMBER);
  const corners = [
    b.add(-0.9, -0.8, -0.9),
    b.add(0.9, -0.8, -0.9),
    b.add(0.9, -0.8, 0.9),
    b.add(-0.9, -0.8, 0.9),
  ];
  for (let i = 0; i < 4; i++)
    b.triangles.push([corners[i]!, corners[(i + 1) % 4]!, apex]);
  b.quad(corners[3]!, corners[2]!, corners[1]!, corners[0]!);
  return b;
}

function gem(): Mesh {
  const b = builder(GREEN);
  const top = b.add(0, 1, 0, CREAM);
  const bottom = b.add(0, -1.1, 0, DEEP);
  const n = 8;
  const rim: number[] = [];
  for (let i = 0; i < n; i++) {
    const a = (i / n) * TAU;
    rim.push(b.add(0.85 * Math.cos(a), 0.25, 0.85 * Math.sin(a)));
  }
  for (let i = 0; i < n; i++) {
    b.triangles.push([rim[i]!, rim[(i + 1) % n]!, top]);
    b.triangles.push([rim[(i + 1) % n]!, rim[i]!, bottom]);
  }
  return b;
}

/** Contour 2D extrudé : faces avant et arrière en éventail, côtés en quads. */
function extrude(points: [number, number][], depth: number, color: Rgb): Mesh {
  const b = builder(color);
  const front = points.map(([x, y]) => b.add(x, y, depth / 2));
  const back = points.map(([x, y]) => b.add(x, y, -depth / 2, DEEP));
  const frontC = b.add(0, 0, depth / 2);
  const backC = b.add(0, 0, -depth / 2, DEEP);
  for (let i = 0; i < points.length; i++) {
    const next = (i + 1) % points.length;
    b.triangles.push([frontC, front[i]!, front[next]!]);
    b.triangles.push([backC, back[next]!, back[i]!]);
    b.quad(back[i]!, back[next]!, front[next]!, front[i]!);
  }
  return b;
}

function star(): Mesh {
  const points: [number, number][] = [];
  for (let i = 0; i < 10; i++) {
    const a = Math.PI / 2 + (i / 10) * TAU;
    const r = i % 2 === 0 ? 1 : 0.45;
    points.push([r * Math.cos(a), r * Math.sin(a)]);
  }
  return extrude(points, 0.42, AMBER);
}

function heart(): Mesh {
  const points: [number, number][] = [];
  const n = 40;
  for (let i = 0; i < n; i++) {
    const t = (i / n) * TAU;
    const x = 16 * Math.sin(t) ** 3;
    const y =
      13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t);
    points.push([x / 17, y / 17]);
  }
  return extrude(points, 0.45, AMBER);
}

const MESHES: Record<Library3dId, () => Mesh> = {
  sphere,
  ring,
  cone,
  cylinder,
  pyramid,
  star,
  heart,
  gem,
};

/** Rend un objet de la bibliothèque dans la vue choisie, borné comme l'import OBJ. */
export function renderLibrary3d(id: Library3dId, view: ObjView, size = 800) {
  const mesh = MESHES[id]();
  return renderMesh(mesh.vertices, mesh.triangles, view, size);
}
