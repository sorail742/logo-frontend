"use client";

import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useFormatter, useNow, useTranslations } from "next-intl";
import { CalendarClock, Check, Copy, Loader2, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Link } from "@/i18n/navigation";
import { useApiErrorToast } from "@/hooks/use-api-error";
import { useProject } from "@/hooks/use-project";
import { api, type PlannerChannel, type ScheduledPost } from "@/lib/api";
import { qk } from "@/lib/query-keys";
import type { StudioDesignSummary } from "@/lib/studio/types";
import { cn } from "@/lib/utils";

// Planificateur de publications : création du Studio, réseau, heure, légende
// prête à coller. Inclus sans mur payant. Marka ne publie pas à la place de
// l'utilisateur (aucun compte connecté) : à l'heure dite, la publication
// passe « à publier », puis il la marque publiée.

const CHANNELS: PlannerChannel[] = [
  "FACEBOOK",
  "INSTAGRAM",
  "WHATSAPP",
  "TIKTOK",
  "PINTEREST",
  "LINKEDIN",
  "X",
];

function defaultWhen(): string {
  const date = new Date(Date.now() + 24 * 60 * 60 * 1000);
  date.setMinutes(0, 0, 0);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:00`;
}

export function PlannerSection({
  designs,
  canEdit,
}: Readonly<{ designs: StudioDesignSummary[]; canEdit: boolean }>) {
  const t = useTranslations("studio.planner");
  const format = useFormatter();
  const now = useNow({ updateInterval: 60_000 });
  const onError = useApiErrorToast();
  const queryClient = useQueryClient();
  const { pid } = useProject();
  const [designId, setDesignId] = useState("");
  const [channel, setChannel] = useState<PlannerChannel>("FACEBOOK");
  const [when, setWhen] = useState(defaultWhen);
  const [caption, setCaption] = useState("");

  const postsQuery = useQuery({ queryKey: qk.planner(pid), queryFn: () => api.planner.list(pid) });
  const posts = postsQuery.data ?? [];
  const chosenDesign = designId || designs[0]?.id || "";

  const invalidate = () => queryClient.invalidateQueries({ queryKey: qk.planner(pid) });
  const create = useMutation({
    mutationFn: () =>
      api.planner.create(pid, {
        designId: chosenDesign,
        channel,
        caption: caption.trim() || undefined,
        scheduledAt: new Date(when).toISOString(),
      }),
    onSuccess: () => {
      setCaption("");
      invalidate();
    },
    onError,
  });
  const update = useMutation({
    mutationFn: (input: { id: string; status: ScheduledPost["status"] }) =>
      api.planner.update(input.id, { status: input.status }),
    onSuccess: invalidate,
    onError,
  });
  const remove = useMutation({
    mutationFn: (id: string) => api.planner.remove(id),
    onSuccess: invalidate,
    onError,
  });

  const statusLabel = (post: ScheduledPost) => {
    if (post.status === "PUBLISHED") return t("published");
    if (post.status === "CANCELLED") return t("cancelled");
    return Date.parse(post.scheduledAt) <= now.getTime() ? t("due") : t("planned");
  };

  return (
    <section className="mt-10 grid gap-4" aria-label={t("title")}>
      <div>
        <h2 className="flex items-center gap-2 text-2xl font-black tracking-tight">
          <span className="flex size-11 items-center justify-center rounded-2xl bg-primary text-primary-foreground">
            <CalendarClock className="size-6" aria-hidden="true" />
          </span>
          {t("title")}
        </h2>
        <p className="mt-2 max-w-3xl text-base leading-relaxed text-muted-foreground">{t("body")}</p>
      </div>

      {canEdit && designs.length > 0 && (
        <form
          className="grid gap-4 rounded-3xl border bg-card p-5 shadow-xs sm:p-6"
          onSubmit={(event) => {
            event.preventDefault();
            if (chosenDesign && when) create.mutate();
          }}
        >
          <div className="grid gap-4 md:grid-cols-2">
            <label className="grid gap-2 text-base font-semibold">
              {t("design")}
              <select
                value={chosenDesign}
                onChange={(e) => setDesignId(e.target.value)}
                className="min-h-14 rounded-xl border bg-background px-4 text-base font-normal focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
              >
                {designs.map((design) => (
                  <option key={design.id} value={design.id}>
                    {design.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="grid gap-2 text-base font-semibold">
              {t("when")}
              <Input
                type="datetime-local"
                value={when}
                onChange={(e) => setWhen(e.target.value)}
                required
                className="min-h-14 rounded-xl px-4 text-base"
              />
            </label>
          </div>
          <fieldset className="grid gap-2">
            <legend className="mb-1 text-base font-semibold">{t("channel")}</legend>
            <div className="flex flex-wrap gap-2">
              {CHANNELS.map((value) => (
                <button
                  key={value}
                  type="button"
                  onClick={() => setChannel(value)}
                  aria-pressed={channel === value}
                  className={cn(
                    "min-h-14 rounded-full border px-5 text-base font-semibold transition focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none motion-reduce:transition-none",
                    channel === value
                      ? "border-primary bg-primary text-primary-foreground shadow-sm"
                      : "bg-background text-foreground hover:border-primary/50",
                  )}
                >
                  {t(`channels.${value}`)}
                </button>
              ))}
            </div>
          </fieldset>
          <label className="grid gap-2 text-base font-semibold">
            {t("caption")}
            <textarea
              value={caption}
              onChange={(e) => setCaption(e.target.value)}
              placeholder={t("captionPlaceholder")}
              maxLength={2200}
              rows={3}
              className="rounded-xl border bg-background px-4 py-3 text-base font-normal focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
            />
          </label>
          <Button type="submit" size="lg" className="min-h-14 text-base" disabled={create.isPending || !chosenDesign || !when}>
            {create.isPending ? <Loader2 className="animate-spin" /> : <CalendarClock />}
            {t("schedule")}
          </Button>
          <p className="text-sm leading-relaxed text-muted-foreground">{t("honest")}</p>
        </form>
      )}

      {posts.length === 0 ? (
        <div className="grid place-items-center gap-2 rounded-3xl border border-dashed bg-card p-8 text-center">
          <CalendarClock className="size-10 text-primary" aria-hidden="true" />
          <p className="text-lg font-semibold">{t("empty")}</p>
          <p className="text-base text-muted-foreground">{t("emptyBody")}</p>
        </div>
      ) : (
        <ul className="grid gap-3">
          {posts.map((post) => {
            const due = post.status === "PLANNED" && Date.parse(post.scheduledAt) <= now.getTime();
            return (
              <li
                key={post.id}
                className={cn(
                  "flex flex-col gap-4 rounded-3xl border bg-card p-4 shadow-xs sm:flex-row sm:items-center sm:p-5",
                  due && "border-amber-400 ring-2 ring-amber-300/60",
                )}
              >
                {post.thumbnail ? (
                  // Aperçu produit par l'éditeur, data URL locale au projet.
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={post.thumbnail} alt="" className="h-20 w-20 shrink-0 rounded-2xl object-cover shadow-sm" />
                ) : (
                  <span className="flex h-20 w-20 shrink-0 items-center justify-center rounded-2xl bg-primary/10 text-primary">
                    <CalendarClock className="size-8" aria-hidden="true" />
                  </span>
                )}
                <div className="min-w-0 flex-1">
                  <p className="truncate text-lg font-bold">{post.designName}</p>
                  <p className="mt-0.5 text-base text-muted-foreground">
                    {t(`channels.${post.channel}`)} ·{" "}
                    {format.dateTime(new Date(post.scheduledAt), {
                      dateStyle: "medium",
                      timeStyle: "short",
                    })}
                  </p>
                  {post.caption && (
                    <p className="mt-1 line-clamp-2 text-base leading-relaxed">{post.caption}</p>
                  )}
                  <span
                    className={cn(
                      "mt-2 inline-flex rounded-full px-3 py-1 text-sm font-semibold",
                      due
                        ? "bg-amber-100 text-amber-900"
                        : post.status === "PUBLISHED"
                          ? "bg-primary/10 text-primary"
                          : "bg-muted text-muted-foreground",
                    )}
                  >
                    {statusLabel(post)}
                  </span>
                </div>
                {canEdit && (
                  <div className="flex flex-wrap gap-2">
                    <Link
                      href={`/studio/${post.designId}`}
                      className="inline-flex min-h-14 items-center rounded-xl border bg-background px-5 text-base font-semibold transition hover:border-primary/50 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none motion-reduce:transition-none"
                    >
                      {t("openDesign")}
                    </Link>
                    {post.caption && (
                      <Button
                        type="button"
                        variant="outline"
                        className="min-h-14 px-5 text-base"
                        onClick={async () => {
                          await navigator.clipboard.writeText(post.caption);
                          toast.success(t("copied"));
                        }}
                      >
                        <Copy /> {t("copyCaption")}
                      </Button>
                    )}
                    {post.status === "PLANNED" && (
                      <>
                        <Button
                          type="button"
                          className="min-h-14 px-5 text-base"
                          disabled={update.isPending}
                          onClick={() => update.mutate({ id: post.id, status: "PUBLISHED" })}
                        >
                          <Check /> {t("markPublished")}
                        </Button>
                        <Button
                          type="button"
                          variant="ghost"
                          className="min-h-14 px-5 text-base"
                          disabled={update.isPending}
                          onClick={() => update.mutate({ id: post.id, status: "CANCELLED" })}
                        >
                          {t("cancelPost")}
                        </Button>
                      </>
                    )}
                    {post.status !== "PLANNED" && (
                      <Button
                        type="button"
                        variant="outline"
                        className="min-h-14 px-5 text-base"
                        disabled={update.isPending}
                        onClick={() => update.mutate({ id: post.id, status: "PLANNED" })}
                      >
                        {t("replan")}
                      </Button>
                    )}
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      className="size-14"
                      aria-label={t("remove")}
                      title={t("remove")}
                      disabled={remove.isPending}
                      onClick={() => remove.mutate(post.id)}
                    >
                      <Trash2 />
                    </Button>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
