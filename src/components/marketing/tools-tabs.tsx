"use client";

import { useState } from "react";
import { ArrowRight, LayoutTemplate, MessageCircle, PenTool, Sparkles, type LucideIcon } from "lucide-react";
import { ButtonLink } from "@/components/common/button-link";
import { cn } from "@/lib/utils";

export type ToolsTab = {
  key: "ia" | "studio" | "whatsapp" | "templates";
  label: string;
  title: string;
  body: string;
  cta: string;
};

const META: Record<ToolsTab["key"], { icon: LucideIcon; href: string; card: string; active: string }> = {
  ia: { icon: Sparkles, href: "/app/ia", card: "from-emerald-700 via-primary to-teal-800", active: "bg-primary text-white" },
  studio: { icon: PenTool, href: "/inscription", card: "from-amber-500 via-orange-500 to-amber-700", active: "bg-amber-500 text-white" },
  whatsapp: { icon: MessageCircle, href: "/inscription", card: "from-teal-700 via-emerald-700 to-emerald-950", active: "bg-teal-700 text-white" },
  templates: { icon: LayoutTemplate, href: "/inscription", card: "from-emerald-800 via-green-800 to-emerald-950", active: "bg-emerald-800 text-white" },
};

/**
 * Section outils, logique Canva : grande pilule onglets qui change la
 * grande carte colorée dessous. Premier panneau visible sans JavaScript.
 */
export function ToolsTabs({ tabs }: { tabs: ToolsTab[] }) {
  const [active, setActive] = useState<ToolsTab["key"]>("ia");
  return (
    <div>
      <div role="tablist" aria-label={tabs.map((t) => t.label).join(", ")} className="mx-auto flex w-fit max-w-full flex-nowrap gap-1 overflow-x-auto rounded-full border bg-white p-2 shadow-xl shadow-primary/10">
        {tabs.map((tab) => {
          const Icon = META[tab.key].icon;
          const selected = active === tab.key;
          return (
            <button
              key={tab.key}
              type="button"
              role="tab"
              aria-selected={selected}
              onClick={() => setActive(tab.key)}
              className={cn(
                "flex h-14 shrink-0 items-center gap-2.5 rounded-full px-5 text-base font-bold whitespace-nowrap transition duration-300 motion-reduce:transition-none sm:px-7 sm:text-lg",
                selected ? cn(META[tab.key].active, "shadow-lg") : "text-slate-800 hover:bg-emerald-50",
              )}
            >
              <Icon className="size-6 shrink-0" aria-hidden="true" />
              {tab.label}
            </button>
          );
        })}
      </div>
      {tabs.map((tab) => {
        const Icon = META[tab.key].icon;
        const selected = active === tab.key;
        return (
          <article
            key={tab.key}
            role="tabpanel"
            hidden={!selected}
            className={cn("marka-living-shadow relative mt-8 overflow-hidden rounded-[2.5rem] bg-gradient-to-br p-8 text-white shadow-2xl shadow-primary/25 sm:p-12", META[tab.key].card)}
          >
            <div className="absolute -top-20 -right-16 size-72 rounded-full bg-white/15 blur-3xl" aria-hidden="true" />
            <div className="relative grid items-center gap-8 md:grid-cols-[1.2fr_0.8fr]">
              <div>
                <h3 className="font-heading text-3xl leading-tight font-bold text-balance sm:text-4xl">{tab.title}</h3>
                <p className="mt-4 max-w-xl text-lg leading-relaxed text-white/90">{tab.body}</p>
                <ButtonLink href={META[tab.key].href} size="lg" className="mt-7 h-14 rounded-full bg-white px-8 text-base font-bold text-emerald-950 hover:bg-amber-100">
                  {tab.cta}
                  <ArrowRight className="size-5" aria-hidden="true" />
                </ButtonLink>
              </div>
              <div className="marka-float mx-auto flex size-44 items-center justify-center rounded-[2rem] bg-white/15 shadow-2xl backdrop-blur sm:size-56" aria-hidden="true">
                <Icon className="size-24 sm:size-32" strokeWidth={1.25} />
              </div>
            </div>
          </article>
        );
      })}
    </div>
  );
}
