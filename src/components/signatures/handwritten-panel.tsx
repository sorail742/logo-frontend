"use client";

import { useMemo, useRef, useState, type PointerEvent } from "react";
import { useTranslations } from "next-intl";
import { Download, Eraser, Save } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { SvgView } from "@/components/brand/svg-view";
import { CreditCost } from "@/components/common/credit-cost";
import { Field } from "@/components/common/field";
import { CREDIT_COSTS } from "@/lib/credits";
import { downloadBlob, downloadSvg, svgToPngBlob } from "@/lib/render/export";
import { SCRIPT_FONTS } from "@/lib/render/fonts";
import { INK_COLORS, renderHandwrittenSvg, smoothStroke } from "@/lib/render/stamp";
import type { HandwrittenData, InkColor } from "@/lib/types";
import { cn } from "@/lib/utils";
import { Attestation } from "./attestation";

export function InkPicker({ value, onChange }: Readonly<{ value: InkColor; onChange: (ink: InkColor) => void }>) {
  const t = useTranslations("signatures.inks");
  return (
    <fieldset className="flex flex-wrap gap-2">
      <legend className="sr-only">{t("label")}</legend>
      {(Object.keys(INK_COLORS) as InkColor[]).map((ink) => (
        <button
          key={ink}
          type="button"
          aria-pressed={value === ink}
          onClick={() => onChange(ink)}
          className={cn("flex h-12 items-center gap-2 rounded-full border-2 px-4 text-base font-bold transition duration-200 motion-reduce:transition-none", value === ink && "border-primary bg-primary/5 text-primary")}
        >
          <span className="size-5 rounded-full" style={{ background: INK_COLORS[ink] }} aria-hidden="true" />
          {t(ink)}
        </button>
      ))}
    </fieldset>
  );
}

export function HandwrittenPanel({
  defaultText,
  canEdit,
  saving,
  onSave,
}: Readonly<{
  defaultText: string;
  canEdit: boolean;
  saving: boolean;
  onSave: (data: HandwrittenData, attested: boolean) => Promise<boolean>;
}>) {
  const t = useTranslations("signatures");
  const [mode, setMode] = useState<"font" | "draw">("font");
  const [text, setText] = useState(defaultText);
  const [ink, setInk] = useState<InkColor>("blue");
  const [fontId, setFontId] = useState(SCRIPT_FONTS[0]!.id);
  const [strokes, setStrokes] = useState<{ x: number; y: number }[][]>([]);
  const [attested, setAttested] = useState(false);
  const [savedOnce, setSavedOnce] = useState(false);
  const drawing = useRef(false);
  const surface = useRef<SVGSVGElement>(null);

  const path = useMemo(() => strokes.map(smoothStroke).join(" "), [strokes]);
  const data: HandwrittenData = mode === "draw" ? { text, fontId, ink, strokes: path } : { text, fontId, ink };
  const svg = renderHandwrittenSvg(data);

  const point = (event: PointerEvent<SVGSVGElement>) => {
    const rect = surface.current!.getBoundingClientRect();
    return { x: ((event.clientX - rect.left) / rect.width) * 600, y: ((event.clientY - rect.top) / rect.height) * 240 };
  };

  const save = async () => {
    if (!attested) return toast.error(t("security.attestRequired"));
    if (await onSave(data, attested)) {
      setSavedOnce(true);
      toast.success(t("handwritten.saved"));
    }
  };

  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_1fr]">
      <Card className="rounded-[2rem] shadow-sm">
        <CardContent className="grid gap-5 p-6 sm:p-7">
          <div className="flex gap-2" role="tablist">
            {(["font", "draw"] as const).map((value) => (
              <button
                key={value}
                type="button"
                role="tab"
                aria-selected={mode === value}
                onClick={() => setMode(value)}
                className={cn("min-h-12 rounded-full px-5 text-base font-bold transition duration-200 motion-reduce:transition-none", mode === value ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:bg-muted")}
              >
                {t(`handwritten.modes.${value}`)}
              </button>
            ))}
          </div>
          {mode === "font" ? (
            <>
              <Field label={t("handwritten.text")} htmlFor="hw-text">
                <Input id="hw-text" value={text} maxLength={30} onChange={(e) => setText(e.target.value)} />
              </Field>
              <div className="grid gap-3 sm:grid-cols-2">
                {SCRIPT_FONTS.map((font) => (
                  <button
                    key={font.id}
                    type="button"
                    aria-pressed={fontId === font.id}
                    onClick={() => setFontId(font.id)}
                    className={cn("rounded-[1.25rem] border-2 p-2 transition duration-200 motion-reduce:transition-none", fontId === font.id ? "border-primary bg-primary/5" : "hover:bg-muted")}
                    title={font.name}
                  >
                    <SvgView svg={renderHandwrittenSvg({ text: text || "Paraphe", fontId: font.id, ink })} className="h-20" />
                  </button>
                ))}
              </div>
            </>
          ) : (
            <div className="grid gap-2">
              <p className="text-base text-muted-foreground">{t("handwritten.drawHint")}</p>
              <svg
                ref={surface}
                viewBox="0 0 600 240"
                className="bg-checker aspect-[5/2] w-full touch-none rounded-[1.5rem] border-2"
                onPointerDown={(event) => {
                  drawing.current = true;
                  event.currentTarget.setPointerCapture(event.pointerId);
                  setStrokes((s) => [...s, [point(event)]]);
                }}
                onPointerMove={(event) => {
                  if (!drawing.current) return;
                  const p = point(event);
                  setStrokes((s) => [...s.slice(0, -1), [...s[s.length - 1]!, p]]);
                }}
                onPointerUp={() => (drawing.current = false)}
                aria-label={t("handwritten.drawHint")}
              >
                <path d={path} fill="none" stroke={INK_COLORS[ink]} strokeWidth={3.2} strokeLinecap="round" strokeLinejoin="round" />
              </svg>
              <Button variant="outline" className="h-12 justify-self-start rounded-full px-5 text-base font-black" onClick={() => setStrokes([])}>
                <Eraser />
                {t("handwritten.clear")}
              </Button>
            </div>
          )}
          <Field label={t("handwritten.ink")}>
            <InkPicker value={ink} onChange={setInk} />
          </Field>
        </CardContent>
      </Card>
      <div className="grid content-start gap-4">
        <SvgView svg={svg} className="marka-living-shadow bg-checker aspect-[5/2] rounded-[2rem] border-2 p-4" label={text} />
        <Attestation checked={attested} onChange={setAttested} />
        {canEdit && (
          <div className="flex flex-wrap items-center gap-2">
            <Button className="h-14 rounded-full px-8 text-base font-black" onClick={() => void save()} disabled={saving || (mode === "draw" ? !path : !text.trim())}>
              <Save />
              {t("handwritten.save")}
            </Button>
            <CreditCost cost={CREDIT_COSTS.HANDWRITTEN_OR_STAMP} />
            <Button variant="outline" className="h-14 rounded-full px-6 text-base font-black" disabled={!savedOnce} onClick={() => void downloadSvg(svg, "paraphe.svg")} title={savedOnce ? undefined : t("export.requiresSave")}>
              <Download />
              {t("export.svg")}
            </Button>
            <Button
              variant="outline"
              className="h-14 rounded-full px-6 text-base font-black"
              disabled={!savedOnce}
              onClick={() => void svgToPngBlob(svg, { size: 2400 }).then((blob) => downloadBlob(blob, "paraphe.png"))}
              title={savedOnce ? undefined : t("export.requiresSave")}
            >
              <Download />
              {t("export.png")}
            </Button>
          </div>
        )}
      </div>
    </div>
  );
}
