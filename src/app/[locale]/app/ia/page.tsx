"use client";

import { useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useTranslations } from "next-intl";
import {
  ArrowRight,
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
import { ButtonLink } from "@/components/common/button-link";
import { useApiErrorToast } from "@/hooks/use-api-error";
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

  const { data: projects } = useQuery({
    queryKey: qk.projects(workspace?.id ?? "none", {}),
    queryFn: () => api.projects.list(workspace!.id, {}),
    enabled: Boolean(workspace),
  });
  const latest = projects?.[0];

  const create = useMutation({
    mutationFn: async () => {
      const format = getFormat(formatId) ?? getFormat("post-square")!;
      return api.studio.create(latest!.id, {
        name: prompt.trim().slice(0, 80) || t("send"),
        format: format.id,
        doc: createDoc(format),
      });
    },
    onSuccess: (design) =>
      router.push(`/studio/${design.id}?panneau=ia&prompt=${encodeURIComponent(prompt.trim())}`),
    onError,
  });

  const submit = () => {
    if (prompt.trim().length >= 3 && latest && !create.isPending) create.mutate();
  };

  return (
    <div className="mx-auto flex min-h-[calc(100svh-10rem)] w-full max-w-4xl flex-col">
      <div className="flex flex-1 flex-col items-center justify-center py-10 text-center">
        <span className="flex size-14 items-center justify-center rounded-3xl bg-gradient-to-br from-primary to-emerald-700 text-white shadow-lg shadow-primary/25">
          <Sparkles className="size-7" aria-hidden="true" />
        </span>
        <h1 className="mt-5 text-3xl font-semibold tracking-tight text-balance sm:text-4xl">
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
        {TEMPLATES.map(({ key, format, icon: Icon, tone }) => (
          <button
            key={key}
            type="button"
            onClick={() => setFormatId(format)}
            aria-pressed={formatId === format}
            className={cn(
              "flex w-24 shrink-0 flex-col items-center gap-2 rounded-2xl p-2 text-center transition focus-visible:ring-2 focus-visible:ring-primary focus-visible:outline-none",
              formatId === format ? "bg-primary/10 ring-1 ring-primary/40" : "hover:bg-muted",
            )}
          >
            <span className={cn("flex size-12 items-center justify-center rounded-2xl bg-gradient-to-br text-white shadow-md", tone)}>
              <Icon className="size-6" aria-hidden="true" />
            </span>
            <span className="text-xs leading-tight font-medium">{t(`templates.${key}`)}</span>
          </button>
        ))}
      </div>

      <form
        className="rounded-3xl border bg-card p-3 shadow-md ring-1 ring-primary/10"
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
            {create.isPending ? t("creating") : t("send")}
            <ArrowRight />
          </Button>
        </div>
      </form>
    </div>
  );
}
