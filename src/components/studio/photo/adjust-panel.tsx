"use client";

import { useTranslations } from "next-intl";
import { Pipette, RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { NativeSelect } from "@/components/common/native-select";
import { SliderField } from "@/components/studio/fields";
import { posterizeLevels, type AdjustKey, type PhotoAdjust, type PhotoTone } from "@/lib/render/photo";

/** Réglages par groupe, dans l'ordre de Lightroom : lumière, couleur, détail, effets. */
const GROUPS: { id: string; keys: { key: AdjustKey; min: number; max: number; step?: number }[] }[] = [
  {
    id: "light",
    keys: [
      { key: "exposure", min: -3, max: 3, step: 0.05 },
      { key: "contrast", min: -100, max: 100 },
      { key: "highlights", min: -100, max: 100 },
      { key: "shadows", min: -100, max: 100 },
      { key: "whites", min: -100, max: 100 },
      { key: "blacks", min: -100, max: 100 },
      { key: "brightness", min: -100, max: 100 },
    ],
  },
  {
    id: "color",
    keys: [
      { key: "temperature", min: -100, max: 100 },
      { key: "tint", min: -100, max: 100 },
      { key: "vibrance", min: -100, max: 100 },
      { key: "saturation", min: -100, max: 100 },
      { key: "hue", min: -180, max: 180 },
    ],
  },
  {
    id: "detail",
    keys: [
      { key: "clarity", min: -100, max: 100 },
      { key: "sharpen", min: 0, max: 100 },
      { key: "blur", min: 0, max: 100, step: 0.5 },
    ],
  },
  {
    id: "effects",
    keys: [
      { key: "vignette", min: -100, max: 100 },
      { key: "grain", min: 0, max: 100 },
      { key: "fade", min: 0, max: 100 },
      { key: "tiltShift", min: 0, max: 100 },
      { key: "glitch", min: 0, max: 100 },
      { key: "posterize", min: 0, max: 100 },
      { key: "pixelate", min: 0, max: 100 },
      { key: "sketch", min: 0, max: 100 },
      { key: "emboss", min: 0, max: 100 },
      { key: "solarize", min: 0, max: 100 },
      { key: "threshold", min: 0, max: 100 },
      { key: "splice", min: 0, max: 100 },
      { key: "scanlines", min: 0, max: 100 },
      { key: "halftone", min: 0, max: 100 },
      { key: "warp", min: 0, max: 100 },
      { key: "oilPaint", min: 0, max: 100 },
      { key: "watercolor", min: 0, max: 100 },
      { key: "motionBlur", min: 0, max: 100 },
      { key: "glow", min: 0, max: 100 },
      { key: "thermal", min: 0, max: 100 },
      { key: "infrared", min: 0, max: 100 },
      { key: "night", min: 0, max: 100 },
      { key: "cartoon", min: 0, max: 100 },
      { key: "engraving", min: 0, max: 100 },
      { key: "stainedGlass", min: 0, max: 100 },
      { key: "pastel", min: 0, max: 100 },
      { key: "pointillism", min: 0, max: 100 },
      { key: "crossStitch", min: 0, max: 100 },
      { key: "risograph", min: 0, max: 100 },
      { key: "cyanotype", min: 0, max: 100 },
      { key: "bogolan", min: 0, max: 100 },
      { key: "linocut", min: 0, max: 100 },
      { key: "batik", min: 0, max: 100 },
      { key: "chalkboard", min: 0, max: 100 },
      { key: "anaglyph", min: 0, max: 100 },
      { key: "glitter", min: 0, max: 100 },
      { key: "rain", min: 0, max: 100 },
      { key: "snow", min: 0, max: 100 },
      { key: "confetti", min: 0, max: 100 },
    ],
  },
];

const TONES: PhotoTone[] = ["color", "mono", "sepia", "duotone"];

/** Valeur affichée : signe explicite, IL avec deux décimales. */
function format(key: AdjustKey, value: number) {
  if (key === "exposure") return `${value > 0 ? "+" : ""}${value.toFixed(2)}`;
  if (key === "hue") return `${Math.round(value)}°`;
  return `${value > 0 ? "+" : ""}${Math.round(value)}`;
}

export function AdjustPanel({
  adjust,
  onChange,
  picking,
  onPick,
}: Readonly<{
  adjust: PhotoAdjust;
  onChange: (adjust: PhotoAdjust) => void;
  /** Pipette de balance des blancs active. */
  picking: boolean;
  onPick: (active: boolean) => void;
}>) {
  const t = useTranslations("studio.photo");
  const set = (key: AdjustKey, value: number) => {
    const next = { ...adjust, [key]: value };
    if (!value) delete next[key];
    onChange(next);
  };
  const reset = (keys: AdjustKey[]) => {
    const next = { ...adjust };
    for (const key of keys) delete next[key];
    if (keys.includes("tiltShift")) {
      delete next.tiltPosition;
      delete next.tiltWidth;
    }
    onChange(next);
  };

  return (
    <div className="grid gap-5">
      {GROUPS.map((group) => (
        <section key={group.id} className="grid gap-2">
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">{t(`groups.${group.id}`)}</h3>
            <div className="flex items-center gap-1">
              {group.id === "color" && (
                <Button
                  type="button"
                  size="icon-xs"
                  variant={picking ? "secondary" : "ghost"}
                  aria-pressed={picking}
                  aria-label={t("whitePicker")}
                  title={t("whitePicker")}
                  onClick={() => onPick(!picking)}
                >
                  <Pipette />
                </Button>
              )}
              <Button type="button" size="icon-xs" variant="ghost" aria-label={t("resetGroup")} title={t("resetGroup")} onClick={() => reset(group.keys.map((k) => k.key))}>
                <RotateCcw />
              </Button>
            </div>
          </div>
          {group.keys.map(({ key, min, max, step }) => (
            <SliderField
              key={key}
              label={t(`adjust.${key}`)}
              value={adjust[key] ?? 0}
              min={min}
              max={max}
              step={step}
              format={(v) => format(key, v)}
              onChange={(v) => set(key, v)}
              onReset={() => set(key, 0)}
              resetLabel={t("resetValue")}
            />
          ))}
          {group.id === "effects" && Boolean(adjust.posterize) && (
            <p className="text-xs leading-relaxed text-muted-foreground">
              {t("adjust.posterizeHint", { levels: posterizeLevels(adjust.posterize ?? 0) })}
            </p>
          )}
          {group.id === "effects" && Boolean(adjust.pixelate) && (
            <p className="text-xs leading-relaxed text-muted-foreground">{t("adjust.pixelateHint")}</p>
          )}
          {group.id === "effects" && Boolean(adjust.sketch) && (
            <p className="text-xs leading-relaxed text-muted-foreground">{t("adjust.sketchHint")}</p>
          )}
          {group.id === "effects" && Boolean(adjust.emboss) && (
            <p className="text-xs leading-relaxed text-muted-foreground">{t("adjust.embossHint")}</p>
          )}
          {group.id === "effects" && Boolean(adjust.solarize) && (
            <p className="text-xs leading-relaxed text-muted-foreground">{t("adjust.solarizeHint")}</p>
          )}
          {group.id === "effects" && Boolean(adjust.threshold) && (
            <p className="text-xs leading-relaxed text-muted-foreground">{t("adjust.thresholdHint")}</p>
          )}
          {group.id === "effects" && Boolean(adjust.splice) && (
            <p className="text-xs leading-relaxed text-muted-foreground">{t("adjust.spliceHint")}</p>
          )}
          {group.id === "effects" && Boolean(adjust.scanlines) && (
            <p className="text-xs leading-relaxed text-muted-foreground">{t("adjust.scanlinesHint")}</p>
          )}
          {group.id === "effects" && Boolean(adjust.halftone) && (
            <p className="text-xs leading-relaxed text-muted-foreground">{t("adjust.halftoneHint")}</p>
          )}
          {group.id === "effects" && Boolean(adjust.warp) && (
            <p className="text-xs leading-relaxed text-muted-foreground">{t("adjust.warpHint")}</p>
          )}
          {group.id === "effects" && Boolean(adjust.oilPaint) && (
            <p className="text-xs leading-relaxed text-muted-foreground">{t("adjust.oilPaintHint")}</p>
          )}
          {group.id === "effects" && Boolean(adjust.watercolor) && (
            <p className="text-xs leading-relaxed text-muted-foreground">{t("adjust.watercolorHint")}</p>
          )}
          {group.id === "effects" && Boolean(adjust.motionBlur) && (
            <p className="text-xs leading-relaxed text-muted-foreground">{t("adjust.motionBlurHint")}</p>
          )}
          {group.id === "effects" && Boolean(adjust.glow) && (
            <p className="text-xs leading-relaxed text-muted-foreground">{t("adjust.glowHint")}</p>
          )}
          {group.id === "effects" && Boolean(adjust.thermal) && (
            <p className="text-xs leading-relaxed text-muted-foreground">{t("adjust.thermalHint")}</p>
          )}
          {group.id === "effects" && Boolean(adjust.infrared) && (
            <p className="text-xs leading-relaxed text-muted-foreground">{t("adjust.infraredHint")}</p>
          )}
          {group.id === "effects" && Boolean(adjust.night) && (
            <p className="text-xs leading-relaxed text-muted-foreground">{t("adjust.nightHint")}</p>
          )}
          {group.id === "effects" && Boolean(adjust.cartoon) && (
            <p className="text-xs leading-relaxed text-muted-foreground">{t("adjust.cartoonHint")}</p>
          )}
          {group.id === "effects" && Boolean(adjust.engraving) && (
            <p className="text-xs leading-relaxed text-muted-foreground">{t("adjust.engravingHint")}</p>
          )}
          {group.id === "effects" && Boolean(adjust.stainedGlass) && (
            <p className="text-xs leading-relaxed text-muted-foreground">{t("adjust.stainedGlassHint")}</p>
          )}
          {group.id === "effects" && Boolean(adjust.pastel) && (
            <p className="text-xs leading-relaxed text-muted-foreground">{t("adjust.pastelHint")}</p>
          )}
          {group.id === "effects" && Boolean(adjust.pointillism) && (
            <p className="text-xs leading-relaxed text-muted-foreground">{t("adjust.pointillismHint")}</p>
          )}
          {group.id === "effects" && Boolean(adjust.crossStitch) && (
            <p className="text-xs leading-relaxed text-muted-foreground">{t("adjust.crossStitchHint")}</p>
          )}
          {group.id === "effects" && Boolean(adjust.risograph) && (
            <p className="text-xs leading-relaxed text-muted-foreground">{t("adjust.risographHint")}</p>
          )}
          {group.id === "effects" && Boolean(adjust.cyanotype) && (
            <p className="text-xs leading-relaxed text-muted-foreground">{t("adjust.cyanotypeHint")}</p>
          )}
          {group.id === "effects" && Boolean(adjust.bogolan) && (
            <p className="text-xs leading-relaxed text-muted-foreground">{t("adjust.bogolanHint")}</p>
          )}
          {group.id === "effects" && Boolean(adjust.linocut) && (
            <p className="text-xs leading-relaxed text-muted-foreground">{t("adjust.linocutHint")}</p>
          )}
          {group.id === "effects" && Boolean(adjust.batik) && (
            <p className="text-xs leading-relaxed text-muted-foreground">{t("adjust.batikHint")}</p>
          )}
          {group.id === "effects" && Boolean(adjust.chalkboard) && (
            <p className="text-xs leading-relaxed text-muted-foreground">{t("adjust.chalkboardHint")}</p>
          )}
          {group.id === "effects" && Boolean(adjust.anaglyph) && (
            <p className="text-xs leading-relaxed text-muted-foreground">{t("adjust.anaglyphHint")}</p>
          )}
          {group.id === "effects" && Boolean(adjust.glitter) && (
            <p className="text-xs leading-relaxed text-muted-foreground">{t("adjust.glitterHint")}</p>
          )}
          {group.id === "effects" && Boolean(adjust.rain) && (
            <p className="text-xs leading-relaxed text-muted-foreground">{t("adjust.rainHint")}</p>
          )}
          {group.id === "effects" && Boolean(adjust.snow) && (
            <p className="text-xs leading-relaxed text-muted-foreground">{t("adjust.snowHint")}</p>
          )}
          {group.id === "effects" && Boolean(adjust.confetti) && (
            <p className="text-xs leading-relaxed text-muted-foreground">{t("adjust.confettiHint")}</p>
          )}
          {group.id === "effects" && Boolean(adjust.glitch) && (
            <p className="text-xs leading-relaxed text-muted-foreground">{t("adjust.glitchHint")}</p>
          )}
          {group.id === "effects" && Boolean(adjust.tiltShift) && (
            <>
              <p className="text-xs leading-relaxed text-muted-foreground">{t("adjust.tiltHint")}</p>
              <SliderField
                label={t("adjust.tiltPosition")}
                value={adjust.tiltPosition ?? 50}
                min={0}
                max={100}
                format={(v) => `${Math.round(v)} %`}
                onChange={(v) => onChange({ ...adjust, tiltPosition: v })}
                onReset={() => onChange({ ...adjust, tiltPosition: 50 })}
                resetValue={50}
                resetLabel={t("resetValue")}
              />
              <SliderField
                label={t("adjust.tiltWidth")}
                value={adjust.tiltWidth ?? 30}
                min={5}
                max={90}
                format={(v) => `${Math.round(v)} %`}
                onChange={(v) => onChange({ ...adjust, tiltWidth: v })}
                onReset={() => onChange({ ...adjust, tiltWidth: 30 })}
                resetValue={30}
                resetLabel={t("resetValue")}
              />
            </>
          )}
        </section>
      ))}

      <section className="grid gap-2">
        <h3 className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">{t("groups.tone")}</h3>
        <NativeSelect value={adjust.tone ?? "color"} onChange={(e) => onChange({ ...adjust, tone: e.target.value as PhotoTone })} aria-label={t("groups.tone")}>
          {TONES.map((tone) => (
            <option key={tone} value={tone}>
              {t(`tones.${tone}`)}
            </option>
          ))}
        </NativeSelect>
        {adjust.tone === "duotone" && (
          <div className="grid grid-cols-2 gap-2">
            {([0, 1] as const).map((i) => (
              <label key={i} className="flex items-center gap-2 text-xs text-muted-foreground">
                <input
                  type="color"
                  value={(adjust.duotone ?? ["#1b1f3b", "#f6d365"])[i]}
                  onChange={(e) => {
                    const pair = [...(adjust.duotone ?? ["#1b1f3b", "#f6d365"])] as [string, string];
                    pair[i] = e.target.value;
                    onChange({ ...adjust, duotone: pair });
                  }}
                  className="h-7 w-9 cursor-pointer rounded border bg-transparent p-0.5"
                />
                {t(i === 0 ? "duotoneDark" : "duotoneLight")}
              </label>
            ))}
          </div>
        )}
        <label className="flex items-center justify-between text-xs">
          {t("invert")}
          <Switch checked={Boolean(adjust.invert)} onCheckedChange={(invert) => onChange({ ...adjust, invert })} />
        </label>
      </section>
    </div>
  );
}
