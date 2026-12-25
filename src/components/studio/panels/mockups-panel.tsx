"use client";

import { useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { Shirt, Trash2, Upload, X } from "lucide-react";
import { toast } from "sonner";
import { createImage, mapElements, mapPage } from "@/lib/studio/doc";
import { prepareImage } from "@/lib/studio/images";
import {
  MOCKUP_ASPECT,
  MOCKUP_COLORS,
  MOCKUP_DEFAULT_COLOR,
  MOCKUP_KINDS,
  mockupFrame,
  mockupInner,
  mockupsInDoc,
} from "@/lib/studio/mockup";
import type { ImageElement, MockupKind } from "@/lib/studio/types";
import { useStudio } from "@/stores/studio";
import { cn } from "@/lib/utils";
import { addCentered, pageUnit } from "../placement";

// Maquettes façon Canva, incluses sans mur payant : posez votre image ou
// votre logo sur un téléphone, un ordinateur, un t-shirt, un mug, une
// affiche ou une carte. Cadres dessinés par Marka, aucune photo tierce.
// Sélectionnez une image de la page puis une maquette, ou importez une
// image directement dans la maquette choisie.

function MockupPreview({ kind, color }: { kind: MockupKind; color: string }) {
  const w = 120;
  const h = Math.round(w / MOCKUP_ASPECT[kind]);
  const inner = mockupInner(kind, w, h);
  const frame = mockupFrame(kind, w, h, color);
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-4 -4 ${w + 8} ${h + 8}">` +
    frame.behind +
    `<rect x="${inner.x}" y="${inner.y}" width="${inner.width}" height="${inner.height}" rx="${inner.radius}" fill="#dbe7df"/>` +
    `<circle cx="${inner.x + inner.width / 2}" cy="${inner.y + inner.height / 2}" r="${Math.min(inner.width, inner.height) * 0.16}" fill="#0b3d2e"/>` +
    `<circle cx="${inner.x + inner.width / 2}" cy="${inner.y + inner.height / 2}" r="${Math.min(inner.width, inner.height) * 0.07}" fill="#f59e0b"/>` +
    frame.front +
    `</svg>`;
  // Aperçu dessiné localement, sans ressource externe.
  return <span className="block h-24 w-full [&>svg]:mx-auto [&>svg]:h-full" dangerouslySetInnerHTML={{ __html: svg }} aria-hidden="true" />;
}

export function MockupsPanel() {
  const t = useTranslations("studio.mockups");
  const doc = useStudio((s) => s.doc);
  const pageIndex = useStudio((s) => s.pageIndex);
  const selection = useStudio((s) => s.selection);
  const change = useStudio((s) => s.change);
  const fileInput = useRef<HTMLInputElement>(null);
  const [pendingKind, setPendingKind] = useState<MockupKind>("tshirt");
  const [busy, setBusy] = useState(false);

  if (!doc) return null;
  const page = doc.pages[pageIndex]!;
  const selected =
    selection.length === 1
      ? page.elements.find((el): el is ImageElement => el.id === selection[0] && el.type === "image")
      : undefined;
  const placed = mockupsInDoc(doc);
  const activeColor = selected?.mockup?.color ?? MOCKUP_DEFAULT_COLOR[pendingKind];

  const applyToSelected = (kind: MockupKind) => {
    if (!selected) return;
    const aspect = MOCKUP_ASPECT[kind];
    change((current) =>
      mapElements(current, pageIndex, new Set([selected.id]), (el) => {
        if (el.type !== "image") return el;
        // Garde le centre, ajuste la hauteur au rapport de la maquette.
        const height = Math.round(el.width / aspect);
        return {
          ...el,
          height,
          y: Math.round(el.y + (el.height - height) / 2),
          mockup: { kind, color: el.mockup?.color ?? MOCKUP_DEFAULT_COLOR[kind] },
        };
      }),
    );
    toast.success(t("applied", { name: t(`kinds.${kind}`) }));
  };

  const chooseKind = (kind: MockupKind) => {
    setPendingKind(kind);
    if (selected) applyToSelected(kind);
    else fileInput.current?.click();
  };

  const importFile = async (file: File | undefined) => {
    if (!file) return;
    setBusy(true);
    try {
      const prepared = await prepareImage(file, { preserveAnimation: true });
      const aspect = MOCKUP_ASPECT[pendingKind];
      const max = pageUnit() * 0.66;
      const width = Math.round(Math.min(max, max * aspect));
      const el = createImage(prepared.src, prepared.naturalWidth, prepared.naturalHeight, {
        name: t("itemName", { name: t(`kinds.${pendingKind}`) }),
        width,
        height: Math.round(width / aspect),
        mockup: { kind: pendingKind, color: MOCKUP_DEFAULT_COLOR[pendingKind] },
      });
      addCentered([el]);
      toast.success(t("added"));
    } catch {
      toast.error(t("failed"));
    } finally {
      setBusy(false);
    }
  };

  const setColor = (color: string) => {
    if (!selected?.mockup) return;
    change(
      (current) =>
        mapElements(current, pageIndex, new Set([selected.id]), (el) =>
          el.type === "image" && el.mockup ? { ...el, mockup: { ...el.mockup, color } } : el,
        ),
      { merge: `mockup-color-${selected.id}` },
    );
  };

  const removeMockup = () => {
    if (!selected?.mockup) return;
    change((current) =>
      mapElements(current, pageIndex, new Set([selected.id]), (el) =>
        el.type === "image" ? { ...el, mockup: null } : el,
      ),
    );
    toast.success(t("removed"));
  };

  const openPlaced = (el: ImageElement, atPage: number) => {
    const state = useStudio.getState();
    if (atPage !== pageIndex) state.setPage(atPage);
    state.select([el.id]);
  };

  const deletePlaced = (el: ImageElement, atPage: number) => {
    change((current) =>
      mapPage(current, atPage, (p) => ({ ...p, elements: p.elements.filter((item) => item.id !== el.id) })),
    );
    toast.success(t("deleted"));
  };

  return (
    <div className="grid gap-4">
      <p className="text-sm leading-relaxed text-muted-foreground">{selected ? t("helpSelected") : t("help")}</p>

      <div className="grid grid-cols-2 gap-3" role="group" aria-label={t("choose")}>
        {MOCKUP_KINDS.map((kind) => {
          const active = selected?.mockup?.kind === kind;
          return (
            <button
              key={kind}
              type="button"
              disabled={busy}
              onClick={() => chooseKind(kind)}
              aria-pressed={active}
              className={cn(
                "grid min-h-14 gap-1 rounded-2xl border-2 bg-[#fdfaf3] px-3 py-3 text-center shadow-sm transition hover:border-primary/70 disabled:opacity-50",
                active ? "border-primary bg-primary/5 shadow-md shadow-primary/15" : "border-primary/15",
              )}
            >
              <MockupPreview kind={kind} color={active ? activeColor : MOCKUP_DEFAULT_COLOR[kind]} />
              <span className="text-base font-black">{t(`kinds.${kind}`)}</span>
            </button>
          );
        })}
      </div>

      <input
        ref={fileInput}
        type="file"
        accept="image/png,image/jpeg,image/webp"
        className="sr-only"
        aria-label={t("import")}
        onChange={(event) => {
          void importFile(event.target.files?.[0]);
          event.target.value = "";
        }}
      />
      {!selected && (
        <p className="flex items-center gap-2 text-xs leading-relaxed text-muted-foreground">
          <Upload className="size-4 shrink-0 text-primary" aria-hidden="true" />
          {busy ? t("importing") : t("importHelp")}
        </p>
      )}

      {selected?.mockup && (
        <section aria-label={t("supportColor")} className="grid gap-3 rounded-2xl border bg-white p-4 shadow-sm">
          <h3 className="text-base font-black">{t("supportColor")}</h3>
          <div className="flex flex-wrap gap-2">
            {MOCKUP_COLORS.map((color) => (
              <button
                key={color}
                type="button"
                onClick={() => setColor(color)}
                aria-label={t("color", { color })}
                aria-pressed={selected.mockup!.color === color}
                style={{ backgroundColor: color }}
                className={cn(
                  "size-11 rounded-full border shadow-sm transition hover:scale-105",
                  selected.mockup!.color === color ? "ring-2 ring-primary ring-offset-2" : "border-black/10",
                )}
              />
            ))}
          </div>
          <button
            type="button"
            onClick={removeMockup}
            className="flex min-h-14 items-center justify-center gap-2 rounded-2xl border-2 border-primary/25 px-5 text-base font-black text-primary transition hover:bg-primary/5"
          >
            <X className="size-5" aria-hidden="true" />
            {t("remove")}
          </button>
        </section>
      )}

      {placed.length === 0 ? (
        <div className="grid place-items-center gap-2 rounded-2xl border-2 border-dashed border-primary/25 bg-[#fdfaf3] px-4 py-8 text-center">
          <Shirt className="size-10 text-primary" aria-hidden="true" />
          <p className="text-base font-black">{t("empty")}</p>
          <p className="text-sm text-muted-foreground">{t("emptyHelp")}</p>
        </div>
      ) : (
        <ul className="grid gap-3">
          {placed.map(({ el, pageIndex: atPage }) => (
            <li key={el.id} className="flex items-center gap-3 rounded-2xl border bg-white p-3 shadow-sm">
              <button
                type="button"
                onClick={() => openPlaced(el, atPage)}
                className="flex min-w-0 flex-1 items-center gap-3 text-left"
                aria-label={t("open", { name: el.name ?? t(`kinds.${el.mockup!.kind}`) })}
              >
                {/* Image de l'utilisateur, données locales. */}
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={el.src} alt="" className="h-14 w-14 shrink-0 rounded-xl object-cover shadow-sm" />
                <span className="min-w-0">
                  <span className="block truncate text-base font-black">
                    {el.name ?? t("itemName", { name: t(`kinds.${el.mockup!.kind}`) })}
                  </span>
                  <span className="block text-xs font-semibold text-muted-foreground">
                    {t(`kinds.${el.mockup!.kind}`)} · {t("onPage", { number: atPage + 1 })}
                  </span>
                </span>
              </button>
              <button
                type="button"
                aria-label={t("delete", { name: el.name ?? t(`kinds.${el.mockup!.kind}`) })}
                title={t("delete", { name: el.name ?? t(`kinds.${el.mockup!.kind}`) })}
                onClick={() => deletePlaced(el, atPage)}
                className="grid size-11 shrink-0 place-items-center rounded-full text-muted-foreground transition hover:bg-red-50 hover:text-red-600"
              >
                <Trash2 className="size-5" aria-hidden="true" />
              </button>
            </li>
          ))}
        </ul>
      )}

      <p className="text-xs leading-relaxed text-muted-foreground">{t("rights")}</p>
    </div>
  );
}
