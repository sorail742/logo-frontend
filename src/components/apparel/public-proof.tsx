"use client";

import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useFormatter, useTranslations } from "next-intl";
import { BadgeCheck, CircleAlert, ClipboardCheck, Loader2, Shirt } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { api } from "@/lib/api";
import { errorMessage } from "@/lib/api/errors";
import { viewsOf } from "@/lib/apparel/garments";
import type { ApparelStatus } from "@/lib/apparel/types";
import { ensureFonts } from "@/lib/studio/text";
import { GarmentPreview } from "./garment-view";
import { STATUS_VARIANT } from "./status";

// BAT consulté par le client sans compte (lien /bat/<jeton>) : vues du vêtement avec les
// impressions, technique, effectif, puis approbation signée (nom, horodatage, adresse IP).
// Le client qui ouvre ce lien décide d'une production : la page se présente comme un
// document d'approbation fier, vert et ambre, lisible sur petit téléphone.

/** Approbation signée : nom et fonction, case de confirmation ; état si déjà traité. */
function Approval({
  token,
  status,
  approvedAt,
  onApproved,
}: Readonly<{
  token: string;
  status: ApparelStatus;
  approvedAt: string | null;
  onApproved(): void;
}>) {
  const t = useTranslations("apparel.public");
  const format = useFormatter();
  const [approver, setApprover] = useState("");
  const [checked, setChecked] = useState(false);
  const approve = useMutation({
    mutationFn: () => api.apparel.approveProof(token, approver.trim().replace(/\s+/g, " ")),
    onSuccess: onApproved,
  });

  if (status === "APPROVED" || status === "IN_PRODUCTION") {
    return (
      <p className="mt-4 flex flex-wrap items-center gap-3 rounded-2xl bg-emerald-50 px-5 py-4 text-lg font-bold text-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300">
        <BadgeCheck className="size-7 shrink-0" aria-hidden="true" />
        {t("approvedOn", {
          date: approvedAt
            ? format.dateTime(new Date(approvedAt), { dateStyle: "long", timeStyle: "short" })
            : "",
        })}
      </p>
    );
  }
  if (status !== "PROOF_SENT")
    return <p className="text-muted-foreground mt-4 text-base font-semibold">{t("notPending")}</p>;
  return (
    <form
      className="mt-4 grid max-w-xl gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        approve.mutate();
      }}
    >
      <p className="text-base leading-relaxed font-medium">{t("approvalHint")}</p>
      <label className="grid gap-2 text-base font-bold">
        {t("approver")}
        <Input
          value={approver}
          onChange={(e) => setApprover(e.target.value)}
          minLength={2}
          maxLength={120}
          required
          placeholder={t("approverPlaceholder")}
          className="h-14 rounded-2xl px-4 text-base"
        />
      </label>
      <label className="flex min-h-14 cursor-pointer items-center gap-3 rounded-2xl bg-amber-50 px-4 py-3 text-base font-semibold dark:bg-amber-950/40">
        <Checkbox
          checked={checked}
          onCheckedChange={(value) => setChecked(Boolean(value))}
          className="size-6 shrink-0"
        />
        {t("confirm")}
      </label>
      {approve.error && (
        <p role="alert" className="text-destructive text-base font-semibold">
          {errorMessage(approve.error)}
        </p>
      )}
      <Button
        type="submit"
        className="h-14 w-full rounded-full text-base font-black shadow-lg shadow-emerald-700/25 sm:w-fit sm:px-10"
        disabled={!checked || approver.trim().length < 2 || approve.isPending}
      >
        {approve.isPending ? (
          <Loader2 className="animate-spin motion-reduce:animate-none" />
        ) : (
          <BadgeCheck />
        )}{" "}
        {t("approve")}
      </Button>
    </form>
  );
}

export function PublicProof() {
  const t = useTranslations("apparel");
  const { token } = useParams<{ token: string }>();
  const proof = useQuery({
    queryKey: ["public-proof", token],
    queryFn: () => api.apparel.publicProof(token),
    retry: false,
  });

  const data = proof.data;
  useEffect(() => {
    if (data)
      void ensureFonts(
        data.elements
          .filter((e) => e.content.fontId)
          .map((e) => ({ fontId: e.content.fontId!, fontWeight: e.content.fontWeight ?? 700 })),
      );
  }, [data]);

  if (proof.isLoading) {
    return (
      <output className="grid gap-6" aria-busy="true">
        <Skeleton className="h-56 w-full rounded-[2rem]" />
        <Skeleton className="aspect-[2/1] w-full rounded-[2rem]" />
      </output>
    );
  }
  if (proof.error || !data) {
    return (
      <div className="marka-living-shadow mx-auto grid max-w-md justify-items-center gap-3 rounded-[2rem] border bg-card p-8 text-center sm:p-10">
        <span className="flex size-16 items-center justify-center rounded-2xl bg-amber-100 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300">
          <CircleAlert className="size-8" aria-hidden="true" />
        </span>
        <p className="text-2xl font-black tracking-tight">{t("public.notFound")}</p>
        <p className="text-muted-foreground text-base leading-relaxed">{t("public.notFoundBody")}</p>
      </div>
    );
  }

  const used = new Set(data.elements.map((e) => data.template.zones.find((z) => z.key === e.zoneKey)?.view));
  const views = viewsOf(data.template).filter(
    (v) => v !== "OTHER" && (used.has(v) || v === "FRONT" || v === "BACK"),
  );
  const sizes = data.roster?.entries.reduce<Record<string, number>>(
    (acc, e) => ({ ...acc, [e.size]: (acc[e.size] ?? 0) + e.quantity }),
    {},
  );

  return (
    <div className="grid gap-6 sm:gap-8">
      <header className="marka-rise relative isolate overflow-hidden rounded-[2rem] bg-[linear-gradient(140deg,#052e22,#064e3b_52%,#0f6b5c)] px-6 py-10 text-white sm:px-10 sm:py-14">
        <div className="absolute -top-24 -right-24 -z-10 size-80 rounded-full bg-amber-400/25 blur-3xl" aria-hidden="true" />
        <div className="absolute -bottom-32 left-1/4 -z-10 size-72 rounded-full bg-emerald-300/20 blur-3xl" aria-hidden="true" />
        <div className="flex flex-wrap items-start gap-4">
          <p className="inline-flex items-center gap-2 rounded-full bg-white/15 px-4 py-2 text-sm font-black tracking-wide uppercase backdrop-blur">
            <Shirt className="size-4 text-amber-300" aria-hidden="true" />
            {t("public.kicker")}
          </p>
          <Badge variant={STATUS_VARIANT[data.status]} className="ml-auto px-4 py-2 text-sm font-black">
            {t(`status.${data.status}`)}
          </Badge>
        </div>
        <h1 className="font-heading mt-5 max-w-3xl text-4xl leading-tight font-black tracking-tight text-balance sm:text-6xl">
          {data.name}
        </h1>
        <p className="mt-5 flex flex-wrap items-center gap-x-3 gap-y-2 text-lg font-semibold text-emerald-50/90">
          <span>{data.template.name}</span>
          <span className="size-1.5 rounded-full bg-amber-300" aria-hidden="true" />
          <span>{t(`techniques.${data.technique}.name`)}</span>
          <span className="size-1.5 rounded-full bg-amber-300" aria-hidden="true" />
          <span className="inline-flex items-center gap-2">
            <span
              className="size-5 rounded-full border-2 border-white/70"
              style={{ background: data.garmentColor }}
              aria-hidden="true"
            />
            {data.garmentColor.toUpperCase()}
          </span>
        </p>
      </header>

      <section className="grid gap-4 sm:grid-cols-2" aria-label={t("public.views")}>
        {views.map((view) => (
          <figure
            key={view}
            className="marka-living-shadow grid gap-3 rounded-[2rem] border bg-card p-5 sm:p-6"
          >
            <GarmentPreview
              category={data.template.category}
              view={view}
              color={data.garmentColor}
              zones={data.template.zones}
              elements={data.elements}
              className="mx-auto aspect-square w-full max-w-md"
              label={t(`views.${view}`)}
            />
            <figcaption className="text-center text-lg font-black tracking-tight">
              {t(`views.${view}`)}
            </figcaption>
          </figure>
        ))}
      </section>
      <p className="rounded-2xl bg-amber-50 px-5 py-4 text-base leading-relaxed font-medium text-amber-900 dark:bg-amber-950/40 dark:text-amber-200">
        {t("public.screenNotice")}
      </p>

      {data.roster && (
        <section className="grid gap-4" aria-labelledby="proof-roster">
          <h2 id="proof-roster" className="text-2xl font-black tracking-tight sm:text-3xl">
            {t("public.roster", { name: data.roster.name })}
          </h2>
          <ul className="flex flex-wrap gap-3">
            {Object.entries(sizes ?? {}).map(([size, count]) => (
              <li
                key={size}
                className="rounded-2xl bg-emerald-700 px-5 py-3 text-lg font-black text-white shadow-lg shadow-emerald-700/25"
              >
                {size} × {count}
              </li>
            ))}
          </ul>
          <div className="overflow-x-auto rounded-[1.5rem] border">
            <table className="w-full text-base">
              <thead className="bg-emerald-700 text-left text-sm text-white">
                <tr>
                  <th className="px-4 py-3 font-black">{t("public.printedName")}</th>
                  <th className="px-4 py-3 font-black">{t("public.number")}</th>
                  <th className="px-4 py-3 font-black">{t("public.size")}</th>
                  <th className="px-4 py-3 text-right font-black">{t("public.quantity")}</th>
                </tr>
              </thead>
              <tbody>
                {data.roster.entries.map((e, i) => (
                  <tr key={`${e.displayName}-${e.number ?? i}`} className="border-t odd:bg-muted/40">
                    <td className="px-4 py-2.5 font-bold">{e.displayName}</td>
                    <td className="px-4 py-2.5 tabular-nums">{e.number ?? "—"}</td>
                    <td className="px-4 py-2.5">{e.size}</td>
                    <td className="px-4 py-2.5 text-right font-bold tabular-nums">{e.quantity}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      <section
        className="marka-living-shadow rounded-[2rem] border-2 border-emerald-700/20 bg-card p-6 sm:p-8"
        aria-labelledby="proof-approval"
      >
        <h2
          id="proof-approval"
          className="flex items-center gap-3 text-2xl font-black tracking-tight sm:text-3xl"
        >
          <span className="flex size-12 shrink-0 items-center justify-center rounded-2xl bg-emerald-700 text-white">
            <ClipboardCheck className="size-6" aria-hidden="true" />
          </span>
          {t("public.approval")}
        </h2>
        <Approval
          token={token}
          status={data.status}
          approvedAt={data.approvedAt}
          onApproved={() => void proof.refetch()}
        />
      </section>
    </div>
  );
}
