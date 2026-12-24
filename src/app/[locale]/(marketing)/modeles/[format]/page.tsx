import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { ArrowLeft, ArrowRight } from "lucide-react";
import { ButtonLink } from "@/components/common/button-link";
import { DemoCard, TEMPLATE_FORMATS, TemplateSections } from "@/components/marketing/template-pages";

export function generateStaticParams() {
  return TEMPLATE_FORMATS.map((f) => ({ format: f.slug }));
}

export async function generateMetadata({ params }: PageProps<"/[locale]/modeles/[format]">): Promise<Metadata> {
  const { locale, format } = await params;
  const found = TEMPLATE_FORMATS.find((f) => f.slug === format);
  if (!found) return {};
  const t = await getTranslations({ locale, namespace: "marketing.templates" });
  return { title: { absolute: t(`formats.${found.key}.seoTitle`) }, description: t(`formats.${found.key}.subtitle`), openGraph: { title: t(`formats.${found.key}.seoTitle`), description: t(`formats.${found.key}.subtitle`) } };
}

export default async function TemplateFormatPage({ params }: PageProps<"/[locale]/modeles/[format]">) {
  const { locale, format } = await params;
  setRequestLocale(locale);
  const found = TEMPLATE_FORMATS.find((f) => f.slug === format);
  if (!found) notFound();
  const t = await getTranslations("marketing.templates");
  const samples = t.raw(`formats.${found.key}.samples`) as string[];
  const faqs = [...(t.raw("faqs") as { q: string; a: string }[]), { q: t(`formats.${found.key}.faqQ`), a: t(`formats.${found.key}.faqA`) }];
  return (
    <div className="overflow-x-clip">
      <section className="relative isolate overflow-hidden bg-[linear-gradient(180deg,#064e3b_0%,#0f6b5c_50%,#0d9488_78%,#fde68a_100%)]">
        <div className="marka-aurora absolute -top-32 right-[8%] -z-10 size-80 rounded-full bg-amber-300/30 blur-3xl" aria-hidden="true" />
        <div className="mx-auto max-w-4xl px-4 pt-14 pb-14 text-center sm:px-6 md:pt-20">
          <ButtonLink href="/modeles" variant="ghost" className="h-11 rounded-full px-4 font-bold text-white hover:bg-white/20 hover:text-white">
            <ArrowLeft className="size-4" aria-hidden="true" />{t("backHub")}
          </ButtonLink>
          <p className="marka-rise mt-4 inline-flex items-center gap-2 rounded-full border border-white/35 bg-white/15 px-4 py-2 text-sm font-bold text-white backdrop-blur">
            <span className="size-2 rounded-full bg-[var(--brand-accent)]" aria-hidden="true" />{t("sizeLabel")} · {t(`formats.${found.key}.size`)}
          </p>
          <h1 className="font-heading marka-rise mx-auto mt-6 max-w-3xl text-4xl leading-[1.15] font-bold tracking-tight text-balance text-white sm:text-5xl lg:text-[3.75rem]" style={{ animationDelay: "80ms" }}>{t(`formats.${found.key}.title`)}</h1>
          <p className="marka-rise mx-auto mt-5 max-w-2xl text-lg leading-relaxed text-white/90" style={{ animationDelay: "160ms" }}>{t(`formats.${found.key}.subtitle`)}</p>
          <ButtonLink href="/inscription" className="marka-living-shadow marka-rise mt-8 h-14 rounded-full bg-white px-9 text-base font-black text-emerald-950 hover:bg-amber-100" style={{ animationDelay: "240ms" }}>
            {t("start")}<ArrowRight className="size-5" aria-hidden="true" />
          </ButtonLink>
        </div>
      </section>
      <section className="mx-auto max-w-7xl px-4 py-16 sm:px-6">
        <h2 className="text-center text-3xl font-bold tracking-tight text-balance sm:text-4xl">{t("galleryTitle")}</h2>
        <p className="mx-auto mt-4 max-w-2xl text-center text-lg text-muted-foreground">{t("galleryText")}</p>
        <ul className="mx-auto mt-10 grid max-w-5xl grid-cols-2 gap-5 lg:grid-cols-4">
          {samples.map((s, i) => (
            <li key={s}><DemoCard formatKey={found.key} label={s} demo={t("demo")} index={i} /></li>
          ))}
        </ul>
      </section>
      <TemplateSections stepsTitle={t("stepsTitle")} steps={t.raw("steps") as { title: string; text: string }[]} faqTitle={t("faqTitle")} faqs={faqs} ctaTitle={t("ctaTitle")} ctaText={t("ctaText")} ctaButton={t("ctaButton")} />
    </div>
  );
}
