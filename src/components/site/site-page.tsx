"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslations } from "next-intl";
import { Globe, LayoutTemplate, Loader2, Mail, MessageCircle, QrCode } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { ButtonLink } from "@/components/common/button-link";
import { useApiErrorToast } from "@/hooks/use-api-error";
import { useProject } from "@/hooks/use-project";
import { api } from "@/lib/api";
import { qk } from "@/lib/query-keys";
import { SiteEditor } from "./site-editor";

const delay = (ms: number) => ({ animationDelay: `${ms}ms` });
const FEATURE_ICONS = [LayoutTemplate, Mail, MessageCircle, QrCode] as const;

/** Avant la création : ce que le site contiendra, et le bouton qui l'assemble depuis le projet. */
function SiteIntro({ hasLogo, onCreate, creating }: { hasLogo: boolean; onCreate: () => void; creating: boolean }) {
  const t = useTranslations("site");
  const { pid, can } = useProject();
  const features = t.raw("intro.features") as string[];
  return (
    <div>
      <header className="marka-rise mb-8">
        <p className="inline-flex items-center gap-2 rounded-full bg-primary/10 px-4 py-2 text-sm font-black text-primary">
          <Globe className="size-4" aria-hidden="true" />
          {t("heroBadge")}
        </p>
        <h1 className="mt-4 max-w-3xl text-4xl font-black tracking-tight sm:text-5xl">{t("heroTitle")}</h1>
        <p className="mt-3 max-w-2xl text-lg text-muted-foreground">{t("description")}</p>
      </header>
      <section className="marka-rise rounded-[2rem] border bg-white p-6 shadow-sm sm:p-8" style={delay(60)}>
        <h2 className="text-2xl font-black tracking-tight sm:text-3xl">{t("intro.title")}</h2>
        <p className="mt-2 max-w-2xl text-base text-muted-foreground sm:text-lg">{t("intro.body")}</p>
        <ul className="mt-6 grid gap-4 sm:grid-cols-2">
          {features.map((feature, index) => {
            const Icon = FEATURE_ICONS[index % FEATURE_ICONS.length];
            return (
              <li
                key={feature}
                className="marka-rise marka-living-shadow flex min-h-24 items-start gap-4 rounded-[1.5rem] border bg-white p-5"
                style={delay(120 + index * 60)}
              >
                <span className="flex size-12 shrink-0 items-center justify-center rounded-2xl bg-primary/10 text-primary">
                  <Icon className="size-6" aria-hidden="true" />
                </span>
                <span className="text-base font-bold leading-snug">{feature}</span>
              </li>
            );
          })}
        </ul>
        <div className="mt-7">
          <SiteIntroAction hasLogo={hasLogo} canEdit={can("content.edit")} pid={pid} onCreate={onCreate} creating={creating} />
        </div>
      </section>
    </div>
  );
}

function SiteIntroAction({
  hasLogo,
  canEdit,
  pid,
  onCreate,
  creating,
}: {
  hasLogo: boolean;
  canEdit: boolean;
  pid: string;
  onCreate: () => void;
  creating: boolean;
}) {
  const t = useTranslations("site.intro");
  if (!canEdit) return <p className="text-base font-bold text-muted-foreground">{t("viewerOnly")}</p>;
  if (!hasLogo) {
    return (
      <div className="flex flex-wrap items-center gap-4">
        <p className="max-w-md text-base font-bold text-muted-foreground">{t("noLogo")}</p>
        <ButtonLink href={`/app/projets/${pid}/logos`} className="marka-living-shadow h-14 rounded-full px-7 text-base font-black">
          {t("toLogos")}
        </ButtonLink>
      </div>
    );
  }
  return (
    <Button
      type="button"
      disabled={creating}
      onClick={onCreate}
      className="marka-living-shadow h-14 rounded-full px-8 text-base font-black"
    >
      {creating ? <Loader2 className="size-5 animate-spin" /> : <Globe className="size-5" />} {t("create")}
    </Button>
  );
}

/** Onglet « Site web » d'un projet. */
export function SitePage() {
  const t = useTranslations("site");
  const queryClient = useQueryClient();
  const onError = useApiErrorToast();
  const { pid } = useProject();
  const { data: website, isLoading } = useQuery({ queryKey: qk.website(pid), queryFn: () => api.websites.get(pid) });
  const { data: logos = [], isLoading: logosLoading } = useQuery({ queryKey: qk.logos(pid), queryFn: () => api.logos.list(pid) });

  const create = useMutation({
    mutationFn: () => api.websites.create(pid),
    onSuccess: (created) => {
      queryClient.setQueryData(qk.website(pid), created);
      toast.success(t("created"));
    },
    onError,
  });

  if (isLoading || logosLoading) {
    return (
      <div className="grid gap-5" aria-busy="true">
        <Skeleton className="h-14 w-72 rounded-full" />
        <Skeleton className="h-24 w-full max-w-3xl rounded-[2rem]" />
        <Skeleton className="h-96 w-full rounded-[2rem]" />
      </div>
    );
  }
  if (!website) return <SiteIntro hasLogo={logos.length > 0} onCreate={() => create.mutate()} creating={create.isPending} />;
  return <SiteEditor key={website.id} website={website} logos={logos} />;
}
