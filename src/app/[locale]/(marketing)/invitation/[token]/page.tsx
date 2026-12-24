import type React from "react";
import { Suspense } from "react";
import type { Metadata } from "next";
import Image from "next/image";
import { Check } from "lucide-react";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { AcceptInvitation } from "@/components/auth/accept-invitation";

export const metadata: Metadata = {
  title: "Invitation | Marka Guinée",
  robots: { index: false, follow: false },
};

// Invitation vivante : la photo d'équipe accueille, la carte monte en cascade,
// un seul bouton principal. État de repos visible sans JavaScript.
export default function InvitationPage({ params }: { params: Promise<{ locale: string }> }) {
  return (
    <Suspense
      fallback={
        <section className="bg-gradient-to-br from-emerald-950 via-emerald-900 to-emerald-800 px-4 py-6 sm:px-6 sm:py-10" aria-hidden="true">
          <div className="mx-auto grid w-full max-w-7xl gap-5 lg:grid-cols-[1.15fr_1fr] lg:gap-8">
            <div className="min-h-72 animate-pulse rounded-[2rem] bg-white/10 sm:min-h-96 lg:min-h-[38rem]" />
            <div className="min-h-72 animate-pulse rounded-3xl bg-white/90 lg:min-h-[38rem]" />
          </div>
        </section>
      }
    >
      <InvitationScene params={params} />
    </Suspense>
  );
}

async function InvitationScene({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations("auth.invitation");
  return (
    <section className="relative overflow-hidden bg-gradient-to-br from-emerald-950 via-emerald-900 to-emerald-800">
      <div className="marka-aurora pointer-events-none absolute -top-32 -left-24 size-96 rounded-full bg-amber-400/25 blur-3xl" aria-hidden="true" />
      <div className="marka-aurora pointer-events-none absolute -right-24 -bottom-36 size-[28rem] rounded-full bg-emerald-400/25 blur-3xl [animation-delay:-7s]" aria-hidden="true" />
      <div className="relative mx-auto grid w-full max-w-7xl items-stretch gap-5 px-4 py-6 sm:px-6 sm:py-10 lg:grid-cols-[1.15fr_1fr] lg:gap-8">
        <figure className="marka-invit-scene marka-living-shadow relative min-h-72 overflow-hidden rounded-[2rem] shadow-2xl shadow-black/40 sm:min-h-96 lg:min-h-[38rem]">
          <Image
            src="/marketing/invitation-equipe.svg"
            alt={t("alt")}
            width={1200}
            height={865}
            priority
            className="marka-invit-photo absolute inset-0 h-full w-full object-cover object-[50%_30%]"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-emerald-950/92 via-emerald-950/20 to-transparent" aria-hidden="true" />
          <figcaption className="absolute right-4 bottom-4 rounded-full bg-black/55 px-3 py-1 text-xs font-semibold text-white sm:right-6 sm:bottom-auto sm:top-6">
            {t("caption")}
          </figcaption>
          <div className="absolute right-0 bottom-0 left-0 p-6 text-white sm:p-9">
            <p className="marka-badge-pop inline-flex rounded-full bg-amber-400 px-4 py-1.5 text-sm font-black tracking-wide text-emerald-950 uppercase">
              {t("kicker")}
            </p>
            <h2 className="mt-4 max-w-xl text-4xl leading-[1.02] font-black tracking-tight text-balance sm:text-5xl">
              {t("sceneTitle").split(" ").map((word, i) => (
                <span key={i} className="marka-word" style={{ animationDelay: `${i * 80}ms` }}>
                  {word}{" "}
                </span>
              ))}
            </h2>
            <p className="mt-3 max-w-lg text-base font-medium text-white/90 sm:text-lg">{t("sceneBody")}</p>
            <ul className="mt-5 hidden flex-wrap gap-2.5 sm:flex">
              {(t.raw("points") as string[]).map((point, i) => (
                <li
                  key={point}
                  className="marka-auth-point flex items-center gap-2 rounded-full bg-white/15 px-4 py-2 text-sm font-bold backdrop-blur"
                  style={{ "--d": `${500 + i * 120}ms` } as React.CSSProperties}
                >
                  <Check className="size-4 text-amber-300" aria-hidden="true" />
                  {point}
                </li>
              ))}
            </ul>
          </div>
        </figure>
        <div className="flex items-center justify-center">
          <Suspense>
            <AcceptInvitation />
          </Suspense>
        </div>
      </div>
    </section>
  );
}
