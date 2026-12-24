"use client";

import { useMemo, useState } from "react";
import { useParams } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { useTranslations } from "next-intl";
import { Check, Copy, FileArchive, FileText, Lock, SearchX, Share2, Sparkles } from "lucide-react";
import { toast } from "sonner";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { EmptyState } from "@/components/common/empty-state";
import { SvgView } from "@/components/brand/svg-view";
import { MockupGallery } from "@/components/logos/mockup-gallery";
import { ApiError, api } from "@/lib/api";
import { qrSvg } from "@/lib/render/qr";
import { KitView } from "./kit-view";
import { ComingSoon } from "@/components/common/coming-soon";

/** Partage de la page : QR code à scanner et lien à copier. */
function SharePage({ color }: { color: string }) {
  const t = useTranslations("kit.public");
  // Rendu après le chargement du kit, côté navigateur seulement : l'adresse est connue.
  const [url] = useState(() => (typeof window === "undefined" ? null : window.location.href));
  const [copied, setCopied] = useState(false);
  const svg = useMemo(() => (url ? qrSvg(url, { color, margin: 2 }) : null), [url, color]);
  if (!url || !svg) return null;
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      toast.success(t("linkCopied"));
    } catch {
      toast.error(t("copyFailed"));
    }
  };
  return (
    <section className="marka-living-shadow relative isolate flex flex-wrap items-center gap-6 overflow-hidden rounded-[2rem] bg-[linear-gradient(140deg,#052e22,#064e3b_55%,#0f6b5c)] p-6 text-white sm:p-8" aria-label={t("share")}>
      <div className="absolute -right-20 -top-20 -z-10 size-64 rounded-full bg-amber-400/25 blur-3xl" aria-hidden="true" />
      <SvgView svg={svg} label={t("qr")} className="size-36 shrink-0 rounded-2xl bg-white p-2 shadow-2xl sm:size-44" />
      <div className="grid min-w-0 flex-1 gap-3">
        <p className="flex items-center gap-2 text-2xl font-black tracking-tight"><Share2 className="size-6 text-amber-300" aria-hidden="true" />{t("share")}</p>
        <p className="max-w-xl text-base leading-relaxed text-emerald-50/85">{t("shareBody")}</p>
        <Button variant="outline" className="h-14 w-fit rounded-full border-white/40 bg-white px-8 text-base font-black text-emerald-950 hover:bg-amber-100" onClick={copy}>
          {copied ? <Check /> : <Copy />}
          {t("copyLink")}
        </Button>
      </div>
    </section>
  );
}

export function PublicKit() {
  return api.isAvailable("brandKits") ? <PublicKitContent /> : <ComingSoon feature="brandKits" />;
}

function PublicKitContent() {
  const t = useTranslations("kit.public");
  const tk = useTranslations("kit");
  const { token } = useParams<{ token: string }>();
  const [password, setPassword] = useState<string | undefined>();
  const [draft, setDraft] = useState("");
  // Compteur d'essais dans la clé de cache, jamais le mot de passe lui-même :
  // il ne doit pas rester lisible dans le cache de requêtes.
  const [attempt, setAttempt] = useState(0);
  const { data, error, isLoading } = useQuery({
    queryKey: ["public-kit", token, attempt],
    queryFn: () => api.brandKits.publicKit(token, password),
    retry: false,
  });

  if (isLoading) return (<div className="grid gap-6" aria-busy="true"><Skeleton className="h-56 w-full rounded-[2rem]" /><Skeleton className="h-96 w-full rounded-[2rem]" /></div>);

  if (error instanceof ApiError && (error.code === "PASSWORD_REQUIRED" || error.code === "PASSWORD_INVALID")) {
    return (
      <form
        className="marka-living-shadow mx-auto grid max-w-md gap-4 rounded-[2rem] border bg-card p-8 sm:p-10"
        onSubmit={(event) => {
          event.preventDefault();
          setPassword(draft);
          setAttempt((n) => n + 1);
          setDraft("");
        }}
      >
        <span className="flex size-16 items-center justify-center rounded-2xl bg-emerald-700 text-white"><Lock className="size-8" aria-hidden="true" /></span>
        <p className="text-xl leading-snug font-bold">{t("password")}</p>
        <Input
          type="password"
          // Même borne qu'à la création du partage (4 à 100 caractères).
          maxLength={100}
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          aria-label={t("password")}
          aria-invalid={error.code === "PASSWORD_INVALID"}
          aria-describedby={error.code === "PASSWORD_INVALID" ? "kit-password-error" : undefined}
          autoFocus
        />
        {error.code === "PASSWORD_INVALID" && (
          <p id="kit-password-error" role="alert" className="text-sm text-destructive">
            {t("passwordInvalid")}
          </p>
        )}
        <Button type="submit" className="h-14 rounded-full text-base font-black">{t("unlock")}</Button>
      </form>
    );
  }

  if (error || !data) return <EmptyState icon={SearchX} title={t("notFound")} />;

  return (
    <div className="grid gap-8">
      <header className="marka-rise relative isolate overflow-hidden rounded-[2rem] bg-[linear-gradient(140deg,#052e22,#064e3b_52%,#0f6b5c)] px-6 py-10 text-white sm:px-10 sm:py-14">
        <div className="absolute -right-24 -top-24 -z-10 size-80 rounded-full bg-amber-400/25 blur-3xl" aria-hidden="true" />
        <div className="absolute -bottom-32 left-1/3 -z-10 size-72 rounded-full bg-emerald-300/20 blur-3xl" aria-hidden="true" />
        <p className="inline-flex items-center gap-2 rounded-full bg-white/15 px-4 py-2 text-sm font-black tracking-wide uppercase backdrop-blur"><Sparkles className="size-4 text-amber-300" aria-hidden="true" />{t("title")}</p>
        <h1 className="font-heading mt-5 max-w-3xl text-4xl leading-tight font-black tracking-tight text-balance sm:text-6xl">{data.projectName}</h1>
        <p className="mt-4 text-lg font-semibold text-amber-200">{t("madeWith")}</p>
      </header>
      <KitView kit={data} projectName={data.projectName} acronym={data.acronym} meaning={data.meaning} />
      {data.logoSpec && !data.logoSvg && <MockupGallery spec={data.logoSpec} canDownload={false} isFree={false} showcase />}
      {(data.guidePdfUrl || data.zipUrl) && (
        <section className="flex flex-wrap items-center gap-3" aria-label={t("downloads")}>
          {data.guidePdfUrl && /^https?:\/\//.test(data.guidePdfUrl) && (
            <a href={data.guidePdfUrl} target="_blank" rel="noopener noreferrer" className={buttonVariants({ variant: "outline", className: "h-14 rounded-full px-8 text-base font-black" })}>
              <FileText />
              {tk("openGuide")}
            </a>
          )}
          {data.zipUrl && /^https?:\/\//.test(data.zipUrl) && (
            <a href={data.zipUrl} className={buttonVariants({ className: "marka-living-shadow h-14 rounded-full px-8 text-base font-black" })}>
              <FileArchive />
              {tk("downloadZip")}
            </a>
          )}
        </section>
      )}
      <SharePage color={data.logoSpec?.colors.text ?? "#111111"} />
      <p className="pb-2 text-center text-sm font-bold text-muted-foreground">{t("madeWith")}</p>
    </div>
  );
}
