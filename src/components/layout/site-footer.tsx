import { Suspense } from "react";
import { ArrowRight } from "lucide-react";
import { useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import { PlatformLogo } from "@/components/brand/platform-logo";
import { LocaleSwitcher } from "@/components/common/locale-switcher";

const linkClass =
  "inline-flex min-h-11 items-center text-[15px] text-emerald-50/80 transition hover:text-white focus-visible:text-white";

export function SiteFooter() {
  const t = useTranslations("common");
  return (
    <footer className="relative isolate mt-auto overflow-hidden bg-[linear-gradient(160deg,#052e22,#064e3b_55%,#0f6b5c)] text-white">
      <div
        className="absolute -right-32 -top-32 -z-10 size-96 rounded-full bg-amber-400/20 blur-3xl"
        aria-hidden="true"
      />
      <div className="mx-auto grid max-w-[92rem] gap-12 px-4 py-16 sm:px-6 md:grid-cols-2 lg:grid-cols-[1.6fr_1fr_1fr_1fr_1fr]">
        <div>
          <PlatformLogo className="text-2xl [&_svg]:size-10" />
          <p className="mt-5 max-w-sm text-lg leading-relaxed text-emerald-50/85">
            {t("footer.tagline")}
          </p>
          <p className="mt-3 max-w-sm text-sm font-semibold text-amber-200">
            {t("footer.note")}
          </p>
          <Link
            href="/inscription"
            className="marka-living-shadow mt-7 inline-flex h-14 items-center gap-2 rounded-full bg-white px-8 text-base font-black text-emerald-950 transition hover:bg-amber-100"
          >
            {t("footer.start")}
            <ArrowRight className="size-5" aria-hidden="true" />
          </Link>
        </div>

        <nav className="grid content-start" aria-label={t("footer.product")}>
          <span className="mb-3 text-base font-black">{t("footer.product")}</span>
          <Link href="/#fonctionnalites" className={linkClass}>
            {t("nav.features")}
          </Link>
          <Link href="/#studio" className={linkClass}>
            {t("nav.studio")}
          </Link>
          <Link href="/tarifs" className={linkClass}>
            {t("nav.pricing")}
          </Link>
        </nav>

        <nav className="grid content-start" aria-label={t("nav.tools")}>
          <span className="mb-3 text-base font-black">{t("nav.tools")}</span>
          <Link href="/outils/generateur-de-noms" className={linkClass}>
            {t("nav.nameTool")}
          </Link>
          <Link href="/outils/signature-email" className={linkClass}>
            {t("nav.emailTool")}
          </Link>
        </nav>

        <nav className="grid content-start" aria-label={t("footer.account")}>
          <span className="mb-3 text-base font-black">{t("footer.account")}</span>
          <Link href="/inscription" className={linkClass}>
            {t("nav.signup")}
          </Link>
          <Link href="/connexion" className={linkClass}>
            {t("nav.login")}
          </Link>
          <Link href="/app" className={linkClass}>
            {t("nav.dashboard")}
          </Link>
        </nav>

        <nav className="grid content-start" aria-label={t("footer.legal")}>
          <span className="mb-3 text-base font-black">{t("footer.legal")}</span>
          <Link href="/legal/cgu" className={linkClass}>
            {t("footer.terms")}
          </Link>
          <Link href="/legal/confidentialite" className={linkClass}>
            {t("footer.privacy")}
          </Link>
          <a href="mailto:contact@exemple.gn" className={linkClass}>
            {t("footer.contact")}
          </a>
          <span className="mt-4 flex items-center gap-2 text-sm font-bold text-emerald-50/80">
            {t("footer.language")}
            <Suspense fallback={null}><LocaleSwitcher /></Suspense>
          </span>
        </nav>
      </div>
      <div className="border-t border-white/15">
        <p className="mx-auto max-w-[92rem] px-4 py-6 text-center text-sm text-emerald-50/70 sm:px-6">
          {t("footer.rights", { year: 2026 })}
        </p>
      </div>
    </footer>
  );
}
