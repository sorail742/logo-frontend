import type { ReactNode } from "react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

// Carte d'accès Marka : titre très grand très gras, champs et boutons 56 px,
// ombre vivante au curseur, un bouton principal plein par écran.
export function AuthCard({ title, description, children, footer }: { title: string; description?: string; children: ReactNode; footer?: ReactNode }) {
  return (
    <Card className="marka-auth-card marka-living-shadow w-full max-w-xl rounded-3xl border-emerald-900/10 bg-white/95 shadow-2xl shadow-emerald-900/15 backdrop-blur [&_button]:min-h-14 [&_button]:rounded-2xl [&_button]:px-6 [&_button]:text-base [&_button]:font-black [&_input]:h-14 [&_input]:rounded-2xl [&_input]:px-4 [&_input]:text-base [&_label]:text-base [&_label]:font-bold">
      <CardHeader className="gap-2 px-6 pt-7 sm:px-9 sm:pt-9">
        <span className="marka-auth-bar mb-1 h-2 w-16 rounded-full bg-gradient-to-r from-emerald-600 to-amber-400" aria-hidden="true" />
        <CardTitle className="text-4xl leading-[1.05] font-black tracking-tight text-balance sm:text-5xl">{title}</CardTitle>
        {description && <CardDescription className="text-base font-medium sm:text-lg">{description}</CardDescription>}
      </CardHeader>
      <CardContent className="grid gap-5 px-6 pb-7 sm:px-9 sm:pb-9">
        {children}
        {footer && <div className="text-center text-base font-medium text-muted-foreground">{footer}</div>}
      </CardContent>
    </Card>
  );
}
