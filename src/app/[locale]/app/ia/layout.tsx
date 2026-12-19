import type { ReactNode } from "react";

// Le main IA dépend de la session et de l'espace courant : rendu à la
// demande, sinon le pré-rendu du squelette (loading.tsx) échoue au build
// sur les données runtime du layout parent.
export const instant = false;

export default function AiChatLayout({ children }: { children: ReactNode }) {
  return children;
}
