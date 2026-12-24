"use client";

import { useQuery } from "@tanstack/react-query";
import { useFormatter, useLocale, useTranslations } from "next-intl";
import { Banknote, BarChart3, Layers, Percent, RefreshCw, Sparkles, TriangleAlert, TrendingUp, UserPlus, Users } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { api } from "@/lib/api";
import { formatGnf } from "@/lib/format";
import { qk } from "@/lib/query-keys";
import type { AdminStats, JobKind } from "@/lib/types";
import { cn } from "@/lib/utils";

// Taux indicatif pour estimer la marge ; la conversion réelle est faite côté API.
const GNF_PER_USD = 8600;

/** Revenus par jour : barres épaisses vertes, meilleur jour en ambre, infobulle lisible. */
function RevenueChart({ daily }: { daily: AdminStats["daily"] }) {
  const t = useTranslations("admin");
  const locale = useLocale();
  const format = useFormatter();
  if (daily.length === 0) {
    return <p className="rounded-3xl bg-primary/5 px-5 py-8 text-center text-lg font-bold text-primary">{t("stats.emptyDaily")}</p>;
  }
  // Échelle minimale de 1 000 GNF : graduations lisibles tant que les revenus sont nuls.
  const max = Math.max(...daily.map((d) => d.revenueGnf), 1000);
  const best = Math.max(...daily.map((d) => d.revenueGnf));
  return (
    <div className="grid grid-cols-[auto_1fr] gap-3">
      <div className="flex h-56 flex-col justify-between text-right text-[13px] font-bold text-muted-foreground tabular-nums" aria-hidden="true">
        <span>{formatGnf(max, locale)}</span>
        <span>{formatGnf(max / 2, locale)}</span>
        <span>0</span>
      </div>
      <div>
        <div className="relative flex h-56 items-end gap-1 border-b-2 border-primary/25 sm:gap-1.5" role="img" aria-label={t("stats.dailyRevenue")}>
          <div className="pointer-events-none absolute inset-x-0 top-1/2 border-t border-dashed border-border" aria-hidden="true" />
          {daily.map((day) => (
            <div key={day.date} className="group relative flex h-full flex-1 items-end justify-center">
              <div
                className={cn(
                  "w-full max-w-9 rounded-t-xl transition-opacity group-hover:opacity-80",
                  day.revenueGnf === best && best > 0 ? "bg-brand-accent" : "bg-primary",
                )}
                style={{ height: `${Math.max(2, (day.revenueGnf / max) * 100)}%` }}
              />
              <div className="pointer-events-none absolute bottom-full z-10 mb-2 hidden rounded-2xl border bg-popover px-3.5 py-2.5 text-base whitespace-nowrap text-popover-foreground shadow-xl group-hover:block">
                <p className="font-black">{format.dateTime(new Date(day.date), { day: "numeric", month: "short" })}</p>
                <p className="font-bold text-primary tabular-nums">{formatGnf(day.revenueGnf, locale)}</p>
              </div>
            </div>
          ))}
        </div>
        <div className="mt-2 flex justify-between text-[13px] font-bold text-muted-foreground" aria-hidden="true">
          <span>{format.dateTime(new Date(daily[0]!.date), { day: "numeric", month: "short" })}</span>
          <span>{format.dateTime(new Date(daily[daily.length - 1]!.date), { day: "numeric", month: "short" })}</span>
        </div>
      </div>
    </div>
  );
}

function DashboardSkeleton() {
  return (
    <div className="grid gap-5" aria-busy="true">
      <Skeleton className="h-16 w-2/3 max-w-xl rounded-3xl motion-reduce:animate-none" />
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-5">
        {[0, 1, 2, 3, 4].map((i) => (
          <Skeleton key={i} className="h-40 rounded-[1.75rem] motion-reduce:animate-none" />
        ))}
      </div>
      <div className="grid gap-5 lg:grid-cols-[2fr_1fr]">
        <Skeleton className="h-96 rounded-[1.75rem] motion-reduce:animate-none" />
        <Skeleton className="h-96 rounded-[1.75rem] motion-reduce:animate-none" />
      </div>
    </div>
  );
}

export default function AdminDashboardPage() {
  const t = useTranslations("admin");
  const locale = useLocale();
  const format = useFormatter();
  const { data, isError, refetch } = useQuery({ queryKey: qk.admin("stats"), queryFn: api.admin.stats });

  if (!data && isError) {
    return (
      <div className="grid justify-items-center gap-5 rounded-[2rem] border-2 border-brand-accent/60 bg-card px-6 py-14 text-center shadow-sm">
        <span className="grid size-20 place-items-center rounded-full bg-brand-accent/15 text-brand-accent">
          <TriangleAlert className="size-10" aria-hidden="true" />
        </span>
        <p className="max-w-lg text-2xl font-black text-balance">{t("stats.error")}</p>
        <Button type="button" onClick={() => void refetch()} className="h-14 rounded-full px-8 text-lg font-black">
          <RefreshCw className="size-5" aria-hidden="true" />
          {t("stats.retry")}
        </Button>
      </div>
    );
  }
  if (!data) return <DashboardSkeleton />;

  const margin = data.revenueGnf - data.aiCostUsd * GNF_PER_USD;
  const tiles = [
    { label: t("stats.revenue"), value: formatGnf(data.revenueGnf, locale), icon: Banknote, wide: true },
    { label: t("stats.signups"), value: format.number(data.signups), icon: UserPlus, wide: false },
    { label: t("stats.active"), value: format.number(data.activeUsers), icon: Users, wide: false },
    {
      label: t("stats.conversion"),
      value: format.number(data.conversionRate, { style: "percent", maximumFractionDigits: 1 }),
      icon: Percent,
      wide: false,
    },
    {
      label: t("stats.aiCost"),
      value: format.number(data.aiCostUsd, { style: "currency", currency: "USD" }),
      icon: Sparkles,
      wide: false,
    },
  ];
  const generationRows = (Object.entries(data.generations) as [JobKind, number][])
    .filter(([kind]) => t.has(`jobs.${kind}`))
    .sort((a, b) => b[1] - a[1]);
  const generationMax = Math.max(1, ...generationRows.map(([, count]) => count));
  const generationTotal = generationRows.reduce((sum, [, count]) => sum + count, 0);

  return (
    <div className="grid gap-5">
      <div className="flex flex-wrap items-end justify-between gap-5">
        <div className="grid gap-2">
          <p className="flex items-center gap-2 text-base font-black tracking-wide text-primary uppercase">
            <span className="size-2.5 rounded-full bg-brand-accent" aria-hidden="true" />
            {t("title")}
          </p>
          <h1 className="text-4xl font-black tracking-tight text-balance sm:text-6xl">{t("nav.dashboard")}</h1>
          <p className="max-w-2xl text-lg font-medium text-muted-foreground">{t("stats.subtitle")}</p>
        </div>
        <div className="marka-living-shadow grid min-w-72 gap-1 rounded-[1.75rem] border-2 border-primary/30 bg-card px-6 py-5">
          <p className="flex items-center gap-2 text-base font-black text-primary">
            <TrendingUp className="size-6" aria-hidden="true" />
            {t("stats.margin")}
          </p>
          <p className={cn("text-4xl font-black tabular-nums sm:text-5xl", margin < 0 && "text-destructive")}>{formatGnf(margin, locale)}</p>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-6">
        {tiles.map((tile) => (
          <div
            key={tile.label}
            className={cn(
              "marka-living-shadow grid content-start gap-3 rounded-[1.75rem] border bg-card p-5 sm:p-6",
              tile.wide ? "col-span-2 border-primary/30" : "col-span-1",
            )}
          >
            <span className="grid size-14 place-items-center rounded-2xl bg-primary/10 text-primary">
              <tile.icon className="size-7" aria-hidden="true" />
            </span>
            <p className="text-base font-black text-muted-foreground">{tile.label}</p>
            <p className={cn("font-black break-words tabular-nums", tile.wide ? "text-4xl sm:text-5xl" : "text-3xl sm:text-4xl")}>{tile.value}</p>
          </div>
        ))}
      </div>

      <div className="grid items-start gap-5 lg:grid-cols-[2fr_1fr]">
        <section className="grid gap-5 rounded-[1.75rem] border bg-card p-5 shadow-sm sm:p-7">
          <h2 className="flex items-center gap-3 text-2xl font-black sm:text-3xl">
            <span className="grid size-12 shrink-0 place-items-center rounded-2xl bg-primary/10 text-primary">
              <BarChart3 className="size-6" aria-hidden="true" />
            </span>
            {t("stats.dailyRevenue")}
          </h2>
          <RevenueChart daily={data.daily} />
          <details>
            <summary className="flex min-h-14 cursor-pointer items-center rounded-full bg-primary/5 px-5 text-base font-black text-primary">
              {t("stats.showTable")}
            </summary>
            <Table className="mt-3">
              <TableHeader>
                <TableRow>
                  <TableHead className="text-base font-black">{t("stats.date")}</TableHead>
                  <TableHead className="text-right text-base font-black">{t("stats.revenueCol")}</TableHead>
                  <TableHead className="text-right text-base font-black">{t("stats.costCol")}</TableHead>
                  <TableHead className="text-right text-base font-black">{t("stats.generationsCol")}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {data.daily.map((day) => (
                  <TableRow key={day.date} className="text-base">
                    <TableCell className="font-bold">{format.dateTime(new Date(day.date), { dateStyle: "medium" })}</TableCell>
                    <TableCell className="text-right font-bold tabular-nums">{formatGnf(day.revenueGnf, locale)}</TableCell>
                    <TableCell className="text-right tabular-nums">{day.aiCostUsd.toFixed(2)}</TableCell>
                    <TableCell className="text-right tabular-nums">{day.generations}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </details>
        </section>

        <section className="grid gap-5 rounded-[1.75rem] border bg-card p-5 shadow-sm sm:p-7">
          <h2 className="flex flex-wrap items-center gap-3 text-2xl font-black sm:text-3xl">
            <span className="grid size-12 shrink-0 place-items-center rounded-2xl bg-brand-accent/15 text-brand-accent">
              <Layers className="size-6" aria-hidden="true" />
            </span>
            {t("stats.generations")}
            <span className="rounded-full bg-primary px-3.5 py-1 text-base font-black text-primary-foreground tabular-nums">
              {format.number(generationTotal)}
            </span>
          </h2>
          <ul className="grid gap-4">
            {generationRows.map(([kind, count]) => (
              <li key={kind} className="grid gap-1.5">
                <div className="flex items-baseline justify-between gap-3">
                  <span className="text-base font-bold">{t(`jobs.${kind}`)}</span>
                  <span className="text-lg font-black text-primary tabular-nums">{format.number(count)}</span>
                </div>
                <div className="h-3.5 overflow-hidden rounded-full bg-muted">
                  <div className="h-full rounded-full bg-primary" style={{ width: `${(count / generationMax) * 100}%` }} />
                </div>
              </li>
            ))}
          </ul>
        </section>
      </div>
    </div>
  );
}
