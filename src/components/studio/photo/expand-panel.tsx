"use client";

import { useTranslations } from "next-intl";
import { Expand, FlipHorizontal2, Waves } from "lucide-react";
import { DEFAULT_EXPAND, EXPAND_FORMATS, expandFrame } from "@/lib/studio/expand";
import type { ImageElement, PhotoExpand } from "@/lib/studio/types";
import { cn } from "@/lib/utils";

/**
 * Cadre étendu façon Magic Expand, inclus sans mur payant : nouveau format
 * autour de la photo, fond prolongé depuis la photo elle même en flou doux
 * ou en miroir. Aucune image générée, dit honnêtement dans le panneau.
 */
export function ExpandPanel({
  el,
  onChange,
}: Readonly<{ el: ImageElement; onChange: (next: Partial<ImageElement>) => void }>) {
  const t = useTranslations("studio.photo.expand");
  const expand = el.expand ?? null;

  const chooseFormat = (ratio: number) => {
    onChange({
      ...expandFrame(el, ratio),
      expand: expand ?? { ...DEFAULT_EXPAND },
      fit: "cover",
      focusX: 0.5,
      focusY: 0.5,
      mockup: null,
    });
  };

  const setMode = (mode: PhotoExpand["mode"]) => {
    onChange({ expand: { mode, amount: expand?.amount ?? DEFAULT_EXPAND.amount }, mockup: null, fit: "cover" });
  };

  const modeButton = (mode: PhotoExpand["mode"], label: string, Icon: typeof Waves) => (
    <button
      type="button"
      aria-pressed={expand?.mode === mode}
      onClick={() => setMode(mode)}
      className={cn(
        "flex h-14 flex-1 items-center justify-center gap-2 rounded-xl border-2 text-base font-semibold transition-colors",
        expand?.mode === mode
          ? "border-primary bg-primary text-primary-foreground"
          : "border-border bg-background hover:border-primary/50",
      )}
    >
      <Icon className="size-5" aria-hidden="true" />
      {label}
    </button>
  );

  return (
    <div className="grid gap-5">
      <div className="rounded-xl bg-[#fdf6e9] p-4">
        <p className="flex items-center gap-2 text-base font-bold text-[#052e22]">
          <Expand className="size-5" aria-hidden="true" />
          {t("title")}
        </p>
        <p className="mt-1.5 text-sm leading-relaxed text-[#3d4a43]">{t("hint")}</p>
      </div>

      <div className="grid gap-2">
        <p className="text-sm font-semibold">{t("format")}</p>
        <div className="grid grid-cols-2 gap-2">
          {EXPAND_FORMATS.map((format) => {
            const active = expand !== null && Math.abs(el.width / el.height - format.ratio) < 0.02;
            return (
              <button
                key={format.id}
                type="button"
                aria-pressed={active}
                onClick={() => chooseFormat(format.ratio)}
                className={cn(
                  "flex h-14 items-center justify-center gap-2.5 rounded-xl border-2 text-base font-semibold transition-colors",
                  active ? "border-primary bg-primary text-primary-foreground" : "border-border bg-background hover:border-primary/50",
                )}
              >
                <span
                  aria-hidden="true"
                  className={cn("block rounded-[3px] border-2", active ? "border-primary-foreground/80" : "border-[#0b3d2e]/60")}
                  style={
                    format.ratio >= 1
                      ? { width: 30, height: Math.max(10, 30 / format.ratio) }
                      : { width: Math.max(10, 30 * format.ratio), height: 30 }
                  }
                />
                {t(`formats.${format.id}`)}
              </button>
            );
          })}
        </div>
      </div>

      <div className="grid gap-2">
        <p className="text-sm font-semibold">{t("background")}</p>
        <div className="flex gap-2">
          {modeButton("blur", t("blur"), Waves)}
          {modeButton("mirror", t("mirror"), FlipHorizontal2)}
        </div>
      </div>

      <label className="grid gap-2 text-sm font-semibold">
        <span className="flex items-center justify-between">
          {t("softness")}
          <span className="text-muted-foreground tabular-nums">{Math.round((expand?.amount ?? DEFAULT_EXPAND.amount) * 100)} %</span>
        </span>
        <input
          type="range"
          min={0}
          max={100}
          value={Math.round((expand?.amount ?? DEFAULT_EXPAND.amount) * 100)}
          onChange={(event) =>
            onChange({
              expand: { mode: expand?.mode ?? DEFAULT_EXPAND.mode, amount: Number(event.target.value) / 100 },
              mockup: null,
              fit: "cover",
            })
          }
          className="h-2 w-full accent-[#0b3d2e]"
        />
      </label>

      {expand && (
        <button
          type="button"
          onClick={() => onChange({ expand: null })}
          className="flex h-14 items-center justify-center rounded-xl border-2 border-border bg-background text-base font-semibold transition-colors hover:border-primary/50"
        >
          {t("remove")}
        </button>
      )}
      <p className="text-xs leading-relaxed text-muted-foreground">{t("note")}</p>
    </div>
  );
}
