import type { Metadata } from "next";
import Image from "next/image";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { ArrowRight, ChevronDown, Sparkles } from "lucide-react";
import { PlansGrid } from "@/components/billing/plans-grid";
import { ButtonLink } from "@/components/common/button-link";
import { CREDIT_COSTS } from "@/lib/credits";
import { PLANS } from "@/lib/plans";

export async function generateMetadata({ params }: PageProps<"/[locale]/tarifs">): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "marketing.pricing" });
  return {
    title: t("metaTitle"),
    description: t("subtitle"),
    openGraph: {
      title: t("metaTitle"),
      description: t("subtitle"),
      images: [{ url: "/marketing/tarifs-commercante.svg", width: 1400, height: 2100 }],
    },
  };
}

export default async function PricingPage({ params }: PageProps<"/[locale]/tarifs">) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations("marketing");
  const tc = await getTranslations("common");

  return (
    <div className="relative isolate overflow-x-clip">
      <div
        className="absolute inset-x-0 top-0 -z-10 h-[42rem] bg-[radial-gradient(55%_60%_at_15%_0%,color-mix(in_oklch,var(--primary)_18%,transparent),transparent),radial-gradient(45%_55%_at_90%_10%,color-mix(in_oklch,var(--brand-accent)_22%,transparent),transparent)]"
        aria-hidden="true"
      />
      <div className="mx-auto max-w-7xl px-4 pt-10 pb-16 sm:px-6">
        <section className="grid items-center gap-8 lg:grid-cols-[1.05fr_0.95fr]">
          <div className="marka-rise">
            <p className="inline-flex items-center gap-2 rounded-full border border-primary/25 bg-primary/10 px-4 py-2 text-sm font-bold text-primary">
              <span className="size-2 rounded-full bg-[var(--brand-accent)]" aria-hidden="true" />
              {t("pricing.kicker")}
            </p>
            <h1 className="mt-5 text-5xl leading-[1.02] font-black tracking-tight text-balance sm:text-6xl lg:text-7xl">
              {t("pricing.title").split(" ").map((word, index) => (
                <span key={index} className="marka-word" style={{ animationDelay: `${index * 70}ms` }}>
                  {word}
                  {index < t("pricing.title").split(" ").length - 1 ? "\u00a0" : ""}
                </span>
              ))}
            </h1>
            <p className="mt-5 max-w-xl text-lg leading-relaxed text-pretty text-muted-foreground sm:text-xl">
              {t("pricing.subtitle")}
            </p>
            <div className="mt-8 flex flex-wrap items-center gap-4">
              <ButtonLink
                href="/inscription"
                className="marka-magnetic group h-14 rounded-full px-8 text-base font-bold shadow-lg shadow-primary/30 transition duration-200 hover:-translate-y-0.5 hover:shadow-xl hover:shadow-primary/40 motion-reduce:transform-none"
              >
                {t("pricing.heroCta")}
                <ArrowRight className="size-5 transition-transform duration-200 group-hover:translate-x-1 motion-reduce:transform-none" aria-hidden="true" />
              </ButtonLink>
              <p className="max-w-xs text-sm font-medium text-muted-foreground">
                {t("pricing.heroNote")}
              </p>
            </div>
            <p className="mt-5 text-sm font-semibold text-primary">{t("pricing.provisional")}</p>
          </div>

          <figure className="marka-rise relative">
            <div
              className="absolute -inset-3 -z-10 rounded-[2.2rem] bg-gradient-to-br from-primary/25 via-transparent to-[var(--brand-accent)]/35 blur-xl"
              aria-hidden="true"
            />
            <div className="overflow-hidden rounded-[2rem] shadow-2xl shadow-primary/25 transition duration-300 hover:shadow-primary/40">
              <Image
                src="/marketing/tarifs-commercante.svg"
                alt={t("pricing.photoAlt")}
                width={1400}
                height={2100}
                priority
                sizes="(max-width: 1024px) 100vw, 560px"
                className="marka-kenburns h-[26rem] w-full object-cover object-[50%_78%] sm:h-[32rem]"
              />
            </div>
            <figcaption className="absolute right-4 bottom-4 rounded-full bg-black/55 px-3 py-1 text-xs font-semibold text-white">
              {t("pricing.photoCaption")}
            </figcaption>
          </figure>
        </section>

        <div className="marka-reveal marka-studio-shine mt-10 flex items-start gap-4 rounded-3xl border border-primary/20 bg-gradient-to-r from-primary/10 via-card to-[var(--brand-accent)]/15 p-5 shadow-md shadow-primary/10 sm:p-6">
          <span className="flex size-12 shrink-0 items-center justify-center rounded-2xl bg-primary text-primary-foreground shadow-md shadow-primary/30">
            <Sparkles className="marka-sparkle-pulse size-6" aria-hidden="true" />
          </span>
          <div>
            <p className="text-lg font-extrabold">{t("pricing.studioIncluded")}</p>
            <p className="mt-1 text-base text-muted-foreground">{t("pricing.studioIncludedBody")}</p>
          </div>
        </div>

        <div className="mt-8">
          <PlansGrid plans={PLANS} />
        </div>

        <section className="mt-12 grid gap-6 lg:grid-cols-2">
          <div className="marka-reveal rounded-3xl border bg-card p-6 shadow-md shadow-primary/5 transition duration-200 hover:shadow-xl hover:shadow-primary/15 sm:p-8">
            <h2 className="text-3xl font-black tracking-tight">{t("pricing.costsTitle")}</h2>
            <table className="mt-5 w-full text-base">
              <tbody className="divide-y">
                {(Object.entries(CREDIT_COSTS) as [keyof typeof CREDIT_COSTS, number][]).map(
                  ([action, cost]) => (
                    <tr key={action} className="marka-cost-row">
                      <td className="py-3 font-medium">{t(`costs.${action}`)}</td>
                      <td className="py-3 text-right font-extrabold tabular-nums">
                        <span className={`marka-cost-pill rounded-full px-3 py-1 ${cost === 0 ? "bg-[var(--brand-accent)]/25 text-[oklch(0.4_0.09_75)]" : "bg-primary/10 text-primary"}`}>
                          {cost === 0 ? tc("free") : tc("credits", { count: cost })}
                        </span>
                      </td>
                    </tr>
                  ),
                )}
              </tbody>
            </table>
          </div>
          <div className="marka-reveal rounded-3xl border bg-card p-6 shadow-md shadow-primary/5 transition duration-200 hover:shadow-xl hover:shadow-primary/15 sm:p-8">
            <h2 className="text-3xl font-black tracking-tight">{t("pricing.faqTitle")}</h2>
            <div className="mt-5 grid gap-3">
              {(["1", "2", "3", "4"] as const).map((n, index) => (
                <details key={n} open={index === 0} className="marka-faq group rounded-2xl bg-accent/60 transition duration-200 hover:bg-accent">
                  <summary className="flex min-h-14 items-center gap-3 px-4 py-3 text-base font-extrabold">
                    <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-primary text-sm font-black text-primary-foreground transition-transform duration-300 group-hover:scale-110 motion-reduce:transform-none">
                      {n}
                    </span>
                    <span className="flex-1">{t(`pricing.faq.q${n}`)}</span>
                    <ChevronDown className="marka-faq-chevron size-5 shrink-0 text-primary" aria-hidden="true" />
                  </summary>
                  <p className="px-4 pb-4 pl-15 text-base text-muted-foreground">{t(`pricing.faq.a${n}`)}</p>
                </details>
              ))}
            </div>
          </div>
        </section>

        <section className="marka-reveal relative mt-12 overflow-hidden rounded-[2rem] bg-gradient-to-br from-primary via-primary to-[oklch(0.38_0.09_168)] px-6 py-12 text-center text-primary-foreground shadow-2xl shadow-primary/30 sm:px-10">
          <div
            className="marka-aurora absolute -top-20 -right-16 size-64 rounded-full bg-[var(--brand-accent)]/35 blur-3xl"
            aria-hidden="true"
          />
          <div
            className="marka-aurora absolute -bottom-24 -left-16 size-64 rounded-full bg-white/15 blur-3xl"
            style={{ animationDelay: "-7s" }}
            aria-hidden="true"
          />
          <h2 className="relative mx-auto max-w-3xl text-4xl font-black tracking-tight text-balance sm:text-5xl">
            {t("pricing.finalTitle")}
          </h2>
          <p className="relative mx-auto mt-4 max-w-2xl text-lg text-primary-foreground/90">
            {t("pricing.finalBody")}
          </p>
          <ButtonLink
            href="/inscription"
            className="marka-magnetic group relative mt-8 h-14 rounded-full bg-[var(--brand-accent)] px-8 text-base font-black text-[oklch(0.25_0.06_75)] shadow-xl shadow-black/25 transition duration-200 hover:-translate-y-0.5 hover:bg-[var(--brand-accent)] hover:shadow-2xl motion-reduce:transform-none"
          >
            {t("pricing.finalCta")}
            <ArrowRight className="size-5 transition-transform duration-200 group-hover:translate-x-1 motion-reduce:transform-none" aria-hidden="true" />
          </ButtonLink>
        </section>
      </div>
    </div>
  );
}
