"use client";

import type { CSSProperties } from "react";
import { useMemo } from "react";
import { useFormatter, useTranslations } from "next-intl";
import { Ban, CheckCircle2, ExternalLink, Heart, Loader2, Search, Sparkles, ThumbsDown, ThumbsUp, Undo2 } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { SvgView } from "@/components/brand/svg-view";
import { renderLogoSvg } from "@/lib/render/logo";
import { namePreviewSpecs } from "@/lib/render/name-previews";
import type { AvailabilityCheck, Brief, CheckStatus, NameSuggestion } from "@/lib/types";
import { cn } from "@/lib/utils";
import { hashSeed } from "@/lib/render/artwork";

const STATUS_STYLES: Record<CheckStatus, string> = {
  AVAILABLE: "border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-900 dark:bg-emerald-950 dark:text-emerald-200",
  TAKEN: "border-red-200 bg-red-50 text-red-800 dark:border-red-900 dark:bg-red-950 dark:text-red-200",
  UNKNOWN: "border-amber-200 bg-amber-50 text-amber-900 dark:border-amber-900 dark:bg-amber-950 dark:text-amber-200",
};

function CheckPill({ check }: Readonly<{ check: AvailabilityCheck }>) {
  const t = useTranslations("names");
  const content = (
    <>
      <span className="font-medium">{check.target}</span>
      <span className="opacity-80">· {t(`status.${check.status}`)}</span>
    </>
  );
  const className = cn("inline-flex min-h-9 items-center gap-1 rounded-full border px-3 py-1 text-sm font-semibold", STATUS_STYLES[check.status]);
  return check.url && check.kind === "DOMAIN" ? (
    <a href={check.url} target="_blank" rel="noopener noreferrer" className={className}>
      {content}
    </a>
  ) : (
    <span className={className}>{content}</span>
  );
}

export function AvailabilityResults({ checks }: Readonly<{ checks: AvailabilityCheck[] }>) {
  const t = useTranslations("names");
  const format = useFormatter();
  if (!checks.length) return null;
  const domains = checks.filter((c) => c.kind === "DOMAIN");
  const socials = checks.filter((c) => c.kind === "SOCIAL");
  const trademarks = checks.filter((c) => c.kind === "TRADEMARK");
  const phonetic = checks.find((c) => c.kind === "PHONETIC");
  return (
    <div className="grid gap-4 border-t pt-4 text-base">
      <div>
        <p className="mb-2 text-sm font-black text-muted-foreground">{t("domains")}</p>
        <div className="flex flex-wrap gap-2">
          {domains.map((check) => (
            <CheckPill key={check.target} check={check} />
          ))}
        </div>
      </div>
      <div>
        <p className="mb-2 text-sm font-black text-muted-foreground">{t("socials")}</p>
        <div className="flex flex-wrap gap-2">
          {socials.map((check) => (
            <CheckPill key={check.target} check={check} />
          ))}
        </div>
      </div>
      <div>
        <p className="mb-2 text-sm font-black text-muted-foreground">{t("trademarks")}</p>
        <div className="flex flex-wrap gap-2">
          {trademarks.map((check) => (
            <a key={check.target} href={check.url} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-9 items-center gap-1.5 rounded-full border px-3 py-1 text-sm font-semibold text-primary hover:underline">
              {t("trademarkSearch", { base: check.target })}
              <ExternalLink className="size-4" aria-hidden="true" />
            </a>
          ))}
        </div>
      </div>
      {phonetic && (
        <p className="text-base">
          <span className="font-bold text-muted-foreground">{t("phonetic")} : </span>
          {phonetic.status === "TAKEN" ? t("phoneticTaken", { name: phonetic.target }) : t("phoneticOk")}
        </p>
      )}
      <p className="text-sm leading-relaxed text-muted-foreground">
        {t("checkedAt", { date: format.dateTime(new Date(checks[0]!.checkedAt), { dateStyle: "medium", timeStyle: "short" }) })} · {t("disclaimer")}
      </p>
    </div>
  );
}

/** Le nom mis en forme en trois pistes de logo, pour le juger en situation. */
function NameLogoPreviews({ value, brief }: Readonly<{ value: string; brief?: Brief | null }>) {
  const t = useTranslations("names");
  const svgs = useMemo(() => namePreviewSpecs(value, brief).map((spec) => renderLogoSvg(spec).svg), [value, brief]);
  return (
    <fieldset className="grid grid-cols-3 gap-3">
      <legend className="sr-only">{t("logoPreviews")}</legend>
      {svgs.map((svg) => (
        <SvgView key={hashSeed(svg)} svg={svg} className="aspect-[4/3] rounded-2xl border bg-white p-3 shadow-sm" />
      ))}
    </fieldset>
  );
}

export function NameCard({
  style,
  name,
  brief,
  isChosen,
  canEdit,
  canVote,
  checking,
  compareSelected,
  onFavorite,
  onReject,
  onCheck,
  onSimilar,
  onChoose,
  onVote,
  onToggleCompare,
}: Readonly<{
  style?: CSSProperties;
  name: NameSuggestion;
  brief?: Brief | null;
  isChosen: boolean;
  canEdit: boolean;
  canVote: boolean;
  checking: boolean;
  compareSelected: boolean;
  onFavorite: () => void;
  onReject: () => void;
  onCheck: () => void;
  onSimilar: () => void;
  onChoose: () => void;
  onVote: (value: -1 | 1) => void;
  onToggleCompare: () => void;
}>) {
  const t = useTranslations("names");
  return (
    <article style={style} className={cn("marka-rise marka-living-shadow grid content-start gap-5 rounded-[2rem] border bg-card p-6 shadow-sm sm:p-7", isChosen && "border-primary ring-2 ring-primary/30", name.isRejected && "opacity-60")}>
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <h3 className="break-words text-3xl font-black tracking-tight sm:text-4xl">{name.value}</h3>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <Badge variant="secondary" className="px-3 py-1 text-sm font-bold">{t(`styles.${name.style}`)}</Badge>
            {isChosen && (
              <Badge className="px-3 py-1 text-sm font-bold">
                <CheckCircle2 />
                {t("chosen")}
              </Badge>
            )}
          </div>
        </div>
        {canEdit && !name.isRejected && (
          <Button variant="outline" size="icon" onClick={onFavorite} className="size-12 shrink-0 rounded-full" aria-pressed={name.isFavorite} aria-label={name.isFavorite ? t("unfavorite") : t("favorite")}>
            <Heart className={cn("size-6", name.isFavorite && "fill-red-500 text-red-500")} />
          </Button>
        )}
      </div>
      {!name.isRejected && <NameLogoPreviews value={name.value} brief={brief} />}
      <p className="text-base leading-relaxed">{name.meaning}</p>
      <div className="grid gap-3 text-base text-muted-foreground">
        {name.pronunciation && <p>{t("pronunciation", { value: name.pronunciation })}</p>}
        {name.score != null && (
          <div className="flex items-center gap-2">
            <span className="font-black text-foreground">{t("score", { score: name.score })}</span>
            <span className="h-3 flex-1 overflow-hidden rounded-full bg-muted">
              <span className="block h-full rounded-full bg-primary" style={{ width: `${name.score}%` }} />
            </span>
          </div>
        )}
      </div>

      {checking ? (
        <p className="flex items-center gap-3 border-t pt-4 text-base font-semibold text-muted-foreground">
          <Loader2 className="size-5 animate-spin motion-reduce:animate-none" aria-hidden="true" />
          {t("checking")}
        </p>
      ) : (
        <AvailabilityResults checks={name.checks} />
      )}

      <div className="flex flex-wrap items-center gap-3 border-t pt-5">
        {canEdit && !name.isRejected && (
          <>
            {!name.checks.length && (
              <Button variant="outline" onClick={onCheck} disabled={checking} className="h-12 rounded-full px-5 text-base font-bold">
                <Search />
                {t("check")}
              </Button>
            )}
            <Button variant="outline" onClick={onSimilar} className="h-12 rounded-full px-5 text-base font-bold">
              <Sparkles />
              {t("similar")}
            </Button>
            {!isChosen && (
              <Button onClick={onChoose} className="h-14 flex-1 rounded-full px-7 text-base font-black">
                {t("choose")}
              </Button>
            )}
          </>
        )}
        <div className="ml-auto flex items-center gap-2">
          {name.isFavorite && (
            <label className="mr-1 flex min-h-11 cursor-pointer items-center gap-2 text-sm font-bold text-muted-foreground">
              <Checkbox checked={compareSelected} onCheckedChange={onToggleCompare} aria-label={t("compareTitle")} />
              {t("compareShort")}
            </label>
          )}
          {canVote && name.isFavorite && (
            <>
              <Button variant={name.myVote === 1 ? "secondary" : "ghost"} size="icon" onClick={() => onVote(1)} className="size-11 rounded-full" aria-label={`${t("vote")} +1`}>
                <ThumbsUp />
              </Button>
              <span className="min-w-5 text-center text-base font-black tabular-nums">{name.votes}</span>
              <Button variant={name.myVote === -1 ? "secondary" : "ghost"} size="icon" onClick={() => onVote(-1)} className="size-11 rounded-full" aria-label={`${t("vote")} -1`}>
                <ThumbsDown />
              </Button>
            </>
          )}
          {canEdit && (
            <Button variant="ghost" size="icon" onClick={onReject} className="size-11 rounded-full" aria-label={name.isRejected ? t("unreject") : t("reject")}>
              {name.isRejected ? <Undo2 /> : <Ban />}
            </Button>
          )}
        </div>
      </div>
    </article>
  );
}
