/**
 * En-tête vivant des outils publics : le produit se montre en mouvement
 * avant le formulaire. Noms qui naissent en cascade, signature qui se
 * dessine, état de repos toujours visible et sans JavaScript.
 */
export function ToolHero({
  variant,
  title,
  subtitle,
  demoLabel,
  examples,
  signatureName,
  signatureRole,
  startLabel,
}: {
  variant: "names" | "signature";
  title: string;
  subtitle: string;
  demoLabel: string;
  examples?: string[];
  signatureName?: string;
  signatureRole?: string;
  startLabel?: string;
}) {
  return (
    <header className="relative mb-10 overflow-hidden rounded-[2rem] bg-emerald-950 px-6 py-12 text-white shadow-2xl sm:px-10 lg:px-14 lg:py-16">
      <div aria-hidden className="marka-aurora absolute -top-32 -right-24 size-96 rounded-full bg-emerald-400/30 blur-3xl" />
      <div aria-hidden className="marka-aurora absolute -bottom-40 left-1/3 size-80 rounded-full bg-amber-400/25 blur-3xl [animation-delay:-6s]" />
      <div className="relative grid items-center gap-10 lg:grid-cols-[1.1fr_0.9fr]">
        <div>
          <p className="marka-rise inline-flex rounded-full bg-amber-400 px-4 py-1.5 text-sm font-black tracking-wide text-emerald-950 uppercase">
            {demoLabel}
          </p>
          <h1 className="marka-rise mt-5 text-4xl leading-[1.08] font-black tracking-tight text-balance [animation-delay:80ms] sm:text-5xl lg:text-6xl">
            {title}
          </h1>
          <p className="marka-rise mt-5 max-w-xl text-lg leading-relaxed font-medium text-emerald-50/90 [animation-delay:160ms] sm:text-xl">
            {subtitle}
          </p>
          {startLabel ? (
            <a
              href="#outil"
              className="marka-rise mt-8 inline-flex h-14 items-center rounded-full bg-white px-9 text-lg font-black text-emerald-950 shadow-xl transition hover:bg-amber-300 [animation-delay:240ms]"
            >
              {startLabel}
            </a>
          ) : null}
        </div>
        {variant === "names" ? (
          <ul aria-hidden className="relative grid grid-cols-2 gap-3 sm:gap-4">
            {(examples ?? []).map((name, index) => (
              <li
                key={name}
                className={`marka-tool-chip rounded-2xl px-5 py-4 text-xl font-black shadow-xl sm:text-2xl ${
                  index % 3 === 1
                    ? "bg-amber-400 text-emerald-950"
                    : index % 3 === 2
                      ? "bg-white text-emerald-950"
                      : "bg-emerald-500 text-white"
                } ${index % 2 === 1 ? "translate-y-4" : ""}`}
                style={{ animationDelay: `${index * 0.45}s` }}
              >
                {name}
              </li>
            ))}
          </ul>
        ) : (
          <div aria-hidden className="marka-float relative rounded-3xl bg-white p-7 text-emerald-950 shadow-2xl sm:p-9">
            <div className="flex items-center gap-4">
              <span className="grid size-16 shrink-0 place-items-center rounded-2xl bg-emerald-600 text-3xl font-black text-white">M</span>
              <div className="min-w-0">
                <p className="truncate text-2xl font-black sm:text-3xl">{signatureName}</p>
                <p className="truncate text-base font-semibold text-emerald-700 sm:text-lg">{signatureRole}</p>
              </div>
            </div>
            <svg viewBox="0 0 320 64" className="mt-5 w-full" fill="none" aria-hidden>
              <path
                className="marka-sig-draw"
                d="M6 44 C 40 8, 62 58, 92 30 S 150 6, 182 36 S 250 58, 314 22"
                stroke="#d97706"
                strokeWidth="5"
                strokeLinecap="round"
                pathLength={100}
              />
            </svg>
            <div className="mt-2 grid gap-2">
              <span className="marka-sig-line h-3 w-3/4 rounded-full bg-emerald-100" />
              <span className="marka-sig-line h-3 w-1/2 rounded-full bg-amber-100 [animation-delay:0.5s]" />
            </div>
          </div>
        )}
      </div>
    </header>
  );
}
