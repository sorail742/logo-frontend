import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { setRequestLocale } from "next-intl/server";
import {
  ArrowRight,
  Coins,
  FileCheck2,
  Landmark,
  PenLine,
  Scale,
  ShieldCheck,
  Sparkles,
  Timer,
  UserCheck,
  type LucideIcon,
} from "lucide-react";
import { Link } from "@/i18n/navigation";
import { routing } from "@/i18n/routing";

// Contenus provisoires : CGU, cession de droits et politique de confidentialité
// doivent être relues par un juriste avant le lancement (§14.2).
type LegalSection = { title: string; body: string; icon: LucideIcon };
type LegalDoc = {
  title: string;
  eyebrow: string;
  intro: string;
  summary: string;
  otherLabel: string;
  sections: LegalSection[];
};

const DOCS: Record<"fr" | "en", Record<"cgu" | "confidentialite", LegalDoc>> = {
  fr: {
    cgu: {
      title: "Conditions générales d'utilisation",
      eyebrow: "Marka Guinée · Document de confiance",
      intro:
        "Ce que Marka vous permet de créer, ce qui vous appartient après l'achat, et les limites à connaître avant de déposer votre marque.",
      summary: "Sommaire",
      otherLabel: "Lire la politique de confidentialité",
      sections: [
        {
          title: "Objet",
          body: "La plateforme permet de générer un nom, un logo, des signatures et un kit de marque.",
          icon: Sparkles,
        },
        {
          title: "Propriété des logos",
          body: "À l'achat, les droits d'usage commercial du logo sont cédés à l'utilisateur, dans la limite des licences des polices et icônes utilisées (voir LICENCES.txt dans chaque export). Un logo acheté devient exclusif.",
          icon: FileCheck2,
        },
        {
          title: "Signatures et cachets",
          body: "Paraphes et cachets sont des images et n'ont pas la valeur d'une signature électronique qualifiée. L'utilisateur certifie être habilité à représenter la structure.",
          icon: PenLine,
        },
        {
          title: "Crédits et remboursements",
          body: "Une génération échouée est remboursée automatiquement en crédits.",
          icon: Coins,
        },
        {
          title: "Dépôt de marque",
          body: "La plateforme ne réalise qu'une pré-vérification ; un dépôt auprès de l'OAPI est recommandé.",
          icon: Landmark,
        },
      ],
    },
    confidentialite: {
      title: "Politique de confidentialité",
      eyebrow: "Marka Guinée · Vos données, vos droits",
      intro:
        "Le cadre légal qui s'applique, les droits que vous pouvez exercer depuis votre profil, et la façon dont vos briefs sont traités par l'IA.",
      summary: "Sommaire",
      otherLabel: "Lire les conditions générales d'utilisation",
      sections: [
        {
          title: "Cadre légal",
          body: "Loi guinéenne L/2016/037/AN relative à la cybersécurité et à la protection des données à caractère personnel ; RGPD pour les utilisateurs situés dans l'Union européenne.",
          icon: Scale,
        },
        {
          title: "Vos droits",
          body: "Accès, rectification, suppression et export depuis votre profil.",
          icon: UserCheck,
        },
        {
          title: "Conservation",
          body: "Comptes supprimés purgés après 30 jours ; factures conservées selon l'obligation comptable ; journaux techniques 90 jours.",
          icon: Timer,
        },
        {
          title: "IA",
          body: "Les briefs ne sont jamais utilisés pour entraîner des modèles ; les fournisseurs IA sont choisis avec une option de non-rétention.",
          icon: ShieldCheck,
        },
      ],
    },
  },
  en: {
    cgu: {
      title: "Terms of use",
      eyebrow: "Marka Guinea · A document you can trust",
      intro:
        "What Marka lets you create, what belongs to you after purchase, and the limits to know before registering your brand.",
      summary: "Contents",
      otherLabel: "Read the privacy policy",
      sections: [
        {
          title: "Purpose",
          body: "The platform lets you generate a name, a logo, signatures and a brand kit.",
          icon: Sparkles,
        },
        {
          title: "Logo ownership",
          body: "On purchase, the commercial usage rights to the logo are transferred to the user, within the limits of the licences of the fonts and icons used (see LICENCES.txt in every export). A purchased logo becomes exclusive.",
          icon: FileCheck2,
        },
        {
          title: "Signatures and stamps",
          body: "Initials and stamps are images and do not have the value of a qualified electronic signature. The user certifies they are authorised to represent the organisation.",
          icon: PenLine,
        },
        {
          title: "Credits and refunds",
          body: "A failed generation is automatically refunded in credits.",
          icon: Coins,
        },
        {
          title: "Trademark registration",
          body: "The platform only performs a pre-check; registering with OAPI is recommended.",
          icon: Landmark,
        },
      ],
    },
    confidentialite: {
      title: "Privacy policy",
      eyebrow: "Marka Guinea · Your data, your rights",
      intro:
        "The legal framework that applies, the rights you can exercise from your profile, and how your briefs are handled by AI.",
      summary: "Contents",
      otherLabel: "Read the terms of use",
      sections: [
        {
          title: "Legal framework",
          body: "Guinean law L/2016/037/AN on cybersecurity and the protection of personal data; GDPR for users located in the European Union.",
          icon: Scale,
        },
        {
          title: "Your rights",
          body: "Access, rectification, deletion and export from your profile.",
          icon: UserCheck,
        },
        {
          title: "Retention",
          body: "Deleted accounts are purged after 30 days; invoices are kept under accounting obligations; technical logs 90 days.",
          icon: Timer,
        },
        {
          title: "AI",
          body: "Briefs are never used to train models; AI providers are chosen with a non-retention option.",
          icon: ShieldCheck,
        },
      ],
    },
  },
};

const NOTICE = {
  fr: "Document provisoire, en attente de relecture juridique.",
  en: "Draft document, awaiting legal review.",
} as const;

function slug(title: string) {
  return title
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
}

export function generateStaticParams() {
  return routing.locales.flatMap((locale) =>
    (Object.keys(DOCS.fr) as (keyof typeof DOCS.fr)[]).map((page) => ({ locale, page })),
  );
}

export async function generateMetadata({ params }: PageProps<"/[locale]/legal/[page]">): Promise<Metadata> {
  const { locale, page } = await params;
  const doc = DOCS[locale === "en" ? "en" : "fr"][page as keyof typeof DOCS.fr];
  if (!doc) return {};
  const title = `${doc.title} · Marka Guinée`;
  return {
    title: { absolute: title },
    description: doc.intro,
    openGraph: { title, description: doc.intro, type: "website" },
  };
}

export default async function LegalPage({ params }: PageProps<"/[locale]/legal/[page]">) {
  const { locale, page } = await params;
  setRequestLocale(locale);
  const lang = locale === "en" ? "en" : "fr";
  const doc = DOCS[lang][page as keyof typeof DOCS.fr];
  if (!doc) notFound();
  const other = page === "cgu" ? "confidentialite" : "cgu";

  return (
    <article className="relative overflow-hidden">
      <div
        className="absolute inset-x-0 top-0 -z-10 h-[34rem] bg-[radial-gradient(55%_60%_at_12%_0%,color-mix(in_oklch,var(--primary)_20%,transparent),transparent),radial-gradient(45%_55%_at_92%_8%,color-mix(in_oklch,var(--brand-accent)_26%,transparent),transparent)]"
        aria-hidden="true"
      />
      <header className="mx-auto max-w-6xl px-4 pt-12 pb-8 sm:px-6 md:pt-16">
        <p className="marka-rise inline-flex items-center gap-2 rounded-full border border-primary/25 bg-primary/10 px-4 py-2 text-sm font-bold text-primary">
          <span className="size-2 rounded-full bg-[var(--brand-accent)]" aria-hidden="true" />
          {doc.eyebrow}
        </p>
        <h1 className="font-heading mt-6 max-w-4xl text-5xl leading-[1.04] font-black tracking-tight text-balance sm:text-6xl lg:text-7xl">
          {doc.title}
        </h1>
        <p className="mt-6 max-w-3xl text-xl leading-relaxed text-pretty text-muted-foreground">{doc.intro}</p>
        <div className="mt-8 flex flex-wrap items-center gap-3">
          <p className="inline-flex min-h-14 items-center gap-3 rounded-full border border-[var(--brand-accent)]/50 bg-[var(--brand-accent)]/15 px-6 text-base font-bold text-[oklch(0.4_0.09_75)]">
            <Scale className="size-5 shrink-0" aria-hidden="true" />
            {NOTICE[lang]}
          </p>
          <Link
            href={`/legal/${other}`}
            className="marka-living-shadow inline-flex h-14 items-center gap-2 rounded-full bg-primary px-7 text-base font-bold text-primary-foreground shadow-xl shadow-primary/25"
          >
            {doc.otherLabel}
            <ArrowRight className="size-5" aria-hidden="true" />
          </Link>
        </div>
      </header>

      <div className="mx-auto grid max-w-6xl gap-8 px-4 pb-16 sm:px-6 lg:grid-cols-[17rem_1fr]">
        <nav aria-label={doc.summary} className="lg:sticky lg:top-24 lg:self-start">
          <div className="rounded-3xl border border-primary/15 bg-card p-5 shadow-lg shadow-primary/10">
            <p className="text-sm font-black tracking-wide text-primary uppercase">{doc.summary}</p>
            <ol className="mt-4 grid gap-1">
              {doc.sections.map((section, i) => (
                <li key={section.title}>
                  <a
                    href={`#${slug(section.title)}`}
                    className="flex min-h-12 items-center gap-3 rounded-2xl px-3 py-2 text-base font-semibold transition hover:bg-primary/10 hover:text-primary focus-visible:bg-primary/10 focus-visible:text-primary"
                  >
                    <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-primary/10 text-sm font-black text-primary">
                      {i + 1}
                    </span>
                    {section.title}
                  </a>
                </li>
              ))}
            </ol>
          </div>
        </nav>

        <div className="grid content-start gap-5">
          {doc.sections.map((section, i) => (
            <section
              key={section.title}
              id={slug(section.title)}
              className="marka-reveal marka-living-shadow scroll-mt-28 rounded-[2rem] border border-primary/15 bg-card p-6 shadow-lg shadow-primary/10 sm:p-8"
            >
              <div className="flex items-start gap-4 sm:gap-5">
                <span
                  className={`flex size-14 shrink-0 items-center justify-center rounded-2xl shadow-lg ${
                    i % 2 === 0
                      ? "bg-primary text-white shadow-primary/30"
                      : "bg-[var(--brand-accent)] text-[oklch(0.25_0.06_75)] shadow-[var(--brand-accent)]/40"
                  }`}
                >
                  <section.icon className="size-7" aria-hidden="true" />
                </span>
                <div className="min-w-0">
                  <p className="text-sm font-black tracking-wide text-primary uppercase">
                    {String(i + 1).padStart(2, "0")}
                  </p>
                  <h2 className="font-heading mt-1 text-3xl font-black tracking-tight text-balance sm:text-4xl">
                    {section.title}
                  </h2>
                  <p className="mt-3 text-lg leading-relaxed text-pretty text-muted-foreground">{section.body}</p>
                </div>
              </div>
            </section>
          ))}
        </div>
      </div>
    </article>
  );
}
