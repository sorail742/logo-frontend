"use client";

import { useMemo, useState } from "react";
import { useTranslations } from "next-intl";
import { Check, ChevronDown, Search, Star } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { cssFontFamily, FONTS, getFont, type FontCategory } from "@/lib/render/fonts";
import { CUSTOM_FONT_PREFIX, registerCustomFonts } from "@/lib/studio/custom-fonts";
import { useStudio } from "@/stores/studio";
import { cn } from "@/lib/utils";

// Choix de la police : aperçu réel de chaque police, recherche, filtres par
// catégorie, favorites et récentes (locales à cet appareil), marque en tête.
// Fonds propres : blanc, vert en accent, ambre en touche rare (étoile).

const CATEGORIES: FontCategory[] = ["sans", "serif", "display", "condensed", "script", "mono"];
const NO_FONTS: string[] = [];
const RECENT_KEY = "marka-fonts-recentes";
const FAVORITE_KEY = "marka-fonts-favorites";

function readIds(key: string): string[] {
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(key) ?? "[]");
    return Array.isArray(parsed) ? parsed.filter((id): id is string => typeof id === "string" && FONTS.some((f) => f.id === id)) : [];
  } catch {
    return [];
  }
}

export function FontPicker({ value, onChange, brandFonts = NO_FONTS }: Readonly<{ value: string; onChange(fontId: string): void; brandFonts?: string[] }>) {
  const t = useTranslations("studio.text");
  const tc = useTranslations("common.fontCategories");
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState<FontCategory | "all">("all");
  const [recents, setRecents] = useState<string[]>([]);
  const [favorites, setFavorites] = useState<string[]>([]);
  const font = getFont(value);
  const customFonts = useStudio((state) => state.doc?.fonts) ?? [];
  const customValue = customFonts.find((f) => `${CUSTOM_FONT_PREFIX}${f.id}` === value);

  const handleOpen = (next: boolean) => {
    if (next) {
      void registerCustomFonts(customFonts);
      setRecents(readIds(RECENT_KEY));
      setFavorites(readIds(FAVORITE_KEY));
    }
    setOpen(next);
  };

  const choose = (fontId: string) => {
    const next = [fontId, ...readIds(RECENT_KEY).filter((id) => id !== fontId)].slice(0, 8);
    try { localStorage.setItem(RECENT_KEY, JSON.stringify(next)); } catch { /* stockage plein : on ignore */ }
    onChange(fontId);
    setOpen(false);
  };

  const toggleFavorite = (fontId: string) => {
    const next = favorites.includes(fontId) ? favorites.filter((id) => id !== fontId) : [fontId, ...favorites].slice(0, 24);
    setFavorites(next);
    try { localStorage.setItem(FAVORITE_KEY, JSON.stringify(next)); } catch { /* idem */ }
  };

  const groups = useMemo(() => {
    const q = query.trim().toLowerCase();
    const match = FONTS.filter((f) => (!q || f.name.toLowerCase().includes(q)) && (category === "all" || f.category === category));
    const byIds = (ids: string[]) => ids.map((id) => match.find((f) => f.id === id)).filter((f) => f !== undefined);
    const seen = new Set<string>();
    const head = [
      { id: "brand", label: t("brandFonts"), fonts: byIds(brandFonts) },
      { id: "favorites", label: t("favoriteFonts"), fonts: byIds(favorites) },
      { id: "recents", label: t("recentFonts"), fonts: byIds(recents) },
    ].map((g) => ({ ...g, fonts: g.fonts.filter((f) => !seen.has(f.id) && seen.add(f.id)) })).filter((g) => g.fonts.length);
    return [
      ...head,
      ...CATEGORIES.map((c) => ({ id: c, label: tc(c), fonts: match.filter((f) => f.category === c && !seen.has(f.id)) })).filter((g) => g.fonts.length),
    ];
  }, [query, category, brandFonts, favorites, recents, t, tc]);

  return (
    <Popover open={open} onOpenChange={handleOpen}>
      <PopoverTrigger
        className="flex h-8 w-full items-center justify-between gap-2 rounded-lg border border-input px-2.5 text-left text-sm transition-colors hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none"
        aria-label={t("font")}
      >
        <span className="truncate" style={{ fontFamily: cssFontFamily(value) }}>
          {customValue?.name ?? font.name}
        </span>
        <ChevronDown className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
      </PopoverTrigger>
      <PopoverContent className="grid w-80 gap-2 p-2" side="left">
        <div className="relative">
          <Search className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
          <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder={t("searchFont")} className="h-9 pl-8 text-xs" aria-label={t("searchFont")} />
        </div>
        <div className="flex flex-wrap gap-1" role="group" aria-label={t("font")}>
          {(["all", ...CATEGORIES] as const).map((c) => (
            <button
              key={c}
              type="button"
              aria-pressed={category === c}
              onClick={() => setCategory(c)}
              className={cn(
                "min-h-8 rounded-full border px-2.5 text-[11px] font-medium transition-colors",
                category === c ? "border-emerald-700 bg-emerald-700 text-white" : "border-input bg-white text-muted-foreground hover:bg-muted",
              )}
            >
              {c === "all" ? t("allFonts") : tc(c)}
            </button>
          ))}
        </div>
        <fieldset className="max-h-96 overflow-y-auto pr-1">
          <legend className="sr-only">{t("font")}</legend>
          {customFonts.length > 0 && (
            <div className="mb-1.5">
              <p className="sticky top-0 bg-popover px-2 py-1 text-[11px] font-medium text-muted-foreground">{t("customFonts")}</p>
              {customFonts
                .filter((f) => !query.trim() || f.name.toLowerCase().includes(query.trim().toLowerCase()))
                .map((f) => {
                  const fontId = `${CUSTOM_FONT_PREFIX}${f.id}`;
                  return (
                    <div key={fontId} className={cn("flex items-center gap-1 rounded-md hover:bg-muted", fontId === value && "bg-accent")}>
                      <button type="button" aria-pressed={fontId === value} onClick={() => { onChange(fontId); setOpen(false); }} className="min-w-0 flex-1 px-2 py-1.5 text-left">
                        <span className="block truncate text-[17px] leading-snug" style={{ fontFamily: cssFontFamily(fontId) }}>
                          {t("fontPreview")}
                        </span>
                        <span className="block truncate text-[11px] text-muted-foreground">{f.name}</span>
                      </button>
                      {fontId === value && <Check className="size-3.5 shrink-0" aria-hidden="true" />}
                    </div>
                  );
                })}
            </div>
          )}
          {groups.length === 0 && customFonts.length === 0 && <p className="px-2 py-3 text-xs text-muted-foreground">{t("noFont")}</p>}
          {groups.map((group) => (
            <div key={group.id} className="mb-1.5">
              <p className="sticky top-0 bg-popover px-2 py-1 text-[11px] font-medium text-muted-foreground">{group.label}</p>
              {group.fonts.map((f) => (
                <div key={`${group.id}-${f.id}`} className={cn("flex items-center gap-1 rounded-md hover:bg-muted", f.id === value && "bg-accent")}>
                  <button
                    type="button"
                    aria-pressed={f.id === value}
                    onClick={() => choose(f.id)}
                    className="min-w-0 flex-1 px-2 py-1.5 text-left"
                  >
                    <span className="block truncate text-[17px] leading-snug" style={{ fontFamily: cssFontFamily(f.id) }}>
                      {t("fontPreview")}
                    </span>
                    <span className="block truncate text-[11px] text-muted-foreground">{f.name}</span>
                  </button>
                  {f.id === value && <Check className="size-3.5 shrink-0" aria-hidden="true" />}
                  <button
                    type="button"
                    aria-pressed={favorites.includes(f.id)}
                    aria-label={t("favoriteFonts")}
                    onClick={() => toggleFavorite(f.id)}
                    className="grid size-8 shrink-0 place-items-center rounded-md hover:bg-white"
                  >
                    <Star className={cn("size-3.5", favorites.includes(f.id) ? "fill-amber-500 text-amber-500" : "text-muted-foreground")} aria-hidden="true" />
                  </button>
                </div>
              ))}
            </div>
          ))}
        </fieldset>
      </PopoverContent>
    </Popover>
  );
}
