"use client";

import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { useTranslations } from "next-intl";
import { Sparkles } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ButtonLink } from "@/components/common/button-link";
import { Field } from "@/components/common/field";
import { NativeSelect } from "@/components/common/native-select";
import { TagInput } from "@/components/common/tag-input";
import { api, errorMessage } from "@/lib/api";
import { ENTITY_TYPES, type EntityType } from "@/lib/types";

/** Essai sans compte du générateur de noms : 3 par jour et par IP (POST /public/names/try). */
export function NameTry() {
  const t = useTranslations("marketing.nameTool");
  const tc = useTranslations("common");
  const tn = useTranslations("names.styles");
  const [entityType, setEntityType] = useState<EntityType>("ASSOCIATION");
  // Idée venue de la pilule de l'accueil (?idee=…), bornée comme le serveur (120).
  const [sector, setSector] = useState(() =>
    typeof window === "undefined"
      ? ""
      : (new URLSearchParams(window.location.search).get("idee") ?? "").trim().replace(/\s+/g, " ").slice(0, 120),
  );
  const [keywords, setKeywords] = useState<string[]>([]);
  const run = useMutation({
    mutationFn: () =>
      api.names.tryPublic({
        entityType,
        // Même normalisation que côté serveur : le secteur relu est celui envoyé.
        sector: sector.trim().replace(/\s+/g, " "),
        keywords: [...new Map(keywords.map((k) => k.trim().replace(/\s+/g, " ")).filter(Boolean).map((k) => [k.toLowerCase(), k])).values()],
      }),
  });

  return (
    <div className="grid gap-8 lg:grid-cols-[360px_1fr]">
      <form
        className="marka-living-shadow grid content-start gap-5 rounded-3xl border bg-card p-6 sm:p-7"
        onSubmit={(event) => {
          event.preventDefault();
          run.mutate();
        }}
      >
        <Field label={t("type")} htmlFor="try-type">
          <NativeSelect className="[&_select]:h-14 [&_select]:rounded-2xl [&_select]:text-base" id="try-type" value={entityType} onChange={(e) => setEntityType(e.target.value as EntityType)}>
            {ENTITY_TYPES.map((type) => (
              <option key={type} value={type}>
                {tc(`entityTypes.${type}`)}
              </option>
            ))}
          </NativeSelect>
        </Field>
        <Field label={t("sector")} htmlFor="try-sector">
          <Input id="try-sector" className="h-14 text-base" value={sector} onChange={(e) => setSector(e.target.value)} placeholder={t("sectorPlaceholder")} />
        </Field>
        <Field label={t("keywords")} htmlFor="try-keywords">
          <div className="[&>div]:min-h-14 [&>div]:rounded-2xl [&>div]:px-3"><TagInput id="try-keywords" value={keywords} onChange={setKeywords} placeholder={t("keywordsPlaceholder")} max={5} /></div>
        </Field>
        <Button type="submit" size="lg" className="h-14 rounded-full text-lg font-black" disabled={run.isPending || (!sector.trim() && !keywords.length)}>
          <Sparkles />
          {t("submit")}
        </Button>
        {run.data && <p className="text-xs text-muted-foreground">{t("remaining", { count: run.data.remaining })}</p>}
        {run.error && (
          <p className="text-sm text-destructive" role="alert">
            {errorMessage(run.error)}
          </p>
        )}
      </form>
      <div aria-live="polite">
        {run.data ? (
          <div className="grid gap-4">
            <ul className="grid gap-3 sm:grid-cols-2">
              {run.data.names.map((name, index) => (
                <li key={name.value} className="marka-tool-in marka-living-shadow rounded-3xl border bg-card p-6" style={{ animationDelay: `${index * 60}ms` }}>
                  <p className="text-2xl font-black tracking-tight">{name.value}</p>
                  <Badge variant="secondary" className="mt-1">
                    {tn(name.style)}
                  </Badge>
                  <p className="mt-2 text-base leading-relaxed text-muted-foreground">{name.meaning}</p>
                </li>
              ))}
            </ul>
            <div className="flex flex-wrap items-center justify-between gap-4 rounded-3xl bg-emerald-950 p-6 text-base font-semibold text-white">
              {t("signupCta")}
              <ButtonLink href="/inscription" className="h-14 rounded-full bg-amber-400 px-8 text-lg font-black text-emerald-950 hover:bg-amber-300">{tc("nav.signup")}</ButtonLink>
            </div>
          </div>
        ) : (
          <div className="relative flex h-full min-h-64 items-center justify-center overflow-hidden rounded-3xl bg-emerald-50 p-8 text-center dark:bg-emerald-950/40"><span aria-hidden className="marka-aurora absolute -top-16 -right-10 size-56 rounded-full bg-amber-300/40 blur-3xl" /><p className="relative max-w-sm text-2xl leading-snug font-black text-emerald-950 dark:text-emerald-50">{t("empty")}</p></div>
        )}
      </div>
    </div>
  );
}
