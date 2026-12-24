"use client";

import { useTranslations } from "next-intl";
import { Copy } from "lucide-react";
import { toast } from "sonner";
import { SvgView } from "@/components/brand/svg-view";
import { LOGO_VARIANTS, renderLogoSvg } from "@/lib/render/logo";
import { cssFontFamily } from "@/lib/render/fonts";
import { readableOn } from "@/lib/render/color";
import type { BrandKit } from "@/lib/types";

const delay = (ms: number) => ({ animationDelay: `${ms}ms` });

/**
 * Page du kit (KIT-01). Le contenu figé de la version (nom, sigle, origine) prime sur celui du
 * projet, qui sert de repli pour les kits qui n'en ont pas.
 */
export function KitView({ kit, projectName, acronym, meaning }: { kit: BrandKit; projectName: string; acronym?: string | null; meaning?: string | null }) {
  const t = useTranslations("kit");
  const tv = useTranslations("logos.variants");
  // Logo importé non retravaillé : son SVG d'origine (nettoyé par l'API) fait foi, sans variantes.
  const spec = kit.logoSvg ? null : kit.logoSpec;
  const mainSvg = kit.logoSvg ?? (spec ? renderLogoSvg(spec).svg : null);
  // Une version figée fait foi même sans sigle ni origine (nom saisi) : pas de repli sur le projet.
  const frozen = kit.name !== null;
  const name = kit.name ?? projectName;
  const shownAcronym = frozen ? kit.acronym : acronym;
  const shownMeaning = frozen ? kit.meaning : meaning;

  return (
    <div className="grid gap-6">
      <section className="marka-rise rounded-[2rem] border bg-card p-6 shadow-sm sm:p-7" style={delay(60)}>
        <div className="grid gap-7 md:grid-cols-[1fr_1.4fr] md:items-center">
          <div className="grid gap-2.5">
            <p className="w-fit rounded-full bg-primary/10 px-3.5 py-1.5 text-sm font-black text-primary">{t("name")}</p>
            <p className="text-4xl font-black tracking-tight sm:text-5xl">{name}</p>
            {shownAcronym && shownAcronym !== name && (
              <p className="text-base font-semibold">
                <span className="text-muted-foreground">{t("acronym")} : </span>
                {shownAcronym}
              </p>
            )}
            {shownMeaning && <p className="text-base text-muted-foreground">{shownMeaning}</p>}
            <p className="mt-3 w-fit rounded-full bg-amber-400/20 px-3.5 py-1.5 text-sm font-black text-amber-700 dark:text-amber-300">{t("slogan")}</p>
            <p className="text-2xl font-bold italic">{kit.slogan ?? t("noSlogan")}</p>
            {kit.devise && (
              <p className="text-base font-semibold">
                <span className="text-muted-foreground">{t("devise")} : </span>
                {kit.devise}
              </p>
            )}
            {kit.mission && (
              <p className="text-base font-semibold">
                <span className="text-muted-foreground">{t("mission")} : </span>
                {kit.mission}
              </p>
            )}
          </div>
          {mainSvg && <SvgView svg={mainSvg} label={name} className="bg-checker marka-living-shadow aspect-[16/9] rounded-[1.5rem] p-8" />}
        </div>
      </section>

      {spec && (
        <section className="marka-rise rounded-[2rem] border bg-card p-6 shadow-sm sm:p-7" style={delay(140)} aria-label={t("logo")}>
          <h2 className="mb-5 text-2xl font-black tracking-tight">{t("logo")}</h2>
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-3">
            {LOGO_VARIANTS.map((variant, index) => (
              <figure key={variant.id} style={delay(180 + index * 60)} className="marka-pop grid gap-2 transition duration-200 hover:-translate-y-1 motion-reduce:transition-none motion-reduce:hover:translate-y-0">
                <SvgView
                  svg={renderLogoSvg(spec, { variant: variant.variant, layout: variant.layout, withBackground: false }).svg}
                  className={variant.dark ? "aspect-[3/2] rounded-2xl bg-neutral-900 p-4 shadow-sm" : "bg-checker aspect-[3/2] rounded-2xl p-4 shadow-sm"}
                />
                <figcaption className="text-center text-sm font-bold">{tv(variant.id)}</figcaption>
              </figure>
            ))}
          </div>
        </section>
      )}

      <div className="grid gap-6 md:grid-cols-2">
        <section className="marka-rise rounded-[2rem] border bg-card p-6 shadow-sm" style={delay(220)} aria-label={t("palette")}>
          <h2 className="mb-4 text-2xl font-black tracking-tight">{t("palette")}</h2>
          <div className="grid gap-2.5">
            {kit.palette.map((color, index) => (
              <div key={color.role} style={delay(260 + index * 60)} className="marka-pop flex items-center gap-3.5 rounded-2xl border p-3 transition duration-200 hover:-translate-y-0.5 motion-reduce:transition-none motion-reduce:hover:translate-y-0">
                <span
                  className="flex size-16 shrink-0 items-center justify-center rounded-xl text-sm font-black ring-1 ring-black/10"
                  style={{ background: color.hex, color: readableOn(color.hex) }}
                >
                  Aa
                </span>
                <div className="min-w-0 flex-1 text-sm">
                  <p className="text-base font-black">{t(`colorRoles.${color.role}` as "colorRoles.primary")}</p>
                  <p className="font-mono">HEX {color.hex}</p>
                  <p className="font-mono text-muted-foreground">RGB {color.rgb}</p>
                  <p className="font-mono text-muted-foreground">CMJN {color.cmyk}</p>
                </div>
                <button
                  type="button"
                  className="flex size-11 shrink-0 items-center justify-center rounded-full hover:bg-muted"
                  onClick={() => navigator.clipboard.writeText(color.hex).then(() => toast.success(color.hex))}
                  aria-label={`Copier ${color.hex}`}
                >
                  <Copy className="size-5" />
                </button>
              </div>
            ))}
          </div>
        </section>
        <section className="marka-rise rounded-[2rem] border bg-card p-6 shadow-sm" style={delay(280)} aria-label={t("fonts")}>
          <h2 className="mb-4 text-2xl font-black tracking-tight">{t("fonts")}</h2>
          <div className="grid gap-3">
            {kit.fonts.map((font, index) => (
              <div key={font.id} style={delay(320 + index * 60)} className="marka-pop rounded-2xl border p-5 transition duration-200 hover:-translate-y-0.5 motion-reduce:transition-none motion-reduce:hover:translate-y-0">
                <p className="text-4xl font-black" style={{ fontFamily: cssFontFamily(font.id) }}>
                  {font.name}
                </p>
                <p className="mt-1.5 text-base break-words" style={{ fontFamily: cssFontFamily(font.id) }}>
                  ABCDEFGHIJKLMNOPQRSTUVWXYZ abcdefghijklmnopqrstuvwxyz 0123456789 éèàçô
                </p>
                <p className="mt-2 text-sm text-muted-foreground">{t("licence", { licence: font.license })}</p>
              </div>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}
