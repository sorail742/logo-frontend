import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { PublicEmailSignature } from "@/components/tools/public-email-signature";
import { ToolHero } from "@/components/tools/tool-hero";
import { ToolPageSections } from "@/components/tools/tool-page-sections";

export async function generateMetadata({ params }: PageProps<"/[locale]/outils/signature-email">): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "marketing.emailTool" });
  return { title: t("seoTitle"), description: t("subtitle") };
}

export default async function EmailToolPage({ params }: PageProps<"/[locale]/outils/signature-email">) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations("marketing.emailTool");
  return (
    <div className="mx-auto max-w-7xl px-3 py-6 sm:px-4 sm:py-8">
      <ToolHero
        variant="signature"
        title={t("title")}
        subtitle={t("subtitle")}
        demoLabel={t("demo")}
        signatureName={t("signatureName")}
        signatureRole={t("signatureRole")}
        startLabel={t("start")}
      />
      <div id="outil" className="scroll-mt-24">
        <PublicEmailSignature />
      </div>
      <ToolPageSections
        stepsTitle={t("stepsTitle")}
        steps={t.raw("steps") as { title: string; text: string }[]}
        faqTitle={t("faqTitle")}
        faqs={t.raw("faqs") as { q: string; a: string }[]}
        ctaTitle={t("ctaTitle")}
        ctaText={t("ctaText")}
        ctaButton={t("ctaButton")}
      />
    </div>
  );
}
