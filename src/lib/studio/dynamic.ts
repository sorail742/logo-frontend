// Texte dynamique du Studio : {{page}}, {{pages}}, {{date}}, {{projet}}.
// Même règle que le serveur (render/design.ts) : un jeton sans valeur connue
// est laissé tel quel plutôt qu'effacé en silence.

export interface DynamicTextContext {
  /** Numéro de la page rendue, à partir de 1. */
  page?: number;
  /** Nombre total de pages du document. */
  pages?: number;
  /** Nom du projet (nom retenu, sinon titre de travail). */
  projectName?: string;
  /** Date du rendu (défaut : aujourd'hui). */
  date?: Date;
}

export const DYNAMIC_TOKENS = [
  { id: "page", token: "{{page}}" },
  { id: "pages", token: "{{pages}}" },
  { id: "date", token: "{{date}}" },
  { id: "project", token: "{{projet}}" },
] as const;

const pad2 = (value: number) => String(value).padStart(2, "0");

/** Date au format français jj/mm/aaaa, identique côté serveur. */
export function formatDynamicDate(date: Date) {
  return `${pad2(date.getDate())}/${pad2(date.getMonth() + 1)}/${date.getFullYear()}`;
}

export function substituteDynamicText(text: string, ctx: DynamicTextContext = {}) {
  if (!text.includes("{{")) return text;
  const date = formatDynamicDate(ctx.date ?? new Date());
  return text.replace(/\{\{\s*(page|pages|date|projet|project)\s*\}\}/gi, (token, key: string) => {
    switch (key.toLowerCase()) {
      case "page":
        return ctx.page === undefined ? token : String(ctx.page);
      case "pages":
        return ctx.pages === undefined ? token : String(ctx.pages);
      case "date":
        return date;
      default:
        return ctx.projectName?.trim() ? ctx.projectName.trim() : token;
    }
  });
}
