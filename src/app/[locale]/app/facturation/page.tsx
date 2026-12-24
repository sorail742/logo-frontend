"use client";

import { useEffect, useRef, useState } from "react";
import Image from "next/image";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useFormatter, useLocale, useTranslations } from "next-intl";
import { Coins, Crown, FileText, FileUp, Gift, History, Image as ImageIcon, Lock, ReceiptText, Sparkles, TicketPercent, Type } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { ButtonLink } from "@/components/common/button-link";
import { CheckoutDialog } from "@/components/billing/checkout-dialog";
import { PlansGrid } from "@/components/billing/plans-grid";
import { useApiErrorToast } from "@/hooks/use-api-error";
import { useCredits, useWorkspace } from "@/hooks/use-workspace";
import { api } from "@/lib/api";
import { formatGnf } from "@/lib/format";
import { qk } from "@/lib/query-keys";
import type { Plan } from "@/lib/types";
import { cn } from "@/lib/utils";

/**
 * Solde qui compte jusqu'à sa vraie valeur quand le coffre entre à l'écran.
 * État de repos et sans JavaScript : le solde exact, jamais un faux chiffre.
 * Mouvement réduit : aucun comptage, le solde final reste affiché.
 */
function AnimatedBalance({ value, locale }: { value: number | undefined; locale: string }) {
  const ref = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el || value == null || value <= 0) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    let raf = 0;
    let started = false;
    const observer = new IntersectionObserver(
      (entries) => {
        if (started || !entries.some((entry) => entry.isIntersecting)) return;
        started = true;
        observer.disconnect();
        const start = performance.now();
        const duration = 1000;
        const tick = (now: number) => {
          const progress = Math.min(1, (now - start) / duration);
          const eased = 1 - Math.pow(1 - progress, 3);
          el.textContent = new Intl.NumberFormat(locale).format(Math.round(value * eased));
          if (progress < 1) raf = requestAnimationFrame(tick);
        };
        raf = requestAnimationFrame(tick);
      },
      { threshold: 0.4 },
    );
    observer.observe(el);
    return () => {
      observer.disconnect();
      cancelAnimationFrame(raf);
    };
  }, [value, locale]);

  return (
    <span ref={ref} aria-hidden="true">
      {value == null ? "…" : new Intl.NumberFormat(locale).format(value)}
    </span>
  );
}

const FREE_KINDS = [
  { kind: "NAMES", labelKey: "freeNames", Icon: Type, bar: "from-emerald-500 to-teal-600", chip: "bg-emerald-600" },
  { kind: "LOGOS", labelKey: "freeLogos", Icon: Sparkles, bar: "from-amber-500 to-orange-600", chip: "bg-amber-500" },
  { kind: "STUDIO_IMAGES", labelKey: "freeImages", Icon: ImageIcon, bar: "from-teal-500 to-emerald-700", chip: "bg-teal-600" },
] as const;

export default function BillingPage() {
  const t = useTranslations("billing");
  const tm = useTranslations("marketing");
  const format = useFormatter();
  const locale = useLocale();
  const queryClient = useQueryClient();
  const onError = useApiErrorToast();
  const { workspace, can } = useWorkspace();
  const credits = useCredits();
  const [selected, setSelected] = useState<Plan | null>(null);
  const [promo, setPromo] = useState("");
  const proofInput = useRef<HTMLInputElement>(null);
  const isOwner = can("billing.manage");
  const wid = workspace?.id ?? "none";

  const { data: plans = [] } = useQuery({ queryKey: qk.plans, queryFn: api.billing.plans });
  const { data: ledger = [] } = useQuery({ queryKey: qk.ledger(wid), queryFn: () => api.billing.ledger(wid), enabled: Boolean(workspace) && isOwner });
  const { data: invoices = [] } = useQuery({ queryKey: qk.invoices(wid), queryFn: () => api.billing.invoices(wid), enabled: Boolean(workspace) && isOwner });

  const applyPromo = useMutation({
    mutationFn: () => api.billing.applyPromo(wid, promo),
    onSuccess: ({ credits }) => {
      toast.success(t("promoApplied", { credits }));
      setPromo("");
      queryClient.invalidateQueries({ queryKey: ["workspaces"] });
    },
    onError,
  });
  const sendProof = useMutation({
    mutationFn: (file: File) => api.billing.sendAssociationProof(wid, file),
    onSuccess: () => toast.success(t("associationSent")),
    onError,
  });
  const cancel = useMutation({
    mutationFn: () => api.billing.cancelSubscription(wid),
    onSuccess: () => toast.success(t("canceled")),
    onError,
  });

  const planName = plans.find((p) => p.code === credits.data?.planCode)?.name ?? credits.data?.planCode;
  const subscribed = plans.find((p) => p.code === credits.data?.planCode)?.interval;
  const freeToday = credits.data?.freeToday;
  const freeResetsAt = credits.data?.freeResetsAt ? new Date(credits.data.freeResetsAt) : null;

  return (
    <div className="mx-auto w-full max-w-6xl">
      <header className="marka-living-shadow relative overflow-hidden rounded-[2rem] bg-gradient-to-br from-emerald-950 via-emerald-800 to-amber-600 text-white">
        <div className="marka-aurora pointer-events-none absolute -right-16 -top-24 size-72 rounded-full bg-amber-400/30 blur-3xl" aria-hidden="true" />
        <div className="marka-aurora pointer-events-none absolute -bottom-28 left-1/4 size-64 rounded-full bg-emerald-300/25 blur-3xl" aria-hidden="true" />
        <div className="relative grid lg:grid-cols-[1.15fr_1fr]">
          <div className="px-6 py-8 sm:px-10 sm:py-10">
            <p className="marka-billing-in inline-flex items-center gap-2 rounded-full bg-white/15 px-4 py-1.5 text-sm font-bold backdrop-blur" style={{ "--d": "0ms" } as React.CSSProperties}>
              <Coins className="size-4" aria-hidden="true" />
              {t("kicker")}
            </p>
            <h1 className="marka-billing-in mt-4 text-4xl font-black tracking-tight text-balance sm:text-5xl" style={{ "--d": "70ms" } as React.CSSProperties}>
              {t("heroTitle")}
            </h1>
            <p className="marka-billing-in mt-3 max-w-xl text-lg leading-relaxed text-white/85" style={{ "--d": "140ms" } as React.CSSProperties}>
              {t("description")}
            </p>
            <div className="marka-billing-in mt-7 flex flex-wrap items-end gap-x-8 gap-y-5" style={{ "--d": "210ms" } as React.CSSProperties}>
              <div>
                <p className="text-sm font-bold uppercase tracking-wide text-amber-200">{t("balance")}</p>
                <p
                  className="mt-1 text-6xl font-black tracking-tight tabular-nums sm:text-7xl"
                  aria-label={credits.data ? `${new Intl.NumberFormat(locale).format(credits.data.balance)} ${t("creditsUnit")}` : t("balance")}
                >
                  <AnimatedBalance value={credits.data?.balance} locale={locale} />
                </p>
                <p className="mt-1 text-base font-bold text-white/85">{t("creditsUnit")}</p>
              </div>
              <div className="pb-1">
                <p className="inline-flex items-center gap-2 rounded-full bg-amber-400 px-4 py-2 text-base font-black text-emerald-950">
                  <Crown className="size-5" aria-hidden="true" />
                  {t("currentPlan")} : {planName ?? "…"}
                </p>
                {credits.data?.renewsAt && (
                  <p className="mt-2 text-sm font-semibold text-white/80">
                    {t("renews", { date: format.dateTime(new Date(credits.data.renewsAt), { dateStyle: "long" }) })}
                  </p>
                )}
              </div>
            </div>
            {isOwner && (
              <div className="marka-billing-in mt-7 flex flex-wrap items-center gap-3" style={{ "--d": "280ms" } as React.CSSProperties}>
                <a
                  href="#offres"
                  className="marka-format inline-flex h-14 items-center gap-2 rounded-full bg-amber-400 px-8 text-base font-black text-emerald-950 shadow-xl shadow-emerald-950/30 transition hover:bg-amber-300 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-white/60"
                >
                  <Sparkles className="size-5" aria-hidden="true" />
                  {t("choosePlan")}
                </a>
                {subscribed && (
                  <Button
                    variant="ghost"
                    className="h-14 rounded-full px-6 text-base font-bold text-white/85 hover:bg-white/10 hover:text-white"
                    onClick={() => window.confirm(t("cancelConfirm")) && cancel.mutate()}
                  >
                    {t("cancel")}
                  </Button>
                )}
              </div>
            )}
          </div>
          <figure className="relative min-h-72 overflow-hidden lg:min-h-full">
            <Image
              src="/marketing/facturation-commercante.svg"
              alt={t("photoAlt")}
              width={1400}
              height={933}
              priority
              sizes="(max-width: 1024px) 100vw, 520px"
              className="marka-billing-photo absolute inset-0 h-full w-full object-cover"
            />
            <span className="marka-coin absolute left-5 top-5 flex size-14 items-center justify-center rounded-full bg-amber-400 text-emerald-950 shadow-xl shadow-emerald-950/40" style={{ "--d": "0ms" } as React.CSSProperties} aria-hidden="true">
              <Coins className="size-7" />
            </span>
            <span className="marka-coin absolute bottom-14 right-6 flex size-11 items-center justify-center rounded-full bg-emerald-600 text-white shadow-xl shadow-emerald-950/40" style={{ "--d": "700ms" } as React.CSSProperties} aria-hidden="true">
              <Gift className="size-5" />
            </span>
            <figcaption className="absolute bottom-4 left-5 rounded-full bg-emerald-950/70 px-3 py-1 text-xs font-bold text-white backdrop-blur">
              {t("photoCaption")}
            </figcaption>
          </figure>
        </div>
      </header>

      {freeToday && (
        <section className="marka-billing-in marka-living-shadow mt-6 rounded-[2rem] border border-emerald-900/10 bg-gradient-to-br from-emerald-50 via-white to-amber-50 px-6 py-7 dark:from-emerald-950/40 dark:via-card dark:to-amber-950/30 sm:px-8" style={{ "--d": "120ms" } as React.CSSProperties}>
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <h2 className="flex items-center gap-3 text-2xl font-black tracking-tight sm:text-3xl">
                <span className="flex size-11 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-emerald-600 to-teal-700 text-white shadow-lg shadow-emerald-900/25" aria-hidden="true">
                  <Gift className="size-6" />
                </span>
                {t("freeTitle")}
              </h2>
              <p className="mt-2 max-w-2xl text-base leading-relaxed text-muted-foreground">{t("freeBody")}</p>
            </div>
            {freeResetsAt && !Number.isNaN(freeResetsAt.getTime()) && (
              <p role="status" className="rounded-full bg-emerald-700 px-4 py-2 text-sm font-black text-white">
                {t("freeResets", {
                  date: format.dateTime(freeResetsAt, { dateStyle: "medium", timeZone: "Africa/Conakry" }),
                  time: format.dateTime(freeResetsAt, { timeStyle: "short", timeZone: "Africa/Conakry" }),
                })}
              </p>
            )}
          </div>
          <div className="mt-6 grid gap-5 md:grid-cols-3">
            {FREE_KINDS.map(({ kind, labelKey, Icon, bar, chip }, index) => {
              const entry = freeToday[kind];
              if (!entry) return null;
              const remaining = Math.min(entry.remaining, entry.quota);
              const share = entry.quota > 0 ? remaining / entry.quota : 0;
              return (
                <div key={kind} className="rounded-3xl border bg-card p-5 shadow-md shadow-emerald-900/5">
                  <p className="flex items-center gap-2.5 text-base font-black">
                    <span className={cn("flex size-9 shrink-0 items-center justify-center rounded-xl text-white", chip)} aria-hidden="true">
                      <Icon className="size-5" />
                    </span>
                    {t(labelKey)}
                  </p>
                  <p className="mt-3 text-4xl font-black tracking-tight tabular-nums">
                    {remaining}
                    <span className="text-lg font-bold text-muted-foreground"> / {entry.quota}</span>
                  </p>
                  <div
                    className="mt-3 h-3.5 overflow-hidden rounded-full bg-emerald-900/10 dark:bg-white/10"
                    role="progressbar"
                    aria-valuemin={0}
                    aria-valuemax={entry.quota}
                    aria-valuenow={remaining}
                    aria-label={`${t(labelKey)} : ${t("freeRemaining", { remaining, quota: entry.quota })}`}
                  >
                    <div
                      className={cn("marka-gauge h-full rounded-full bg-gradient-to-r", bar)}
                      style={{ width: `${Math.round(share * 100)}%`, "--d": `${index * 140}ms` } as React.CSSProperties}
                    />
                  </div>
                  <p className="mt-2 text-sm font-semibold text-muted-foreground">{t("freeRemaining", { remaining, quota: entry.quota })}</p>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {!isOwner ? (
        <section className="relative mt-6 overflow-hidden rounded-[2rem] border border-emerald-900/10 bg-gradient-to-br from-emerald-50 via-white to-amber-50 px-6 py-12 text-center dark:from-emerald-950/40 dark:via-card dark:to-amber-950/30 sm:px-10">
          <span className="relative mx-auto flex size-20 items-center justify-center rounded-[1.75rem] bg-gradient-to-br from-emerald-700 to-teal-800 text-white shadow-xl shadow-emerald-900/25" aria-hidden="true">
            <Lock className="size-10" />
          </span>
          <p className="relative mt-6 text-3xl font-black text-balance">{t("ownerOnly")}</p>
          <p className="relative mx-auto mt-3 max-w-lg text-lg leading-relaxed text-muted-foreground">{t("ownerOnlyBody")}</p>
          <ButtonLink href="/app" className="marka-format relative mt-7 h-14 rounded-full px-8 text-base font-black shadow-lg shadow-emerald-900/20">
            {t("backHome")}
          </ButtonLink>
        </section>
      ) : (
        <div className="mt-10 grid gap-10">
          <section id="offres" className="scroll-mt-24">
            <h2 className="text-3xl font-black tracking-tight sm:text-4xl">{t("plans")}</h2>
            <p className="mb-5 mt-2 text-base text-muted-foreground">{tm("pricing.provisional")}</p>
            <PlansGrid plans={plans} currentPlan={credits.data?.planCode} onSelect={setSelected} />
          </section>

          <div className="grid gap-5 md:grid-cols-2">
            <section className="marka-living-shadow rounded-[2rem] border bg-card p-6 shadow-md shadow-emerald-900/5 sm:p-8">
              <h2 className="flex items-center gap-3 text-2xl font-black tracking-tight">
                <span className="flex size-11 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-amber-500 to-orange-600 text-white shadow-lg shadow-amber-600/30" aria-hidden="true">
                  <TicketPercent className="size-6" />
                </span>
                {t("promo")}
              </h2>
              <p className="mt-3 text-base leading-relaxed text-muted-foreground">{t("promoBody")}</p>
              <form
                className="mt-5 flex flex-col gap-3 sm:flex-row"
                onSubmit={(event) => {
                  event.preventDefault();
                  if (promo.trim()) applyPromo.mutate();
                }}
              >
                <Input
                  value={promo}
                  onChange={(e) => setPromo(e.target.value.toUpperCase())}
                  aria-label={t("promo")}
                  placeholder="BIENVENUE"
                  className="h-14 flex-1 rounded-full px-5 text-base font-bold uppercase tracking-widest"
                />
                <Button type="submit" className="marka-magnetic h-14 rounded-full px-8 text-base font-black shadow-lg shadow-emerald-900/20" disabled={applyPromo.isPending}>
                  {t("promoApply")}
                </Button>
              </form>
            </section>
            <section className="marka-living-shadow rounded-[2rem] border bg-card p-6 shadow-md shadow-emerald-900/5 sm:p-8">
              <h2 className="flex items-center gap-3 text-2xl font-black tracking-tight">
                <span className="flex size-11 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-teal-600 to-emerald-800 text-white shadow-lg shadow-emerald-900/25" aria-hidden="true">
                  <FileUp className="size-6" />
                </span>
                {t("association")}
              </h2>
              <p className="mt-3 text-base leading-relaxed text-muted-foreground">{t("associationBody")}</p>
              <input
                ref={proofInput}
                type="file"
                accept="application/pdf,image/png,image/jpeg"
                className="sr-only"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file && file.size <= 5 * 1024 * 1024) sendProof.mutate(file);
                }}
              />
              <Button variant="outline" className="marka-format mt-5 h-14 rounded-full px-8 text-base font-black" onClick={() => proofInput.current?.click()} disabled={sendProof.isPending}>
                <FileUp className="size-5" aria-hidden="true" />
                {t("associationSend")}
              </Button>
            </section>
          </div>

          <section>
            <h2 className="flex items-center gap-3 text-3xl font-black tracking-tight">
              <span className="flex size-11 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-emerald-600 to-teal-700 text-white shadow-lg shadow-emerald-900/25" aria-hidden="true">
                <History className="size-6" />
              </span>
              {t("ledger")}
            </h2>
            <p className="mb-5 mt-2 text-base text-muted-foreground">{t("ledgerBody")}</p>
            {ledger.length === 0 ? (
              <p className="rounded-[2rem] border border-dashed border-emerald-700/30 bg-emerald-50 px-6 py-10 text-center text-lg font-bold text-emerald-900 dark:bg-emerald-950/30 dark:text-emerald-100">
                {t("ledgerEmpty")}
              </p>
            ) : (
              <div className="overflow-x-auto rounded-[2rem] border bg-card shadow-md shadow-emerald-900/5">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead className="px-5 py-4 text-sm font-black">{t("columns.date")}</TableHead>
                      <TableHead className="px-5 py-4 text-sm font-black">{t("columns.reason")}</TableHead>
                      <TableHead className="px-5 py-4 text-sm font-black">{t("columns.note")}</TableHead>
                      <TableHead className="px-5 py-4 text-right text-sm font-black">{t("columns.delta")}</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {ledger.map((entry, index) => (
                      <TableRow
                        key={entry.id}
                        className="marka-ledger-row"
                        style={{ "--d": `${Math.min(index, 10) * 60}ms` } as React.CSSProperties}
                      >
                        <TableCell className="whitespace-nowrap px-5 py-4 font-semibold">
                          {format.dateTime(new Date(entry.createdAt), { dateStyle: "short", timeStyle: "short" })}
                        </TableCell>
                        <TableCell className="px-5 py-4 font-bold">{t(`reasons.${entry.reason}`)}</TableCell>
                        <TableCell className="px-5 py-4 text-muted-foreground">{entry.note}</TableCell>
                        <TableCell className="px-5 py-4 text-right">
                          <span
                            className={cn(
                              "marka-delta rounded-full px-3.5 py-1.5 text-base font-black tabular-nums",
                              entry.delta > 0
                                ? "bg-emerald-600 text-white"
                                : entry.delta < 0
                                  ? "bg-amber-500/20 text-amber-800 dark:text-amber-200"
                                  : "bg-muted text-muted-foreground",
                            )}
                          >
                            {entry.delta > 0 ? `+${entry.delta}` : entry.delta}
                          </span>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            )}
          </section>

          <section>
            <h2 className="flex items-center gap-3 text-3xl font-black tracking-tight">
              <span className="flex size-11 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-amber-500 to-orange-600 text-white shadow-lg shadow-amber-600/30" aria-hidden="true">
                <ReceiptText className="size-6" />
              </span>
              {t("invoices")}
            </h2>
            <p className="mb-5 mt-2 text-base text-muted-foreground">{t("invoicesBody")}</p>
            {invoices.length === 0 ? (
              <p className="rounded-[2rem] border border-dashed border-amber-600/40 bg-amber-50 px-6 py-10 text-center text-lg font-bold text-amber-900 dark:bg-amber-950/30 dark:text-amber-100">
                {t("invoicesEmpty")}
              </p>
            ) : (
              <div className="overflow-x-auto rounded-[2rem] border bg-card shadow-md shadow-emerald-900/5">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead className="px-5 py-4 text-sm font-black">{t("invoice.number")}</TableHead>
                      <TableHead className="px-5 py-4 text-sm font-black">{t("invoice.date")}</TableHead>
                      <TableHead className="px-5 py-4 text-right text-sm font-black">{t("invoice.amount")}</TableHead>
                      <TableHead className="px-5 py-4 text-right text-sm font-black">{t("invoice.tax")}</TableHead>
                      <TableHead className="px-5 py-4 text-sm font-black">{t("invoice.pdf")}</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {invoices.map((invoice, index) => (
                      <TableRow
                        key={invoice.id}
                        className="marka-ledger-row"
                        style={{ "--d": `${Math.min(index, 10) * 60}ms` } as React.CSSProperties}
                      >
                        <TableCell className="px-5 py-4 font-mono font-bold">{invoice.number}</TableCell>
                        <TableCell className="px-5 py-4 font-semibold">{format.dateTime(new Date(invoice.issuedAt), { dateStyle: "medium" })}</TableCell>
                        <TableCell className="px-5 py-4 text-right text-base font-black tabular-nums">{formatGnf(invoice.amountGnf, locale)}</TableCell>
                        <TableCell className="px-5 py-4 text-right font-semibold tabular-nums">{formatGnf(invoice.taxGnf, locale)}</TableCell>
                        <TableCell className="px-5 py-4">
                          {invoice.pdfUrl ? (
                            <a
                              href={invoice.pdfUrl}
                              className="marka-format inline-flex h-11 items-center gap-2 rounded-full bg-emerald-700 px-5 text-sm font-black text-white shadow-md shadow-emerald-900/20 transition hover:bg-emerald-600 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-emerald-600/40"
                            >
                              <FileText className="size-4" aria-hidden="true" />
                              PDF
                            </a>
                          ) : (
                            <span className="font-semibold text-muted-foreground">{t("pdfUnavailable")}</span>
                          )}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            )}
          </section>
        </div>
      )}

      {workspace && <CheckoutDialog key={selected?.code ?? "none"} plan={selected} workspaceId={workspace.id} onClose={() => setSelected(null)} />}
    </div>
  );
}
