"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { Check, Minus, Plus, X } from "lucide-react";
import { formatPrice } from "@/lib/studio/widget";
import type { DesignDoc, WidgetElement } from "@/lib/studio/types";

// Applications interactives en présentation : le quiz se corrige au clic, le
// sondage compte les votes de la salle, le calculateur multiplie la quantité
// par le prix réel. Rien n'est envoyé ni conservé après la présentation.

function WidgetCard({ el }: Readonly<{ el: WidgetElement }>) {
  const t = useTranslations("studio.presentation");
  const [picked, setPicked] = useState<number | null>(null);
  const [votes, setVotes] = useState<number[]>(() => el.options.map(() => 0));
  const [quantity, setQuantity] = useState(1);
  const totalVotes = votes.reduce((sum, v) => sum + v, 0);

  return (
    <div
      className="flex h-full flex-col overflow-hidden bg-[#fffdf7] text-left shadow-xl ring-1 ring-emerald-900/10"
      style={{ borderRadius: "6cqw", padding: "6cqw", gap: "4cqw" }}
      onPointerDown={(e) => e.stopPropagation()}
      onPointerUp={(e) => e.stopPropagation()}
      onKeyDown={(e) => e.stopPropagation()}
    >
      <div className="shrink-0 rounded-full" style={{ height: "1.6cqw", background: el.accent }} aria-hidden="true" />
      <p className="font-extrabold text-emerald-950" style={{ fontSize: "6.2cqw", lineHeight: 1.18 }}>
        {el.title}
      </p>
      {el.kind === "calculator" ? (
        <div className="grid content-start" style={{ gap: "4cqw" }}>
          <p className="font-extrabold" style={{ fontSize: "8cqw", color: el.accent }}>
            {formatPrice(el.unitPrice ?? 0)}
            {el.unitLabel ? <span className="font-semibold text-slate-500" style={{ fontSize: "4.6cqw" }}> / {el.unitLabel}</span> : null}
          </p>
          <div className="flex items-center" style={{ gap: "4cqw" }} aria-label={t("widgetQuantity")}>
            <button
              type="button"
              aria-label="-"
              className="flex shrink-0 items-center justify-center rounded-full bg-emerald-700 text-white transition hover:bg-emerald-800 focus-visible:ring-4 focus-visible:ring-amber-400 focus-visible:outline-none disabled:opacity-40"
              style={{ width: "13cqw", height: "13cqw", minWidth: 44, minHeight: 44 }}
              disabled={quantity <= 1}
              onClick={() => setQuantity((q) => Math.max(1, q - 1))}
            >
              <Minus aria-hidden="true" />
            </button>
            <span className="min-w-10 text-center font-extrabold tabular-nums text-emerald-950" style={{ fontSize: "7cqw" }}>
              {quantity}
            </span>
            <button
              type="button"
              aria-label="+"
              className="flex shrink-0 items-center justify-center rounded-full bg-emerald-700 text-white transition hover:bg-emerald-800 focus-visible:ring-4 focus-visible:ring-amber-400 focus-visible:outline-none disabled:opacity-40"
              style={{ width: "13cqw", height: "13cqw", minWidth: 44, minHeight: 44 }}
              disabled={quantity >= 999}
              onClick={() => setQuantity((q) => Math.min(999, q + 1))}
            >
              <Plus aria-hidden="true" />
            </button>
          </div>
          <p className="font-bold text-emerald-950" style={{ fontSize: "6cqw" }}>
            {t("widgetTotal")} : {formatPrice((el.unitPrice ?? 0) * quantity)}
          </p>
        </div>
      ) : (
        <div className="grid content-start" style={{ gap: "3cqw" }}>
          {el.options.map((option, i) => {
            const isPicked = picked === i;
            const isCorrect = el.kind === "quiz" && picked !== null && el.correctIndex === i;
            const isWrong = el.kind === "quiz" && isPicked && el.correctIndex !== i;
            const share = totalVotes ? Math.round(((votes[i] ?? 0) / totalVotes) * 100) : 0;
            return (
              <button
                key={i}
                type="button"
                aria-pressed={isPicked}
                className="relative overflow-hidden rounded-full border-2 bg-white text-left font-semibold text-slate-900 transition hover:border-emerald-600 focus-visible:ring-4 focus-visible:ring-amber-400 focus-visible:outline-none"
                style={{
                  borderColor: isCorrect ? "#047857" : isWrong ? "#b45309" : isPicked ? el.accent : "#d7e5dd",
                  padding: "3.2cqw 5cqw",
                  fontSize: "4.8cqw",
                  minHeight: 44,
                }}
                onClick={() => {
                  setPicked(i);
                  if (el.kind === "poll") setVotes((v) => v.map((count, j) => (j === i ? count + 1 : count)));
                }}
              >
                {el.kind === "poll" && totalVotes > 0 && (
                  <span className="absolute inset-y-0 left-0 bg-emerald-100" style={{ width: `${share}%` }} aria-hidden="true" />
                )}
                <span className="relative flex items-center justify-between gap-3">
                  <span className="min-w-0">
                    <span className="mr-2 font-extrabold" style={{ color: el.accent }}>
                      {String.fromCharCode(65 + i)}
                    </span>
                    {option}
                  </span>
                  {isCorrect && <Check className="shrink-0 text-emerald-700" aria-hidden="true" />}
                  {isWrong && <X className="shrink-0 text-amber-700" aria-hidden="true" />}
                  {el.kind === "poll" && totalVotes > 0 && <span className="shrink-0 tabular-nums">{share} %</span>}
                </span>
              </button>
            );
          })}
          <p className="font-bold text-emerald-900" style={{ fontSize: "4.6cqw" }} aria-live="polite">
            {el.kind === "quiz" && picked !== null
              ? picked === el.correctIndex
                ? t("widgetCorrect")
                : t("widgetWrong")
              : el.kind === "poll" && totalVotes > 0
                ? t("widgetVotes", { count: totalVotes })
                : " "}
          </p>
        </div>
      )}
    </div>
  );
}

/** Widgets de la page courante, posés exactement sur leur carte statique. */
export function WidgetOverlay({ doc, pageIndex }: Readonly<{ doc: DesignDoc; pageIndex: number }>) {
  const widgets = (doc.pages[pageIndex]?.elements ?? []).filter(
    (el): el is WidgetElement => el.type === "widget" && !el.hidden,
  );
  if (!widgets.length) return null;
  return (
    <>
      {widgets.map((el) => (
        <div
          key={el.id}
          className="absolute"
          style={{
            left: `${(el.x / doc.width) * 100}%`,
            top: `${(el.y / doc.height) * 100}%`,
            width: `${(el.width / doc.width) * 100}%`,
            height: `${(el.height / doc.height) * 100}%`,
            opacity: el.opacity,
            transform: el.rotation ? `rotate(${el.rotation}deg)` : undefined,
            containerType: "inline-size",
          }}
        >
          <WidgetCard el={el} />
        </div>
      ))}
    </>
  );
}
