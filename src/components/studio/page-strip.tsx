"use client";

import { useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { ChevronLeft, ChevronRight, Copy, Eye, EyeOff, LayoutGrid, Lock, LockOpen, Maximize, Minus, NotebookPen, Pause, Play, Plus, RotateCcw, Timer, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { useStudio } from "@/stores/studio";
import { cn } from "@/lib/utils";
import { PageThumb } from "./panels/templates-panel";
import { mapPage } from "@/lib/studio/doc";
import { useStudioContext } from "./context";

// Bande des pages (carrousels, recto-verso, présentations) et réglages du zoom.

const ZOOMS = [0.25, 0.5, 0.75, 1, 1.5, 2, 3];

/** Minuteur de répétition local (présentation) : démarrer, pause, réinitialiser. */
function RehearsalTimer() {
  const t = useTranslations("studio.pages");
  const [seconds, setSeconds] = useState(0);
  const [running, setRunning] = useState(false);

  useEffect(() => {
    if (!running) return;
    const timer = setInterval(() => setSeconds((value) => value + 1), 1000);
    return () => clearInterval(timer);
  }, [running]);

  const label = `${String(Math.floor(seconds / 60)).padStart(2, "0")}:${String(seconds % 60).padStart(2, "0")}`;
  return (
    <div className="hidden shrink-0 items-center gap-0.5 rounded-lg border p-0.5 md:flex" aria-label={t("timer")}>
      <Timer className="ml-1 size-3.5 text-muted-foreground" aria-hidden="true" />
      <span className="min-w-11 text-center text-xs tabular-nums" aria-live="off">
        {label}
      </span>
      <Button
        variant="ghost"
        size="icon-sm"
        onClick={() => setRunning((value) => !value)}
        aria-label={running ? t("timerPause") : t("timerStart")}
        title={running ? t("timerPause") : t("timerStart")}
      >
        {running ? <Pause /> : <Play />}
      </Button>
      <Button
        variant="ghost"
        size="icon-sm"
        onClick={() => {
          setRunning(false);
          setSeconds(0);
        }}
        aria-label={t("timerReset")}
        title={t("timerReset")}
      >
        <RotateCcw />
      </Button>
    </div>
  );
}

export function PageStrip() {
  const t = useTranslations("studio.pages");
  const tw = useTranslations("studio.wave2.pagesGrid");
  const { openDialog, canEdit } = useStudioContext();
  const doc = useStudio((s) => s.doc);
  const pageIndex = useStudio((s) => s.pageIndex);
  const zoom = useStudio((s) => s.zoom);
  const [notesOpen, setNotesOpen] = useState(false);
  if (!doc) return null;
  const state = useStudio.getState();
  const thumbWidth = Math.round(Math.min(96, (52 * doc.width) / doc.height));

  return (
    <div className="flex h-[76px] shrink-0 items-center gap-3 border-t bg-background px-3">
      <div className="flex min-w-0 flex-1 items-center gap-2 overflow-x-auto py-2" role="tablist" aria-label={t("label")}>
        {doc.pages.map((page, index) => (
          <div key={page.id} className="group relative shrink-0">
            <button
              type="button"
              role="tab"
              aria-selected={index === pageIndex}
              onClick={() => state.setPage(index)}
              className={cn("block overflow-hidden rounded-md border-2 bg-white shadow-xs transition", index === pageIndex ? "border-primary" : "border-transparent hover:border-border")}
              style={{ width: thumbWidth }}
              title={page.name || t("page", { number: index + 1 })}
            >
              <PageThumb doc={doc} page={page} width={thumbWidth} />
            </button>
            <span className="pointer-events-none absolute bottom-0.5 left-1 rounded bg-black/55 px-1 text-[9px] font-medium text-white">{index + 1}</span>
            {(page.hidden || page.locked) && (
              <span className="pointer-events-none absolute top-0.5 left-0.5 flex gap-0.5">
                {page.hidden && (
                  <span className="rounded bg-amber-500 p-0.5 text-white" title={tw("hidden")}>
                    <EyeOff className="size-2.5" aria-hidden="true" />
                  </span>
                )}
                {page.locked && (
                  <span className="rounded bg-neutral-900/85 p-0.5 text-white" title={tw("locked")}>
                    <Lock className="size-2.5" aria-hidden="true" />
                  </span>
                )}
              </span>
            )}
            {page.notes?.trim() && (
              <span className="pointer-events-none absolute right-0.5 bottom-0.5 rounded bg-amber-500 p-0.5 text-white" title={t("notesPresent")}>
                <NotebookPen className="size-2.5" aria-hidden="true" />
              </span>
            )}
            {index === pageIndex && (
              <div className="absolute -top-1 -right-1 flex gap-0.5 opacity-0 transition group-hover:opacity-100">
                <button type="button" onClick={() => state.movePage(index, index - 1)} disabled={index === 0} className="rounded bg-background p-0.5 shadow disabled:opacity-40" aria-label={t("moveLeft")} title={t("moveLeft")}>
                  <ChevronLeft className="size-3" />
                </button>
                <button type="button" onClick={() => state.movePage(index, index + 1)} disabled={index === doc.pages.length - 1} className="rounded bg-background p-0.5 shadow disabled:opacity-40" aria-label={t("moveRight")} title={t("moveRight")}>
                  <ChevronRight className="size-3" />
                </button>
              </div>
            )}
          </div>
        ))}
        <Button variant="outline" size="icon" className="shrink-0" onClick={() => state.addPage()} disabled={doc.pages.length >= 30} aria-label={t("add")} title={t("add")}>
          <Plus />
        </Button>
        <Button variant="ghost" size="icon" className="shrink-0" onClick={() => state.duplicatePage(pageIndex)} disabled={doc.pages.length >= 30} aria-label={t("duplicate")} title={t("duplicate")}>
          <Copy />
        </Button>
        <Button variant="ghost" size="icon" className="shrink-0" onClick={() => state.removePage(pageIndex)} disabled={doc.pages.length <= 1} aria-label={t("remove")} title={t("remove")}>
          <Trash2 />
        </Button>
        <Button variant="ghost" size="icon" className="shrink-0" onClick={() => openDialog("pages")} aria-label={tw("title")} title={tw("title")}>
          <LayoutGrid />
        </Button>
        {canEdit && (
          <>
            <Button
              variant={doc.pages[pageIndex]?.hidden ? "default" : "ghost"}
              size="icon"
              className="shrink-0"
              onClick={() => state.change((d) => mapPage(d, pageIndex, (page) => ({ ...page, hidden: !page.hidden })))}
              aria-pressed={Boolean(doc.pages[pageIndex]?.hidden)}
              aria-label={doc.pages[pageIndex]?.hidden ? tw("show") : tw("hide")}
              title={doc.pages[pageIndex]?.hidden ? tw("show") : tw("hide")}
            >
              {doc.pages[pageIndex]?.hidden ? <EyeOff /> : <Eye />}
            </Button>
            <Button
              variant={doc.pages[pageIndex]?.locked ? "default" : "ghost"}
              size="icon"
              className="shrink-0"
              onClick={() => state.change((d) => mapPage(d, pageIndex, (page) => ({ ...page, locked: !page.locked })))}
              aria-pressed={Boolean(doc.pages[pageIndex]?.locked)}
              aria-label={doc.pages[pageIndex]?.locked ? tw("unlock") : tw("lock")}
              title={doc.pages[pageIndex]?.locked ? tw("unlock") : tw("lock")}
            >
              {doc.pages[pageIndex]?.locked ? <Lock /> : <LockOpen />}
            </Button>
          </>
        )}
      </div>
      <div className="relative shrink-0">
        <Button
          variant={notesOpen ? "default" : "outline"}
          size="sm"
          onClick={() => setNotesOpen((value) => !value)}
          aria-expanded={notesOpen}
          aria-label={t("notes")}
          title={t("notes")}
        >
          <NotebookPen />
          <span className="max-lg:hidden">{t("notes")}</span>
        </Button>
        {notesOpen && (
          <div className="absolute right-0 bottom-full z-30 mb-2 w-72 rounded-xl border bg-background p-3 shadow-xl">
            <label className="grid gap-1.5 text-xs font-semibold">
              {t("notesForPage", { number: pageIndex + 1 })}
              <textarea
                value={doc.pages[pageIndex]?.notes ?? ""}
                onChange={(event) => {
                  const notes = event.target.value.slice(0, 2000);
                  state.change((d) => mapPage(d, pageIndex, (page) => ({ ...page, notes: notes || undefined })), {
                    merge: `notes-${pageIndex}`,
                  });
                }}
                placeholder={t("notesPlaceholder")}
                rows={4}
                maxLength={2000}
                className="w-full rounded-md border bg-background px-2.5 py-2 text-xs font-normal outline-none focus-visible:ring-2 focus-visible:ring-ring"
              />
            </label>
            <p className="mt-1.5 text-[11px] leading-relaxed text-muted-foreground">{t("notesHelp")}</p>
          </div>
        )}
      </div>
      <RehearsalTimer />
      <div className="flex shrink-0 items-center gap-0.5 rounded-lg border p-0.5">
        <Button variant="ghost" size="icon-sm" onClick={() => state.zoomAt(zoom / 1.25)} aria-label={t("zoomOut")} title={`${t("zoomOut")} (Ctrl −)`}>
          <Minus />
        </Button>
        <DropdownMenu>
          <DropdownMenuTrigger render={<button type="button" className="h-7 w-14 rounded-md text-xs tabular-nums hover:bg-muted" aria-label={t("zoom")} />}>{Math.round(zoom * 100)} %</DropdownMenuTrigger>
          <DropdownMenuContent align="end" side="top">
            <DropdownMenuItem onClick={() => state.fit()}>
              <Maximize />
              {t("fit")}
            </DropdownMenuItem>
            {ZOOMS.map((z) => (
              <DropdownMenuItem key={z} onClick={() => state.zoomAt(z)}>
                {Math.round(z * 100)} %
              </DropdownMenuItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>
        <Button variant="ghost" size="icon-sm" onClick={() => state.zoomAt(zoom * 1.25)} aria-label={t("zoomIn")} title={`${t("zoomIn")} (Ctrl +)`}>
          <Plus />
        </Button>
        <Button variant="ghost" size="icon-sm" onClick={() => state.fit()} aria-label={t("fit")} title={`${t("fit")} (Ctrl 0)`}>
          <Maximize />
        </Button>
      </div>
    </div>
  );
}
