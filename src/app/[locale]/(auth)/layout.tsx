import type React from "react";
import Image from "next/image";
import { Check } from "lucide-react";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import { PlatformLogo } from "@/components/brand/platform-logo";
import { LocaleSwitcher } from "@/components/common/locale-switcher";
import { MockBanner } from "@/components/layout/mock-banner";

// Pages d'accès : formulaire grand et chaleureux, créatrice en photo dominante.
// La photo vit aussi sur mobile en bandeau, jamais d'écran vide.
export default async function AuthLayout({ children, params }: LayoutProps<"/[locale]">) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations("marketing.authShowcase");
  return (
    <>
      <MockBanner />
      <div className="grid flex-1 bg-gradient-to-br from-amber-50 via-white to-emerald-50 lg:grid-cols-[1fr_1.05fr]">
        <div className="relative flex min-w-0 flex-col overflow-hidden">
          <div className="marka-aurora pointer-events-none absolute -top-24 -left-24 size-80 rounded-full bg-emerald-300/35 blur-3xl" aria-hidden="true" />
          <div className="marka-aurora pointer-events-none absolute -right-20 -bottom-28 size-96 rounded-full bg-amber-300/40 blur-3xl [animation-delay:-7s]" aria-hidden="true" />
          <header className="relative z-10 flex w-full items-center justify-between px-4 py-4 sm:px-6">
            <Link href="/" aria-label="Accueil">
              <PlatformLogo />
            </Link>
            <LocaleSwitcher />
          </header>
          <figure className="marka-auth-card relative z-10 mx-4 overflow-hidden rounded-3xl shadow-xl shadow-emerald-900/20 lg:hidden">
            <Image
              src="/marketing/acces-createuse.svg"
              alt={t("alt")}
              width={900}
              height={1348}
              priority
              className="marka-auth-photo h-52 w-full object-cover object-[50%_22%] sm:h-64"
            />
            <figcaption className="absolute right-3 bottom-3 rounded-full bg-black/55 px-3 py-1 text-xs font-semibold text-white">
              {t("caption")}
            </figcaption>
          </figure>
          <main id="contenu" className="relative z-10 flex flex-1 items-start justify-center px-4 py-6 sm:items-center sm:py-8">
            {children}
          </main>
        </div>
        <aside className="relative isolate hidden overflow-hidden lg:block">
          <Image
            src="/marketing/acces-createuse.svg"
            alt={t("alt")}
            width={900}
            height={1348}
            priority
            className="marka-auth-photo absolute inset-0 h-full w-full object-cover object-[50%_18%]"
          />
          <div
            className="marka-auth-veil absolute inset-0 bg-gradient-to-t from-emerald-950/90 via-emerald-950/25 to-transparent"
            aria-hidden="true"
          />
          <div className="marka-rise absolute right-0 bottom-0 left-0 p-10 text-white xl:p-12">
            <p className="marka-badge-pop inline-flex rounded-full bg-amber-400 px-4 py-1.5 text-sm font-black tracking-wide text-emerald-950 uppercase">
              {t("kicker")}
            </p>
            <h2 className="mt-4 max-w-xl text-5xl leading-[1.02] font-black tracking-tight text-balance xl:text-6xl">
              {t("title").split(" ").map((word, i) => (
                <span key={i} className="marka-word" style={{ animationDelay: `${i * 90}ms` }}>
                  {word}{" "}
                </span>
              ))}
            </h2>
            <p className="mt-4 max-w-lg text-lg font-medium text-white/90">{t("body")}</p>
            <ul className="mt-6 flex flex-wrap gap-2.5">
              {(t.raw("points") as string[]).map((point, i) => (
                <li
                  key={point}
                  className="marka-auth-point flex items-center gap-2 rounded-full bg-white/15 px-4 py-2 text-sm font-bold backdrop-blur"
                  style={{ "--d": `${450 + i * 110}ms` } as React.CSSProperties}
                >
                  <Check className="size-4 text-amber-300" aria-hidden="true" />
                  {point}
                </li>
              ))}
            </ul>
            <p className="mt-5 text-xs font-semibold text-white/70">{t("caption")}</p>
          </div>
        </aside>
      </div>
    </>
  );
}
