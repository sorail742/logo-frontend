"use client";

import { useTranslations } from "next-intl";
import { Redo2, Undo2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useStudio } from "@/stores/studio";
import { cn } from "@/lib/utils";

// Panneau d'historique : étapes passées (les plus récentes d'abord) et futures
// (grisées), position actuelle surlignée, clic sur une étape pour y sauter.
// Le panneau se met à jour à chaque modification, l'historique restant celui du
// store (100 étapes maximum, une nouvelle modification efface le futur).

function time(at: number) {
  return new Date(at).toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" });
}

export function HistoryPanel() {
  const t = useTranslations("studio.history");
  const past = useStudio((s) => s.past);
  const future = useStudio((s) => s.future);
  const state = useStudio.getState();
  const position = past.length;

  type Row = { key: string; position: number; label: string; at: number; kind: "past" | "current" | "future" };
  const rows: Row[] = [];
  for (let i = past.length - 1; i >= 0; i--) {
    const entry = past[i]!;
    rows.push({ key: `past-${i}`, position: i, label: t(`actions.${entry.label}`), at: entry.at, kind: "past" });
  }
  rows.push({ key: "current", position, label: t("current"), at: 0, kind: "current" });
  future.forEach((entry, j) => rows.push({ key: `future-${j}`, position: position + 1 + j, label: t(`actions.${entry.label}`), at: entry.at, kind: "future" }));

  return (
    <div className="grid gap-4">
      <div className="flex gap-2">
        <Button variant="outline" size="sm" onClick={() => state.undo()} disabled={!past.length} aria-label={t("undo")} title={`${t("undo")} (Ctrl+Z)`}>
          <Undo2 />
          {t("undo")}
        </Button>
        <Button variant="outline" size="sm" onClick={() => state.redo()} disabled={!future.length} aria-label={t("redo")} title={`${t("redo")} (Ctrl+Maj+Z)`}>
          <Redo2 />
          {t("redo")}
        </Button>
      </div>
      {!past.length && !future.length ? (
        <p className="text-xs text-muted-foreground">{t("empty")}</p>
      ) : (
        <ul className="grid gap-1" aria-label={t("title")}>
          {rows.map((row) => (
            <li key={row.key}>
              <button
                type="button"
                onClick={() => state.jumpTo(row.position)}
                aria-current={row.kind === "current" ? "true" : undefined}
                className={cn(
                  "flex w-full items-center justify-between gap-2 rounded-lg border px-2.5 py-2 text-left text-xs transition hover:bg-muted",
                  row.kind === "current" && "border-primary bg-primary/5 font-semibold",
                  row.kind === "future" && "opacity-50",
                )}
              >
                <span className="min-w-0 truncate">{row.label}</span>
                {row.kind === "current" ? (
                  <span className="size-2 shrink-0 rounded-full bg-primary" aria-hidden="true" />
                ) : (
                  <span className="shrink-0 text-[11px] tabular-nums text-muted-foreground">{time(row.at)}</span>
                )}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
