import { getTranslations } from "next-intl/server";

/** Squelette coloré du main IA pendant le chargement — jamais d'écran vide. */
export default async function IaLoading() {
  const t = await getTranslations("common");
  return (
    <div aria-busy="true" className="mx-auto w-full max-w-3xl px-4 py-10">
      <span role="status" className="sr-only">
        {t("loading")}
      </span>
      <div className="mx-auto h-9 w-64 animate-pulse rounded-full bg-emerald-200/70 motion-reduce:animate-none dark:bg-emerald-900/60" />
      <div className="mx-auto mt-4 h-4 w-80 max-w-full animate-pulse rounded-full bg-amber-200/80 motion-reduce:animate-none dark:bg-amber-900/50" />
      <div className="mt-10 grid grid-cols-2 gap-4 sm:grid-cols-4">
        {["bg-emerald-200/70", "bg-amber-200/80", "bg-teal-200/70", "bg-orange-200/70"].map(
          (tone, i) => (
            <div
              key={tone}
              style={{ animationDelay: `${i * 120}ms` }}
              className={`aspect-square animate-pulse rounded-3xl ${tone} motion-reduce:animate-none dark:opacity-40`}
            />
          ),
        )}
      </div>
      <div className="mt-10 h-14 animate-pulse rounded-full bg-emerald-100 motion-reduce:animate-none dark:bg-emerald-950" />
    </div>
  );
}
