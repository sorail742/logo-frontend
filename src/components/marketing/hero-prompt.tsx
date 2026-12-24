"use client";

import { useEffect, useState } from "react";
import { ArrowRight, Sparkles } from "lucide-react";
import { useRouter } from "@/i18n/navigation";

/**
 * Pilule prompt centrale du grand accueil, logique Canva : on décrit,
 * on crée. Un texte qui parle d'un nom part vers le générateur de noms
 * public borné, sinon vers l'IA Marka avec le prompt prérempli.
 * Exemples tournants en placeholder, arrêtés si reduced-motion.
 */
export function HeroPrompt({
  label,
  button,
  examples,
}: {
  label: string;
  button: string;
  examples: string[];
}) {
  const router = useRouter();
  const [value, setValue] = useState("");
  const [example, setExample] = useState(0);

  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const id = window.setInterval(() => setExample((i) => (i + 1) % examples.length), 3400);
    return () => window.clearInterval(id);
  }, [examples.length]);

  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    const text = value.trim().replace(/\s+/g, " ").slice(0, 300);
    if (!text) {
      router.push("/inscription");
      return;
    }
    if (/\b(nom|name|entreprise|boutique|restaurant|association|marque)\b/i.test(text) && /\b(nom|name)\b/i.test(text)) {
      router.push(`/outils/generateur-de-noms?idee=${encodeURIComponent(text.slice(0, 120))}`);
    } else {
      router.push(`/app/ia?prompt=${encodeURIComponent(text)}`);
    }
  };

  return (
    <form
      onSubmit={submit}
      className="marka-living-shadow mx-auto flex w-full max-w-3xl items-center gap-2 rounded-full border bg-background p-2 shadow-2xl shadow-primary/20 transition focus-within:border-primary/50 focus-within:ring-4 focus-within:ring-primary/15"
    >
      <Sparkles className="ml-3 size-6 shrink-0 text-primary" aria-hidden="true" />
      <label className="sr-only" htmlFor="hero-prompt">
        {label}
      </label>
      <input
        id="hero-prompt"
        value={value}
        onChange={(e) => setValue(e.target.value.slice(0, 300))}
        placeholder={examples[example]}
        autoComplete="off"
        className="h-12 min-w-0 flex-1 bg-transparent text-base font-medium outline-none placeholder:text-muted-foreground sm:text-lg"
      />
      <button
        type="submit"
        data-magnetic
        className="marka-magnetic flex h-12 shrink-0 items-center gap-2 rounded-full bg-primary px-5 text-base font-black text-primary-foreground shadow-lg shadow-primary/30 transition hover:bg-emerald-700 sm:h-14 sm:px-8 sm:text-lg"
      >
        {button}
        <ArrowRight className="size-5" aria-hidden="true" />
      </button>
    </form>
  );
}
