"use client";

import { useTranslations } from "next-intl";
import { Heart, Lock, PenLine, RefreshCw } from "lucide-react";
import { Link } from "@/i18n/navigation";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { LogoPreview } from "@/components/brand/logo-preview";
import { SvgView } from "@/components/brand/svg-view";
import { sanitizeSvg } from "@/lib/render/svg";
import type { Logo } from "@/lib/types";
import { cn } from "@/lib/utils";
import { LogoMockups } from "./logo-mockups";

export type RelaunchKind = "simpler" | "otherIcon" | "sameColors";

export function LogoCard({
  logo,
  pid,
  canEdit,
  onFavorite,
  onRelaunch,
  delayMs = 0,
}: {
  logo: Logo;
  pid: string;
  canEdit: boolean;
  onFavorite: () => void;
  onRelaunch: (kind: RelaunchKind) => void;
  delayMs?: number;
}) {
  const t = useTranslations("logos");
  const tc = useTranslations("common.actions");
  const spec = logo.current.spec;
  // Logo importé : son SVG d'origine (nettoyé par l'API, puis ici) plutôt que la recomposition.
  const original = logo.engine === "UPLOAD" && logo.current.svg ? sanitizeSvg(logo.current.svg) : null;
  return (
    <article
      className={cn("marka-rise marka-living-shadow grid gap-4 rounded-[2rem] border bg-card p-4 shadow-sm", logo.isFavorite && "border-primary/60")}
      style={{ animationDelay: `${delayMs}ms` }}
    >
      <div className="relative">
        {original ? (
          <SvgView svg={original} label={spec.text} className="bg-checker aspect-[16/9] rounded-[1.25rem] p-4" />
        ) : (
          <LogoPreview spec={spec} className="aspect-[16/9] rounded-[1.25rem]" />
        )}
        <div className="absolute top-3 left-3 flex flex-wrap gap-2">
          <Badge variant="secondary">{t(`types.${logo.type}`)}</Badge>
          {logo.isExclusive && (
            <Badge>
              <Lock />
              {t("exclusive")}
            </Badge>
          )}
        </div>
      </div>
      <div className="flex min-w-0 items-center justify-between gap-3 px-1">
        <p className="min-w-0 truncate text-xl font-black tracking-tight">{spec.text}</p>
        <span className="flex shrink-0 gap-1.5" aria-hidden="true">
          {[spec.colors.primary, spec.colors.secondary, spec.colors.text, spec.colors.background].map((hex, i) => (
            <span key={i} className="size-6 rounded-full border shadow-sm" style={{ backgroundColor: hex }} />
          ))}
        </span>
      </div>
      <LogoMockups spec={spec} compact />
      <div className="flex items-center gap-2">
        {canEdit && (
          <>
            <Link
              href={`/app/projets/${pid}/logos/${logo.id}`}
              className="inline-flex h-14 flex-1 items-center justify-center gap-2 rounded-full bg-primary px-6 text-base font-black text-primary-foreground transition duration-200 hover:bg-primary/90"
            >
              <PenLine className="size-5" />
              {t("edit")}
            </Link>
            <DropdownMenu>
              <DropdownMenuTrigger render={<Button variant="outline" className="h-14 rounded-full px-5 text-base font-bold" />}>
                <RefreshCw className="size-5" />
                {tc("regenerate")}
              </DropdownMenuTrigger>
              <DropdownMenuContent>
                {(["simpler", "otherIcon", "sameColors"] as const).map((kind) => (
                  <DropdownMenuItem key={kind} onClick={() => onRelaunch(kind)}>
                    {t(`relaunch.${kind}`)}
                  </DropdownMenuItem>
                ))}
              </DropdownMenuContent>
            </DropdownMenu>
          </>
        )}
        <Button
          variant="outline"
          className="ml-auto size-14 shrink-0 rounded-full"
          onClick={onFavorite}
          disabled={!canEdit}
          aria-pressed={logo.isFavorite}
          aria-label={t("favorite")}
        >
          <Heart className={cn("size-6", logo.isFavorite && "marka-pop fill-red-500 text-red-500")} />
        </Button>
      </div>
    </article>
  );
}
