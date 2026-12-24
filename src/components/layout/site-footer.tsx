import { Suspense } from "react";
import { ArrowRight, MapPin } from "lucide-react";
import { useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import { PlatformLogo } from "@/components/brand/platform-logo";
import { LocaleSwitcher } from "@/components/common/locale-switcher";

const linkClass =
  "inline-flex min-h-11 items-center text-[15px] text-slate-600 transition hover:translate-x-0.5 hover:text-emerald-800 focus-visible:text-emerald-800 motion-reduce:transform-none";

const FORMATS = [["logo","logo"],["flyer","flyer"],["story","story-whatsapp"],["post","publication"],["menu","menu"],["card","carte-de-visite"],["cv","cv"],["presentation","presentation"]] as const;
const FORMAT_TONES = [
  "bg-emerald-700 text-white",
  "bg-amber-500 text-emerald-950",
  "bg-emerald-700 text-white",
  "bg-amber-500 text-emerald-950",
  "bg-emerald-700 text-white",
  "bg-amber-500 text-emerald-950",
  "bg-emerald-700 text-white",
  "bg-amber-500 text-emerald-950",
] as const;

function ColumnTitle({ children }: { children: React.ReactNode }) {
  return (
    <span className="mb-4 flex items-center gap-2.5 text-base font-black tracking-wide">
      <span className="h-0.5 w-7 rounded-full bg-amber-400" aria-hidden="true" />
      {children}
    </span>
  );
}

export function SiteFooter() {
  const t = useTranslations("common");
  return (
    <footer className="relative isolate mt-auto overflow-hidden border-t bg-[#faf9f6] text-slate-900">

      <div className="mx-auto grid max-w-[92rem] gap-12 px-4 pt-16 pb-10 sm:px-6 md:grid-cols-2 lg:grid-cols-[1.7fr_1fr_1.2fr_1fr_1fr]">
        {/* Marque, slogan, signature, zone, actions */}
        <div>
          <PlatformLogo className="text-3xl [&_svg]:size-12" />
          <p className="font-heading mt-6 max-w-md text-2xl leading-snug font-bold text-balance">
            {t("footer.tagline")}
          </p>
          <p className="mt-3 max-w-md text-base leading-relaxed text-slate-600">
            {t("footer.description")}
          </p>
          <p className="mt-5 text-sm font-black tracking-[0.28em] text-emerald-700">
            {t("footer.signature")}
          </p>
          <p className="mt-4 flex max-w-md items-start gap-2 text-sm leading-relaxed font-semibold text-slate-600">
            <MapPin className="mt-0.5 size-4 shrink-0 text-emerald-700" aria-hidden="true" />
            {t("footer.zone")}
          </p>
          <div className="mt-7 flex flex-wrap gap-3">
            <Link
              href="/inscription"
              className="marka-living-shadow inline-flex h-14 items-center gap-2 rounded-full bg-emerald-700 px-8 text-base font-black text-white transition hover:bg-emerald-800"
            >
              {t("footer.start")}
              <ArrowRight className="size-5" aria-hidden="true" />
            </Link>
            <Link
              href="/tarifs"
              className="inline-flex h-14 items-center rounded-full border bg-white px-8 text-base font-bold text-slate-900 transition hover:bg-emerald-50"
            >
              {t("footer.seePricing")}
            </Link>
          </div>
        </div>

        {/* Navigation */}
        <nav className="grid content-start" aria-label={t("footer.navigation")}>
          <ColumnTitle>{t("footer.navigation")}</ColumnTitle>
          <Link href="/" className={linkClass}>{t("footer.home")}</Link>
          <Link href="/#fonctionnalites" className={linkClass}>{t("nav.features")}</Link>
          <Link href="/#studio" className={linkClass}>{t("nav.studio")}</Link>
          <Link href="/tarifs" className={linkClass}>{t("nav.pricing")}</Link>
          <Link href="/outils/generateur-de-noms" className={linkClass}>{t("nav.nameTool")}</Link>
          <Link href="/outils/signature-email" className={linkClass}>{t("nav.emailTool")}</Link>
        </nav>

        {/* Formats numérotés, logique Projekta */}
        <nav className="grid content-start" aria-label={t("footer.formats")}>
          <ColumnTitle>{t("footer.formats")}</ColumnTitle>
          <ol className="grid">
            {FORMATS.map(([key, slug], i) => (
              <li key={key}>
                <Link href={`/modeles/${slug}`} className={`${linkClass} gap-3`}>
                  <span
                    className={`flex size-7 shrink-0 items-center justify-center rounded-full text-xs font-black ${FORMAT_TONES[i]}`}
                    aria-hidden="true"
                  >
                    {String(i + 1).padStart(2, "0")}
                  </span>
                  {t(`footer.formatsList.${key}`)}
                </Link>
              </li>
            ))}
          </ol>
        </nav>

        {/* Outils gratuits */}
        <nav className="grid content-start" aria-label={t("nav.tools")}>
          <ColumnTitle>{t("nav.tools")}</ColumnTitle>
          <Link href="/outils/generateur-de-noms" className={linkClass}>{t("nav.nameTool")}</Link>
          <Link href="/outils/signature-email" className={linkClass}>{t("nav.emailTool")}</Link>
          <p className="mt-4 max-w-[16rem] text-sm leading-relaxed text-slate-600">
            {t("footer.madeIn")}
          </p>
        </nav>

        {/* Compte et légal */}
        <nav className="grid content-start" aria-label={t("footer.accountLegal")}>
          <ColumnTitle>{t("footer.accountLegal")}</ColumnTitle>
          <Link href="/inscription" className={linkClass}>{t("nav.signup")}</Link>
          <Link href="/connexion" className={linkClass}>{t("nav.login")}</Link>
          <Link href="/app" className={linkClass}>{t("nav.dashboard")}</Link>
          <Link href="/legal/cgu" className={linkClass}>{t("footer.terms")}</Link>
          <Link href="/legal/confidentialite" className={linkClass}>{t("footer.privacy")}</Link>
          <span className="mt-4 flex items-center gap-2 text-sm font-bold text-slate-600">
            {t("footer.language")}
            <Suspense fallback={null}><LocaleSwitcher /></Suspense>
          </span>
        </nav>
      </div>

      {/* Grand nom espacé, signature visuelle */}
      <div className="mx-auto max-w-[92rem] px-4 sm:px-6" aria-hidden="true">
        <p className="text-emerald-700/15 text-center font-heading text-[clamp(3.2rem,11vw,9.5rem)] leading-none font-black tracking-[0.32em] select-none">
          MARKA
        </p>
      </div>

      <div className="border-t">
        <div className="mx-auto flex max-w-[92rem] flex-wrap items-center justify-between gap-x-8 gap-y-2 px-4 py-6 text-sm text-slate-600 sm:px-6">
          <p>{t("footer.rights", { year: 2026 })}</p>
          <p className="font-semibold text-emerald-700">{t("footer.note")}</p>
          <span className="flex gap-6">
            <Link href="/legal/cgu" className="inline-flex min-h-11 items-center transition hover:text-emerald-800">
              {t("footer.legal")}
            </Link>
            <Link href="/legal/confidentialite" className="inline-flex min-h-11 items-center transition hover:text-emerald-800">
              {t("footer.privacy")}
            </Link>
          </span>
        </div>
      </div>
    </footer>
  );
}
