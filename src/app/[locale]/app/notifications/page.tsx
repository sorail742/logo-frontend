"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useFormatter, useNow, useTranslations } from "next-intl";
import {
  Bell,
  BellRing,
  Check,
  CheckCheck,
  Coins,
  Download,
  Inbox,
  Loader2,
  MessageCircle,
  RefreshCw,
  Sparkles,
  UserPlus,
  Wallet,
  type LucideIcon,
} from "lucide-react";
import { toast } from "sonner";
import { Link } from "@/i18n/navigation";
import { ButtonLink } from "@/components/common/button-link";
import { Button } from "@/components/ui/button";
import { useApiErrorToast } from "@/hooks/use-api-error";
import { api } from "@/lib/api";
import { qk } from "@/lib/query-keys";
import type { AppNotification } from "@/lib/types";
import { cn } from "@/lib/utils";

/** Chaque type a sa couleur et son icône, reconnaissable d’un coup d’œil. */
const TYPE_STYLE: Record<AppNotification["type"], { icon: LucideIcon; medallion: string; pill: string }> = {
  INVITATION: {
    icon: UserPlus,
    medallion: "from-emerald-500 to-emerald-700",
    pill: "bg-emerald-600/10 text-emerald-800 dark:text-emerald-300",
  },
  COMMENT: {
    icon: MessageCircle,
    medallion: "from-teal-500 to-emerald-700",
    pill: "bg-teal-600/10 text-teal-800 dark:text-teal-300",
  },
  EXPORT_READY: {
    icon: Download,
    medallion: "from-amber-500 to-orange-600",
    pill: "bg-amber-500/15 text-amber-800 dark:text-amber-300",
  },
  LOW_CREDITS: {
    icon: Coins,
    medallion: "from-amber-400 to-amber-600",
    pill: "bg-amber-500/15 text-amber-800 dark:text-amber-300",
  },
  PAYMENT: {
    icon: Wallet,
    medallion: "from-emerald-600 to-teal-700",
    pill: "bg-emerald-600/10 text-emerald-800 dark:text-emerald-300",
  },
  SITE_MESSAGE: {
    icon: Inbox,
    medallion: "from-orange-500 to-amber-600",
    pill: "bg-orange-500/10 text-orange-800 dark:text-orange-300",
  },
};

type Period = "today" | "week" | "older";

function periodOf(createdAt: string, now: Date): Period {
  const date = new Date(createdAt);
  if (Number.isNaN(date.getTime())) return "older";
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  if (date >= startOfToday) return "today";
  if (now.getTime() - date.getTime() < 7 * 24 * 60 * 60 * 1000) return "week";
  return "older";
}

export default function NotificationsPage() {
  const t = useTranslations("app.notifications");
  const format = useFormatter();
  // Heure de référence des durées relatives (« il y a 3 minutes »), rafraîchie chaque minute.
  const now = useNow({ updateInterval: 60_000 });
  const queryClient = useQueryClient();
  const onError = useApiErrorToast();
  const query = useQuery({ queryKey: qk.notifications, queryFn: api.notifications.list });
  const data = query.data ?? [];
  const unread = data.filter((notification) => !notification.readAt).length;

  const invalidate = () => queryClient.invalidateQueries({ queryKey: qk.notifications });
  const markRead = useMutation({ mutationFn: api.notifications.markRead, onSuccess: invalidate, onError });
  const markAllRead = useMutation({
    mutationFn: api.notifications.markAllRead,
    onSuccess: () => {
      toast.success(t("allRead"));
      invalidate();
    },
    onError,
  });

  const groups: { period: Period; items: AppNotification[] }[] = (["today", "week", "older"] as Period[])
    .map((period) => ({ period, items: data.filter((notification) => periodOf(notification.createdAt, now) === period) }))
    .filter((group) => group.items.length > 0);

  return (
    <div className="mx-auto w-full max-w-4xl">
      <header className="marka-living-shadow relative overflow-hidden rounded-[2rem] bg-gradient-to-br from-emerald-950 via-emerald-800 to-amber-600 px-6 py-8 text-white sm:px-10 sm:py-10">
        <div className="marka-aurora pointer-events-none absolute -right-16 -top-24 size-72 rounded-full bg-amber-400/30 blur-3xl" aria-hidden="true" />
        <div className="marka-aurora pointer-events-none absolute -bottom-28 left-1/3 size-64 rounded-full bg-emerald-300/25 blur-3xl" aria-hidden="true" />
        <div className="relative flex flex-col gap-6 sm:flex-row sm:items-end sm:justify-between">
          <div className="min-w-0">
            <p className="inline-flex items-center gap-2 rounded-full bg-white/15 px-4 py-1.5 text-sm font-bold backdrop-blur">
              <BellRing className="size-4" aria-hidden="true" />
              {t("kicker")}
            </p>
            <h1 className="mt-4 text-4xl font-black tracking-tight text-balance sm:text-5xl">{t("title")}</h1>
            <p className="mt-3 max-w-xl text-lg leading-relaxed text-white/85">{t("subtitle")}</p>
            <p role="status" className="mt-5 inline-flex items-center gap-2 rounded-full bg-amber-400 px-4 py-2 text-base font-black text-emerald-950">
              <Bell className="size-5" aria-hidden="true" />
              {t("unread", { count: unread })}
            </p>
          </div>
          {unread > 0 && (
            <Button
              type="button"
              onClick={() => markAllRead.mutate()}
              disabled={markAllRead.isPending}
              className="marka-format h-14 shrink-0 rounded-full bg-white px-7 text-base font-black text-emerald-900 shadow-xl shadow-emerald-950/30 hover:bg-amber-50"
            >
              {markAllRead.isPending ? (
                <Loader2 className="size-5 animate-spin motion-reduce:animate-none" aria-hidden="true" />
              ) : (
                <CheckCheck className="size-5" aria-hidden="true" />
              )}
              {t("markAllRead")}
            </Button>
          )}
        </div>
      </header>

      {query.isPending ? (
        <div className="mt-6 space-y-4" aria-busy="true">
          <p role="status" className="text-base font-bold text-muted-foreground">
            {t("loading")}
          </p>
          {[0, 1, 2].map((index) => (
            <div key={index} className="flex animate-pulse gap-4 rounded-[1.75rem] border bg-card p-6 motion-reduce:animate-none" aria-hidden="true">
              <div className="size-14 shrink-0 rounded-2xl bg-emerald-600/15" />
              <div className="min-w-0 flex-1 space-y-3 py-1">
                <div className="h-5 w-2/5 rounded-full bg-emerald-600/15" />
                <div className="h-4 w-4/5 rounded-full bg-amber-500/20" />
                <div className="h-4 w-1/4 rounded-full bg-emerald-600/10" />
              </div>
            </div>
          ))}
        </div>
      ) : query.isError ? (
        <div className="mt-6 rounded-[2rem] border border-amber-500/40 bg-amber-500/10 px-6 py-10 text-center sm:px-10">
          <span className="mx-auto flex size-16 items-center justify-center rounded-3xl bg-gradient-to-br from-amber-500 to-orange-600 text-white shadow-lg shadow-amber-600/30">
            <Bell className="size-8" aria-hidden="true" />
          </span>
          <p className="mt-5 text-2xl font-black text-balance">{t("errorTitle")}</p>
          <p className="mx-auto mt-2 max-w-md text-base leading-relaxed text-muted-foreground">{t("errorBody")}</p>
          <Button
            type="button"
            onClick={() => query.refetch()}
            disabled={query.isFetching}
            className="marka-format mt-6 h-14 rounded-full px-8 text-base font-black"
          >
            <RefreshCw className={cn("size-5", query.isFetching && "animate-spin motion-reduce:animate-none")} aria-hidden="true" />
            {t("retry")}
          </Button>
        </div>
      ) : data.length === 0 ? (
        <div className="relative mt-6 overflow-hidden rounded-[2rem] border border-emerald-900/10 bg-gradient-to-br from-emerald-50 via-white to-amber-50 px-6 py-12 text-center dark:from-emerald-950/40 dark:via-card dark:to-amber-950/30 sm:px-10">
          <div className="pointer-events-none absolute -left-10 -top-16 size-48 rounded-full bg-emerald-400/20 blur-3xl" aria-hidden="true" />
          <div className="pointer-events-none absolute -bottom-16 -right-10 size-48 rounded-full bg-amber-400/25 blur-3xl" aria-hidden="true" />
          <span className="relative mx-auto flex size-20 items-center justify-center rounded-[1.75rem] bg-gradient-to-br from-emerald-600 to-amber-500 text-white shadow-xl shadow-emerald-900/25">
            <Bell className="size-10" aria-hidden="true" />
          </span>
          <p className="relative mt-6 text-3xl font-black text-balance">{t("empty")}</p>
          <p className="relative mx-auto mt-3 max-w-lg text-lg leading-relaxed text-muted-foreground">{t("emptyBody")}</p>
          <ButtonLink href="/app/ia" className="marka-format relative mt-7 h-14 rounded-full px-8 text-base font-black shadow-lg shadow-emerald-900/20">
            <Sparkles className="size-5" aria-hidden="true" />
            {t("emptyAction")}
          </ButtonLink>
        </div>
      ) : (
        groups.map((group) => (
          <section key={group.period} className="mt-8" aria-label={t(group.period)}>
            <h2 className="flex items-center gap-3 text-xl font-black tracking-tight">
              <span className="rounded-full bg-emerald-700 px-4 py-1.5 text-sm font-black text-white">{t(group.period)}</span>
              <span className="h-px flex-1 bg-gradient-to-r from-emerald-600/40 via-amber-500/40 to-transparent" aria-hidden="true" />
            </h2>
            <ul className="mt-4 space-y-4">
              {group.items.map((notification, index) => {
                const style = TYPE_STYLE[notification.type];
                const Icon = style.icon;
                const isUnread = !notification.readAt;
                const created = new Date(notification.createdAt);
                return (
                  <li
                    key={notification.id}
                    className={cn(
                      "marka-rise marka-living-shadow flex gap-4 rounded-[1.75rem] border bg-card p-5 sm:gap-5 sm:p-6",
                      isUnread && "border-amber-500/50 bg-amber-500/[0.06] ring-1 ring-amber-500/30",
                    )}
                    style={{ animationDelay: `${Math.min(index, 8) * 60}ms` }}
                  >
                    <span
                      className={cn(
                        "flex size-14 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br text-white shadow-lg shadow-emerald-900/20 sm:size-16 sm:rounded-3xl",
                        style.medallion,
                      )}
                      aria-hidden="true"
                    >
                      <Icon className="size-7 sm:size-8" />
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="flex flex-wrap items-center gap-2">
                        <span className={cn("rounded-full px-3 py-1 text-sm font-black", style.pill)}>{t(`types.${notification.type}`)}</span>
                        {isUnread && (
                          <span className="rounded-full bg-amber-400 px-3 py-1 text-sm font-black text-emerald-950">{t("fresh")}</span>
                        )}
                        {!Number.isNaN(created.getTime()) && (
                          <time dateTime={notification.createdAt} className="text-sm font-bold text-muted-foreground">
                            {format.relativeTime(created, now)}
                          </time>
                        )}
                      </p>
                      <p className="mt-2.5 text-lg font-black leading-snug text-balance sm:text-xl">
                        {notification.href ? (
                          <Link
                            href={notification.href}
                            className="rounded-md underline-offset-4 hover:text-emerald-700 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600 dark:hover:text-emerald-300"
                            onClick={() => isUnread && markRead.mutate(notification.id)}
                          >
                            {notification.title}
                          </Link>
                        ) : (
                          notification.title
                        )}
                      </p>
                      {notification.body && (
                        <p className="mt-1.5 text-base leading-relaxed text-muted-foreground">{notification.body}</p>
                      )}
                      {(notification.href || isUnread) && (
                        <p className="mt-4 flex flex-wrap gap-2.5">
                          {notification.href && (
                            <ButtonLink
                              href={notification.href}
                              variant="outline"
                              onClick={() => isUnread && markRead.mutate(notification.id)}
                              className="h-12 rounded-full border-emerald-700/30 px-6 text-base font-black text-emerald-800 hover:bg-emerald-50 dark:text-emerald-300 dark:hover:bg-emerald-950/40"
                            >
                              {t("open")}
                            </ButtonLink>
                          )}
                          {isUnread && (
                            <Button
                              type="button"
                              variant="ghost"
                              onClick={() => markRead.mutate(notification.id)}
                              disabled={markRead.isPending}
                              className="h-12 rounded-full px-5 text-base font-black text-emerald-800 hover:bg-amber-500/15 dark:text-emerald-300"
                            >
                              <Check className="size-5" aria-hidden="true" />
                              {t("markRead")}
                            </Button>
                          )}
                        </p>
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>
          </section>
        ))
      )}
    </div>
  );
}
