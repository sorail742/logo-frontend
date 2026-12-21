import type { DesignDoc } from "./types";

// « Prêt WhatsApp » : la création sera surtout vue sur un téléphone, compressée
// par WhatsApp. Contrôle local et honnête : taille du plus petit texte une fois
// la page ramenée à la largeur d'un écran mobile (~360 px), éléments hors page,
// nombre de pages. Aucune donnée inventée : que des mesures du document.

export const WHATSAPP_VIEW_WIDTH = 360;
/** Corps minimal lisible sur mobile après compression (px écran). */
export const WHATSAPP_MIN_TEXT_PX = 11;
/** Largeur d'export conseillée pour WhatsApp (nette sans être lourde). */
export const WHATSAPP_EXPORT_WIDTH = 1080;

export type WhatsAppCode = "tinyText" | "offPage" | "manyPages" | "ok";

export interface WhatsAppIssue {
  code: Exclude<WhatsAppCode, "ok">;
  pageIndex: number;
  elementId?: string;
  /** Corps du texte ramené à l'écran mobile, en px (tinyText). */
  screenPx?: number;
}

export interface WhatsAppReport {
  /** 0 à 100 : 100 = lisible sur mobile tel quel. */
  score: number;
  issues: WhatsAppIssue[];
  /** Plus petit texte de la création, en px écran mobile (null sans texte). */
  smallestTextPx: number | null;
}

export function assessWhatsApp(doc: DesignDoc): WhatsAppReport {
  const scale = WHATSAPP_VIEW_WIDTH / doc.width;
  const issues: WhatsAppIssue[] = [];
  let smallest: number | null = null;

  doc.pages.forEach((page, pageIndex) => {
    for (const el of page.elements) {
      if (el.hidden) continue;
      if (el.type === "text" && el.text.trim()) {
        const screenPx = el.fontSize * scale;
        smallest = smallest === null ? screenPx : Math.min(smallest, screenPx);
        if (screenPx < WHATSAPP_MIN_TEXT_PX) {
          issues.push({ code: "tinyText", pageIndex, elementId: el.id, screenPx: Math.round(screenPx * 10) / 10 });
        }
      }
      const offPage =
        el.x + el.width < 0 || el.y + el.height < 0 || el.x > doc.width || el.y > doc.height;
      if (offPage && el.role !== "background" && el.role !== "decor") {
        issues.push({ code: "offPage", pageIndex, elementId: el.id });
      }
    }
  });

  if (doc.pages.length > 10) issues.push({ code: "manyPages", pageIndex: 0 });

  const penalty = issues.reduce(
    (sum, issue) => sum + (issue.code === "tinyText" ? 12 : issue.code === "offPage" ? 15 : 5),
    0,
  );
  return {
    score: Math.max(0, 100 - penalty),
    issues,
    smallestTextPx: smallest === null ? null : Math.round(smallest * 10) / 10,
  };
}
