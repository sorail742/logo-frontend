"use client";

import { useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useTranslations } from "next-intl";
import {
  ArrowRight,
  Loader2,
  Image as ImageIcon,
  LayoutTemplate,
  Plus,
  Presentation,
  Shapes,
  Smartphone,
  Sparkles,
  Wallet,
  type LucideIcon,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Link } from "@/i18n/navigation";
import { ButtonLink } from "@/components/common/button-link";
import { useApiErrorToast } from "@/hooks/use-api-error";
import { waitForJob } from "@/hooks/use-job";
import { AiProviderBadge } from "@/components/common/ai-provider-badge";
import { useWorkspace } from "@/hooks/use-workspace";
import { useRouter } from "@/i18n/navigation";
import { api } from "@/lib/api";
import { qk } from "@/lib/query-keys";
import { createDoc } from "@/lib/studio/doc";
import { getFormat } from "@/lib/studio/formats";
import { cn } from "@/lib/utils";
import { useSessionStore } from "@/stores/session";

const TEMPLATES: { key: string; format: string; icon: LucideIcon; tone: string }[] = [
  { key: "slide", format: "slide", icon: Presentation, tone: "from-orange-500 to-amber-600" },
  { key: "post", format: "post-square", icon: ImageIcon, tone: "from-rose-500 to-pink-600" },
  { key: "story", format: "story", icon: Smartphone, tone: "from-violet-500 to-fuchsia-600" },
  { key: "logo", format: "logo-canvas", icon: Shapes, tone: "from-sky-500 to-cyan-600" },
  { key: "flyer", format: "flyer-a5", icon: LayoutTemplate, tone: "from-emerald-500 to-teal-600" },
  { key: "poster", format: "poster-a3", icon: LayoutTemplate, tone: "from-indigo-500 to-blue-600" },
  { key: "card", format: "business-card", icon: Wallet, tone: "from-amber-500 to-orange-600" },
  { key: "cover", format: "facebook-cover", icon: ImageIcon, tone: "from-blue-600 to-sky-500" },
];

export default function AiChatPage() {
  const t = useTranslations("app.aiChat");
  const { workspace } = useWorkspace();
  const router = useRouter();
  const onError = useApiErrorToast();
  const user = useSessionStore((s) => s.user);
  const [prompt, setPrompt] = useState("");
  const [formatId, setFormatId] = useState("post-square");
  const [results, setResults] = useState<{ url: string; width: number; height: number }[]>([]);
  const [provider, setProvider] = useState<string | null>(null);

  const { data: projects } = useQuery({
    queryKey: qk.projects(workspace?.id ?? "none", {}),
    queryFn: () => api.projects.list(workspace!.id, {}),
    enabled: Boolean(workspace),
  });
  const latest = projects?.[0];
  const { data: recent } = useQuery({
    queryKey: qk.studio(latest?.id ?? "none"),
    queryFn: () => api.studio.list(latest!.id),
    enabled: Boolean(latest),
  });

  const create = useMutation({
    mutationFn: async () => {
      const format = getFormat(formatId) ?? getFormat("post-square")!;
      const aspect = format.width > format.height ? "landscape" : format.height > format.width ? "portrait" : "square";
      const { jobId } = await api.studio.generateImages(
        latest!.id,
        { prompt: prompt.trim(), style: "auto", aspect },
        crypto.randomUUID(),
      );
      const job = await waitForJob(jobId, 120_000);
      if (job.status !== "SUCCEEDED" || !job.result?.images?.length) throw new Error(job.error ?? t("failed"));
      return job;
    },
    onSuccess: (job) => {
      setResults(job.result!.images!);
      setProvider(job.provider ?? (job.result!.demo ? "mock" : "cloudflare-flux"));
    },
    onError,
  });

  const openInStudio = useMutation({
    mutationFn: async (imageUrl: string) => {
      const format = getFormat(formatId) ?? getFormat("post-square")!;
      const design = await api.studio.create(latest!.id, {
        name: prompt.trim().slice(0, 80) || t("send"),
        format: format.id,
        doc: createDoc(format),
      });
      return { design, imageUrl };
    },
    onSuccess: ({ design, imageUrl }) =>
      router.push(
        `/studio/${design.id}?panneau=ia&prompt=${encodeURIComponent(prompt.trim())}&image=${encodeURIComponent(imageUrl)}`,
      ),
    onError,
  });

  const submit = () => {
    if (prompt.trim().length >= 3 && latest && !create.isPending) create.mutate();
  };

  return (
    <div className="relative mx-auto flex min-h-[calc(100svh-10rem)] w-full max-w-4xl flex-col">
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 -z-10 overflow-hidden">
        <div className="marka-aurora absolute -top-24 left-1/4 size-96 rounded-full bg-emerald-300/30 blur-3xl dark:bg-emerald-500/15" />
        <div className="marka-aurora absolute top-1/3 -right-16 size-80 rounded-full bg-amber-300/30 blur-3xl [animation-delay:-6s] dark:bg-amber-500/15" />
        <div className="marka-aurora absolute -bottom-24 left-0 size-72 rounded-full bg-teal-300/25 blur-3xl [animation-delay:-10s] dark:bg-teal-500/10" />
      </div>
      <div className="marka-rise flex flex-1 flex-col items-center justify-center py-10 text-center">
        <span className="marka-float flex size-16 items-center justify-center rounded-3xl bg-gradient-to-br from-primary via-emerald-600 to-amber-500 text-white shadow-xl shadow-primary/30">
          <Sparkles className="size-7" aria-hidden="true" />
        </span>
        <h1 className="marka-shine mt-5 bg-gradient-to-r from-emerald-800 via-primary to-amber-600 bg-clip-text text-4xl font-semibold tracking-tight text-balance text-transparent sm:text-5xl dark:from-emerald-300 dark:via-emerald-400 dark:to-amber-400">
          {t("hello", { name: user?.fullName.split(" ")[0] ?? "" })}
        </h1>
        <p className="mt-3 max-w-xl text-muted-foreground">{t("body")}</p>
        {!latest && projects && (
          <div className="mt-6 flex flex-col items-center gap-3">
            <p className="text-sm text-muted-foreground">{t("noProject")}</p>
            <ButtonLink href="/app/projets/nouveau" size="lg">
              <Plus /> {t("newProject")}
            </ButtonLink>
          </div>
        )}
      </div>

      <p className="mb-3 text-sm text-muted-foreground">{t("start")}</p>
      <div className="mb-4 flex gap-2 overflow-x-auto pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        {TEMPLATES.map(({ key, format, icon: Icon, tone }, i) => (
          <button
            key={key}
            type="button"
            onClick={() => setFormatId(format)}
            aria-pressed={formatId === format}
            style={{ animationDelay: `${i * 70}ms` }}
            className={cn(
              "marka-rise group flex w-24 shrink-0 flex-col items-center gap-2 rounded-2xl p-2 text-center transition duration-300 hover:-translate-y-1.5 focus-visible:ring-2 focus-visible:ring-primary focus-visible:outline-none motion-reduce:transition-none",
              formatId === format ? "bg-primary/10 ring-1 ring-primary/40" : "hover:bg-muted",
            )}
          >
            <span className={cn("flex size-12 items-center justify-center rounded-2xl bg-gradient-to-br text-white shadow-md transition duration-300 group-hover:scale-110 group-hover:rotate-3 motion-reduce:transition-none", tone)}>
              <Icon className="size-6" aria-hidden="true" />
            </span>
            <span className="text-xs leading-tight font-medium">{t(`templates.${key}`)}</span>
          </button>
        ))}
      </div>

      <div className="marka-rise mb-4 flex flex-wrap gap-2 [animation-delay:300ms]" aria-label={t("ideasTitle")}>
        {(t.raw("ideas") as string[]).map((idea) => (
          <button
            key={idea}
            type="button"
            onClick={() => setPrompt(idea)}
            className="min-h-11 rounded-full border bg-card/80 px-4 py-2 text-sm shadow-sm backdrop-blur transition duration-300 hover:-translate-y-0.5 hover:border-primary/50 hover:text-primary focus-visible:ring-2 focus-visible:ring-primary focus-visible:outline-none motion-reduce:transition-none"
          >
            {idea}
          </button>
        ))}
      </div>

      <form
        className="marka-rise rounded-3xl border bg-card/90 p-3 shadow-lg ring-1 ring-primary/10 backdrop-blur transition duration-300 focus-within:shadow-xl focus-within:ring-2 focus-within:ring-primary/50 [animation-delay:400ms]"
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
      >
        <label className="sr-only" htmlFor="ia-prompt">
          {t("placeholder")}
        </label>
        <textarea
          id="ia-prompt"
          value={prompt}
          onChange={(e) => setPrompt(e.target.value.slice(0, 300))}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey) {
              e.preventDefault();
              submit();
            }
          }}
          placeholder={t("placeholder")}
          rows={2}
          className="w-full resize-none bg-transparent px-2 py-1 outline-none placeholder:text-muted-foreground"
        />
        <div className="flex items-center justify-between">
          <span className="px-2 text-xs text-muted-foreground">{prompt.length}/300</span>
          <Button type="submit" size="lg" disabled={prompt.trim().length < 3 || !latest || create.isPending}>
            {create.isPending ? t("generating") : t("send")}
            <ArrowRight />
          </Button>
        </div>
      </form>

      {create.isPending && (
        <p className="marka-rise mt-6 flex items-center justify-center gap-2 text-sm text-muted-foreground" role="status">
          <Loader2 className="size-5 animate-spin text-primary" aria-hidden="true" />
          {t("generating")}
        </p>
      )}

      {results.length > 0 && (
        <section className="marka-rise mt-8">
          <div className="mb-3 flex flex-wrap items-center gap-3">
            <h2 className="text-base font-semibold">{t("results")}</h2>
            <AiProviderBadge provider={provider} />
          </div>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            {results.map((r, i) => (
              <figure key={r.url} className="marka-rise group overflow-hidden rounded-2xl border bg-card shadow-sm" style={{ animationDelay: `${i * 90}ms` }}>
                {/* eslint-disable-next-line @next/next/no-img-element -- image générée par l'API */}
                <img src={r.url} alt={prompt} className="aspect-square w-full object-cover transition duration-300 group-hover:scale-105 motion-reduce:transition-none" />
                <figcaption className="p-2">
                  <Button className="w-full" size="sm" disabled={openInStudio.isPending} onClick={() => openInStudio.mutate(r.url)}>
                    {t("openStudio")}
                    <ArrowRight />
                  </Button>
                </figcaption>
              </figure>
            ))}
          </div>
        </section>
      )}

      {recent && recent.length > 0 && (
        <section className="marka-rise mt-8 [animation-delay:500ms]">
          <h2 className="mb-3 text-base font-semibold">{t("recent")}</h2>
          <div className="flex gap-3 overflow-x-auto pb-2 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
            {recent.slice(0, 8).map((d) => (
              <Link
                key={d.id}
                href={`/studio/${d.id}`}
                className="group w-36 shrink-0 overflow-hidden rounded-2xl border bg-card shadow-sm transition duration-300 hover:-translate-y-1 hover:shadow-md focus-visible:ring-2 focus-visible:ring-primary focus-visible:outline-none motion-reduce:transition-none"
              >
                <span className="flex aspect-[4/3] items-center justify-center bg-gradient-to-br from-emerald-100 to-amber-100 dark:from-emerald-950 dark:to-amber-950">
                  <LayoutTemplate className="size-8 text-primary transition duration-300 group-hover:scale-110" aria-hidden="true" />
                </span>
                <span className="block truncate px-3 py-2 text-sm font-medium">{d.name}</span>
              </Link>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
