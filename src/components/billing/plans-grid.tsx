"use client";

import { useEffect, useRef, type MouseEvent } from "react";
import { useLocale, useTranslations } from "next-intl";
import { Check } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ButtonLink } from "@/components/common/button-link";
import { formatGnf } from "@/lib/format";
import type { Plan, PlanCode } from "@/lib/types";
import { cn } from "@/lib/utils";

/**
 * Prix qui compte jusqu'à sa vraie valeur quand la carte entre à l'écran.
 * État de repos et sans JavaScript : le prix final exact, jamais un faux chiffre.
 * Mouvement réduit : aucun comptage, le prix final reste affiché.
 */
function AnimatedPrice({ amount, locale }: { amount: number | null; locale: string }) {
  const ref = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el || amount == null || amount <= 0) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    let raf = 0;
    let started = false;
    const observer = new IntersectionObserver(
      (entries) => {
        if (started || !entries.some((entry) => entry.isIntersecting)) return;
        started = true;
        observer.disconnect();
        const start = performance.now();
        const duration = 900;
        const tick = (now: number) => {
          const progress = Math.min(1, (now - start) / duration);
          const eased = 1 - Math.pow(1 - progress, 3);
          el.textContent = formatGnf(Math.round(amount * eased), locale);
          if (progress < 1) raf = requestAnimationFrame(tick);
        };
        raf = requestAnimationFrame(tick);
      },
      { threshold: 0.4 },
    );
    observer.observe(el);
    return () => {
      observer.disconnect();
      cancelAnimationFrame(raf);
    };
  }, [amount, locale]);

  return (
    <span ref={ref} aria-hidden="true">
      {formatGnf(amount, locale)}
    </span>
  );
}

/** Inclinaison douce et halo ambre qui suivent le curseur, tactile et mouvement réduit protégés. */
function trackCursor(event: MouseEvent<HTMLElement>) {
  const el = event.currentTarget;
  if (window.matchMedia("(hover: none), (prefers-reduced-motion: reduce)").matches) return;
  const rect = el.getBoundingClientRect();
  const x = (event.clientX - rect.left) / rect.width;
  const y = (event.clientY - rect.top) / rect.height;
  el.style.setProperty("--mx", `${x * 100}%`);
  el.style.setProperty("--my", `${y * 100}%`);
  el.style.setProperty("--ry", `${(x - 0.5) * 5}deg`);
  el.style.setProperty("--rx", `${(0.5 - y) * 5}deg`);
}

function resetCursor(event: MouseEvent<HTMLElement>) {
  const el = event.currentTarget;
  el.style.setProperty("--rx", "0deg");
  el.style.setProperty("--ry", "0deg");
}

export function PlansGrid({
  plans,
  currentPlan,
  onSelect,
}: {
  plans: Plan[];
  currentPlan?: PlanCode;
  /** Sans gestionnaire, les boutons mènent à l'inscription (page publique). */
  onSelect?: (plan: Plan) => void;
}) {
  const t = useTranslations("marketing");
  const locale = useLocale();
  return (
    <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-5">
      {plans.map((plan, planIndex) => {
        const current = currentPlan === plan.code;
        return (
          <article
            key={plan.code}
            onMouseMove={trackCursor}
            onMouseLeave={resetCursor}
            style={{ "--d": `${planIndex * 70}ms` } as React.CSSProperties}
            className={cn("marka-plan flex flex-col rounded-3xl border bg-card p-6 shadow-md shadow-primary/5 hover:shadow-2xl hover:shadow-primary/20", plan.highlighted && "border-primary bg-gradient-to-b from-primary/10 to-card shadow-xl shadow-primary/20 ring-2 ring-primary/30")}
          >
            {plan.highlighted && <Badge className="marka-badge-pop absolute -top-2.5 left-5">{t("pricing.popular")}</Badge>}
            <h3 className="text-xl font-black tracking-tight">{plan.name}</h3>
            <p className="mt-3 text-4xl font-black tracking-tight tabular-nums" aria-label={formatGnf(plan.priceGnf, locale)}>
              <AnimatedPrice amount={plan.priceGnf} locale={locale} />
            </p>
            <p className="text-xs text-muted-foreground">{plan.interval ? t("pricing.perMonth") : plan.priceGnf ? t("pricing.oneOff") : "\u00a0"}</p>
            <p className="mt-1 text-xs text-muted-foreground">{t("pricing.members", { count: plan.maxMembers })}</p>
            <ul className="mt-4 grid flex-1 content-start gap-2 text-sm">
              {plan.features.map((feature, featureIndex) => {
                const [group, key] = feature.split(".") as [string, string];
                return (
                  <li key={feature} className="flex gap-2">
                    <Check
                      className="marka-check mt-0.5 size-4 shrink-0 text-primary"
                      style={{ "--d": `${featureIndex * 60}ms` } as React.CSSProperties}
                      aria-hidden="true"
                    />
                    {t(`features.${group}.${key}` as "features.free.names")}
                  </li>
                );
              })}
            </ul>
            <div className="mt-5">
              {current ? (
                <Button variant="secondary" className="h-14 w-full rounded-full text-base font-bold" disabled>
                  {t("pricing.current")}
                </Button>
              ) : onSelect ? (
                plan.code !== "FREE" && (
                  <Button className="marka-magnetic h-14 w-full rounded-full text-base font-bold shadow-md shadow-primary/20" variant={plan.highlighted ? "default" : "outline"} onClick={() => onSelect(plan)}>
                    {t("pricing.choose")}
                  </Button>
                )
              ) : (
                <ButtonLink href="/inscription" className="marka-magnetic h-14 w-full rounded-full text-base font-bold shadow-md shadow-primary/20" variant={plan.highlighted ? "default" : "outline"}>
                  {t("pricing.choose")}
                </ButtonLink>
              )}
            </div>
          </article>
        );
      })}
    </div>
  );
}
