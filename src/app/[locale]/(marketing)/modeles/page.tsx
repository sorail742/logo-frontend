import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { ArrowRight } from "lucide-react";
import { ButtonLink } from "@/components/common/button-link";
import { DemoCard, TEMPLATE_FORMATS, TemplateSections } from "@/components/marketing/template-pages";

export async function generateMetadata({ params }: PageProps<"/[locale]/modeles">): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "marketing.templates" });
  return { title: { absolute: t("hubTitle") }, description: t("hubDescription"), openGraph: { title: t("hubTitle"), description: t("hubDescription") } };
}

export default async function TemplatesPage({ params }: PageProps<"/[locale]/modeles">) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations("marketing.templates");
  return (
    <div className="overflow-x-clip">
      <section className="relative isolate overflow-hidden bg-[linear-gradient(180deg,#064e3b_0%,#0f6b5c_45%,#0d9488_72%,#fde68a_100%)]">
        <div className="marka-aurora absolute -top-32 left-1/2 -z-10 size-[30rem] -translate-x-1/2 rounded-full bg-amber-300/25 blur-3xl" aria-hidden="true" />
        <div className="mx-auto max-w-4xl px-4 pt-16 pb-14 text-center sm:px-6 md:pt-20">
          <p className="marka-rise inline-flex items-center gap-2 rounded-full border border-white/35 bg-white/15 px-4 py-2 text-sm font-bold text-white backdrop-blur">
            <span className="size-2 rounded-full bg-[var(--brand-accent)]" aria-hidden="true" />{t("kicker")}
          </p>
          <h1 className="font-heading marka-rise mx-auto mt-6 max-w-3xl text-4xl leading-[1.15] font-bold tracking-tight text-balance text-white sm:text-5xl lg:text-[3.75rem]" style={{ animationDelay: "80ms" }}>{t("title")}</h1>
          <p className="marka-rise mx-auto mt-5 max-w-2xl text-lg leading-relaxed text-white/90" style={{ animationDelay: "160ms" }}>{t("subtitle")}</p>
          <ButtonLink href="/inscription" className="marka-living-shadow marka-rise mt-8 h-14 rounded-full bg-white px-9 text-base font-black text-emerald-950 hover:bg-amber-100" style={{ animationDelay: "240ms" }}>
            {t("start")}<ArrowRight className="size-5" aria-hidden="true" />
          </ButtonLink>
        </div>
      </section>
      <section className="mx-auto max-w-7xl px-4 py-16 sm:px-6">
        <h2 className="text-center text-3xl font-bold tracking-tight text-balance sm:text-4xl">{t("galleryTitle")}</h2>
        <p className="mx-auto mt-4 max-w-2xl text-center text-lg text-muted-foreground">{t("galleryText")}</p>
        <ul className="mt-10 grid grid-cols-2 gap-5 lg:grid-cols-4">
          {TEMPLATE_FORMATS.map((f, i) => (
            <li key={f.key} className="grid content-start gap-3">
              <DemoCard formatKey={f.key} label={(t.raw(`formats.${f.key}.samples`) as string[])[0]!} demo={t("demo")} index={i} />
              <div className="flex items-center justify-between gap-2 px-1">
                <span className="font-black">{t(`formats.${f.key}.name`)}</span>
                <span className="text-sm font-semibold text-muted-foreground">{t(`formats.${f.key}.size`)}</span>
              </div>
              <ButtonLink href={`/modeles/${f.slug}`} variant="outline" className="h-12 rounded-full font-bold">{t("seeFormat")}<ArrowRight className="size-4" aria-hidden="true" /></ButtonLink>
            </li>
          ))}
        </ul>
      </section>
      <TemplateSections stepsTitle={t("stepsTitle")} steps={t.raw("steps") as { title: string; text: string }[]} faqTitle={t("faqTitle")} faqs={t.raw("faqs") as { q: string; a: string }[]} ctaTitle={t("ctaTitle")} ctaText={t("ctaText")} ctaButton={t("ctaButton")} />
    </div>
  );
}
