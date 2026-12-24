import { ButtonLink } from "@/components/common/button-link";

type Step = { title: string; text: string };
type Faq = { q: string; a: string };

const stepStyles = [
  "bg-emerald-600 text-white",
  "bg-amber-400 text-emerald-950",
  "bg-emerald-950 text-white",
];

/**
 * Bas de page des outils publics : parcours numéroté en grandes cartes
 * colorées, FAQ accordéon natif (visible sans JavaScript) et appel final.
 * Le contenu vient des traductions de chaque outil, rien n'est répété
 * d'une page à l'autre.
 */
export function ToolPageSections({
  stepsTitle,
  steps,
  faqTitle,
  faqs,
  ctaTitle,
  ctaText,
  ctaButton,
}: {
  stepsTitle: string;
  steps: Step[];
  faqTitle: string;
  faqs: Faq[];
  ctaTitle: string;
  ctaText: string;
  ctaButton: string;
}) {
  return (
    <>
      <section className="mt-20">
        <h2 className="mx-auto max-w-3xl text-center text-3xl font-black tracking-tight text-balance sm:text-4xl">
          {stepsTitle}
        </h2>
        <ol className="mt-10 grid gap-5 md:grid-cols-3">
          {steps.map((step, index) => (
            <li
              key={step.title}
              className={`marka-living-shadow rounded-[2rem] p-7 sm:p-8 ${stepStyles[index % stepStyles.length]}`}
            >
              <span aria-hidden className="text-5xl font-black opacity-40">
                {String(index + 1).padStart(2, "0")}
              </span>
              <h3 className="mt-4 text-2xl font-black tracking-tight">{step.title}</h3>
              <p className="mt-3 text-base leading-relaxed font-medium opacity-90">{step.text}</p>
            </li>
          ))}
        </ol>
      </section>

      <section className="mt-20">
        <h2 className="mx-auto max-w-3xl text-center text-3xl font-black tracking-tight text-balance sm:text-4xl">
          {faqTitle}
        </h2>
        <div className="mx-auto mt-10 grid max-w-3xl gap-4">
          {faqs.map((faq, index) => (
            <details
              key={faq.q}
              open={index === 0}
              className="group rounded-3xl border bg-card p-6 open:shadow-lg sm:p-7"
            >
              <summary className="flex min-h-11 cursor-pointer list-none items-center gap-4 text-lg font-black [&::-webkit-details-marker]:hidden">
                <span
                  aria-hidden
                  className="grid size-10 shrink-0 place-items-center rounded-full bg-amber-400 text-base font-black text-emerald-950"
                >
                  {index + 1}
                </span>
                {faq.q}
              </summary>
              <p className="mt-4 pl-14 text-base leading-relaxed text-muted-foreground">{faq.a}</p>
            </details>
          ))}
        </div>
      </section>

      <section className="relative mt-20 overflow-hidden rounded-[2.5rem] bg-emerald-950 px-6 py-14 text-center text-white sm:px-10 sm:py-16">
        <div aria-hidden className="marka-aurora absolute -top-24 left-1/4 size-80 rounded-full bg-emerald-400/30 blur-3xl" />
        <div aria-hidden className="marka-aurora absolute -right-16 -bottom-24 size-72 rounded-full bg-amber-400/25 blur-3xl [animation-delay:-6s]" />
        <div className="relative mx-auto max-w-2xl">
          <h2 className="text-3xl font-black tracking-tight text-balance sm:text-4xl">{ctaTitle}</h2>
          <p className="mt-4 text-lg leading-relaxed font-medium text-emerald-50/90">{ctaText}</p>
          <ButtonLink
            href="/inscription"
            className="mt-8 inline-flex h-14 items-center rounded-full bg-white px-9 text-lg font-black text-emerald-950 shadow-xl hover:bg-amber-300"
          >
            {ctaButton}
          </ButtonLink>
        </div>
      </section>
    </>
  );
}
