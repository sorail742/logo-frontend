import { ArrowRight, ChevronDown, PenTool, Megaphone, Smartphone, Sparkles, UtensilsCrossed, IdCard, FileText, MonitorPlay, QrCode } from "lucide-react";
import { ButtonLink } from "@/components/common/button-link";
import { cn } from "@/lib/utils";

export const TEMPLATE_FORMATS = [
  { key: "logo", slug: "logo", icon: PenTool, tone: "bg-white", ratio: "aspect-[3/2]" },
  { key: "flyer", slug: "flyer", icon: Megaphone, tone: "bg-white", ratio: "aspect-[148/210]" },
  { key: "story", slug: "story-whatsapp", icon: Smartphone, tone: "bg-white", ratio: "aspect-[9/16]" },
  { key: "post", slug: "publication", icon: Sparkles, tone: "bg-white", ratio: "aspect-square" },
  { key: "menu", slug: "menu", icon: UtensilsCrossed, tone: "bg-white", ratio: "aspect-[210/297]" },
  { key: "card", slug: "carte-de-visite", icon: IdCard, tone: "bg-white", ratio: "aspect-[85/55]" },
  { key: "cv", slug: "cv", icon: FileText, tone: "bg-white", ratio: "aspect-[210/297]" },
  { key: "presentation", slug: "presentation", icon: MonitorPlay, tone: "bg-white", ratio: "aspect-video" },
] as const;

export type TemplateKey = (typeof TEMPLATE_FORMATS)[number]["key"];

export function DemoCard({ formatKey, label, demo, index }: { formatKey: TemplateKey; label: string; demo: string; index: number }) {
  const f = TEMPLATE_FORMATS.find((x) => x.key === formatKey)!;
  const Icon = f.icon;
  return (
    <figure className={cn("marka-rise group relative overflow-hidden rounded-[1.6rem] border p-5 shadow-md shadow-slate-900/5 transition duration-300 hover:-translate-y-1 hover:shadow-2xl motion-reduce:transform-none", f.tone, f.ratio)} style={{ animationDelay: `${index * 70}ms` }}>
      <span className="relative flex size-12 items-center justify-center rounded-2xl bg-emerald-50 text-emerald-700"><Icon className="size-6" aria-hidden="true" /></span>
      <figcaption className="absolute inset-x-5 bottom-5">
        <span className="block text-xl leading-tight font-black text-balance">{label}</span>
        <span className="mt-2 inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-3 py-1 text-xs font-bold text-emerald-900"><QrCode className="size-3.5" aria-hidden="true" />{demo}</span>
      </figcaption>
    </figure>
  );
}

export function TemplateSections({ stepsTitle, steps, faqTitle, faqs, ctaTitle, ctaText, ctaButton }: {
  stepsTitle: string; steps: { title: string; text: string }[]; faqTitle: string;
  faqs: { q: string; a: string }[]; ctaTitle: string; ctaText: string; ctaButton: string;
}) {
  const tones = ["bg-emerald-700", "bg-amber-500", "bg-emerald-700"];
  return (
    <>
      <section className="mx-auto max-w-7xl px-4 py-16 sm:px-6">
        <h2 className="text-center text-3xl font-bold tracking-tight text-balance sm:text-4xl">{stepsTitle}</h2>
        <ol className="mt-10 grid gap-5 md:grid-cols-3">
          {steps.map((s, i) => (
            <li key={s.title} className="marka-rise rounded-[1.8rem] border bg-card p-7 shadow-lg shadow-primary/10 transition duration-300 hover:-translate-y-1 hover:shadow-xl motion-reduce:transform-none" style={{ animationDelay: `${i * 70}ms` }}>
              <span className={cn("flex size-12 items-center justify-center rounded-full text-lg font-black text-white", tones[i])}>{String(i + 1).padStart(2, "0")}</span>
              <h3 className="mt-5 text-xl font-black">{s.title}</h3>
              <p className="mt-2 leading-relaxed text-muted-foreground">{s.text}</p>
            </li>
          ))}
        </ol>
      </section>
      <section className="mx-auto max-w-3xl px-4 pb-16 sm:px-6">
        <h2 className="text-center text-3xl font-bold tracking-tight sm:text-4xl">{faqTitle}</h2>
        <div className="mt-8 grid gap-3">
          {faqs.map((f, i) => (
            <details key={f.q} open={i === 0} className="group rounded-3xl border bg-card px-6 py-2 shadow-sm">
              <summary className="flex min-h-14 cursor-pointer list-none items-center justify-between gap-4 text-base font-black [&::-webkit-details-marker]:hidden">
                {f.q}<ChevronDown className="size-5 shrink-0 transition group-open:rotate-180 motion-reduce:transform-none" aria-hidden="true" />
              </summary>
              <p className="pb-5 leading-relaxed text-muted-foreground">{f.a}</p>
            </details>
          ))}
        </div>
      </section>
      <section className="mx-auto max-w-7xl px-4 pb-20 sm:px-6">
        <div className="relative isolate overflow-hidden rounded-[2.2rem] border bg-[#faf9f6] px-6 py-14 text-center shadow-lg shadow-slate-900/5 sm:px-10">
          <h2 className="mx-auto max-w-2xl text-3xl font-bold tracking-tight text-balance sm:text-4xl">{ctaTitle}</h2>
          <p className="mx-auto mt-4 max-w-xl text-lg text-slate-600">{ctaText}</p>
          <ButtonLink href="/inscription" className="marka-living-shadow mt-8 h-14 rounded-full bg-emerald-700 px-9 text-base font-black text-white hover:bg-emerald-800">
            {ctaButton}<ArrowRight className="size-5" aria-hidden="true" />
          </ButtonLink>
        </div>
      </section>
    </>
  );
}
