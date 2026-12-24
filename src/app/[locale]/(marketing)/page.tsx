import type { Metadata } from "next";
import Image from "next/image";
import {
  ArrowRight,
  BadgeCheck,
  FileText,
  IdCard,
  Languages,
  Megaphone,
  MessageCircle,
  MonitorPlay,
  QrCode,
  ScrollText,
  UtensilsCrossed,
  Check,
  CircleCheck,
  FileArchive,
  GraduationCap,
  HandHeart,
  LayoutTemplate,
  Library,
  PenTool,
  Printer,
  Rocket,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Stamp,
  Store,
  Type,
  Wand2,
  type LucideIcon,
} from "lucide-react";
import type { ReactNode } from "react";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { ButtonLink } from "@/components/common/button-link";
import { SvgView } from "@/components/brand/svg-view";
import { StudioShowcase } from "@/components/marketing/studio-showcase";
import { HomeMotion } from "@/components/marketing/home-motion";
import { HeroPrompt } from "@/components/marketing/hero-prompt";
import { renderLogoSvg } from "@/lib/render/logo";
import { renderStampSvg } from "@/lib/render/stamp";
import type { LogoSpec } from "@/lib/types";
import { cn } from "@/lib/utils";

const SHOWCASE: LogoSpec[] = [
  { type: "ICON_TEXT", text: "Baobab Vert", tagline: "Jeunesse et nature", fontId: "montserrat", fontWeight: 800, letterSpacing: 0, uppercase: false, iconId: "sprout", iconScale: 1, iconFrame: "circle", layout: "horizontal", colors: { primary: "#15803d", secondary: "#ca8a04", text: "#14532d", background: "#ffffff" } },
  { type: "MONOGRAM", text: "Kora Pay", tagline: "", fontId: "poppins", fontWeight: 700, letterSpacing: 0, uppercase: false, iconId: null, iconScale: 1, iconFrame: "rounded", layout: "vertical", colors: { primary: "#4f46e5", secondary: "#06b6d4", text: "#0f172a", background: "#ffffff" } },
  { type: "ICON_TEXT", text: "Djoliba", tagline: "Festival des arts", fontId: "playfair", fontWeight: 700, letterSpacing: 0.02, uppercase: false, iconId: "music", iconScale: 1, iconFrame: "hexagon", layout: "horizontal", colors: { primary: "#ce1126", secondary: "#e9a400", text: "#3b1d0a", background: "#ffffff" } },
  { type: "WORDMARK", text: "SAHEL LAB", tagline: "Innovation agricole", fontId: "bebas-neue", fontWeight: 400, letterSpacing: 0.06, uppercase: true, iconId: null, iconScale: 1, iconFrame: "none", layout: "text", colors: { primary: "#b45309", secondary: "#15803d", text: "#1c1917", background: "#ffffff" } },
];


const VARIETY: LogoSpec[] = [
  { type: "ICON_TEXT", text: "Nimba Mode", tagline: "Boutique et tissus", fontId: "poppins", fontWeight: 800, letterSpacing: 0, uppercase: false, iconId: "shopping-bag", iconScale: 1, iconFrame: "rounded", layout: "horizontal", colors: { primary: "#b45309", secondary: "#0f6b5c", text: "#431407", background: "#ffffff" } },
  { type: "ICON_TEXT", text: "Fouta Café", tagline: "Café et pâtisserie", fontId: "playfair", fontWeight: 700, letterSpacing: 0.02, uppercase: false, iconId: "coffee", iconScale: 1, iconFrame: "circle", layout: "horizontal", colors: { primary: "#92400e", secondary: "#e9a400", text: "#451a03", background: "#ffffff" } },
  { type: "ICON_TEXT", text: "Kaloum Studio", tagline: "Photo et vidéo", fontId: "montserrat", fontWeight: 800, letterSpacing: 0, uppercase: false, iconId: "camera", iconScale: 1, iconFrame: "hexagon", layout: "horizontal", colors: { primary: "#0f766e", secondary: "#f59e0b", text: "#042f2e", background: "#ffffff" } },
];

const SAMPLE_NAMES = [
  { name: "Kalossa", domain: "kalossa.gn" },
  { name: "Wouri Lab", domain: "wourilab.africa" },
  { name: "Nafa", domain: "nafa.org" },
];

const PALETTE = ["#0f6b5c", "#e9a400", "#14281d", "#f6fbf4"];

export async function generateMetadata({ params }: PageProps<"/[locale]">): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "marketing.home" });
  return {
    title: t("metaTitle"),
    description: t("metaDescription"),
    openGraph: {
      title: t("metaTitle"),
      description: t("metaDescription"),
      images: [{ url: "/marketing/accueil-hero.svg", width: 900, height: 1350 }],
    },
  };
}

const FORMATS = [
  { key: "logo", slug: "logo", icon: PenTool, tone: "bg-emerald-600 hover:bg-emerald-500" },
  { key: "flyer", slug: "flyer", icon: Megaphone, tone: "bg-amber-500 hover:bg-amber-400" },
  { key: "story", slug: "story-whatsapp", icon: Smartphone, tone: "bg-teal-600 hover:bg-teal-500" },
  { key: "post", slug: "publication", icon: Sparkles, tone: "bg-orange-500 hover:bg-orange-400" },
  { key: "menu", slug: "menu", icon: UtensilsCrossed, tone: "bg-red-500 hover:bg-red-400" },
  { key: "card", slug: "carte-de-visite", icon: IdCard, tone: "bg-green-700 hover:bg-green-600" },
  { key: "cv", slug: "cv", icon: FileText, tone: "bg-yellow-600 hover:bg-yellow-500" },
  { key: "presentation", slug: "presentation", icon: MonitorPlay, tone: "bg-emerald-800 hover:bg-emerald-700" },
] as const;

const USAGES = [
  { key: "boutique", src: "/marketing/accueil-boutique.svg", width: 800, height: 864 },
  { key: "restaurant", src: "/marketing/accueil-restaurant.svg", width: 900, height: 598 },
  { key: "association", src: "/marketing/accueil-association.svg", width: 800, height: 1000 },
  { key: "formation", src: "/marketing/accueil-formation.svg", width: 900, height: 608 },
] as const;

const DIFFS = [
  { key: "whatsapp", icon: MessageCircle, tone: "from-emerald-600 via-emerald-700 to-teal-900" },
  { key: "qr", icon: QrCode, tone: "from-amber-400 via-orange-500 to-amber-700" },
  { key: "brand", icon: ScrollText, tone: "from-teal-600 via-emerald-800 to-emerald-950" },
  { key: "included", icon: Languages, tone: "from-orange-500 via-amber-600 to-yellow-700" },
] as const;

function Kicker({ children, className }: { children: ReactNode; className?: string }) {
  return <p className={cn("inline-flex items-center gap-2.5 text-sm font-semibold text-primary before:h-0.5 before:w-7 before:rounded-full before:bg-brand-accent before:content-['']", className)}>{children}</p>;
}

export default async function HomePage({ params }: PageProps<"/[locale]">) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations("marketing");

  const logos = SHOWCASE.map((spec) => renderLogoSvg(spec).svg);
  const variety = VARIETY.map((spec) => renderLogoSvg(spec).svg);
  const stamp = renderStampSvg(
    { shape: "round", ringText: "Association Baobab Vert", bottomText: "Conakry · Guinée", centerText: "ABV", centerMode: "acronym", ink: "blue", inkEffect: false },
    { idPrefix: "home-stamp" },
  );

  const studioFeatures: { key: string; icon: LucideIcon; tone: string }[] = [
    { key: "templates", icon: LayoutTemplate, tone: "from-emerald-400/20 text-emerald-300" },
    { key: "resize", icon: Wand2, tone: "from-amber-400/20 text-amber-300" },
    { key: "check", icon: ShieldCheck, tone: "from-emerald-400/20 text-emerald-300" },
    { key: "print", icon: Printer, tone: "from-amber-400/20 text-amber-300" },
    { key: "variations", icon: Sparkles, tone: "from-amber-400/20 text-amber-300" },
    { key: "library", icon: Library, tone: "from-emerald-400/20 text-emerald-300" },
  ];
  const personas: { key: "association" | "app" | "startup" | "agency" | "student"; icon: LucideIcon }[] = [
    { key: "association", icon: HandHeart },
    { key: "app", icon: Smartphone },
    { key: "startup", icon: Rocket },
    { key: "agency", icon: Store },
    { key: "student", icon: GraduationCap },
  ];
  const steps = ["1", "2", "3", "4", "5", "6", "7"] as const;

  return (
    <>
      {/* ─── Grand accueil aéré, logique Canva : centré, pilule, formats ─── */}
      <section data-hero-stage className="relative isolate overflow-hidden bg-[linear-gradient(180deg,#064e3b_0%,#0f6b5c_34%,#0d9488_58%,#fde68a_86%,#ffffff_100%)]">
        <HomeMotion />
        <div className="marka-aurora absolute -top-40 left-1/2 -z-10 size-[36rem] -translate-x-1/2 rounded-full bg-[radial-gradient(circle,color-mix(in_oklch,var(--primary)_22%,transparent),transparent_65%)]" aria-hidden="true" />
        <div className="marka-aurora absolute top-24 right-[4%] -z-10 size-72 rounded-full bg-[radial-gradient(circle,color-mix(in_oklch,var(--brand-accent)_30%,transparent),transparent_65%)]" aria-hidden="true" />
        <div className="marka-float absolute top-40 left-[4%] z-10 hidden w-52 -rotate-6 rounded-3xl bg-white p-4 shadow-2xl lg:block" aria-hidden="true"><SvgView svg={logos[0]!} className="h-14 w-full" /></div>
        <div className="marka-float absolute top-56 right-[4%] z-10 hidden items-center gap-2 rounded-full bg-[var(--brand-accent)] px-5 py-3 text-base font-bold text-emerald-950 shadow-2xl lg:flex" style={{ animationDelay: "1.2s" }} aria-hidden="true"><QrCode className="size-5" />{t("home.demo.ready")}</div>
        <div className="relative mx-auto max-w-6xl px-4 pt-16 pb-8 text-center sm:px-6 md:pt-24">
          <p className="marka-rise mb-6 inline-flex items-center gap-2 rounded-full border border-white/35 bg-white/15 px-4 py-2 text-sm font-bold text-white backdrop-blur">
            <span className="size-2 rounded-full bg-[var(--brand-accent)]" aria-hidden="true" />
            {t("hero.eyebrow")}
          </p>
          {/* Titre calme, taille Canva : moyen-grand, deux lignes, pas écrasant */}
          <h1 className="font-heading mx-auto max-w-3xl text-4xl leading-[1.15] font-bold tracking-tight text-balance text-white sm:text-5xl lg:text-[3.75rem]">
            {t("home.question").split(" ").map((word, i) => (
              <span key={i} className="marka-word" style={{ animationDelay: `${i * 70}ms` }}>
                {word}
                {"\u00a0"}
              </span>
            ))}
            <span className="marka-word block text-amber-300 underline decoration-white/70 decoration-4 underline-offset-8" style={{ animationDelay: "560ms" }}>{t("hero.titleAccent")}</span>
          </h1>
          <p className="marka-rise mx-auto mt-5 max-w-2xl text-lg leading-relaxed text-pretty text-white/90" style={{ animationDelay: "200ms" }}>{t("home.subtitleShort")}</p>
          {/* Un seul bouton commencer, centré, comme chez Canva */}
          <div className="marka-rise mt-8 flex justify-center" style={{ animationDelay: "280ms" }}>
            <ButtonLink href="/inscription" className="marka-living-shadow h-14 rounded-full bg-white px-9 text-base font-bold text-emerald-950 shadow-xl shadow-black/20 hover:bg-amber-100">
              {t("hero.start")}
              <ArrowRight className="size-5" aria-hidden="true" />
            </ButtonLink>
          </div>
          <div className="marka-rise mx-auto mt-7 max-w-2xl" style={{ animationDelay: "360ms" }}>
            <HeroPrompt label={t("home.promptLabel")} button={t("home.promptButton")} examples={t.raw("home.promptExamples") as string[]} />
          </div>
          <ul className="marka-rise mt-10 flex flex-nowrap items-start justify-start gap-1 overflow-x-auto px-1 pt-2 pb-3 [scrollbar-width:none] lg:justify-center [&::-webkit-scrollbar]:hidden" style={{ animationDelay: "440ms" }} aria-label={t("home.formatsTitle")}>
            {FORMATS.map(({ key, slug, icon: Icon, tone }, i) => (
              <li key={key} className="marka-rise shrink-0" style={{ animationDelay: `${440 + i * 60}ms` }}>
                <ButtonLink href={`/modeles/${slug}`} variant="ghost" className="group flex h-auto w-[6.5rem] flex-col items-center gap-2 rounded-3xl px-1 py-2 text-center text-[13px] leading-tight font-bold text-emerald-950 hover:bg-white/40 sm:w-28 sm:text-sm">
                  <span className={cn("marka-format marka-living-shadow flex size-14 items-center justify-center rounded-full text-white shadow-lg transition duration-300 group-hover:-translate-y-1 group-hover:scale-110 motion-reduce:transform-none", tone)}>
                    <Icon className="size-7" aria-hidden="true" />
                  </span>
                  {t(`home.formats.${key}`)}
                </ButtonLink>
              </li>
            ))}
          </ul>
          <ul className="mt-4 flex flex-wrap justify-center gap-x-6 gap-y-2 text-sm font-medium text-emerald-950/80">
            {(t.raw("hero.proofItems") as string[]).map((item) => (
              <li key={item} className="flex items-center gap-2">
                <BadgeCheck className="size-4 text-primary" aria-hidden="true" />
                {item}
              </li>
            ))}
          </ul>
        </div>
        {/* Bande visuelle vivante : photos qui défilent, air au-dessus */}
        <div className="marka-marquee-mask overflow-hidden pb-14" aria-hidden="true">
          <div className="marka-marquee flex w-max gap-5 pr-5">
            {[...USAGES, ...USAGES, { key: "hero", src: "/marketing/accueil-hero.svg", width: 900, height: 1350 } as const, ...USAGES].map((u, i) => (
              <figure key={i} className={cn("marka-living-shadow relative h-64 w-80 shrink-0 overflow-hidden rounded-[2rem] shadow-xl shadow-primary/20 sm:h-72 sm:w-96", i % 2 ? "translate-y-4 rotate-1" : "-rotate-1")}>
                <Image src={u.src} alt="" width={u.width} height={u.height} className="size-full object-cover object-[50%_22%]" />
                <figcaption className="absolute right-4 bottom-4 rounded-full bg-black/55 px-3 py-1 text-xs font-semibold text-white backdrop-blur">{t("home.photoCaption")}</figcaption>
              </figure>
            ))}
          </div>
        </div>
      </section>

      {/* ─── Modèles défilants ─── */}
      <section className="overflow-hidden bg-gradient-to-br from-primary via-emerald-700 to-teal-900 py-14 text-primary-foreground">
        <div className="mx-auto max-w-[92rem] px-4 sm:px-6">
          <h2 className="font-heading max-w-3xl text-3xl leading-tight font-bold tracking-tight text-balance sm:text-4xl">{t("home.marqueeTitle")}</h2>
        </div>
        <div className="marka-marquee-mask mt-10 overflow-hidden"><div className="flex w-max gap-5 pr-5 marka-marquee" aria-hidden="true">
          {[...logos, ...logos, ...logos, ...logos].map((svg, i) => (
            <div key={i} className={cn("flex h-44 w-72 shrink-0 items-center rounded-3xl bg-white p-6 shadow-2xl shadow-black/25", i % 2 ? "rotate-2" : "-rotate-2")}>
              <SvgView svg={svg} className="h-full w-full" />
            </div>
          ))}
        </div></div>
        <div className="marka-marquee-mask mt-5 overflow-hidden" aria-hidden="true">
          <div className="flex w-max gap-3 pr-3 marka-marquee-reverse">
            {[...SAMPLE_NAMES, ...SAMPLE_NAMES, ...SAMPLE_NAMES, ...SAMPLE_NAMES, ...SAMPLE_NAMES, ...SAMPLE_NAMES].map((n, i) => (
              <span key={i} className="flex shrink-0 items-center gap-2 rounded-full border border-white/25 bg-white/10 px-5 py-2.5 text-base font-black backdrop-blur">
                {n.name}
                <span className="text-sm font-semibold text-emerald-200">{n.domain}</span>
              </span>
            ))}
          </div>
        </div>
        <div className="mx-auto mt-12 max-w-4xl px-4 sm:px-6">
          <StudioShowcase />
        </div>
      </section>


      {/* ─── Usages guinéens ─── */}
      <section className="mx-auto max-w-[92rem] px-4 py-16 sm:px-6 md:py-20">
        <h2 className="font-heading text-3xl leading-tight font-bold tracking-tight text-balance sm:text-4xl lg:text-[2.75rem]">{t("home.usagesTitle")}</h2>
        <ul className="mt-10 grid gap-5 sm:grid-cols-2">
          {USAGES.map(({ key, src, width, height }, i) => (
            <li key={key} className={cn("marka-reveal marka-living-shadow group relative overflow-hidden rounded-[2rem] shadow-xl shadow-primary/15", i % 2 ? "sm:translate-y-8" : "")}>
              <Image src={src} alt={t(`home.usages.${key}.alt`)} width={width} height={height} className="h-96 w-full object-cover transition duration-500 group-hover:scale-105 motion-reduce:transform-none" />
              <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/85 via-black/45 to-transparent p-6 pt-24 text-white">
                <h3 className="font-heading text-2xl font-bold">{t(`home.usages.${key}.title`)}</h3>
                <p className="mt-2 max-w-md text-base leading-relaxed text-white/90">{t(`home.usages.${key}.body`)}</p>
                <p className="mt-3 text-xs font-semibold text-white/70">{t("home.photoCaption")}</p>
              </div>
            </li>
          ))}
        </ul>
      </section>

      {/* ─── Différenciateurs : grandes cartes colorées, visuel produit vivant ─── */}
      <section className="bg-[linear-gradient(180deg,#ffffff,#ecfdf5_55%,#fffbeb)]">
        <div className="mx-auto max-w-[92rem] px-4 py-16 sm:px-6 md:py-24">
          <h2 className="font-heading mx-auto max-w-3xl text-center text-3xl leading-tight font-bold tracking-tight text-balance sm:text-4xl lg:text-[2.75rem]">{t("home.diffTitle")}</h2>
          <ul className="mt-12 grid gap-5 lg:grid-cols-2">
            {DIFFS.map(({ key, icon: Icon, tone }, i) => (
              <li key={key} className={cn("marka-reveal marka-living-shadow group relative overflow-hidden rounded-[2.5rem] bg-gradient-to-br p-7 text-white shadow-2xl shadow-primary/25 sm:p-9", tone)} style={{ animationDelay: `${i * 60}ms` }}>
                <div className="absolute -right-16 -top-16 size-56 rounded-full bg-white/15 blur-2xl transition duration-500 group-hover:scale-150 motion-reduce:transform-none" aria-hidden="true" />
                <div className="relative grid gap-7 sm:grid-cols-[1fr_15rem] sm:items-center">
                  <div>
                    <span className="flex size-14 items-center justify-center rounded-2xl bg-white text-emerald-900 shadow-xl">
                      <Icon className="size-7" aria-hidden="true" />
                    </span>
                    <h3 className="font-heading mt-5 text-2xl font-bold sm:text-3xl">{t(`home.diff.${key}.title`)}</h3>
                    <p className="mt-3 text-lg leading-relaxed text-white/90">{t(`home.diff.${key}.body`)}</p>
                    <ButtonLink href={{ whatsapp: "/modeles/story-whatsapp", qr: "/modeles/flyer", brand: "/modeles/logo", included: "/tarifs" }[key]} variant="ghost" className="mt-5 h-14 rounded-full bg-white/15 px-6 text-base font-black text-white backdrop-blur hover:bg-white hover:text-emerald-950">{t({ whatsapp: "home.formats.story", qr: "home.formats.flyer", brand: "home.formats.logo", included: "home.diffCta" }[key])}<ArrowRight className="size-5" aria-hidden="true" /></ButtonLink>
                  </div>
                  <div className="relative mx-auto w-full max-w-60" aria-hidden="true">
                    {key === "whatsapp" && (
                      <div className="marka-float rounded-[2rem] border-4 border-emerald-950/70 bg-white p-4 text-emerald-950 shadow-2xl">
                        <SvgView svg={variety[0]!} className="h-10 w-full" />
                        <div className="mt-3 rounded-2xl bg-amber-100 p-3"><p className="font-heading text-xl font-black leading-tight">Nouveaux tissus</p><p className="text-sm font-semibold text-slate-600">Madina, Conakry</p></div>
                        <p className="mt-3 flex items-center gap-2 rounded-full bg-emerald-600 px-3 py-2 text-sm font-black text-white"><BadgeCheck className="size-4" />{t("home.demo.ready")}</p>
                      </div>
                    )}
                    {key === "qr" && (
                      <div className="relative -rotate-3 rounded-[2rem] bg-white p-5 text-emerald-950 shadow-2xl transition duration-300 group-hover:rotate-0 motion-reduce:transform-none">
                        <SvgView svg={logos[2]!} className="h-12 w-full" />
                        <span className="mx-auto mt-4 flex size-28 items-center justify-center rounded-3xl bg-emerald-950 text-white"><QrCode className="size-20" /></span>
                        <p className="mt-3 text-center text-sm font-black">{(t.raw("home.demo.steps") as string[])[3]}</p>
                      </div>
                    )}
                    {key === "brand" && (
                      <div className="rounded-[2rem] bg-white p-5 text-emerald-950 shadow-2xl">
                        <SvgView svg={logos[3]!} className="h-12 w-full" />
                        <div className="mt-4 flex gap-2">{PALETTE.map((c) => <span key={c} className="h-10 flex-1 rounded-xl border border-black/5" style={{ background: c }} />)}</div>
                        <div className="mt-4 grid gap-2"><span className="h-3 w-4/5 rounded-full bg-emerald-700" /><span className="h-3 w-3/5 rounded-full bg-amber-400" /><span className="h-3 w-2/3 rounded-full bg-teal-600" /></div>
                      </div>
                    )}
                    {key === "included" && (
                      <div className="relative h-56">
                        <div className="absolute inset-x-6 top-8 rotate-6 rounded-[2rem] bg-white/35 p-5" />
                        <div className="absolute inset-x-3 top-4 -rotate-3 rounded-[2rem] bg-white/60 p-5" />
                        <div className="relative rounded-[2rem] bg-white p-5 text-emerald-950 shadow-2xl">
                          <p className="flex items-center justify-between text-sm font-black"><span>FR</span><ArrowRight className="size-4" /><span>EN</span></p>
                          <p className="font-heading mt-3 text-2xl font-black leading-tight">Votre flyer</p>
                          <p className="text-lg font-bold text-slate-500">Your flyer</p>
                          <p className="mt-4 flex gap-1.5">{[1,2,3,4].map((n) => <span key={n} className={cn("h-2 flex-1 rounded-full", n === 4 ? "bg-amber-400" : "bg-emerald-600")} />)}</p>
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              </li>
            ))}
          </ul>
          <p className="mt-6 text-center text-sm font-semibold text-muted-foreground">{t("home.demo.caption")}</p>
          <div className="mt-8 flex justify-center">
            <ButtonLink href="/inscription" size="lg" className="marka-magnetic marka-living-shadow h-14 rounded-full px-9 text-lg font-black">{t("hero.start")}<ArrowRight /></ButtonLink>
          </div>
        </div>
      </section>

      {/* ─── Produit en action ─── */}
      <section className="relative isolate overflow-hidden bg-gradient-to-br from-emerald-950 via-primary to-teal-900 py-16 text-white md:py-24">
        <div className="marka-aurora absolute -top-24 left-[-6%] -z-10 size-[28rem] rounded-full bg-amber-400/25 blur-3xl" aria-hidden="true" />
        <div className="mx-auto grid max-w-[92rem] items-center gap-12 px-4 sm:px-6 lg:grid-cols-[0.95fr_1.05fr]">
          <div className="marka-reveal">
            <h2 className="font-heading text-3xl leading-tight font-bold tracking-tight text-balance sm:text-4xl lg:text-[2.75rem]">{t("home.demo.title")}</h2>
            <p className="mt-5 max-w-xl text-xl leading-relaxed text-emerald-50/90">{t("home.demo.body")}</p>
            <ol className="mt-9 flex flex-wrap gap-3">
              {(t.raw("home.demo.steps") as string[]).map((step, i) => (
                <li key={step} className="marka-demo-step flex items-center gap-2 rounded-full border border-white/25 bg-white/10 px-5 py-3 text-base font-black backdrop-blur" style={{ animationDelay: `${i * 1.6}s` }}>
                  <span className="flex size-7 items-center justify-center rounded-full bg-[var(--brand-accent)] text-sm font-black text-emerald-950">{i + 1}</span>
                  {step}
                </li>
              ))}
            </ol>
            <p className="mt-6 text-sm font-semibold text-emerald-100/70">{t("home.demo.caption")}</p>
            <ButtonLink href="/inscription" size="lg" className="marka-magnetic mt-8 h-14 rounded-full bg-white px-9 text-lg font-black text-emerald-950 hover:bg-amber-100">{t("hero.start")}<ArrowRight /></ButtonLink>
          </div>
          <div className="marka-reveal relative mx-auto w-full max-w-xl" aria-hidden="true">
            <div className="marka-living-shadow rounded-[2rem] border border-white/20 bg-white/10 p-4 shadow-2xl backdrop-blur">
              <div className="flex items-center gap-2 rounded-full bg-white px-5 py-3.5 text-base font-bold text-slate-800">
                <Sparkles className="size-5 shrink-0 text-primary" />
                <span className="marka-type">{t("home.demo.prompt")}</span>
              </div>
              <div className="relative mt-4 overflow-hidden rounded-[1.6rem] bg-[#fff8ec] p-6 text-slate-900">
                <div className="marka-demo-pop" style={{ animationDelay: "1.6s" }}>
                  <SvgView svg={logos[0]!} className="h-16 w-64 max-w-full" />
                </div>
                <div className="marka-demo-pop mt-5 grid grid-cols-[1fr_auto] items-end gap-4" style={{ animationDelay: "3.2s" }}>
                  <div>
                    <p className="font-heading text-4xl font-black leading-none text-emerald-900">Nouveaux tissus</p>
                    <p className="mt-2 text-base font-semibold text-slate-600">Madina, Conakry</p>
                    <span className="mt-4 inline-flex rounded-full bg-emerald-600 px-4 py-2 text-sm font-black text-white">{t("home.demo.ready")}</span>
                  </div>
                  <span className="marka-demo-pop flex size-24 items-center justify-center rounded-2xl bg-emerald-950 text-white" style={{ animationDelay: "4.8s" }}>
                    <QrCode className="size-14" />
                  </span>
                </div>
                <div className="absolute -right-10 -top-10 size-40 rounded-full bg-amber-400/40 blur-2xl" />
              </div>
            </div>
            <div className="marka-float absolute -bottom-5 -left-3 flex items-center gap-2 rounded-full bg-[var(--brand-accent)] px-5 py-3 text-base font-black text-emerald-950 shadow-2xl sm:-left-8">
              <QrCode className="size-5" />
              {t("home.diff.qr.title")}
            </div>
          </div>
        </div>
      </section>

      {/* ─── Constat ─── */}
      <section className="mx-auto max-w-[92rem] px-4 py-16 sm:px-6 md:py-20">
        <div className="grid gap-10 lg:grid-cols-[0.9fr_1.1fr] lg:items-center">
          <div>
            <Kicker>{t("problem.kicker")}</Kicker>
            <h2 className="font-heading mt-3 text-3xl leading-tight font-bold tracking-tight text-balance sm:text-4xl lg:text-[2.75rem]">{t("problem.title")}</h2>
          </div>
          <ul className="grid gap-3 sm:grid-cols-2">
            {(["cost", "skills", "tools", "taken"] as const).map((key, i) => (
              <li key={key} className={cn("marka-reveal marka-living-shadow rounded-[2rem] p-7 text-white shadow-xl shadow-primary/20", ["bg-gradient-to-br from-emerald-700 to-teal-900","bg-gradient-to-br from-amber-500 to-orange-700","bg-gradient-to-br from-teal-600 to-emerald-900","bg-gradient-to-br from-orange-500 to-amber-700"][i])}>
                <span aria-hidden="true" className="flex size-10 items-center justify-center rounded-full bg-white text-base font-black text-emerald-950">{i + 1}</span>
                <p className="mt-5 text-xl leading-relaxed font-bold">{t(`problem.items.${key}`)}</p>
              </li>
            ))}
          </ul>
        </div>
      </section>

      {/* ─── Modules ─── */}
      <section id="fonctionnalites" className="scroll-mt-16 bg-muted/40">
        <div className="mx-auto max-w-[92rem] px-4 py-16 sm:px-6 md:py-20">
          <div className="mx-auto max-w-3xl text-center">
            <Kicker>{t("bento.kicker")}</Kicker>
            <h2 className="font-heading mt-3 text-3xl leading-tight font-bold tracking-tight text-balance sm:text-4xl lg:text-[2.75rem]">{t("bento.title")}</h2>
            <p className="mt-5 text-xl text-pretty text-muted-foreground">{t("bento.subtitle")}</p>
          </div>
          <div className="mt-12 grid gap-4 md:grid-cols-6">
            <article className="marka-reveal marka-living-shadow flex flex-col rounded-[2rem] border bg-gradient-to-br from-emerald-50 to-white p-7 shadow-lg shadow-primary/10 md:col-span-3">
              <span className="flex size-12 items-center justify-center rounded-2xl bg-emerald-600 text-white shadow-lg"><Type className="size-6" aria-hidden="true" /></span>
              <h3 className="font-heading mt-5 text-2xl font-bold sm:text-3xl">{t("bento.names.title")}</h3>
              <p className="mt-2 text-base leading-relaxed text-muted-foreground">{t("bento.names.body")}</p>
              <ul className="mt-6 grid gap-2" aria-hidden="true">
                {SAMPLE_NAMES.map((n) => (
                  <li key={n.name} className="flex items-center justify-between rounded-xl border bg-background px-4 py-2.5">
                    <span className="font-semibold">{n.name}</span>
                    <span className="flex items-center gap-1.5 text-xs text-emerald-700 dark:text-emerald-400">
                      <CircleCheck className="size-3.5" />
                      {n.domain} · {t("bento.names.free")}
                    </span>
                  </li>
                ))}
              </ul>
              <ButtonLink href="/outils/generateur-de-noms" className="mt-6 h-14 w-fit rounded-full px-7 text-base font-black">{t("home.tools.names.cta")}<ArrowRight className="size-5" aria-hidden="true" /></ButtonLink>
            </article>
            <article className="marka-reveal marka-living-shadow flex flex-col rounded-[2rem] border bg-gradient-to-br from-amber-50 to-white p-7 shadow-lg shadow-primary/10 md:col-span-3">
              <span className="flex size-12 items-center justify-center rounded-2xl bg-amber-500 text-white shadow-lg"><PenTool className="size-6" aria-hidden="true" /></span>
              <h3 className="font-heading mt-5 text-2xl font-bold sm:text-3xl">{t("bento.logos.title")}</h3>
              <p className="mt-2 text-base leading-relaxed text-muted-foreground">{t("bento.logos.body")}</p>
              <div className="mt-6 grid grid-cols-2 gap-2" aria-hidden="true">
                {logos.map((svg, i) => (
                  <div key={i} className="flex aspect-[2/1] items-center rounded-xl border bg-white p-3">
                    <SvgView svg={svg} className="h-full w-full" />
                  </div>
                ))}
              </div>
              <ButtonLink href="/modeles/logo" className="mt-6 h-14 w-fit rounded-full bg-amber-500 px-7 text-base font-black text-emerald-950 hover:bg-amber-400">{t("home.formats.logo")}<ArrowRight className="size-5" aria-hidden="true" /></ButtonLink>
            </article>
            <article className="marka-reveal marka-living-shadow relative overflow-hidden rounded-[2rem] bg-gradient-to-br from-primary to-emerald-800 p-7 text-primary-foreground shadow-lg md:col-span-4">
              <div className="absolute -top-16 -right-16 size-56 rounded-full bg-amber-400/30 blur-2xl" aria-hidden="true" />
              <LayoutTemplate className="size-6" aria-hidden="true" />
              <h3 className="font-heading mt-5 text-2xl font-bold">{t("bento.studio.title")}</h3>
              <p className="mt-2 max-w-lg text-base leading-relaxed opacity-90">{t("bento.studio.body")}</p>
              <ul className="mt-6 grid gap-2 sm:grid-cols-2">
                {(t.raw("bento.studio.points") as string[]).map((point) => (
                  <li key={point} className="flex items-center gap-2 rounded-xl bg-white/10 px-3 py-2 text-sm backdrop-blur">
                    <Check className="size-4 shrink-0" aria-hidden="true" />
                    {point}
                  </li>
                ))}
              </ul>
            </article>
            <article className="marka-reveal marka-living-shadow flex flex-col items-center rounded-[2rem] border bg-gradient-to-br from-teal-50 to-white p-7 text-center shadow-lg shadow-primary/10 md:col-span-2">
              <Stamp className="size-6 self-start text-primary" aria-hidden="true" />
              <div className="my-3 w-32" aria-hidden="true">
                <SvgView svg={stamp} className="w-full" />
              </div>
              <h3 className="font-heading text-2xl font-bold">{t("bento.signatures.title")}</h3>
              <p className="mt-2 text-base leading-relaxed text-muted-foreground">{t("bento.signatures.body")}</p>
            </article>
            <article className="marka-reveal marka-living-shadow flex flex-col gap-5 rounded-[2rem] border bg-gradient-to-br from-orange-50 via-white to-emerald-50 p-7 shadow-lg shadow-primary/10 md:col-span-6 md:flex-row md:items-center">
              <FileArchive className="size-6 shrink-0 text-primary" aria-hidden="true" />
              <div className="flex-1">
                <h3 className="font-heading text-2xl font-bold">{t("bento.kit.title")}</h3>
                <p className="mt-2 text-base leading-relaxed text-muted-foreground">{t("bento.kit.body")}</p>
              </div>
              <div className="flex gap-2" aria-hidden="true">
                {PALETTE.map((color) => (
                  <span key={color} className="grid gap-1 text-center">
                    <span className="size-12 rounded-xl border border-black/5 shadow-sm" style={{ background: color }} />
                    <span className="font-mono text-[10px] text-muted-foreground uppercase">{color.slice(1)}</span>
                  </span>
                ))}
              </div>
            </article>
          </div>
        </div>
      </section>

      {/* ─── Studio ─── */}
      <section id="studio" className="relative isolate scroll-mt-16 overflow-hidden bg-emerald-950 text-white">
        <div className="absolute top-0 left-1/2 -z-10 h-80 w-[60rem] -translate-x-1/2 rounded-full bg-emerald-500/20 blur-3xl" aria-hidden="true" />
        <div className="mx-auto grid max-w-[92rem] gap-12 px-4 py-16 sm:px-6 md:py-20 lg:grid-cols-[1fr_320px] lg:items-center">
          <div>
            <Kicker className="text-emerald-300">{t("studio.kicker")}</Kicker>
            <h2 className="font-heading mt-3 text-3xl leading-tight font-bold tracking-tight text-balance sm:text-4xl lg:text-[2.75rem]">{t("studio.title")}</h2>
            <p className="mt-5 max-w-2xl text-xl leading-relaxed text-pretty text-emerald-50/85">{t("studio.body")}</p>
            <div className="mt-10 grid gap-4 sm:grid-cols-2">
              {studioFeatures.map(({ key, icon: Icon, tone }) => (
                <div key={key} className="marka-reveal marka-living-shadow rounded-[1.75rem] border border-white/15 bg-white/[0.06] p-6 backdrop-blur">
                  <span className={cn("flex size-12 items-center justify-center rounded-2xl bg-gradient-to-br to-transparent", tone)}>
                    <Icon className="size-6" aria-hidden="true" />
                  </span>
                  <h3 className="font-heading mt-4 text-xl font-bold">{t(`studio.features.${key}.title`)}</h3>
                  <p className="mt-2 leading-relaxed text-emerald-50/80">{t(`studio.features.${key}.body`)}</p>
                </div>
              ))}
            </div>
            <ButtonLink href="/inscription" size="lg" className="marka-magnetic mt-10 h-14 rounded-full bg-[var(--brand-accent)] px-8 text-lg font-black text-emerald-950 hover:bg-amber-300">
              {t("studio.cta")}
              <ArrowRight />
            </ButtonLink>
          </div>
          <div className="rounded-3xl border border-white/10 bg-white/[0.04] p-6 shadow-2xl backdrop-blur" aria-hidden="true">
            <div className="flex items-center gap-4">
              <div className="relative size-20">
                <svg viewBox="0 0 80 80" className="size-20 -rotate-90">
                  <circle cx="40" cy="40" r="34" className="fill-none stroke-white/10" strokeWidth="8" />
                  <circle cx="40" cy="40" r="34" className="fill-none stroke-emerald-400" strokeWidth="8" strokeLinecap="round" strokeDasharray={`${0.96 * 213.6} 213.6`} />
                </svg>
                <span className="absolute inset-0 flex items-center justify-center text-xl font-bold">96</span>
              </div>
              <p className="text-sm font-semibold">{t("studio.score")}</p>
            </div>
            <ul className="mt-6 grid gap-3">
              {(t.raw("studio.scoreItems") as string[]).map((item) => (
                <li key={item} className="flex items-center justify-between rounded-xl bg-white/5 px-3 py-2.5 text-sm">
                  {item}
                  <CircleCheck className="size-4 text-emerald-400" />
                </li>
              ))}
            </ul>
          </div>
        </div>
      </section>

      {/* ─── Parcours ─── */}
      <section className="mx-auto max-w-[92rem] px-4 py-16 sm:px-6 md:py-20">
        <div className="grid gap-12 lg:grid-cols-[1fr_300px] lg:items-center">
          <div>
            <Kicker>{t("journey.kicker")}</Kicker>
            <h2 className="font-heading mt-3 text-3xl leading-tight font-bold tracking-tight text-balance sm:text-4xl lg:text-[2.75rem]">{t("journey.title")}</h2>
            <ol className="relative mt-10 grid gap-5"><span aria-hidden="true" className="marka-line-grow absolute top-2 bottom-2 left-[17px] w-0.5 rounded-full bg-gradient-to-b from-primary to-[var(--brand-accent)]" />
              {steps.map((step) => (
                <li key={step} className="marka-reveal relative flex items-center gap-4 rounded-[1.5rem] border bg-card p-4 shadow-md shadow-primary/10">
                  <span className={cn("relative z-10 flex size-11 shrink-0 items-center justify-center rounded-full text-base font-black ring-4 ring-background", step === "7" ? "bg-gradient-to-br from-primary to-amber-500 text-white" : "bg-primary text-primary-foreground")}>
                    {step}
                  </span>
                  <span className={cn("text-lg", step === "7" && "font-black")}>{t(`journey.steps.${step}`)}</span>
                </li>
              ))}
            </ol>
            <p className="mt-6 text-sm text-muted-foreground">{t("journey.shortcuts")}</p>
          </div>
          <div className="grid gap-5 rounded-3xl border bg-card p-6 shadow-sm" aria-hidden="true">
            <div className="flex aspect-[2/1] items-center rounded-2xl bg-[#fff8ec] p-5">
              <SvgView svg={logos[2]!} className="h-full w-full" />
            </div>
            <div className="flex gap-2">
              {["#ce1126", "#e9a400", "#3b1d0a", "#fff8ec"].map((color) => (
                <span key={color} className="h-10 flex-1 rounded-lg border border-black/5" style={{ background: color }} />
              ))}
            </div>
            <div className="flex items-end justify-between">
              <span className="text-5xl leading-none" style={{ fontFamily: "var(--font-playfair), serif" }}>
                Aa
              </span>
              <span className="text-right text-xs text-muted-foreground">
                Playfair Display
                <br />
                Inter
              </span>
            </div>
          </div>
        </div>
      </section>

      {/* ─── Publics ─── */}
      <section className="bg-muted/40">
        <div className="mx-auto max-w-[92rem] px-4 py-16 sm:px-6 md:py-20">
          <Kicker>{t("personas.kicker")}</Kicker>
          <h2 className="font-heading mt-3 text-3xl leading-tight font-bold tracking-tight sm:text-4xl lg:text-[2.75rem]">{t("personas.title")}</h2>
          <ul className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
            {personas.map(({ key, icon: Icon }, i) => (
              <li key={key} className={cn("marka-reveal marka-living-shadow rounded-[2rem] p-7 text-white shadow-xl shadow-primary/20", ["bg-gradient-to-br from-emerald-700 to-teal-900","bg-gradient-to-br from-amber-500 to-orange-700","bg-gradient-to-br from-teal-600 to-emerald-900","bg-gradient-to-br from-orange-500 to-amber-700","bg-gradient-to-br from-emerald-600 to-green-900"][i])}>
                <span className="flex size-12 items-center justify-center rounded-2xl bg-white text-emerald-950 shadow-lg"><Icon className="size-6" aria-hidden="true" /></span>
                <p className="mt-5 text-lg leading-relaxed font-bold">{t(`personas.${key}`)}</p>
              </li>
            ))}
          </ul>
        </div>
      </section>

      {/* ─── Paiement local, scène téléphone ─── */}
      <section className="mx-auto max-w-[92rem] px-4 py-14 sm:px-6 md:py-20">
        <div className="marka-living-shadow relative isolate grid items-center gap-10 overflow-hidden rounded-[2.5rem] bg-[linear-gradient(135deg,#064e3b,#0f6b5c_55%,#b45309_135%)] p-8 text-white shadow-2xl shadow-primary/30 sm:p-12 lg:grid-cols-[1.2fr_0.8fr]">
          <div className="marka-aurora absolute -right-24 -top-24 -z-10 size-80 rounded-full bg-amber-300/35 blur-3xl" aria-hidden="true" />
          <div>
            <p className="inline-flex items-center gap-2.5 text-sm font-semibold text-amber-200 before:h-0.5 before:w-7 before:rounded-full before:bg-amber-400 before:content-['']">
              {t("payment.kicker")}
            </p>
            <h2 className="font-heading mt-3 max-w-xl text-3xl leading-tight font-bold tracking-tight text-balance sm:text-4xl lg:text-[2.75rem]">
              {t("payment.title")}
            </h2>
            <ul className="mt-8 grid gap-3 sm:grid-cols-2">
              {(t.raw("payment.items") as string[]).map((item, i) => (
                <li
                  key={item}
                  className="marka-reveal flex items-start gap-3 rounded-3xl bg-white/10 p-4 text-base leading-snug font-bold backdrop-blur"
                  style={{ animationDelay: `${i * 70}ms` }}
                >
                  <CircleCheck className="mt-0.5 size-6 shrink-0 text-amber-300" aria-hidden="true" />
                  {item}
                </li>
              ))}
            </ul>
            <ButtonLink href="/tarifs" size="lg" data-magnetic className="marka-magnetic marka-living-shadow mt-9 h-14 rounded-full bg-white px-9 text-lg font-black text-emerald-950 hover:bg-amber-100">
              {t("payment.cta")}
              <ArrowRight />
            </ButtonLink>
          </div>
          <div className="relative mx-auto w-full max-w-[19rem]" aria-hidden="true">
            <div className="marka-float rounded-[2.6rem] border-[10px] border-emerald-950 bg-white p-5 text-emerald-950 shadow-2xl">
              <span className="mx-auto block h-1.5 w-16 rounded-full bg-emerald-950/15" />
              <div className="mt-5 flex items-center justify-between">
                <span className="flex size-12 items-center justify-center rounded-2xl bg-[#ff7900] text-white shadow-lg shadow-orange-500/30">
                  <Smartphone className="size-6" />
                </span>
                <span className="rounded-full bg-emerald-100 px-3 py-1 text-xs font-black text-emerald-800">GNF</span>
              </div>
              <p className="mt-5 flex items-center gap-2 text-xl font-black">
                <BadgeCheck className="size-6 text-emerald-600" />
                {t("payment.phoneTitle")}
              </p>
              <p className="mt-2 text-sm leading-relaxed text-emerald-950/70">{t("payment.phoneBody")}</p>
              <div className="mt-5 rounded-2xl bg-emerald-50 p-3">
                <SvgView svg={variety[1]!} className="h-10 w-full" />
              </div>
            </div>
            <p className="mt-4 text-center text-xs font-semibold text-white/75">{t("home.demo.caption")}</p>
          </div>
        </div>
      </section>

      {/* ─── Galerie produit dense ─── */}
      <section className="mx-auto max-w-[92rem] px-4 py-16 sm:px-6 md:py-20">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h2 className="font-heading max-w-3xl text-3xl leading-tight font-bold tracking-tight text-balance sm:text-4xl lg:text-[2.75rem]">{t("home.galleryTitle")}</h2>
            <p className="mt-3 max-w-2xl text-xl text-muted-foreground">{t("home.galleryBody")}</p>
          </div>
          <ButtonLink href="/inscription" size="lg" data-magnetic className="marka-magnetic marka-living-shadow h-14 rounded-full px-8 text-lg font-black">
            {t("hero.cta")}
            <ArrowRight />
          </ButtonLink>
        </div>
        <ul className="mt-8 grid grid-cols-2 gap-4 lg:grid-cols-3">
          {([
            { key: "story", slug: "story-whatsapp", tone: "from-emerald-600 to-teal-800", logo: 0, tall: true },
            { key: "flyer", slug: "flyer", tone: "from-amber-400 to-orange-600", logo: 2, tall: false },
            { key: "menu", slug: "menu", tone: "from-red-500 to-rose-700", logo: 5, tall: false },
            { key: "card", slug: "carte-de-visite", tone: "from-emerald-800 to-green-950", logo: 3, tall: false },
            { key: "cv", slug: "cv", tone: "from-teal-600 to-emerald-900", logo: 4, tall: true },
            { key: "presentation", slug: "presentation", tone: "from-orange-500 to-amber-700", logo: 6, tall: false },
          ] as const).map(({ key, tone, logo, tall }, i) => (
            <li key={key} className={cn("marka-reveal marka-living-shadow group relative overflow-hidden rounded-[2rem] bg-gradient-to-br p-6 text-white shadow-xl shadow-primary/20", tone, tall ? "row-span-2 min-h-[28rem]" : "min-h-56")} style={{ animationDelay: `${i * 60}ms` }}>
              <div className="absolute -right-10 -top-10 size-44 rounded-full bg-white/15 blur-xl transition duration-500 group-hover:scale-150 motion-reduce:transform-none" aria-hidden="true" />
              <div className="relative flex h-full flex-col justify-between gap-6">
                <span className="w-fit rounded-full bg-white px-4 py-2 shadow-lg" aria-hidden="true">
                  <SvgView svg={[...logos, ...variety][logo]!} className="h-8 w-36" />
                </span>
                <div>
                  <h3 className="font-heading text-2xl font-bold sm:text-3xl">{t(`home.gallery.${key}`)}</h3>
                  <p className="mt-2 flex items-center gap-2 text-base font-bold text-white/90">
                    <BadgeCheck className="size-5" aria-hidden="true" />
                    {t("home.demo.ready")}
                  </p>
                  <span className="absolute right-6 bottom-6 flex size-14 items-center justify-center rounded-2xl bg-white/95 text-emerald-950 shadow-xl" aria-hidden="true"><QrCode className="size-9" /></span>
                </div>
              </div>
            </li>
          ))}
        </ul>
      </section>

      {/* ─── Outils gratuits ─── */}
      <section className="mx-auto max-w-[92rem] px-4 pb-12 sm:px-6">
        <h2 className="font-heading text-3xl leading-tight font-bold tracking-tight text-balance sm:text-4xl lg:text-[2.75rem]">{t("home.toolsTitle")}</h2>
        <p className="mt-3 text-xl text-muted-foreground">{t("home.toolsBody")}</p>
        <div className="mt-8 grid gap-4 md:grid-cols-2">
          {([
            { key: "names", href: "/outils/generateur-de-noms", icon: Type, tone: "from-primary to-emerald-800" },
            { key: "signature", href: "/outils/signature-email", icon: Stamp, tone: "from-amber-500 to-orange-700" },
          ] as const).map(({ key, href, icon: Icon, tone }) => (
            <article key={key} className="marka-reveal marka-living-shadow relative overflow-hidden rounded-[2rem] bg-gradient-to-br p-8 text-white shadow-xl shadow-primary/20" style={{ backgroundImage: undefined }}>
              <div className={cn("absolute inset-0 bg-gradient-to-br", tone)} aria-hidden="true" />
              <div className="relative">
                <Icon className="size-12" aria-hidden="true" />
                <h3 className="font-heading mt-5 text-2xl font-bold sm:text-3xl">{t(`home.tools.${key}.title`)}</h3>
                <p className="mt-2 max-w-md text-lg text-white/90">{t(`home.tools.${key}.body`)}</p>
                <div className="mt-6 flex flex-wrap gap-2" aria-hidden="true">
                  {key === "names"
                    ? SAMPLE_NAMES.map((n) => <span key={n.name} className="rounded-full bg-white/20 px-4 py-2 text-sm font-black backdrop-blur">{n.name}</span>)
                    : PALETTE.map((c) => <span key={c} className="size-10 rounded-xl border border-white/40 shadow" style={{ background: c }} />)}
                </div>
                <ButtonLink href={href} size="lg" className="mt-6 h-14 rounded-full bg-white px-8 text-lg font-black text-emerald-950 hover:bg-amber-100">
                  {t(`home.tools.${key}.cta`)}
                  <ArrowRight />
                </ButtonLink>
              </div>
            </article>
          ))}
        </div>
      </section>

      {/* ─── FAQ accordéon natif, visible et fonctionnel sans JavaScript ─── */}
      <section className="bg-[linear-gradient(180deg,#ffffff,#ecfdf5)]">
        <div className="mx-auto max-w-5xl px-4 py-16 sm:px-6 md:py-24">
          <h2 className="font-heading text-center text-3xl leading-tight font-bold tracking-tight text-balance sm:text-4xl lg:text-[2.75rem]">{t("home.faqTitle")}</h2>
          <div className="mt-10 grid gap-4">
            {(["q1", "q2", "q3", "q4"] as const).map((q, i) => (
              <details key={q} open={i === 0} className="marka-reveal marka-living-shadow group rounded-[2rem] border bg-card p-6 shadow-md shadow-primary/10 sm:p-7">
                <summary className="flex min-h-11 cursor-pointer list-none items-center gap-4 text-xl font-black marker:hidden sm:text-2xl [&::-webkit-details-marker]:hidden">
                  <span className="flex size-11 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-primary to-amber-500 text-base font-black text-white">{i + 1}</span>
                  <span className="flex-1">{t(`pricing.faq.${q}`)}</span>
                  <span aria-hidden="true" className="text-3xl leading-none text-primary transition duration-300 group-open:rotate-45 motion-reduce:transform-none">+</span>
                </summary>
                <p className="mt-4 pl-15 text-lg leading-relaxed text-muted-foreground">{t(`pricing.faq.a${i + 1}`)}</p>
              </details>
            ))}
          </div>
        </div>
      </section>

      {/* ─── Appel final énorme, un bouton principal ─── */}
      <section className="px-4 pb-24 pt-4 sm:px-6">
        <div className="relative isolate mx-auto max-w-[92rem] overflow-hidden rounded-[3rem] bg-[linear-gradient(135deg,#064e3b,#0f6b5c_45%,#0d9488_75%,#f59e0b_130%)] px-6 py-16 text-center text-white shadow-2xl shadow-primary/30 sm:px-10 md:py-24">
          <div className="marka-aurora absolute -right-24 -top-24 -z-10 size-96 rounded-full bg-amber-300/40 blur-3xl" aria-hidden="true" />
          <div className="absolute inset-0 -z-10 bg-[radial-gradient(circle_at_1px_1px,rgba(255,255,255,0.14)_1px,transparent_0)] [background-size:24px_24px]" aria-hidden="true" />
          <div className="marka-float absolute left-[5%] top-12 hidden w-48 -rotate-6 rounded-3xl bg-white p-4 shadow-2xl lg:block" aria-hidden="true"><SvgView svg={variety[2]!} className="h-12 w-full" /></div>
          <div className="marka-float absolute bottom-14 right-[5%] hidden w-48 rotate-6 rounded-3xl bg-white p-4 shadow-2xl lg:block" style={{ animationDelay: "1.4s" }} aria-hidden="true"><SvgView svg={logos[2]!} className="h-12 w-full" /></div>
          <h2 className="font-heading mx-auto max-w-3xl text-4xl leading-tight font-bold tracking-tight text-balance sm:text-5xl">{t("cta.title")}</h2>
          <p className="mx-auto mt-5 max-w-2xl text-xl leading-relaxed text-white/90">{t("cta.body")}</p>
          <div className="mt-10 flex flex-wrap justify-center gap-4">
            <ButtonLink href="/inscription" size="lg" className="marka-magnetic marka-living-shadow h-14 rounded-full bg-white px-10 text-lg font-black text-emerald-950 hover:bg-amber-100">
              {t("hero.start")}
              <ArrowRight />
            </ButtonLink>
            <ButtonLink href="/outils/generateur-de-noms" variant="outline" size="lg" className="h-14 rounded-full border-white/50 bg-white/10 px-9 text-lg font-bold text-white backdrop-blur hover:bg-white/20 hover:text-white">
              {t("cta.button")}
            </ButtonLink>
          </div>
          <ul className="mt-8 flex flex-wrap justify-center gap-x-6 gap-y-2 text-sm font-semibold text-white/85">
            {(t.raw("hero.proofItems") as string[]).map((item) => (
              <li key={item} className="flex items-center gap-2"><BadgeCheck className="size-4" aria-hidden="true" />{item}</li>
            ))}
          </ul>
        </div>
      </section>
    </>
  );
}
