"use client";

import { useMemo, useState, type ReactNode } from "react";
import { useTranslations } from "next-intl";
import {
  AlignCenter,
  AlignCenterHorizontal,
  AlignCenterVertical,
  AlignEndHorizontal,
  AlignEndVertical,
  AlignHorizontalDistributeCenter,
  AlignLeft,
  AlignRight,
  AlignStartHorizontal,
  AlignStartVertical,
  AlignVerticalDistributeCenter,
  ArrowDownToLine,
  ArrowUpToLine,
  ChevronDown,
  ChevronUp,
  Crop,
  FlipHorizontal2,
  FlipVertical2,
  ImageUp,
  Lock,
  LockOpen,
  Scissors,
  ClipboardPaste,
  ImageDown,
  Link2,
  Paintbrush,
  Play,
  Shuffle,
  SlidersHorizontal,
  Sparkles,
  SwatchBook,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { NativeSelect } from "@/components/common/native-select";
import { closestWeight, getFont } from "@/lib/render/fonts";
import { isCustomFontId } from "@/lib/studio/custom-fonts";
import { documentColors } from "@/lib/studio/doc";
import { aabb, union } from "@/lib/studio/geometry";
import { relayout } from "@/lib/studio/text";
import { PHOTO_PRESETS } from "@/lib/render/photo";
import { autoAdjust, downscale } from "@/lib/studio/pixels";
import { BLEND_MODES, CONNECTOR_ROUTES, ELEMENT_ANIMATION_KINDS, isLoopingAnimation, LIST_MARKERS, validElementLink, type BlendMode, type DesignElement, type ElementAnimationKind, type ImageElement, type ListMarker, type ShapeElement, type SvgElement, type TextEffectKind, type TextElement, type VideoElement, type WidgetElement } from "@/lib/studio/types";
import { ANIMATION_CSS, asBackground, copyStyle } from "@/lib/studio/wave2";
import { formatDuration } from "@/lib/studio/audio";
import { toast } from "sonner";
import { randomInt } from "@/lib/random";
import { GRID_SIZES, selectedElements, useStudio } from "@/stores/studio";
import { useStudioContext } from "./context";
import { NumberField, Section, SliderField, ToggleButtons } from "./fields";
import { FontPicker } from "./font-picker";
import { ColorPicker, PaintPicker } from "./paint-picker";
import { PhotoEditor, type PhotoTab } from "./photo/photo-editor";

// Inspecteur : propriétés de la sélection (ou de la page), regroupées par section.

/** Filtres proposés d'un clic dans l'inspecteur (la galerie complète est dans l'atelier photo). */
const QUICK_PRESETS = ["original", "vivid", "warm", "mono", "vintage", "dramatic"];

type Updater = (fn: (el: DesignElement) => DesignElement, mergeKey?: string) => void;

export function Inspector() {
  const t = useTranslations("studio.inspector");
  const doc = useStudio((s) => s.doc);
  const pageIndex = useStudio((s) => s.pageIndex);
  const selection = useStudio((s) => s.selection);
  const selected = useMemo(() => selectedElements({ doc, pageIndex, selection }), [doc, pageIndex, selection]);
  const { brand } = useStudioContext();
  const docColors = useMemo(() => (doc ? documentColors(doc) : []), [doc]);
  const brandColors = brand?.palette ?? [];

  if (!doc) return null;
  const state = useStudio.getState();

  const update: Updater = (fn, mergeKey) => state.updateElements(selection, fn, mergeKey ? { merge: mergeKey } : "push");
  const colorProps = { brandColors, documentColors: docColors };

  if (!selected.length) return <PageInspector colorProps={colorProps} />;

  const single = selected.length === 1 ? selected[0]! : null;
  const box = union(selected.map(aabb))!;
  const locked = selected.every((el) => el.locked);

  // Alignement : sur la page pour un élément, sur la sélection pour plusieurs.
  const align = (kind: "left" | "hcenter" | "right" | "top" | "vcenter" | "bottom") => {
    const ref = single ? { x: 0, y: 0, width: doc.width, height: doc.height } : box;
    update((el) => {
      if (el.locked) return el;
      const b = aabb(el);
      const dx = kind === "left" ? ref.x - b.x : kind === "right" ? ref.x + ref.width - b.x - b.width : kind === "hcenter" ? ref.x + (ref.width - b.width) / 2 - b.x : 0;
      const dy = kind === "top" ? ref.y - b.y : kind === "bottom" ? ref.y + ref.height - b.y - b.height : kind === "vcenter" ? ref.y + (ref.height - b.height) / 2 - b.y : 0;
      return { ...el, x: el.x + dx, y: el.y + dy };
    });
  };
  const distribute = (axis: "x" | "y") => {
    const items = selected.filter((el) => !el.locked).map((el) => ({ el, b: aabb(el) }));
    items.sort((a, b) => (axis === "x" ? a.b.x - b.b.x : a.b.y - b.b.y));
    const size = (b: { width: number; height: number }) => (axis === "x" ? b.width : b.height);
    const first = items[0]!.b;
    const last = items.at(-1)!.b;
    const span = axis === "x" ? last.x + last.width - first.x : last.y + last.height - first.y;
    const gap = (span - items.reduce((sum, i) => sum + size(i.b), 0)) / (items.length - 1);
    let cursor = axis === "x" ? first.x : first.y;
    const targets = new Map<string, number>();
    for (const item of items) {
      targets.set(item.el.id, cursor - (axis === "x" ? item.b.x : item.b.y));
      cursor += size(item.b) + gap;
    }
    update((el) => {
      const delta = targets.get(el.id) ?? 0;
      return axis === "x" ? { ...el, x: el.x + delta } : { ...el, y: el.y + delta };
    });
  };

  const moveGroup = (axis: "x" | "y", value: number) => {
    const delta = value - (axis === "x" ? box.x : box.y);
    update((el) => (el.locked ? el : axis === "x" ? { ...el, x: el.x + delta } : { ...el, y: el.y + delta }), `pos-${axis}`);
  };

  const shadow = single?.shadow ?? null;

  return (
    <div className="flex h-full flex-col overflow-y-auto">
      <div className="flex items-center justify-between border-b px-4 py-3">
        <p className="text-sm font-semibold">{single ? t(`types.${single.type}`) : t("multiple", { count: selected.length })}</p>
        <Button variant="ghost" size="icon-sm" onClick={() => update((el) => ({ ...el, locked: !locked }))} aria-label={locked ? t("unlock") : t("lock")} title={locked ? t("unlock") : t("lock")}>
          {locked ? <Lock /> : <LockOpen />}
        </Button>
      </div>

      {single?.type === "text" && <TextSection el={single} update={update} colorProps={colorProps} />}
      {single?.type === "shape" && <ShapeSection el={single} update={update} colorProps={colorProps} />}
      {single?.type === "icon" && (
        <Section title={t("icon")}>
          <ColorPicker value={single.color} onChange={(color) => update((el) => (el.type === "icon" ? { ...el, color } : el), "icon-color")} label={t("color")} {...colorProps} />
          <SliderField label={t("strokeWidth")} value={single.strokeWidth} min={0.5} max={4} step={0.25} onChange={(v) => update((el) => (el.type === "icon" ? { ...el, strokeWidth: v } : el), "icon-stroke")} />
        </Section>
      )}
      {single?.type === "image" && <ImageSection el={single} update={update} />}
      {single?.type === "video" && <VideoSection el={single} update={update} />}
      {single?.type === "svg" && <SvgSection el={single} update={update} />}
      {single?.type === "widget" && <WidgetSection el={single} update={update} colorProps={colorProps} />}

      <Section title={t("layout")}>
        <div className="grid grid-cols-2 gap-2">
          <NumberField label="X" value={single ? single.x : box.x} onChange={(v) => (single ? update((el) => ({ ...el, x: v }), "pos-x") : moveGroup("x", v))} disabled={locked} />
          <NumberField label="Y" value={single ? single.y : box.y} onChange={(v) => (single ? update((el) => ({ ...el, y: v }), "pos-y") : moveGroup("y", v))} disabled={locked} />
          <NumberField
            label="L"
            title={t("width")}
            value={single ? single.width : box.width}
            min={1}
            disabled={!single || locked}
            onChange={(v) =>
              update((el) => {
                if (el.type === "text") return relayout({ ...el, width: v });
                const keep = el.type === "icon" || el.type === "svg";
                return { ...el, width: v, height: keep ? (el.height * v) / el.width : el.height };
              }, "size-w")
            }
          />
          <NumberField
            label="H"
            title={t("height")}
            value={single ? single.height : box.height}
            min={1}
            disabled={!single || locked || single.type === "text"}
            onChange={(v) =>
              update((el) => {
                const keep = el.type === "icon" || el.type === "svg";
                return { ...el, height: v, width: keep ? (el.width * v) / el.height : el.width };
              }, "size-h")
            }
          />
          <NumberField label="↻" title={t("rotation")} value={single?.rotation ?? 0} min={-180} max={180} suffix="°" disabled={!single || locked} onChange={(v) => update((el) => ({ ...el, rotation: v }), "rotation")} />
          <div className="flex gap-1">
            <Button variant="outline" size="icon" className="flex-1" onClick={() => update((el) => ({ ...el, flipX: !el.flipX }))} aria-label={t("flipX")} title={t("flipX")} disabled={locked}>
              <FlipHorizontal2 />
            </Button>
            <Button variant="outline" size="icon" className="flex-1" onClick={() => update((el) => ({ ...el, flipY: !el.flipY }))} aria-label={t("flipY")} title={t("flipY")} disabled={locked}>
              <FlipVertical2 />
            </Button>
          </div>
        </div>
        <fieldset className="grid grid-cols-6 gap-1">
          <legend className="sr-only">{single ? t("alignPage") : t("alignSelection")}</legend>
          {(
            [
              ["left", AlignStartVertical],
              ["hcenter", AlignCenterVertical],
              ["right", AlignEndVertical],
              ["top", AlignStartHorizontal],
              ["vcenter", AlignCenterHorizontal],
              ["bottom", AlignEndHorizontal],
            ] as const
          ).map(([kind, Icon]) => (
            <Button key={kind} variant="ghost" size="icon-sm" onClick={() => align(kind)} aria-label={t(`align.${kind}`)} title={t(`align.${kind}`)} disabled={locked}>
              <Icon />
            </Button>
          ))}
        </fieldset>
        {selected.length >= 3 && (
          <div className="grid grid-cols-2 gap-2">
            <Button variant="outline" size="sm" onClick={() => distribute("x")}>
              <AlignHorizontalDistributeCenter />
              {t("distributeX")}
            </Button>
            <Button variant="outline" size="sm" onClick={() => distribute("y")}>
              <AlignVerticalDistributeCenter />
              {t("distributeY")}
            </Button>
          </div>
        )}
        <fieldset className="grid grid-cols-4 gap-1">
          <legend className="sr-only">{t("order")}</legend>
          <Button variant="ghost" size="sm" onClick={() => state.arrange("front")} title={`${t("front")} (Ctrl+⇧+])`}>
            <ArrowUpToLine />
          </Button>
          <Button variant="ghost" size="sm" onClick={() => state.arrange("forward")} title={`${t("forward")} (Ctrl+])`}>
            <ChevronUp />
          </Button>
          <Button variant="ghost" size="sm" onClick={() => state.arrange("backward")} title={`${t("backward")} (Ctrl+[)`}>
            <ChevronDown />
          </Button>
          <Button variant="ghost" size="sm" onClick={() => state.arrange("back")} title={`${t("back")} (Ctrl+⇧+[)`}>
            <ArrowDownToLine />
          </Button>
        </fieldset>
      </Section>

      <Section title={t("effects")}>
        <SliderField label={t("opacity")} value={Math.round((single?.opacity ?? selected[0]!.opacity) * 100)} min={0} max={100} format={(v) => `${v} %`} onChange={(v) => update((el) => ({ ...el, opacity: v / 100 }), "opacity")} />
        <div className="grid grid-cols-[5.5rem_1fr] items-center gap-2">
          <span className="text-xs text-muted-foreground">{t("blend")}</span>
          <NativeSelect value={single?.blend ?? "normal"} onChange={(e) => update((el) => ({ ...el, blend: e.target.value as BlendMode }))} aria-label={t("blend")}>
            {BLEND_MODES.map((b) => (
              <option key={b} value={b}>
                {t(`blends.${b}`)}
              </option>
            ))}
          </NativeSelect>
        </div>
        {single?.clips?.length ? (
          <Button variant="outline" className="min-h-14 w-full" onClick={() => update((el) => ({ ...el, clips: undefined }))}>
            {t("removeClip")}
          </Button>
        ) : null}
        <div className="flex items-center justify-between">
          <span className="text-xs text-muted-foreground">{t("shadow")}</span>
          <Switch
            checked={Boolean(shadow)}
            onCheckedChange={(on) =>
              update((el) => ({ ...el, shadow: on ? { x: 0, y: Math.max(4, el.height * 0.03), blur: Math.max(8, el.height * 0.08), color: "#0f172a", opacity: 0.3 } : null }))
            }
            aria-label={t("shadow")}
          />
        </div>
        {shadow && (
          <>
            <div className="grid grid-cols-3 gap-1.5">
              {(
                [
                  ["soft", { x: 0, y: 8, blur: 24, color: "#0f172a", opacity: 0.25 }],
                  ["hard", { x: 8, y: 8, blur: 0, color: "#0f172a", opacity: 0.9 }],
                  ["glow", { x: 0, y: 0, blur: 28, color: brandColors[1] ?? "#f59e0b", opacity: 0.8 }],
                ] as const
              ).map(([id, preset]) => (
                <Button key={id} variant="outline" size="xs" onClick={() => update((el) => ({ ...el, shadow: { ...preset } }))}>
                  {t(`shadows.${id}`)}
                </Button>
              ))}
            </div>
            <div className="grid grid-cols-3 gap-1.5">
              <NumberField label="X" value={shadow.x} onChange={(v) => update((el) => ({ ...el, shadow: el.shadow && { ...el.shadow, x: v } }), "shadow")} />
              <NumberField label="Y" value={shadow.y} onChange={(v) => update((el) => ({ ...el, shadow: el.shadow && { ...el.shadow, y: v } }), "shadow")} />
              <NumberField label={t("blur")} value={shadow.blur} min={0} onChange={(v) => update((el) => ({ ...el, shadow: el.shadow && { ...el.shadow, blur: v } }), "shadow")} />
            </div>
            <SliderField label={t("shadowDirection")} value={Math.round(((Math.atan2(shadow.y, shadow.x) * 180) / Math.PI + 360) % 360)} min={0} max={360} format={(v) => `${v}°`} onChange={(deg) => update((el) => { if (!el.shadow) return el; const dist = Math.hypot(el.shadow.x, el.shadow.y) || 8; const rad = (deg * Math.PI) / 180; return { ...el, shadow: { ...el.shadow, x: Math.round(Math.cos(rad) * dist * 10) / 10, y: Math.round(Math.sin(rad) * dist * 10) / 10 } }; }, "shadow-dir")} />
            <SliderField label={t("shadowDistance")} value={Math.round(Math.hypot(shadow.x, shadow.y))} min={0} max={200} onChange={(dist) => update((el) => { if (!el.shadow) return el; const cur = Math.hypot(el.shadow.x, el.shadow.y); const rad = cur ? Math.atan2(el.shadow.y, el.shadow.x) : Math.PI / 4; return { ...el, shadow: { ...el.shadow, x: Math.round(Math.cos(rad) * dist * 10) / 10, y: Math.round(Math.sin(rad) * dist * 10) / 10 } }; }, "shadow-dist")} />
            <SliderField label={t("blur")} value={Math.round(shadow.blur)} min={0} max={200} onChange={(v) => update((el) => ({ ...el, shadow: el.shadow && { ...el.shadow, blur: v } }), "shadow")} />
            <ColorPicker value={shadow.color} onChange={(color) => update((el) => ({ ...el, shadow: el.shadow && { ...el.shadow, color } }), "shadow-color")} label={t("shadowColor")} {...colorProps} />
            <SliderField label={t("shadowOpacity")} value={Math.round(shadow.opacity * 100)} min={0} max={100} format={(v) => `${v} %`} onChange={(v) => update((el) => ({ ...el, shadow: el.shadow && { ...el.shadow, opacity: v / 100 } }), "shadow")} />
          </>
        )}
      </Section>
      {single && <ElementWave2Section key={single.id} el={single} update={update} />}
    </div>
  );
}

/** Presse-papiers de style (en mémoire, entre éléments du même type). */
let copiedStyle: DesignElement | null = null;

function ElementWave2Section({ el, update }: Readonly<{ el: DesignElement; update: Updater }>) {
  const t = useTranslations("studio.wave2.inspector");
  const ti = useTranslations("studio.inspector");
  const [replay, setReplay] = useState(0);
  const [linkDraft, setLinkDraft] = useState(el.link ?? "");
  const [linkError, setLinkError] = useState(false);
  const [hasStyle, setHasStyle] = useState(Boolean(copiedStyle));
  const animation = el.animation;

  const applyLink = () => {
    const trimmed = linkDraft.trim();
    if (!trimmed) {
      update((e) => ({ ...e, link: undefined }));
      setLinkError(false);
      toast.success(t("linkRemoved"));
      return;
    }
    const valid = validElementLink(trimmed);
    if (!valid) {
      setLinkError(true);
      return;
    }
    setLinkError(false);
    setLinkDraft(valid);
    update((e) => ({ ...e, link: valid }));
    toast.success(t("linkSaved"));
  };

  return (
    <>
      <Section title={t("info")}>
        <dl className="grid grid-cols-2 gap-x-3 gap-y-1 text-xs">
          <dt className="text-muted-foreground">{t("infoType")}</dt>
          <dd className="text-right font-medium">{ti(`types.${el.type}`)}</dd>
          <dt className="text-muted-foreground">{t("infoSize")}</dt>
          <dd className="text-right tabular-nums">{Math.round(el.width)} × {Math.round(el.height)} px</dd>
          <dt className="text-muted-foreground">{t("infoPosition")}</dt>
          <dd className="text-right tabular-nums">X {Math.round(el.x)} · Y {Math.round(el.y)}</dd>
          <dt className="text-muted-foreground">{ti("rotation")}</dt>
          <dd className="text-right tabular-nums">{Math.round(el.rotation)}°</dd>
        </dl>
      </Section>
      <Section title={t("animation")}>
        <style>{ANIMATION_CSS}</style>
        <Row label={t("animationKind")}>
          <NativeSelect
            value={animation?.kind ?? "none"}
            onChange={(e) =>
              update((x) => ({
                ...x,
                animation: e.target.value === "none" ? undefined : { kind: e.target.value as ElementAnimationKind, durationMs: x.animation?.durationMs ?? 900 },
              }))
            }
            aria-label={t("animationKind")}
          >
            <option value="none">{t("animations.none")}</option>
            {ELEMENT_ANIMATION_KINDS.map((kind) => (
              <option key={kind} value={kind}>
                {t(`animations.${kind}`)}
              </option>
            ))}
          </NativeSelect>
        </Row>
        {animation && (
          <>
            <SliderField
              label={t("animationDuration")}
              value={animation.durationMs ?? 900}
              min={200}
              max={4000}
              step={100}
              format={(v) => `${(v / 1000).toFixed(1)} s`}
              onChange={(v) => update((x) => ({ ...x, animation: x.animation ? { ...x.animation, durationMs: v } : x.animation }), "anim-duration")}
            />
            <div className="flex items-center gap-3">
              <div className="flex h-16 flex-1 items-center justify-center overflow-hidden rounded-lg bg-gradient-to-br from-emerald-600 to-teal-700">
                <span
                  key={replay}
                  className={`marka-anim marka-anim-${animation.kind} flex size-10 items-center justify-center rounded-xl bg-amber-400 text-sm font-bold text-emerald-950 shadow`}
                  style={{ animationDuration: `${animation.durationMs ?? 900}ms`, animationIterationCount: isLoopingAnimation(animation.kind) ? "infinite" : 1, animationDirection: isLoopingAnimation(animation.kind) ? "alternate" : "normal" }}
                  aria-hidden="true"
                >
                  M
                </span>
              </div>
              <Button variant="outline" size="sm" onClick={() => setReplay((value) => value + 1)}>
                <Play /> {t("replay")}
              </Button>
            </div>
            <p className="text-[11px] leading-relaxed text-muted-foreground">{t("animationHelp")}</p>
          </>
        )}
      </Section>
      <Section title={t("linkAndStyle")}>
        <label className="grid gap-1.5 text-xs font-medium">
          <span className="flex items-center gap-1.5 text-muted-foreground">
            <Link2 className="size-3.5" aria-hidden="true" /> {t("link")}
          </span>
          <span className="flex gap-1.5">
            <Input value={linkDraft} onChange={(e) => setLinkDraft(e.target.value)} onKeyDown={(e) => e.key === "Enter" && applyLink()} placeholder="https://… / https://wa.me/…" className="h-8 text-xs" aria-invalid={linkError} />
            <Button variant="outline" size="sm" onClick={applyLink}>
              {t("linkApply")}
            </Button>
          </span>
        </label>
        {linkError && <p className="text-[11px] text-destructive">{t("linkInvalid")}</p>}
        <div className="grid grid-cols-2 gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              copiedStyle = structuredClone(el);
              setHasStyle(true);
              toast.success(t("styleCopied"));
            }}
          >
            <Paintbrush /> {t("copyStyle")}
          </Button>
          <Button
            variant="outline"
            size="sm"
            disabled={!hasStyle || copiedStyle?.type !== el.type}
            title={copiedStyle && copiedStyle.type !== el.type ? t("styleSameType") : undefined}
            onClick={() => {
              if (!copiedStyle) return;
              const source = copiedStyle;
              update((x) => copyStyle(source, x));
              toast.success(t("stylePasted"));
            }}
          >
            <ClipboardPaste /> {t("pasteStyle")}
          </Button>
        </div>
        {(el.type === "shape" || el.type === "image" || el.type === "video") && (
          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              const state = useStudio.getState();
              state.change((d) => asBackground(d, state.pageIndex, el.id));
              toast.success(t("backgroundSet"));
            }}
          >
            <ImageDown /> {t("setBackground")}
          </Button>
        )}
      </Section>
    </>
  );
}

type ColorProps = { brandColors: string[]; documentColors: string[] };

function Row({ label, children }: Readonly<{ label: string; children: ReactNode }>) {
  return (
    <div className="grid grid-cols-[5.5rem_1fr] items-center gap-2">
      <span className="truncate text-xs text-muted-foreground">{label}</span>
      {children}
    </div>
  );
}

function TextSection({ el, update, colorProps }: Readonly<{ el: TextElement; update: Updater; colorProps: ColorProps }>) {
  const t = useTranslations("studio.inspector");
  const { brand } = useStudioContext();
  const font = getFont(el.fontId);
  const weights = isCustomFontId(el.fontId) ? [400] : font.weights;
  const text = (fn: (el: TextElement) => TextElement, key?: string) => update((e) => (e.type === "text" ? relayout(fn(e)) : e), key);
  const brandFonts = brand ? [brand.heading.fontId, brand.body.fontId] : [];

  return (
    <>
      <Section title={t("text")}>
        <FontPicker value={el.fontId} onChange={(fontId) => text((e) => ({ ...e, fontId, fontWeight: closestWeight(fontId, e.fontWeight) }))} brandFonts={brandFonts} />
        <div className="grid grid-cols-2 gap-2">
          <NativeSelect value={String(el.fontWeight)} onChange={(e) => text((x) => ({ ...x, fontWeight: Number(e.target.value) }))} aria-label={t("weight")}>
            {weights.map((w) => (
              <option key={w} value={w}>
                {t(`weights.${w}`)}
              </option>
            ))}
          </NativeSelect>
          <NumberField label="Aa" title={t("size")} value={el.fontSize} min={4} max={2000} precision={1} onChange={(v) => text((x) => ({ ...x, fontSize: v }), "font-size")} />
          <NumberField label="↔" title={t("letterSpacing")} value={Math.round(el.letterSpacing * 100)} min={-20} max={100} suffix="%" onChange={(v) => text((x) => ({ ...x, letterSpacing: v / 100 }), "letter-spacing")} />
          <NumberField label="↕" title={t("lineHeight")} value={el.lineHeight} min={0.6} max={3} step={0.05} precision={2} onChange={(v) => text((x) => ({ ...x, lineHeight: v }), "line-height")} />
        </div>
        <div className="grid grid-cols-[1fr_auto] gap-2">
          <ToggleButtons
            label={t("textAlign")}
            value={el.align}
            onChange={(align) => text((x) => ({ ...x, align }))}
            options={[
              { value: "left", label: t("alignText.left"), icon: <AlignLeft /> },
              { value: "center", label: t("alignText.center"), icon: <AlignCenter /> },
              { value: "right", label: t("alignText.right"), icon: <AlignRight /> },
            ]}
          />
          <Button variant={el.uppercase ? "default" : "outline"} size="sm" onClick={() => text((x) => ({ ...x, uppercase: !x.uppercase }))} aria-pressed={el.uppercase} title={t("uppercase")}>
            AA
          </Button>
        </div>
        <Row label={t("fill")}>
          <PaintPicker value={el.fill} onChange={(fill) => update((e) => (e.type === "text" ? { ...e, fill } : e), "text-fill")} label={t("fill")} {...colorProps} />
        </Row>
        <SliderField label={t("letterSpacing")} value={Math.round(el.letterSpacing * 100)} min={-20} max={100} format={(v) => `${v} %`} onChange={(v) => text((x) => ({ ...x, letterSpacing: v / 100 }), "letter-spacing")} />
        <SliderField label={t("lineHeight")} value={Math.round(el.lineHeight * 100)} min={60} max={300} format={(v) => `${(v / 100).toFixed(2)}`} onChange={(v) => text((x) => ({ ...x, lineHeight: v / 100 }), "line-height")} />
        <Row label={t("verticalAlign")}>
          <ToggleButtons
            label={t("verticalAlign")}
            value={el.verticalAlign ?? "top"}
            onChange={(verticalAlign) => update((e) => (e.type === "text" ? { ...e, verticalAlign } : e))}
            options={[
              { value: "top", label: t("vertical.top"), icon: <AlignStartVertical /> },
              { value: "middle", label: t("vertical.middle"), icon: <AlignCenterVertical /> },
              { value: "bottom", label: t("vertical.bottom"), icon: <AlignEndVertical /> },
            ]}
          />
        </Row>
        <Row label={t("listMarker")}>
          <NativeSelect value={el.listMarker ?? ""} onChange={(e) => text((x) => ({ ...x, listMarker: (e.target.value || null) as ListMarker | null }))} aria-label={t("listMarker")}>
            <option value="">{t("markers.none")}</option>
            {LIST_MARKERS.map((marker) => (
              <option key={marker} value={marker}>
                {t(`markers.${marker}`)}
              </option>
            ))}
          </NativeSelect>
        </Row>
      </Section>
      <Section title={t("textEffects")} defaultOpen={Boolean(el.stroke || el.curve || el.highlight || el.effect)}>
        <Row label={t("effectKind")}>
          <NativeSelect
            value={el.effect?.kind ?? ""}
            onChange={(e) =>
              update((x) =>
                x.type === "text"
                  ? { ...x, effect: e.target.value ? { kind: e.target.value as TextEffectKind, color: x.effect?.color ?? colorProps.brandColors[1] ?? "#f59e0b", offset: Math.max(2, x.fontSize * ({ depth: 0.16, splice: 0.09, glitch: 0.055, lift: 0.08 }[e.target.value] ?? 0.06)), blur: e.target.value === "neon" ? x.fontSize * 0.18 : e.target.value === "lift" ? x.fontSize * 0.03 : 0, opacity: x.effect?.opacity ?? 0.9 } : null }
                  : x,
              )
            }
            aria-label={t("effectKind")}
          >
            <option value="">{t("effectsKind.none")}</option>
            <option value="echo">{t("effectsKind.echo")}</option>
            <option value="neon">{t("effectsKind.neon")}</option>
            <option value="lift">{t("effectsKind.lift")}</option>
            <option value="splice">{t("effectsKind.splice")}</option>
            <option value="glitch">{t("effectsKind.glitch")}</option>
            <option value="depth">{t("effectsKind.depth")}</option>
          </NativeSelect>
        </Row>
        {el.effect && (
          <>
            <Row label={t("effectColor")}>
              <ColorPicker value={el.effect.color} onChange={(color) => update((e) => (e.type === "text" && e.effect ? { ...e, effect: { ...e.effect, color } } : e), "text-effect-color")} label={t("effectColor")} {...colorProps} />
            </Row>
            <SliderField label={t("effectOffset")} value={Math.round(el.effect.offset)} min={0} max={200} onChange={(v) => update((e) => (e.type === "text" && e.effect ? { ...e, effect: { ...e.effect, offset: v } } : e), "text-effect")} />
            <SliderField label={t("blur")} value={Math.round(el.effect.blur)} min={0} max={200} onChange={(v) => update((e) => (e.type === "text" && e.effect ? { ...e, effect: { ...e.effect, blur: v } } : e), "text-effect")} />
            <SliderField label={t("shadowOpacity")} value={Math.round(el.effect.opacity * 100)} min={0} max={100} format={(v) => `${v} %`} onChange={(v) => update((e) => (e.type === "text" && e.effect ? { ...e, effect: { ...e.effect, opacity: v / 100 } } : e), "text-effect")} />
          </>
        )}
        <Row label={t("outline")}>
          <div className="flex items-center gap-2">
            <Switch
              checked={Boolean(el.stroke)}
              onCheckedChange={(on) => update((e) => (e.type === "text" ? { ...e, stroke: on ? { color: "#111827", width: Math.max(1, e.fontSize * 0.04) } : null } : e))}
              aria-label={t("outline")}
            />
            {el.stroke && (
              <>
                <ColorPicker value={el.stroke.color} onChange={(color) => update((e) => (e.type === "text" && e.stroke ? { ...e, stroke: { ...e.stroke, color } } : e), "text-stroke")} label={t("outlineColor")} {...colorProps} />
                <NumberField label="⌀" className="w-20 shrink-0" value={el.stroke.width} min={0.5} max={200} precision={1} onChange={(v) => update((e) => (e.type === "text" && e.stroke ? { ...e, stroke: { ...e.stroke, width: v } } : e), "text-stroke-w")} />
              </>
            )}
          </div>
        </Row>
        <SliderField label={t("curve")} value={el.curve ?? 0} min={-100} max={100} onChange={(v) => text((x) => ({ ...x, curve: v || undefined }), "curve")} />
        <Row label={t("highlight")}>
          <div className="flex items-center gap-2">
            <Switch
              checked={Boolean(el.highlight)}
              onCheckedChange={(on) => update((e) => (e.type === "text" ? { ...e, highlight: on ? { color: colorProps.brandColors[1] ?? "#fde047", padding: e.fontSize * 0.25, radius: e.fontSize * 0.2 } : null } : e))}
              aria-label={t("highlight")}
            />
            {el.highlight && <ColorPicker value={el.highlight.color} onChange={(color) => update((e) => (e.type === "text" && e.highlight ? { ...e, highlight: { ...e.highlight, color } } : e), "highlight")} label={t("highlightColor")} {...colorProps} />}
          </div>
        </Row>
        {el.highlight && (
          <div className="grid grid-cols-2 gap-2">
            <NumberField label="⇲" title={t("padding")} value={el.highlight.padding} min={0} onChange={(v) => update((e) => (e.type === "text" && e.highlight ? { ...e, highlight: { ...e.highlight, padding: v } } : e), "highlight-p")} />
            <NumberField label="◜" title={t("radius")} value={el.highlight.radius} min={0} onChange={(v) => update((e) => (e.type === "text" && e.highlight ? { ...e, highlight: { ...e.highlight, radius: v } } : e), "highlight-r")} />
          </div>
        )}
      </Section>
    </>
  );
}

function ShapeSection({ el, update, colorProps }: Readonly<{ el: ShapeElement; update: Updater; colorProps: ColorProps }>) {
  const t = useTranslations("studio.inspector");
  const shape = (fn: (el: ShapeElement) => ShapeElement, key?: string) => update((e) => (e.type === "shape" ? fn(e) : e), key);
  const line = el.shape === "line" || el.shape === "arrow" || el.shape === "connector";
  return (
    <Section title={t("shape")}>
      {!line && (
        <Row label={t("fill")}>
          <PaintPicker value={el.fill} onChange={(fill) => shape((e) => ({ ...e, fill }), "shape-fill")} label={t("fill")} allowNone {...colorProps} />
        </Row>
      )}
      <Row label={line ? t("line") : t("border")}>
        <div className="flex items-center gap-2">
          {!line && (
            <Switch checked={Boolean(el.stroke)} onCheckedChange={(on) => shape((e) => ({ ...e, stroke: on ? { color: "#111827", width: Math.max(2, Math.min(e.width, e.height) * 0.02), dash: "solid" } : null }))} aria-label={t("border")} />
          )}
          {el.stroke && (
            <>
              <ColorPicker value={el.stroke.color} onChange={(color) => shape((e) => (e.stroke ? { ...e, stroke: { ...e.stroke, color } } : e), "shape-stroke")} label={t("borderColor")} {...colorProps} />
              <NumberField label="⌀" className="w-20 shrink-0" value={el.stroke.width} min={0.5} max={400} precision={1} onChange={(v) => shape((e) => (e.stroke ? { ...e, stroke: { ...e.stroke, width: v } } : e), "shape-stroke-w")} />
            </>
          )}
        </div>
      </Row>
      {el.stroke && (
        <Row label={t("dash")}>
          <NativeSelect value={el.stroke.dash ?? "solid"} onChange={(e) => shape((x) => (x.stroke ? { ...x, stroke: { ...x.stroke, dash: e.target.value as "solid" | "dashed" | "dotted" } } : x))} aria-label={t("dash")}>
            {(["solid", "dashed", "dotted"] as const).map((d) => (
              <option key={d} value={d}>
                {t(`dashes.${d}`)}
              </option>
            ))}
          </NativeSelect>
        </Row>
      )}
      {el.shape === "rect" && <SliderField label={t("radius")} value={Math.round(el.radius ?? 0)} min={0} max={Math.round(Math.min(el.width, el.height) / 2)} onChange={(v) => shape((e) => ({ ...e, radius: v }), "radius")} />}
      {((el.shape === "polygon" && !el.points) || el.shape === "star") && <SliderField label={el.shape === "star" ? t("points") : t("sides")} value={el.sides ?? 5} min={3} max={24} onChange={(v) => shape((e) => ({ ...e, sides: v }), "sides")} />}
      {el.shape === "star" && <SliderField label={t("innerRatio")} value={Math.round((el.innerRatio ?? 0.5) * 100)} min={15} max={95} format={(v) => `${v} %`} onChange={(v) => shape((e) => ({ ...e, innerRatio: v / 100 }), "inner")} />}
      {el.shape === "connector" && el.connector && (
        <>
          <Row label={t("connectorRoute")}>
            <ToggleButtons
              label={t("connectorRoute")}
              value={el.connector.route}
              onChange={(route) => shape((e) => (e.connector ? { ...e, connector: { ...e.connector, route } } : e))}
              options={CONNECTOR_ROUTES.map((route) => ({
                value: route,
                label: t(`connectorRoutes.${route}`),
                icon: <span className="text-[10px] font-medium">{t(`connectorRoutes.${route}`)}</span>,
              }))}
            />
          </Row>
          <Row label={t("connectorStartArrow")}>
            <Switch
              checked={Boolean(el.connector.startArrow)}
              onCheckedChange={(on) => shape((e) => (e.connector ? { ...e, connector: { ...e.connector, startArrow: on || undefined } } : e))}
              aria-label={t("connectorStartArrow")}
            />
          </Row>
          <Row label={t("connectorEndArrow")}>
            <Switch
              checked={el.connector.endArrow !== false}
              onCheckedChange={(on) => shape((e) => (e.connector ? { ...e, connector: { ...e.connector, endArrow: on ? undefined : false } } : e))}
              aria-label={t("connectorEndArrow")}
            />
          </Row>
          <p className="text-[11px] leading-relaxed text-muted-foreground">{t("connectorAttached")}</p>
        </>
      )}
      {el.shape === "blob" && (
        <Button variant="outline" size="sm" onClick={() => shape((e) => ({ ...e, seed: randomInt(1000) }))}>
          <Shuffle />
          {t("reshape")}
        </Button>
      )}
    </Section>
  );
}

/** Réglages du clip vidéo : rognage, volume, silence, boucle, cadrage, coins. */
function VideoSection({ el, update }: Readonly<{ el: VideoElement; update: Updater }>) {
  const t = useTranslations("studio.inspector");
  const tv = useTranslations("studio.video");
  const video = (fn: (el: VideoElement) => VideoElement, key?: string) => update((e) => (e.type === "video" ? fn(e) : e), key);
  return (
    <Section title={tv("section")}>
      <Row label={t("fit")}>
        <ToggleButtons
          label={t("fit")}
          value={el.fit}
          onChange={(fit) => video((e) => ({ ...e, fit }))}
          options={[
            { value: "cover", label: t("fits.cover"), icon: <span className="text-[10px] font-medium">{t("fits.cover")}</span> },
            { value: "contain", label: t("fits.contain"), icon: <span className="text-[10px] font-medium">{t("fits.contain")}</span> },
          ]}
        />
      </Row>
      <SliderField
        label={tv("start")}
        value={el.startSec ?? 0}
        min={0}
        max={Math.max(0, el.durationSec - 0.1)}
        step={0.1}
        format={(value) => formatDuration(value)}
        onChange={(value) => video((e) => ({ ...e, startSec: value || undefined, endSec: e.endSec && e.endSec <= value ? undefined : e.endSec }), "video-start")}
      />
      <SliderField
        label={tv("end")}
        value={el.endSec ?? el.durationSec}
        min={Math.min(el.durationSec, (el.startSec ?? 0) + 0.1)}
        max={el.durationSec}
        step={0.1}
        format={(value) => formatDuration(value)}
        onChange={(value) => video((e) => ({ ...e, endSec: value >= el.durationSec ? undefined : value }), "video-end")}
      />
      <SliderField
        label={tv("volume")}
        value={Math.round(el.volume * 100)}
        min={0}
        max={100}
        format={(value) => `${value} %`}
        onChange={(value) => video((e) => ({ ...e, volume: value / 100 }), "video-volume")}
      />
      <SliderField
        label={t("radius")}
        value={Math.round(el.radius ?? 0)}
        min={0}
        max={Math.round(Math.min(el.width, el.height) / 2)}
        onChange={(value) => video((e) => ({ ...e, radius: value }), "video-radius")}
      />
      <div className="grid grid-cols-2 gap-2">
        <Button variant={el.muted ? "default" : "outline"} size="sm" aria-pressed={!!el.muted} onClick={() => video((e) => ({ ...e, muted: !e.muted }))}>
          {tv("mute")}
        </Button>
        <Button variant={el.loop ? "default" : "outline"} size="sm" aria-pressed={!!el.loop} onClick={() => video((e) => ({ ...e, loop: !e.loop }))}>
          {tv("loop")}
        </Button>
      </div>
      <p className="text-xs leading-relaxed text-muted-foreground">{tv("inspectorHelp")}</p>
    </Section>
  );
}

/** Réglages d'une application interactive : question, réponses, bonne réponse ou prix réel. */
function WidgetSection({ el, update, colorProps }: Readonly<{ el: WidgetElement; update: Updater; colorProps: ColorProps }>) {
  const t = useTranslations("studio.widget");
  const widget = (fn: (el: WidgetElement) => WidgetElement, key?: string) => update((e) => (e.type === "widget" ? fn(e) : e), key);
  return (
    <Section title={t("section")}>
      <label className="grid gap-1 text-xs text-muted-foreground">
        {t("title")}
        <Input
          value={el.title}
          maxLength={120}
          className="h-11 text-sm"
          onChange={(e) => widget((w) => ({ ...w, title: e.target.value.slice(0, 120) }), "widget-title")}
        />
      </label>
      {el.kind !== "calculator" && (
        <div className="grid gap-2">
          {el.options.map((option, i) => (
            <div key={i} className="flex items-center gap-2">
              {el.kind === "quiz" && (
                <input
                  type="radio"
                  name={`widget-correct-${el.id}`}
                  checked={el.correctIndex === i}
                  aria-label={`${t("correct")} ${i + 1}`}
                  title={t("correct")}
                  className="size-5 shrink-0 accent-emerald-700"
                  onChange={() => widget((w) => ({ ...w, correctIndex: i }))}
                />
              )}
              <Input
                value={option}
                maxLength={80}
                aria-label={t("option", { number: i + 1 })}
                className="h-11 min-w-0 flex-1 text-sm"
                onChange={(e) =>
                  widget((w) => ({ ...w, options: w.options.map((o, j) => (j === i ? e.target.value.slice(0, 80) : o)) }), `widget-option-${i}`)
                }
              />
              {el.options.length > 2 && (
                <Button
                  variant="ghost"
                  size="sm"
                  className="shrink-0"
                  onClick={() =>
                    widget((w) => ({
                      ...w,
                      options: w.options.filter((_, j) => j !== i),
                      correctIndex: w.kind === "quiz" ? Math.min(w.correctIndex ?? 0, w.options.length - 2) : w.correctIndex,
                    }))
                  }
                >
                  {t("removeOption")}
                </Button>
              )}
            </div>
          ))}
          {el.options.length < 4 && (
            <Button variant="outline" className="min-h-11" onClick={() => widget((w) => ({ ...w, options: [...w.options, ""] }))}>
              {t("addOption")}
            </Button>
          )}
        </div>
      )}
      {el.kind === "calculator" && (
        <>
          <NumberField
            label={t("unitPrice")}
            value={el.unitPrice ?? 0}
            min={0}
            max={100000000}
            onChange={(v) => widget((w) => ({ ...w, unitPrice: Math.max(0, Math.min(100000000, Math.round(v))) }), "widget-price")}
          />
          <label className="grid gap-1 text-xs text-muted-foreground">
            {t("unitLabel")}
            <Input
              value={el.unitLabel ?? ""}
              maxLength={20}
              className="h-11 text-sm"
              onChange={(e) => widget((w) => ({ ...w, unitLabel: e.target.value.slice(0, 20) || undefined }), "widget-unit")}
            />
          </label>
        </>
      )}
      <ColorPicker value={el.accent} onChange={(accent) => widget((w) => ({ ...w, accent }), "widget-accent")} label={t("accent")} {...colorProps} />
      <p className="text-xs leading-relaxed text-muted-foreground">{t("help")}</p>
    </Section>
  );
}

function ImageSection({ el, update }: Readonly<{ el: ImageElement; update: Updater }>) {
  const t = useTranslations("studio.inspector");
  const tp = useTranslations("studio.photo");
  const { pickImages } = useStudioContext();
  const [editing, setEditing] = useState<PhotoTab | null>(null);
  const [enhancing, setEnhancing] = useState(false);
  const image = (fn: (el: ImageElement) => ImageElement, key?: string) => update((e) => (e.type === "image" ? fn(e) : e), key);
  const retouched = [el.adjust, el.filters, el.crop, el.cutout, el.outline, el.glow].some(Boolean) || Boolean(el.straighten);
  const enhance = () => {
    setEnhancing(true);
    void downscale(el.src, 320)
      .then(({ pixels }) => image((e) => ({ ...e, filters: undefined, adjust: { ...e.adjust, ...autoAdjust(pixels) } })))
      .finally(() => setEnhancing(false));
  };
  return (
    <>
      <Section title={t("photo")}>
        <div className="grid grid-cols-2 gap-2">
          <Button variant="outline" size="sm" onClick={() => useStudio.getState().setCrop(el.id)} title={t("reframeHint")}>
            <Crop />
            {t("reframe")}
          </Button>
          <Button variant="outline" size="sm" onClick={() => pickImages(el.id)}>
            <ImageUp />
            {t("replace")}
          </Button>
        </div>
        <Row label={t("fit")}>
          <ToggleButtons
            label={t("fit")}
            value={el.fit}
            onChange={(fit) => image((e) => ({ ...e, fit }))}
            options={[
              { value: "cover", label: t("fits.cover"), icon: <span className="text-[10px] font-medium">{t("fits.cover")}</span> },
              { value: "contain", label: t("fits.contain"), icon: <span className="text-[10px] font-medium">{t("fits.contain")}</span> },
            ]}
          />
        </Row>
        <Row label={t("mask")}>
          <NativeSelect value={el.mask} onChange={(e) => image((x) => ({ ...x, mask: e.target.value as ImageElement["mask"] }))} aria-label={t("mask")}>
            {(["none", "rounded", "circle", "arch", "blob"] as const).map((m) => (
              <option key={m} value={m}>
                {t(`masks.${m}`)}
              </option>
            ))}
          </NativeSelect>
        </Row>
        {el.mask === "rounded" && <SliderField label={t("radius")} value={Math.round(el.radius ?? Math.min(el.width, el.height) * 0.12)} min={0} max={Math.round(Math.min(el.width, el.height) / 2)} onChange={(v) => image((e) => ({ ...e, radius: v }), "radius")} />}
        <AltField el={el} update={update} />
      </Section>
      <Section title={t("filters")}>
        <div className="grid grid-cols-2 gap-1.5">
          <Button size="sm" onClick={() => setEditing("adjust")}>
            <SlidersHorizontal />
            {tp("open")}
          </Button>
          <Button size="sm" variant="outline" disabled={enhancing} onClick={enhance}>
            <Sparkles />
            {tp("auto")}
          </Button>
          <Button size="sm" variant="outline" onClick={() => setEditing("presets")}>
            <SwatchBook />
            {tp("tabs.presets")}
          </Button>
          <Button size="sm" variant="outline" onClick={() => setEditing("crop")}>
            <Crop />
            {tp("tabs.crop")}
          </Button>
          <Button size="sm" variant="outline" className="col-span-2" onClick={() => setEditing("cutout")}>
            <Scissors />
            {tp("removeBackground")}
          </Button>
        </div>
        <div className="grid grid-cols-3 gap-1.5">
          {QUICK_PRESETS.map((id) => (
            <Button
              key={id}
              variant="ghost"
              size="xs"
              onClick={() => image((e) => ({ ...e, filters: undefined, adjust: id === "original" ? undefined : structuredClone(PHOTO_PRESETS.find((p) => p.id === id)?.adjust) }))}
            >
              {tp(`presets.${id}`)}
            </Button>
          ))}
        </div>
        {retouched && (
          <Button
            variant="ghost"
            size="xs"
            className="justify-self-start text-muted-foreground"
            onClick={() => image((e) => ({ ...e, filters: undefined, adjust: undefined, crop: null, straighten: undefined, cutout: null, outline: null, glow: null }))}
          >
            {tp("resetAll")}
          </Button>
        )}
      </Section>
      {editing && (
        <PhotoEditor
          el={el}
          initialTab={editing}
          onClose={() => setEditing(null)}
          onApply={(next) => {
            image(() => next);
            setEditing(null);
          }}
        />
      )}
    </>
  );
}

function AltField({ el, update }: Readonly<{ el: ImageElement; update: Updater }>) {
  const t = useTranslations("studio.wave2.inspector");
  return (
    <label className="grid gap-1.5 text-xs font-medium">
      <span className="text-muted-foreground">{t("alt")}</span>
      <textarea
        value={el.alt ?? ""}
        maxLength={300}
        rows={2}
        onChange={(e) => update((x) => (x.type === "image" ? { ...x, alt: e.target.value.slice(0, 300) || undefined } : x), "image-alt")}
        placeholder={t("altPlaceholder")}
        className="w-full rounded-md border bg-background px-2.5 py-2 text-xs font-normal outline-none focus-visible:ring-2 focus-visible:ring-ring"
      />
      <span className="text-[10px] text-muted-foreground">{t("altHelp", { count: (el.alt ?? "").length })}</span>
    </label>
  );
}

function SvgSection({ el, update }: Readonly<{ el: SvgElement; update: Updater }>) {
  const t = useTranslations("studio.inspector");
  const { brand } = useStudioContext();
  const variants = Object.entries(brand?.logos ?? {}).filter(([, svg]) => Boolean(svg)) as [string, string][];
  if (el.source !== "logo" || variants.length < 2) return null;
  return (
    <Section title={t("logoVariant")}>
      <div className="grid grid-cols-3 gap-1.5">
        {variants.map(([id, svg]) => (
          <button
            key={id}
            type="button"
            onClick={() => update((e) => (e.type === "svg" ? { ...e, svg } : e))}
            className={`flex aspect-[4/3] items-center justify-center rounded-lg border p-1.5 transition hover:border-primary ${id === "white" ? "bg-slate-800" : "bg-white"} ${el.svg === svg ? "ring-2 ring-primary" : ""}`}
            title={t(`logoVariants.${id}`)}
            aria-label={t(`logoVariants.${id}`)}
          >
            <span className="flex size-full items-center justify-center [&>svg]:max-h-full [&>svg]:max-w-full" dangerouslySetInnerHTML={{ __html: svg }} />
          </button>
        ))}
      </div>
    </Section>
  );
}

function PageVisibilityToggles({ page, setPage }: Readonly<{ page: { hidden?: boolean; locked?: boolean }; setPage: (patch: { hidden?: boolean; locked?: boolean }) => void }>) {
  const t = useTranslations("studio.wave2.pagesGrid");
  return (
    <div className="grid gap-2">
      <div className="flex items-center justify-between">
        <span className="text-xs text-muted-foreground">{t("hide")}</span>
        <Switch checked={Boolean(page.hidden)} onCheckedChange={(on) => setPage({ hidden: on })} aria-label={t("hide")} />
      </div>
      <div className="flex items-center justify-between">
        <span className="text-xs text-muted-foreground">{t("lock")}</span>
        <Switch checked={Boolean(page.locked)} onCheckedChange={(on) => setPage({ locked: on })} aria-label={t("lock")} />
      </div>
      <p className="text-[11px] leading-relaxed text-muted-foreground">{t("visibilityHelp")}</p>
    </div>
  );
}

function PageInspector({ colorProps }: Readonly<{ colorProps: ColorProps }>) {
  const t = useTranslations("studio.inspector");
  const doc = useStudio((s) => s.doc)!;
  const pageIndex = useStudio((s) => s.pageIndex);
  const printGuides = useStudio((s) => s.printGuides);
  const showRulers = useStudio((s) => s.showRulers);
  const showGrid = useStudio((s) => s.showGrid);
  const snapToGrid = useStudio((s) => s.snapToGrid);
  const gridSize = useStudio((s) => s.gridSize);
  const customGuides = useStudio((s) => s.customGuides);
  const page = doc.pages[pageIndex]!;
  const state = useStudio.getState();
  const setPage = (patch: Partial<typeof page>, key?: string) =>
    state.change((d) => ({ ...d, pages: d.pages.map((p, i) => (i === pageIndex ? { ...p, ...patch } : p)) }), key ? { merge: key } : "push");

  return (
    <div className="flex h-full flex-col overflow-y-auto">
      <div className="border-b px-4 py-3">
        <p className="text-sm font-semibold">{t("page", { number: pageIndex + 1 })}</p>
        <p className="text-xs text-muted-foreground">
          {doc.print ? t("printSize", { width: doc.print.widthMm, height: doc.print.heightMm, bleed: doc.print.bleedMm }) : t("screenSize", { width: doc.width, height: doc.height })}
        </p>
      </div>
      <Section title={t("background")}>
        <PaintPicker value={page.background} onChange={(background) => setPage({ background }, "page-bg")} label={t("background")} {...colorProps} />
        {colorProps.brandColors.length > 0 && (
          <div className="flex gap-1.5">
            {colorProps.brandColors.map((color) => (
              <button
                key={color}
                type="button"
                onClick={() => setPage({ background: { type: "solid", color } })}
                className="size-7 rounded-md border border-black/10 transition hover:scale-105"
                style={{ background: color }}
                aria-label={t("useAsBackground", { color: color.toUpperCase() })}
                title={t("useAsBackground", { color: color.toUpperCase() })}
              />
            ))}
          </div>
        )}
        <Row label={t("pageName")}>
          <Input value={page.name ?? ""} onChange={(e) => setPage({ name: e.target.value || undefined }, "page-name")} className="h-8 text-xs" placeholder={t("page", { number: pageIndex + 1 })} />
        </Row>
        <PageVisibilityToggles page={page} setPage={setPage} />
      </Section>
      {doc.print && (
        <Section title={t("print")}>
          <div className="flex items-center justify-between">
            <span className="text-xs text-muted-foreground">{t("printGuides")}</span>
            <Switch checked={printGuides} onCheckedChange={() => state.togglePrintGuides()} aria-label={t("printGuides")} />
          </div>
          <p className="text-xs leading-relaxed text-muted-foreground">{t("printHelp", { bleed: doc.print.bleedMm })}</p>
        </Section>
      )}
      <Section title={t("rulersGrid")}>
        <div className="flex items-center justify-between">
          <span className="text-xs text-muted-foreground">{t("rulers")}</span>
          <Switch checked={showRulers} onCheckedChange={() => state.toggleRulers()} aria-label={t("rulers")} />
        </div>
        <div className="flex items-center justify-between">
          <span className="text-xs text-muted-foreground">{t("grid")}</span>
          <Switch checked={showGrid} onCheckedChange={() => state.toggleGrid()} aria-label={t("grid")} />
        </div>
        <div className="flex items-center justify-between">
          <span className="text-xs text-muted-foreground">{t("snapToGrid")}</span>
          <Switch checked={snapToGrid} onCheckedChange={() => state.toggleSnapToGrid()} aria-label={t("snapToGrid")} />
        </div>
        <Row label={t("gridSize")}>
          <NativeSelect value={String(gridSize)} onChange={(e) => state.setGridSize(Number(e.target.value) as (typeof GRID_SIZES)[number])} aria-label={t("gridSize")}>
            {GRID_SIZES.map((size) => (
              <option key={size} value={size}>
                {size} px
              </option>
            ))}
          </NativeSelect>
        </Row>
        <Button variant="outline" size="sm" onClick={() => state.clearGuides()} disabled={customGuides.length === 0}>
          {t("clearGuides", { count: customGuides.length })}
        </Button>
        <p className="text-xs leading-relaxed text-muted-foreground">{t("guidesHelp")}</p>
      </Section>
      <Section title={t("tips")}>
        <ul className="grid gap-1.5 text-xs leading-relaxed text-muted-foreground">
          {(["tipDrag", "tipAlt", "tipShift", "tipSpace", "tipDouble"] as const).map((key) => (
            <li key={key} className="flex gap-2">
              <span className="mt-1.5 size-1 shrink-0 rounded-full bg-muted-foreground/60" aria-hidden="true" />
              {t(key)}
            </li>
          ))}
        </ul>
      </Section>
    </div>
  );
}
