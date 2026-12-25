"use client";

import { useMemo, useState } from "react";
import { useTranslations } from "next-intl";
import { BarChart3, LayoutGrid, Search } from "lucide-react";
import { cn } from "@/lib/utils";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { contrastRatio } from "@/lib/render/color";
import { ICONS, type IconNode } from "@/lib/render/icons";
import { createIcon, createShape, mapPage, newId, solid } from "@/lib/studio/doc";
import type { DesignElement, ElementAnimationKind, Paint } from "@/lib/studio/types";
import { ANIMATION_CSS } from "@/lib/studio/wave2";
import { renderElement } from "@/lib/studio/render";
import type { ShapeElement } from "@/lib/studio/types";
import { useStudio } from "@/stores/studio";
import { useStudioContext } from "../context";
import { addCentered, centered, pageUnit, releaseFocus, useInkColors } from "../placement";

// Formes, cadres photo et icônes (bibliothèque lucide complète, recherche en français et en anglais).

type ShapePreset = { id: string; shape: ShapeElement["shape"]; patch?: Partial<ShapeElement>; ratio?: number };

const SHAPES: ShapePreset[] = [
  { id: "rect", shape: "rect" },
  { id: "rounded", shape: "rect", patch: { radius: 0.18 } },
  { id: "ellipse", shape: "ellipse" },
  { id: "triangle", shape: "triangle" },
  { id: "hexagon", shape: "polygon", patch: { sides: 6 } },
  { id: "star", shape: "star", patch: { sides: 5, innerRatio: 0.45 } },
  { id: "burst", shape: "star", patch: { sides: 14, innerRatio: 0.78 } },
  { id: "blob", shape: "blob" },
  { id: "arch", shape: "arch", ratio: 0.75 },
  { id: "ring", shape: "ellipse", patch: { fill: { type: "none" } } },
  { id: "line", shape: "line", ratio: 10 },
  { id: "arrow", shape: "arrow", ratio: 5 },
];

const VOLUMES: ShapePreset[] = [
  { id: "cube", shape: "cube" },
  { id: "sphere", shape: "sphere" },
  { id: "cylinder", shape: "cylinder", ratio: 0.78 },
  { id: "cone", shape: "cone", ratio: 0.85 },
  { id: "pyramid", shape: "pyramid", ratio: 1.15 },
  { id: "torus", shape: "torus" },
];

const FRAMES: ShapePreset[] = [
  { id: "frameCircle", shape: "ellipse" },
  { id: "frameArch", shape: "arch", ratio: 0.75 },
  { id: "frameRounded", shape: "rect", patch: { radius: 0.12 }, ratio: 0.8 },
  { id: "frameBlob", shape: "blob" },
];

/** Mots français courants → noms d'icônes lucide (anglais). */
const FRENCH: Record<string, string> = {
  maison: "house home",
  accueil: "house home",
  téléphone: "phone",
  telephone: "phone",
  courriel: "mail",
  email: "mail",
  lettre: "mail letter",
  calendrier: "calendar",
  date: "calendar",
  heure: "clock",
  horloge: "clock",
  lieu: "map-pin",
  adresse: "map-pin",
  carte: "map",
  voiture: "car",
  camion: "truck",
  avion: "plane",
  bateau: "ship",
  vélo: "bike",
  école: "school graduation",
  livre: "book",
  santé: "heart-pulse stethoscope hospital",
  hôpital: "hospital",
  argent: "banknote coins wallet",
  banque: "landmark",
  panier: "shopping-cart shopping-basket",
  boutique: "store shopping-bag",
  magasin: "store",
  cadeau: "gift",
  étoile: "star",
  coeur: "heart",
  cœur: "heart",
  personne: "user",
  personnes: "users",
  équipe: "users",
  musique: "music",
  photo: "camera image",
  image: "image",
  vidéo: "video",
  soleil: "sun",
  lune: "moon",
  pluie: "cloud-rain",
  arbre: "tree",
  feuille: "leaf",
  fleur: "flower",
  eau: "droplet waves",
  feu: "flame",
  nourriture: "utensils",
  repas: "utensils",
  café: "coffee",
  boisson: "cup-soda wine beer",
  sport: "trophy dumbbell",
  football: "volleyball trophy",
  outil: "wrench hammer",
  travaux: "hammer construction",
  sécurité: "shield lock",
  cadenas: "lock",
  clé: "key",
  recherche: "search",
  flèche: "arrow",
  validé: "check",
  coche: "check",
  croix: "x",
  alerte: "triangle-alert",
  info: "info",
  question: "circle-help",
  message: "message",
  discussion: "messages-square",
  partage: "share",
  lien: "link",
  téléchargement: "download",
  ordinateur: "laptop monitor",
  mobile: "smartphone",
  wifi: "wifi",
  graphique: "chart",
  croissance: "trending-up",
  idée: "lightbulb",
  fusée: "rocket",
  globe: "globe earth",
  monde: "globe earth",
  drapeau: "flag",
  église: "church",
  mosquée: "landmark",
  justice: "scale gavel",
  agriculture: "tractor wheat sprout",
  bébé: "baby",
  enfant: "baby",
  chien: "dog",
  chat: "cat",
  poisson: "fish",
};

function IconGlyph({ node, size = 22 }: { node: IconNode; size?: number }) {
  const html = node.map(([tag, attrs]) => `<${tag} ${Object.entries(attrs).map(([k, v]) => `${k}="${v}"`).join(" ")}/>`).join("");
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} fill="none" stroke="currentColor" strokeWidth={1.75} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" dangerouslySetInnerHTML={{ __html: html }} />
  );
}

function shapeElement(preset: ShapePreset, color: string, role?: "photo") {
  const unit = pageUnit();
  const base = unit * 0.32;
  const ratio = preset.ratio ?? 1;
  const width = ratio >= 1 ? base * Math.min(ratio, 2.2) : base;
  const height = ratio >= 1 ? (preset.shape === "line" || preset.shape === "arrow" ? Math.max(12, unit * 0.03) : base / ratio) : base / ratio;
  const patch = { ...preset.patch };
  if (patch.radius !== undefined) patch.radius = patch.radius * Math.min(width, height);
  const stroke = preset.id === "ring" ? { color, width: unit * 0.012, dash: "solid" as const } : preset.shape === "line" || preset.shape === "arrow" ? { color, width: Math.max(3, unit * 0.008), dash: "solid" as const } : null;
  return createShape(preset.shape, { width, height, fill: solid(color), ...patch, stroke, role });
}

function ShapePreview({ preset, color, frame }: { preset: ShapePreset; color: string; frame?: boolean }) {
  const svg = useMemo(() => {
    const el = { ...shapeElement(preset, color, frame ? "photo" : undefined), seed: 7 };
    const scale = 40 / Math.max(el.width, el.height);
    const scaled = { ...el, x: 0, y: 0, width: el.width * scale, height: el.height * scale, radius: el.radius ? el.radius * scale : el.radius, stroke: el.stroke ? { ...el.stroke, width: Math.max(1.5, el.stroke.width * scale) } : null };
    const markup = renderElement({ ...scaled, x: (48 - scaled.width) / 2, y: (48 - scaled.height) / 2 });
    return `<svg viewBox="0 0 48 48" width="48" height="48">${markup}</svg>`;
  }, [preset, color, frame]);
  return <span className="block" dangerouslySetInnerHTML={{ __html: svg }} />;
}

export function ElementsPanel() {
  const t = useTranslations("studio.elements");
  const { brand, icons, openPanel } = useStudioContext();
  const [category, setCategory] = useState<"all" | "shapes" | "volumes" | "frames" | "grids" | "icons" | "backgrounds" | "stickers" | "animated">("all");
  const [query, setQuery] = useState("");
  const [limit, setLimit] = useState(96);
  const { accent: color, background } = useInkColors(brand);
  const frameColor = contrastRatio("#cbd5e1", background) >= 1.4 ? "#cbd5e1" : "#94a3b8";

  const results = useMemo(() => {
    const q = query.trim().toLowerCase();
    const curated = ICONS.map((icon) => ({ id: icon.id, node: icon.node, tags: icon.tags }));
    if (!icons) return q ? curated.filter((i) => i.id.includes(q) || i.tags.some((tag) => tag.includes(q))) : curated;
    if (!q) return [...curated, ...Object.entries(icons).filter(([id]) => !ICONS.some((i) => i.id === id)).map(([id, node]) => ({ id, node, tags: [] as string[] }))];
    const words = [q, ...(FRENCH[q]?.split(" ") ?? []), ...Object.entries(FRENCH).filter(([fr]) => fr.startsWith(q) && q.length >= 3).flatMap(([, en]) => en.split(" "))];
    const tagged = new Set(ICONS.filter((i) => i.tags.some((tag) => tag.includes(q))).map((i) => i.id));
    return Object.entries(icons)
      .filter(([id]) => tagged.has(id) || words.some((w) => id.includes(w)))
      .sort(([a], [b]) => Number(b.startsWith(q)) - Number(a.startsWith(q)) || a.length - b.length)
      .map(([id, node]) => ({ id, node, tags: [] as string[] }));
  }, [icons, query]);

  const addGrid = (cols: number, rows: number) => {
    const unit = pageUnit();
    const width = Math.min(unit * 0.72, useStudio.getState().doc!.width * 0.84);
    const gap = unit * 0.018;
    const cellW = (width - gap * (cols - 1)) / cols;
    const cellH = cellW * 0.82;
    const elements = [];
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        elements.push(
          createShape("rect", {
            x: c * (cellW + gap),
            y: r * (cellH + gap),
            width: cellW,
            height: cellH,
            radius: unit * 0.014,
            fill: solid(frameColor),
            role: "photo",
          }),
        );
      }
    }
    addCentered(elements);
  };

  const addIcon = (id: string, node: IconNode) => {
    releaseFocus();
    const state = useStudio.getState();
    const page = state.doc!.pages[state.pageIndex]!;
    const selected = page.elements.filter((el) => state.selection.includes(el.id));
    // Une icône sélectionnée est remplacée (même place, même couleur).
    if (selected.length === 1 && selected[0]!.type === "icon") {
      state.updateElements([selected[0]!.id], (el) => (el.type === "icon" ? { ...el, iconId: id, node } : el));
      return;
    }
    const size = pageUnit() * 0.18;
    state.add([centered(createIcon(id, node, { width: size, height: size, color, strokeWidth: 2 }))]);
  };

  const palette = brand?.palette?.length ? brand.palette : [color, "#f59e0b", "#111827", "#ffffff"];
  const gradient = (from: string, to: string, angle = 135): Paint => ({ type: "linear", angle, stops: [{ offset: 0, color: from }, { offset: 1, color: to }] });
  const backgrounds: { id: string; paint: Paint; css: string }[] = [
    { id: "brandGradient", paint: gradient(palette[0]!, palette[1] ?? "#f59e0b"), css: `linear-gradient(135deg, ${palette[0]}, ${palette[1] ?? "#f59e0b"})` },
    { id: "deepGradient", paint: gradient(palette[2] ?? "#111827", palette[0]!, 160), css: `linear-gradient(160deg, ${palette[2] ?? "#111827"}, ${palette[0]})` },
    { id: "warmGradient", paint: gradient("#f59e0b", palette[1] ?? "#f59e0b", 45), css: `linear-gradient(45deg, #f59e0b, ${palette[1] ?? "#f59e0b"})` },
    { id: "softRadial", paint: { type: "radial", stops: [{ offset: 0, color: palette[3] ?? "#ffffff" }, { offset: 1, color: palette[0]! }] }, css: `radial-gradient(circle, ${palette[3] ?? "#ffffff"}, ${palette[0]})` },
  ];
  const applyBackground = (paint: Paint) => {
    const state = useStudio.getState();
    if (state.doc?.pages[state.pageIndex]?.locked) return;
    state.change((d) => mapPage(d, state.pageIndex, (page) => ({ ...page, background: paint })));
  };
  const addPattern = (kind: "dots" | "stripes" | "rings") => {
    const state = useStudio.getState();
    const doc = state.doc;
    if (!doc || doc.pages[state.pageIndex]?.locked) return;
    const unit = Math.min(doc.width, doc.height);
    const elements: DesignElement[] = [];
    if (kind === "dots") {
      for (let row = 0; row < 6; row++)
        for (let col = 0; col < 8; col++)
          elements.push(createShape("ellipse", { x: (col + 0.5) * (doc.width / 8) - unit * 0.012, y: (row + 0.5) * (doc.height / 6) - unit * 0.012, width: unit * 0.024, height: unit * 0.024, fill: solid(palette[1] ?? "#f59e0b"), opacity: 0.35, role: "decor" }));
    } else if (kind === "stripes") {
      for (let i = -2; i < 9; i++)
        elements.push(createShape("rect", { x: i * doc.width * 0.16, y: -doc.height * 0.25, width: doc.width * 0.055, height: doc.height * 1.5, rotation: 24, fill: solid(palette[0]!), opacity: 0.14, role: "decor" }));
    } else {
      for (let i = 0; i < 5; i++) {
        const size = unit * (0.35 + i * 0.28);
        elements.push(createShape("ellipse", { x: doc.width - size / 2, y: -size / 2, width: size, height: size, fill: { type: "none" }, stroke: { color: palette[1] ?? "#f59e0b", width: unit * 0.012, dash: "solid" }, opacity: 0.5, role: "decor" }));
      }
    }
    state.change((d) => mapPage(d, state.pageIndex, (page) => ({ ...page, elements: [...elements, ...page.elements] })));
    state.select([]);
  };
  const stickers = ["star", "heart", "sparkles", "trophy", "sun", "leaf", "music", "zap", "shield", "lightbulb", "rocket", "message-circle"]
    .map((id, i) => ({ icon: ICONS.find((entry) => entry.id === id), color: [palette[0]!, palette[1] ?? "#f59e0b", "#059669", "#d97706"][i % 4]! }))
    .filter((entry) => entry.icon);
  const addSticker = (iconId: string, node: IconNode, chip: string) => {
    const size = pageUnit() * 0.22;
    const badge = createShape("star", { width: size, height: size, sides: 12, innerRatio: 0.82, fill: solid(chip), role: "decor", shadow: { x: 0, y: size * 0.04, blur: size * 0.08, color: "#0f172a", opacity: 0.25 } });
    const glyph = createIcon(iconId, node, { x: size * 0.24, y: size * 0.24, width: size * 0.52, height: size * 0.52, color: "#ffffff", strokeWidth: 2.2, role: "decor" });
    addCentered([badge, glyph]);
  };

  // Autocollants animés inclus : pastille et glyphe groupés, même boucle,
  // visible dans le canevas et la présentation, image fixe honnête à l'export.
  const animatedStickers: { id: string; kind: ElementAnimationKind; durationMs: number }[] = [
    { id: "sprout", kind: "float", durationMs: 1600 },
    { id: "droplet", kind: "bounce", durationMs: 1100 },
    { id: "wallet", kind: "pulse", durationMs: 1200 },
    { id: "shopping-bag", kind: "wiggle", durationMs: 900 },
    { id: "camera", kind: "pulse", durationMs: 1400 },
    { id: "palette", kind: "spin", durationMs: 1500 },
    { id: "truck", kind: "float", durationMs: 1800 },
    { id: "graduation-cap", kind: "bounce", durationMs: 1300 },
  ];
  const addAnimatedSticker = (iconId: string, node: IconNode, chip: string, kind: ElementAnimationKind, durationMs: number) => {
    const size = pageUnit() * 0.22;
    const groupId = `animated-${newId()}`;
    const animation = { kind, durationMs };
    const badge = createShape("ellipse", { width: size, height: size, fill: solid(chip), role: "decor", groupId, animation, shadow: { x: 0, y: size * 0.04, blur: size * 0.08, color: "#0f172a", opacity: 0.25 } });
    const glyph = createIcon(iconId, node, { x: size * 0.24, y: size * 0.24, width: size * 0.52, height: size * 0.52, color: "#ffffff", strokeWidth: 2.2, role: "decor", groupId, animation });
    addCentered([badge, glyph]);
  };

  const categories = ["all", "shapes", "volumes", "frames", "grids", "icons", "backgrounds", "stickers", "animated"] as const;
  const show = (id: (typeof categories)[number]) => category === "all" || category === id;

  return (
    <div className="grid gap-4">
      <div className="flex flex-wrap gap-1.5" role="group" aria-label={t("categoriesLabel")}>
        {categories.map((id) => (
          <button
            key={id}
            type="button"
            onClick={() => setCategory(id)}
            aria-pressed={category === id}
            className={cn(
              "rounded-full border px-2.5 py-1 text-[11px] transition",
              category === id ? "border-primary bg-primary text-primary-foreground" : "hover:bg-muted",
            )}
          >
            {t(`categories.${id}`)}
          </button>
        ))}
        <button
          type="button"
          onClick={() => openPanel("tools")}
          className="flex items-center gap-1 rounded-full border border-dashed px-2.5 py-1 text-[11px] transition hover:border-primary hover:bg-muted"
        >
          <BarChart3 className="size-3" aria-hidden="true" />
          {t("tablesCharts")}
        </button>
      </div>
      {show("shapes") && (
      <section className="grid gap-2">
        <h3 className="text-xs font-semibold">{t("shapes")}</h3>
        <div className="grid grid-cols-4 gap-1.5">
          {SHAPES.map((preset) => (
            <button key={preset.id} type="button" onClick={() => addCentered([shapeElement(preset, color)])} className="flex aspect-square items-center justify-center rounded-lg border bg-background transition hover:border-primary hover:bg-muted" title={t(`shape.${preset.id}`)} aria-label={t(`shape.${preset.id}`)}>
              <ShapePreview preset={preset} color={color} />
            </button>
          ))}
        </div>
      </section>
      )}
      {show("volumes") && (
      <section className="grid gap-2">
        <h3 className="text-sm font-bold">{t("volumes")}</h3>
        <p className="text-xs leading-relaxed text-muted-foreground">{t("volumesHelp")}</p>
        <div className="grid grid-cols-3 gap-1.5">
          {VOLUMES.map((preset) => (
            <button key={preset.id} type="button" onClick={() => addCentered([shapeElement(preset, color)])} className="flex min-h-14 aspect-square items-center justify-center rounded-lg border bg-background transition hover:border-primary hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none" title={t(`shape.${preset.id}`)} aria-label={t(`shape.${preset.id}`)}>
              <ShapePreview preset={preset} color={color} />
            </button>
          ))}
        </div>
      </section>
      )}
      {show("frames") && (
      <section className="grid gap-2">
        <h3 className="text-xs font-semibold">{t("frames")}</h3>
        <p className="text-[11px] leading-relaxed text-muted-foreground">{t("framesHelp")}</p>
        <div className="grid grid-cols-4 gap-1.5">
          {FRAMES.map((preset) => (
            <button key={preset.id} type="button" onClick={() => addCentered([shapeElement(preset, frameColor, "photo")])} className="flex aspect-square items-center justify-center rounded-lg border bg-background transition hover:border-primary hover:bg-muted" title={t(`shape.${preset.id}`)} aria-label={t(`shape.${preset.id}`)}>
              <ShapePreview preset={preset} color={frameColor} frame />
            </button>
          ))}
        </div>
      </section>
      )}
      {show("grids") && (
        <section className="grid gap-2">
          <h3 className="flex items-center gap-1.5 text-xs font-semibold">
            <LayoutGrid className="size-3.5 text-primary" aria-hidden="true" />
            {t("grids")}
          </h3>
          <p className="text-[11px] leading-relaxed text-muted-foreground">{t("gridsHelp")}</p>
          <div className="grid grid-cols-3 gap-1.5">
            {[
              { cols: 2, rows: 1 },
              { cols: 2, rows: 2 },
              { cols: 3, rows: 2 },
              { cols: 3, rows: 3 },
              { cols: 1, rows: 3 },
              { cols: 4, rows: 2 },
            ].map(({ cols, rows }) => (
              <button
                key={`${cols}x${rows}`}
                type="button"
                onClick={() => addGrid(cols, rows)}
                aria-label={t("gridLabel", { cols, rows })}
                title={t("gridLabel", { cols, rows })}
                className="grid aspect-[4/3] gap-1 rounded-lg border p-1.5 transition hover:border-primary hover:bg-muted"
                style={{ gridTemplateColumns: `repeat(${cols}, 1fr)` }}
              >
                {Array.from({ length: cols * rows }, (_, i) => (
                  <span key={i} className="rounded-[3px]" style={{ background: frameColor }} />
                ))}
              </button>
            ))}
          </div>
        </section>
      )}
      {show("backgrounds") && (
        <section className="grid gap-2">
          <h3 className="text-xs font-semibold">{t("backgrounds")}</h3>
          <div className="grid grid-cols-2 gap-1.5">
            {backgrounds.map((bg) => (
              <button key={bg.id} type="button" onClick={() => applyBackground(bg.paint)} className="h-16 rounded-lg border shadow-xs transition hover:scale-[1.02] hover:shadow-md focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none" style={{ background: bg.css }} aria-label={t(`backgroundNames.${bg.id}`)} title={t(`backgroundNames.${bg.id}`)}>
                <span className="sr-only">{t(`backgroundNames.${bg.id}`)}</span>
              </button>
            ))}
          </div>
          <div className="grid grid-cols-3 gap-1.5">
            {(["dots", "stripes", "rings"] as const).map((kind) => (
              <Button key={kind} variant="outline" size="sm" onClick={() => addPattern(kind)}>
                {t(`patterns.${kind}`)}
              </Button>
            ))}
          </div>
        </section>
      )}
      {show("stickers") && (
        <section className="grid gap-2">
          <h3 className="text-xs font-semibold">{t("stickers")}</h3>
          <div className="grid grid-cols-4 gap-1.5">
            {stickers.map(({ icon, color: chip }) => (
              <button
                key={icon!.id}
                type="button"
                onClick={() => addSticker(icon!.id, icon!.node, chip)}
                className="flex aspect-square items-center justify-center rounded-full text-white shadow-md transition hover:scale-105 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
                style={{ background: chip }}
                aria-label={t("sticker", { name: icon!.id })}
                title={icon!.id}
              >
                <IconGlyph node={icon!.node} size={24} />
              </button>
            ))}
          </div>
        </section>
      )}
      {show("animated") && (
        <section className="grid gap-2">
          <style>{ANIMATION_CSS}</style>
          <h3 className="text-xs font-semibold">{t("animatedStickers")}</h3>
          <p className="text-[11px] leading-relaxed text-muted-foreground">{t("animatedStickersHelp")}</p>
          <div className="grid grid-cols-4 gap-1.5">
            {animatedStickers.map(({ id, kind, durationMs }, i) => {
              const icon = ICONS.find((entry) => entry.id === id);
              if (!icon) return null;
              const chip = i % 2 ? "#d97706" : palette[0]!;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => addAnimatedSticker(icon.id, icon.node, chip, kind, durationMs)}
                  className="flex min-h-14 aspect-square items-center justify-center rounded-lg border bg-background transition hover:border-primary hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
                  aria-label={t("animatedSticker", { name: icon.id })}
                  title={icon.id}
                >
                  <span
                    className={`marka-anim marka-anim-${kind} flex size-11 items-center justify-center rounded-full text-white shadow-md`}
                    style={{ background: chip, animationDuration: `${durationMs}ms`, animationIterationCount: "infinite", animationDirection: "alternate" }}
                  >
                    <IconGlyph node={icon.node} size={22} />
                  </span>
                </button>
              );
            })}
          </div>
        </section>
      )}
      {show("icons") && (
      <section className="grid gap-2">
        <div className="flex items-baseline justify-between">
          <h3 className="text-xs font-semibold">{t("icons")}</h3>
          <span className="text-[11px] text-muted-foreground">{t("iconCount", { count: icons ? Object.keys(icons).length : ICONS.length })}</span>
        </div>
        <div className="relative">
          <Search className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
          <Input
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setLimit(96);
            }}
            placeholder={t("searchIcons")}
            className="h-8 pl-8 text-xs"
            aria-label={t("searchIcons")}
          />
        </div>
        {results.length === 0 ? (
          <p className="py-4 text-center text-xs text-muted-foreground">{t("noIcon")}</p>
        ) : (
          <div className="grid grid-cols-6 gap-1">
            {results.slice(0, limit).map((icon) => (
              <button
                key={icon.id}
                type="button"
                onClick={() => addIcon(icon.id, icon.node)}
                className="flex aspect-square items-center justify-center rounded-md text-foreground/80 transition hover:bg-muted hover:text-foreground"
                title={icon.id}
                aria-label={icon.id}
              >
                <IconGlyph node={icon.node} />
              </button>
            ))}
          </div>
        )}
        {results.length > limit && (
          <button type="button" onClick={() => setLimit(limit + 120)} className="rounded-md py-1.5 text-xs text-primary hover:bg-muted">
            {t("more", { count: results.length - limit })}
          </button>
        )}
      </section>
      )}
    </div>
  );
}
