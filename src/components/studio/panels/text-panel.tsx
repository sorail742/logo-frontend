"use client";

import { useRef, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { Loader2, Sparkles, Trash2, Upload } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { useApiErrorToast } from "@/hooks/use-api-error";
import { api, type StudioWritingAction } from "@/lib/api";
import { DYNAMIC_TOKENS } from "@/lib/studio/dynamic";
import { mix } from "@/lib/render/color";
import { cssFontFamily, getFont } from "@/lib/render/fonts";
import { FONT_PAIRINGS, type FontChoice } from "@/lib/studio/brand";
import { CUSTOM_FONT_PREFIX, FONT_ACCEPT, fileToCustomFont, registerCustomFonts } from "@/lib/studio/custom-fonts";
import { createText, newId, solid } from "@/lib/studio/doc";
import { ensureFonts, naturalWidth, relayout } from "@/lib/studio/text";
import { MAX_CUSTOM_FONTS, type CustomFont, type TextElement } from "@/lib/studio/types";
import { useStudio } from "@/stores/studio";
import { selectedElements } from "@/stores/studio";
import { useStudioContext } from "../context";
import { addCentered, pageUnit, useInkColors } from "../placement";

// Textes : niveaux (titre, sous-titre, corps), styles d'effet prêts à l'emploi et associations
// de polices. Les tailles se rapportent au format de la création.

type Level = "title" | "subtitle" | "body";
const LEVELS: Record<Level, { size: number; weight: "heading" | "body"; role: TextElement["role"] }> = {
  title: { size: 0.1, weight: "heading", role: "title" },
  subtitle: { size: 0.055, weight: "heading", role: "subtitle" },
  body: { size: 0.034, weight: "body", role: "body" },
};

async function makeText(content: string, font: FontChoice, size: number, patch: Partial<TextElement> = {}) {
  await ensureFonts([font]);
  const base = createText({ text: content, fontId: font.fontId, fontWeight: font.fontWeight, fontSize: size, ...patch });
  const width = Math.min(naturalWidth(base), useStudio.getState().doc!.width * 0.8);
  return relayout({ ...base, width, align: patch.align ?? "center" });
}

export function TextPanel() {
  const t = useTranslations("studio.textPanel");
  const locale = useLocale();
  const onError = useApiErrorToast();
  const { brand, projectId } = useStudioContext();
  const selectedText = useStudio((state) => {
    const picked = selectedElements(state);
    return picked.length === 1 && picked[0]!.type === "text" ? (picked[0] as TextElement) : null;
  });
  const [magicText, setMagicText] = useState("");
  const [magicResult, setMagicResult] = useState<{ text: string; provider: "groq" | "local"; demo: boolean } | null>(null);
  const [magicBusy, setMagicBusy] = useState<StudioWritingAction | null>(null);

  // Le champ suit le texte sélectionné sur le canevas (ajustement au rendu).
  const [magicSourceId, setMagicSourceId] = useState<string | null>(null);
  if (selectedText && selectedText.id !== magicSourceId) {
    setMagicSourceId(selectedText.id);
    setMagicText(selectedText.text);
  }
  const heading = brand?.heading ?? { fontId: "montserrat", fontWeight: 800 };
  const body = brand?.body ?? { fontId: "inter", fontWeight: 400 };
  const { accent: primary, secondary, ink } = useInkColors(brand);

  const addLevel = async (level: Level) => {
    const spec = LEVELS[level];
    const font = spec.weight === "heading" ? heading : body;
    const el = await makeText(t(`samples.${level}`), font, Math.round(pageUnit() * spec.size), { role: spec.role, fill: solid(ink) });
    addCentered([el]);
  };

  const styles: { id: string; make: () => Promise<TextElement> }[] = [
    {
      id: "outline",
      make: () => makeText(t("styles.outline"), { fontId: "anton", fontWeight: 400 }, pageUnit() * 0.11, { fill: { type: "none" }, stroke: { color: primary, width: pageUnit() * 0.004 }, uppercase: true, role: "title" }),
    },
    {
      id: "gradient",
      make: () => makeText(t("styles.gradient"), heading, pageUnit() * 0.1, { fill: { type: "linear", angle: 0, stops: [{ offset: 0, color: primary }, { offset: 1, color: secondary }] }, role: "title" }),
    },
    {
      id: "highlight",
      make: () => makeText(t("styles.highlight"), body, pageUnit() * 0.045, { fontWeight: 700, fill: solid(ink), highlight: { color: mix(secondary, "#ffffff", 0.55), padding: pageUnit() * 0.012, radius: pageUnit() * 0.008 }, role: "subtitle" }),
    },
    {
      id: "retro",
      make: () => makeText(t("styles.retro"), { fontId: "alfa-slab-one", fontWeight: 400 }, pageUnit() * 0.1, { fill: solid(secondary), stroke: { color: ink, width: pageUnit() * 0.003 }, shadow: { x: pageUnit() * 0.008, y: pageUnit() * 0.008, blur: 0, color: ink, opacity: 1 }, role: "title" }),
    },
    {
      id: "neon",
      make: () => makeText(t("styles.neon"), { fontId: "righteous", fontWeight: 400 }, pageUnit() * 0.1, { fill: solid(mix(secondary, "#ffffff", 0.75)), effect: { kind: "neon", color: secondary, offset: 0, blur: pageUnit() * 0.025, opacity: 0.95 }, role: "title" }),
    },
    {
      id: "echo",
      make: () => makeText(t("styles.echo"), heading, pageUnit() * 0.1, { fill: solid(ink), effect: { kind: "echo", color: secondary, offset: pageUnit() * 0.008, blur: 0, opacity: 0.9 }, role: "title" }),
    },
    {
      id: "lift",
      make: () => makeText(t("styles.lift"), heading, pageUnit() * 0.1, { fill: solid(primary), effect: { kind: "lift", color: mix(ink, "#ffffff", 0.55), offset: pageUnit() * 0.012, blur: pageUnit() * 0.004, opacity: 0.9 }, role: "title" }),
    },
    {
      id: "splice",
      make: () => makeText(t("styles.splice"), { fontId: "anton", fontWeight: 400 }, pageUnit() * 0.11, { fill: solid(ink), effect: { kind: "splice", color: secondary, offset: pageUnit() * 0.01, blur: 0, opacity: 1 }, uppercase: true, role: "title" }),
    },
    {
      id: "glitch",
      make: () => makeText(t("styles.glitch"), heading, pageUnit() * 0.1, { fill: solid(ink), effect: { kind: "glitch", color: primary, offset: pageUnit() * 0.006, blur: 0, opacity: 0.9 }, uppercase: true, role: "title" }),
    },
    {
      id: "depth",
      make: () => makeText(t("styles.depth"), heading, pageUnit() * 0.1, { fill: solid(primary), effect: { kind: "depth", color: secondary, offset: pageUnit() * 0.016, blur: 0, opacity: 1 }, role: "title" }),
    },
    {
      id: "arc",
      make: async () => {
        const el = await makeText(t("styles.arc"), heading, pageUnit() * 0.05, { uppercase: true, letterSpacing: 0.12, fill: solid(primary), role: "subtitle" });
        return relayout({ ...el, width: Math.max(el.width, pageUnit() * 0.5), curve: 45 });
      },
    },
    {
      id: "script",
      make: () => makeText(t("styles.script"), { fontId: "great-vibes", fontWeight: 400 }, pageUnit() * 0.11, { fill: solid(primary), role: "title" }),
    },
    {
      id: "label",
      make: () => makeText(t("styles.label"), body, pageUnit() * 0.026, { fontWeight: 700, uppercase: true, letterSpacing: 0.25, fill: solid(primary), role: "subtitle" }),
    },
  ];

  const addPairing = async ([h, b]: (typeof FONT_PAIRINGS)[number]) => {
    const title = await makeText(t("samples.pairTitle"), h, Math.round(pageUnit() * 0.085), { role: "title", fill: solid(ink) });
    const text = await makeText(t("samples.pairBody"), b, Math.round(pageUnit() * 0.032), { role: "body", fill: solid(mix(ink, "#ffffff", 0.2)) });
    const width = Math.max(title.width, text.width);
    const top = relayout({ ...title, width });
    const bottom = relayout({ ...text, width, y: top.height + pageUnit() * 0.02 });
    addCentered([top, bottom]);
  };

  const addCombo = async ([h, b]: (typeof FONT_PAIRINGS)[number], index: number) => {
    const title = await makeText(t(`comboExamples.${index}.title`), h, Math.round(pageUnit() * 0.09), { role: "title", fill: solid(ink) });
    const subtitle = await makeText(t(`comboExamples.${index}.subtitle`), b, Math.round(pageUnit() * 0.04), { role: "subtitle", fill: solid(primary), fontWeight: 600 });
    const width = Math.max(title.width, subtitle.width);
    const top = relayout({ ...title, width });
    const bottom = relayout({ ...subtitle, width, y: top.height + pageUnit() * 0.018 });
    addCentered([top, bottom]);
  };

  const insertToken = async (token: string, sample: string) => {
    const state = useStudio.getState();
    if (selectedText) {
      const next = selectedText.text.trim() ? `${selectedText.text} ${token}` : token;
      state.updateElements([selectedText.id], (el) => (el.type === "text" ? relayout({ ...el, text: next }) : el));
      toast.success(t("dynamicInserted"));
      return;
    }
    const el = await makeText(sample, body, Math.round(pageUnit() * 0.034), { role: "info", fill: solid(ink) });
    addCentered([el]);
  };

  const runMagic = async (action: StudioWritingAction) => {
    const text = magicText.trim();
    if (!text) {
      toast.error(t("magicEmpty"));
      return;
    }
    setMagicBusy(action);
    try {
      const result = await api.studio.writing(projectId, {
        text,
        action,
        language: locale === "en" ? "en" : "fr",
      });
      setMagicResult(result);
    } catch (error) {
      onError(error);
    } finally {
      setMagicBusy(null);
    }
  };

  const applyMagic = async () => {
    if (!magicResult) return;
    const state = useStudio.getState();
    if (selectedText) {
      state.updateElements([selectedText.id], (el) =>
        el.type === "text" ? relayout({ ...el, text: magicResult.text }) : el,
      );
      toast.success(t("magicApplied"));
      return;
    }
    const el = await makeText(magicResult.text, body, Math.round(pageUnit() * 0.04), { role: "body", fill: solid(ink) });
    addCentered([el]);
    toast.success(t("magicApplied"));
  };

  return (
    <div className="grid gap-4">
      <section className="grid gap-2 rounded-xl border border-primary/25 bg-background p-3">
        <h3 className="flex items-center gap-1.5 text-xs font-semibold">
          <Sparkles className="size-3.5 text-primary" aria-hidden="true" />
          {t("magicTitle")}
        </h3>
        <textarea
          value={magicText}
          onChange={(event) => setMagicText(event.target.value)}
          placeholder={t("magicPlaceholder")}
          rows={3}
          maxLength={2000}
          aria-label={t("magicTitle")}
          className="w-full rounded-md border bg-background px-2.5 py-2 text-xs outline-none focus-visible:ring-2 focus-visible:ring-ring"
        />
        <div className="flex flex-wrap gap-1.5">
          {(["rewrite", "shorten", "lengthen", "title"] as StudioWritingAction[]).map((action) => (
            <Button key={action} size="xs" variant="outline" disabled={magicBusy !== null} onClick={() => void runMagic(action)}>
              {magicBusy === action && <Loader2 className="animate-spin" />}
              {t(`magicActions.${action}`)}
            </Button>
          ))}
        </div>
        {magicResult && (
          <div className="grid gap-1.5 rounded-lg bg-background/80 p-2.5">
            <p className="text-xs leading-relaxed whitespace-pre-wrap">{magicResult.text}</p>
            <div className="flex items-center justify-between gap-2">
              <span
                className={
                  magicResult.demo
                    ? "rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-medium text-amber-800 dark:bg-amber-950 dark:text-amber-300"
                    : "rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-medium text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300"
                }
              >
                {magicResult.demo ? t("magicLocal") : t("magicAi")}
              </span>
              <Button size="xs" onClick={() => void applyMagic()}>
                {selectedText ? t("magicApplySelected") : t("magicApplyNew")}
              </Button>
            </div>
          </div>
        )}
      </section>

      <section className="grid gap-2">
        <h3 className="text-xs font-semibold">{t("dynamicTitle")}</h3>
        <p className="text-[11px] leading-relaxed text-muted-foreground">{t("dynamicHelp")}</p>
        <div className="flex flex-wrap gap-1.5">
          {DYNAMIC_TOKENS.map(({ id, token }) => (
            <button
              key={id}
              type="button"
              onClick={() => void insertToken(token, t(`dynamicSamples.${id}`))}
              className="rounded-full border px-2.5 py-1 text-[11px] transition hover:border-primary hover:bg-muted"
            >
              {t(`dynamic.${id}`)}
            </button>
          ))}
        </div>
      </section>

      <div className="grid gap-1.5">
        <button type="button" onClick={() => addLevel("title")} className="rounded-lg border px-3 py-2.5 text-left text-2xl font-bold transition hover:border-primary hover:bg-muted" style={{ fontFamily: cssFontFamily(heading.fontId) }}>
          {t("addTitle")}
        </button>
        <button type="button" onClick={() => addLevel("subtitle")} className="rounded-lg border px-3 py-2 text-left text-base font-semibold transition hover:border-primary hover:bg-muted" style={{ fontFamily: cssFontFamily(heading.fontId) }}>
          {t("addSubtitle")}
        </button>
        <button type="button" onClick={() => addLevel("body")} className="rounded-lg border px-3 py-2 text-left text-sm transition hover:border-primary hover:bg-muted" style={{ fontFamily: cssFontFamily(body.fontId) }}>
          {t("addBody")}
        </button>
      </div>

      <section className="grid gap-2">
        <h3 className="text-xs font-semibold">{t("effects")}</h3>
        <div className="grid grid-cols-2 gap-1.5">
          {styles.map((style) => (
            <button
              key={style.id}
              type="button"
              onClick={async () => addCentered([await style.make()])}
              className="flex h-14 items-center justify-center overflow-hidden rounded-lg border bg-background px-2 text-center transition hover:border-primary hover:bg-muted"
              title={t(`styleNames.${style.id}`)}
            >
              <StylePreview id={style.id} primary={primary} secondary={secondary} ink={ink} heading={heading.fontId} label={t(`styleNames.${style.id}`)} />
            </button>
          ))}
        </div>
      </section>

      <section className="grid gap-2">
        <h3 className="text-xs font-semibold">{t("combos")}</h3>
        <p className="text-[11px] leading-relaxed text-muted-foreground">{t("combosHelp")}</p>
        <div className="grid gap-1.5">
          {FONT_PAIRINGS.slice(0, 6).map((pair, index) => (
            <button key={`combo-${pair[0].fontId}-${pair[1].fontId}`} type="button" onClick={() => addCombo(pair, index)} className="grid gap-0.5 rounded-xl border bg-background px-3 py-2.5 text-left transition hover:border-primary hover:shadow-sm">
              <span className="truncate text-xl leading-tight font-bold" style={{ fontFamily: cssFontFamily(pair[0].fontId), fontWeight: pair[0].fontWeight }}>
                {t(`comboExamples.${index}.title`)}
              </span>
              <span className="truncate text-xs font-medium text-primary" style={{ fontFamily: cssFontFamily(pair[1].fontId) }}>
                {t(`comboExamples.${index}.subtitle`)}
              </span>
            </button>
          ))}
        </div>
      </section>

      <CustomFontsSection selectedText={selectedText} ink={ink} />

      <section className="grid gap-2">
        <h3 className="text-xs font-semibold">{t("pairings")}</h3>
        <div className="grid gap-1.5">
          {FONT_PAIRINGS.slice(0, 12).map((pair) => (
            <button key={`${pair[0].fontId}-${pair[1].fontId}`} type="button" onClick={() => addPairing(pair)} className="grid gap-0.5 rounded-lg border px-3 py-2 text-left transition hover:border-primary hover:bg-muted">
              <span className="truncate text-lg leading-tight" style={{ fontFamily: cssFontFamily(pair[0].fontId), fontWeight: pair[0].fontWeight }}>
                {getFont(pair[0].fontId).name}
              </span>
              <span className="truncate text-xs text-muted-foreground" style={{ fontFamily: cssFontFamily(pair[1].fontId) }}>
                {t("pairWith", { font: getFont(pair[1].fontId).name })}
              </span>
            </button>
          ))}
        </div>
      </section>
    </div>
  );
}

/** Mes polices : import TTF/OTF/WOFF/WOFF2 inclus, aperçu réel, application et retrait annulable. */
function CustomFontsSection({ selectedText, ink }: { selectedText: TextElement | null; ink: string }) {
  const t = useTranslations("studio.textPanel");
  const doc = useStudio((state) => state.doc);
  const change = useStudio((state) => state.change);
  const fileInput = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const fonts = doc?.fonts ?? [];
  const full = fonts.length >= MAX_CUSTOM_FONTS;
  if (!doc) return null;

  const importFont = async (file: File | undefined) => {
    if (!file || full) return;
    setBusy(true);
    try {
      const font = await fileToCustomFont(file, newId());
      change((current) => ({ ...current, fonts: [...(current.fonts ?? []), font].slice(0, MAX_CUSTOM_FONTS) }));
      toast.success(t("customFontAdded", { name: font.name }));
    } catch (error) {
      const code = error instanceof Error ? error.message : "";
      toast.error(code === "size" ? t("customFontTooLarge") : t("customFontInvalid"));
    } finally {
      setBusy(false);
    }
  };

  const applyFont = async (font: CustomFont) => {
    await registerCustomFonts([font]);
    const fontId = `${CUSTOM_FONT_PREFIX}${font.id}`;
    if (selectedText) {
      useStudio.getState().updateElements([selectedText.id], (el) =>
        el.type === "text" ? relayout({ ...el, fontId, fontWeight: 400 }) : el,
      );
      toast.success(t("customFontApplied", { name: font.name }));
      return;
    }
    const el = await makeText(t("samples.title"), { fontId, fontWeight: 400 }, Math.round(pageUnit() * 0.09), {
      role: "title",
      fill: solid(ink),
    });
    addCentered([el]);
  };

  const deleteFont = (font: CustomFont) => {
    const fontId = `${CUSTOM_FONT_PREFIX}${font.id}`;
    // Retrait annulable : les textes concernés reviennent en Montserrat dans
    // la même étape d'historique, jamais un document orphelin refusé ensuite.
    change((current) => ({
      ...current,
      fonts: (current.fonts ?? []).filter((f) => f.id !== font.id),
      pages: current.pages.map((page) => ({
        ...page,
        elements: page.elements.map((el) =>
          el.type === "text" && el.fontId === fontId ? relayout({ ...el, fontId: "montserrat", fontWeight: 700 }) : el,
        ),
      })),
    }));
    toast.success(t("customFontDeleted", { name: font.name }));
  };

  return (
    <section className="grid gap-2 rounded-2xl border bg-[#fdfaf3] p-3">
      <h3 className="text-base font-black">{t("customFonts")}</h3>
      <p className="text-sm leading-relaxed text-muted-foreground">{t("customFontsHelp", { max: MAX_CUSTOM_FONTS })}</p>
      <button
        type="button"
        disabled={full || busy}
        onClick={() => fileInput.current?.click()}
        className="flex min-h-14 items-center justify-center gap-3 rounded-2xl bg-primary px-5 text-base font-black text-primary-foreground shadow-lg shadow-primary/25 transition hover:brightness-110 disabled:opacity-50"
      >
        {busy ? <Loader2 className="size-6 animate-spin" aria-hidden="true" /> : <Upload className="size-6" aria-hidden="true" />}
        {t("customFontImport")}
      </button>
      <input
        ref={fileInput}
        type="file"
        accept={FONT_ACCEPT}
        className="sr-only"
        aria-label={t("customFontImport")}
        onChange={(event) => {
          void importFont(event.target.files?.[0]);
          event.target.value = "";
        }}
      />
      {full && <p className="text-xs font-semibold text-muted-foreground">{t("customFontsFull", { max: MAX_CUSTOM_FONTS })}</p>}
      {fonts.map((font) => (
        <div key={font.id} className="flex items-center gap-2 rounded-xl border bg-white p-2 shadow-sm">
          <button type="button" onClick={() => void applyFont(font)} className="min-w-0 flex-1 px-2 py-1 text-left" title={t("customFontApply", { name: font.name })}>
            <span className="block truncate text-2xl leading-tight" style={{ fontFamily: cssFontFamily(`${CUSTOM_FONT_PREFIX}${font.id}`) }}>
              {t("samples.title")}
            </span>
            <span className="block truncate text-xs font-semibold text-muted-foreground">
              {font.name} · {font.format.toUpperCase()}
            </span>
          </button>
          <button
            type="button"
            aria-label={t("customFontDelete", { name: font.name })}
            title={t("customFontDelete", { name: font.name })}
            onClick={() => deleteFont(font)}
            className="grid size-11 shrink-0 place-items-center rounded-full text-muted-foreground transition hover:bg-red-50 hover:text-red-600"
          >
            <Trash2 className="size-5" aria-hidden="true" />
          </button>
        </div>
      ))}
      <p className="text-xs leading-relaxed text-muted-foreground">{t("customFontsRights")}</p>
    </section>
  );
}

function StylePreview({ id, primary, secondary, ink, heading, label }: { id: string; primary: string; secondary: string; ink: string; heading: string; label: string }) {
  const base = { fontSize: 18, lineHeight: 1.1, whiteSpace: "nowrap" } as const;
  switch (id) {
    case "outline":
      return <span style={{ ...base, fontFamily: cssFontFamily("anton"), color: "transparent", WebkitTextStroke: `1px ${primary}`, textTransform: "uppercase", fontSize: 20 }}>{label}</span>;
    case "gradient":
      return <span style={{ ...base, fontFamily: cssFontFamily(heading), fontWeight: 800, background: `linear-gradient(90deg, ${primary}, ${secondary})`, WebkitBackgroundClip: "text", color: "transparent" }}>{label}</span>;
    case "highlight":
      return <span style={{ ...base, fontSize: 13, fontWeight: 700, background: mix(secondary, "#ffffff", 0.55), color: ink, padding: "2px 6px", borderRadius: 4 }}>{label}</span>;
    case "retro":
      return <span style={{ ...base, fontSize: 15, fontFamily: cssFontFamily("alfa-slab-one"), color: secondary, textShadow: `2px 2px 0 ${ink}`, WebkitTextStroke: `0.5px ${ink}` }}>{label}</span>;
    case "neon":
      return <span style={{ ...base, fontFamily: cssFontFamily("righteous"), color: mix(secondary, "#ffffff", 0.6), textShadow: `0 0 6px ${secondary}, 0 0 12px ${secondary}`, background: "#111827", padding: "2px 6px", borderRadius: 4 }}>{label}</span>;
    case "arc":
      return (
        <svg viewBox="0 0 120 40" width="110" height="36" aria-hidden="true">
          <path id="arc-preview" d="M10 34 A60 60 0 0 1 110 34" fill="none" />
          <text fontSize="11" fontWeight="700" fill={primary} letterSpacing="1.5" style={{ fontFamily: cssFontFamily(heading) }}>
            <textPath href="#arc-preview" startOffset="50%" textAnchor="middle">
              {label.toUpperCase()}
            </textPath>
          </text>
        </svg>
      );
    case "echo":
      return <span style={{ ...base, fontFamily: cssFontFamily(heading), fontWeight: 800, color: ink, textShadow: `2px 2px 0 ${secondary}, 4px 4px 0 ${mix(secondary, "#ffffff", 0.45)}` }}>{label}</span>;
    case "lift":
      return <span style={{ ...base, fontFamily: cssFontFamily(heading), fontWeight: 800, color: primary, textShadow: `0 3px 2px ${mix(ink, "#ffffff", 0.55)}` }}>{label}</span>;
    case "splice":
      return (
        <span style={{ ...base, position: "relative", display: "inline-block", fontFamily: cssFontFamily("anton"), color: ink, textTransform: "uppercase", fontSize: 20 }}>
          <span aria-hidden="true" style={{ position: "absolute", inset: 0, color: secondary }}>{label}</span>
          <span aria-hidden="true" style={{ position: "absolute", inset: 0, clipPath: "inset(0 0 48% 0)", transform: "translateX(-2px)" }}>{label}</span>
          <span style={{ position: "relative", clipPath: "inset(52% 0 0 0)", transform: "translateX(2px)", display: "inline-block" }}>{label}</span>
        </span>
      );
    case "glitch":
      return <span style={{ ...base, fontFamily: cssFontFamily(heading), fontWeight: 800, color: ink, textTransform: "uppercase", textShadow: `-2px 0 ${primary}, 2px 0 ${secondary}` }}>{label}</span>;
    case "depth":
      return <span style={{ ...base, fontFamily: cssFontFamily(heading), fontWeight: 800, color: primary, textShadow: `1px 1px 0 ${secondary}, 2px 2px 0 ${secondary}, 3px 3px 0 ${secondary}, 4px 4px 0 ${secondary}` }}>{label}</span>;
    case "script":
      return <span style={{ ...base, fontFamily: cssFontFamily("great-vibes"), color: primary, fontSize: 24 }}>{label}</span>;
    default:
      return <span style={{ ...base, fontSize: 11, fontWeight: 700, letterSpacing: "0.25em", textTransform: "uppercase", color: primary }}>{label}</span>;
  }
}
