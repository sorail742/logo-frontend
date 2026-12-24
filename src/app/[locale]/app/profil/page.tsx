"use client";

import { useEffect, useState, type CSSProperties } from "react";
import { useMutation } from "@tanstack/react-query";
import { useTranslations } from "next-intl";
import { BadgeCheck, Check, Download, MailWarning, ShieldCheck, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { usePathname, useRouter } from "@/i18n/navigation";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Field } from "@/components/common/field";
import { NativeSelect } from "@/components/common/native-select";
import { useApiErrorToast } from "@/hooks/use-api-error";
import { api } from "@/lib/api";
import { useSessionStore } from "@/stores/session";

const HEALTH_KEYS = ["name", "contact", "verified", "totp", "avatar"] as const;
const delay = (ms: number) => ({ "--d": `${ms}ms` }) as CSSProperties;

/** Nombre qui compte jusqu'au vrai score serveur, figé si mouvement réduit. */
function useCountUp(target: number) {
  const [value, setValue] = useState(target);
  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      const frame = requestAnimationFrame(() => setValue(target));
      return () => cancelAnimationFrame(frame);
    }
    let frame = 0;
    const start = performance.now();
    const tick = (now: number) => {
      const progress = Math.min(1, (now - start) / 1100);
      setValue(Math.round(target * (1 - Math.pow(1 - progress, 3))));
      if (progress < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [target]);
  return value;
}

function ProfileForm() {
  const t = useTranslations("app.profile");
  const tc = useTranslations("common.actions");
  const router = useRouter();
  const pathname = usePathname();
  const onError = useApiErrorToast();
  const user = useSessionStore((s) => s.user);
  const setUser = useSessionStore((s) => s.setUser);
  // Monté par ProfilePage une fois l'utilisateur connu.
  const [fullName, setFullName] = useState(user?.fullName ?? "");
  const [locale, setLocale] = useState(user?.locale ?? "fr");
  const [country, setCountry] = useState(user?.country ?? "GN");
  const [totp, setTotp] = useState<{ secret: string; otpauthUrl: string } | null>(null);
  const [code, setCode] = useState("");
  const [backupCodes, setBackupCodes] = useState<string[] | null>(null);

  const save = useMutation({
    mutationFn: () => api.me.update({ fullName: fullName.trim().replace(/\s+/g, " "), locale, country }),
    onSuccess: (updated) => {
      setUser(updated);
      toast.success(t("saved"));
      if (updated.locale !== user?.locale) router.replace(pathname, { locale: updated.locale as "fr" | "en" });
    },
    onError,
  });
  const verify = useMutation({
    mutationFn: () => api.auth.verify2fa(code),
    onSuccess: async ({ backupCodes }) => {
      setBackupCodes(backupCodes);
      setTotp(null);
      setUser(await api.me.get());
    },
    onError,
  });
  const remove = useMutation({
    mutationFn: api.me.remove,
    onSuccess: () => {
      toast.success(t("deleted"));
      setUser(null);
      router.replace("/");
    },
    onError,
  });

  const health = user?.accountHealth;
  const score = health?.score ?? 0;
  const shownScore = useCountUp(score);

  if (!user) return null;

  const dirty =
    fullName.trim().replace(/\s+/g, " ") !== user.fullName || locale !== user.locale || country !== user.country;
  const initials = user.fullName
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase())
    .join("") || "M";
  const memberSince = user.createdAt
    ? new Intl.DateTimeFormat(locale, { day: "numeric", month: "long", year: "numeric" }).format(
        new Date(user.createdAt),
      )
    : null;
  const circumference = 2 * Math.PI * 52;

  return (
    <div className="mx-auto grid max-w-4xl gap-5">
      {/* Carte d'identité vivante : la personne d'abord, en très grand. */}
      <section className="marka-profile-in relative overflow-hidden rounded-3xl bg-gradient-to-br from-emerald-950 via-emerald-900 to-emerald-700 p-6 text-white shadow-2xl sm:p-9">
        <div aria-hidden="true" className="marka-aurora absolute -top-24 -right-16 size-72 rounded-full bg-amber-400/25 blur-3xl" />
        <div aria-hidden="true" className="marka-aurora absolute -bottom-32 left-1/3 size-72 rounded-full bg-emerald-400/25 blur-3xl" />
        <div className="relative grid items-center gap-7 md:grid-cols-[1fr_auto]">
          <div className="flex flex-wrap items-center gap-6">
            <div className="relative shrink-0">
              <svg aria-hidden="true" viewBox="0 0 120 120" className="marka-avatar-ring absolute -inset-2 size-[calc(100%+1rem)] text-amber-300/80">
                <circle cx="60" cy="60" r="56" fill="none" stroke="currentColor" strokeWidth="2.5" strokeDasharray="4 9" strokeLinecap="round" />
              </svg>
              {user.avatarUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={user.avatarUrl} alt="" className="marka-avatar size-28 rounded-full object-cover ring-4 ring-white/25 sm:size-32" />
              ) : (
                <div aria-hidden="true" className="marka-avatar grid size-28 place-items-center rounded-full bg-gradient-to-br from-amber-300 to-amber-500 text-5xl font-black text-emerald-950 ring-4 ring-white/25 sm:size-32">
                  {initials}
                </div>
              )}
            </div>
            <div className="min-w-0">
              <p className="inline-flex items-center gap-2 rounded-full bg-white/12 px-3.5 py-1.5 text-sm font-bold">
                <span aria-hidden="true" className="size-2 rounded-full bg-amber-300" />
                {t("kicker")}
              </p>
              <h1 className="mt-3 text-4xl leading-none font-black tracking-tight break-words sm:text-5xl">
                {user.fullName || t("title")}
              </h1>
              <p className="mt-3 text-base font-medium text-emerald-50/90">{t("subtitle")}</p>
              <div className="mt-4 flex flex-wrap gap-2 text-sm font-bold">
                {user.email && <span className="rounded-full bg-white/12 px-3.5 py-1.5 break-all">{user.email}</span>}
                {memberSince && (
                  <span className="rounded-full bg-white/12 px-3.5 py-1.5">{t("memberSince", { date: memberSince })}</span>
                )}
                <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-300 px-3.5 py-1.5 text-emerald-950">
                  {user.emailVerifiedAt ? <BadgeCheck className="size-4" aria-hidden="true" /> : <MailWarning className="size-4" aria-hidden="true" />}
                  {user.emailVerifiedAt ? t("emailVerified") : t("emailUnverified")}
                </span>
              </div>
            </div>
          </div>

          {/* Anneau de complétude : score calculé par le serveur, jamais inventé. */}
          {health && (
            <div className="justify-self-start md:justify-self-end">
              <div className="relative size-36">
                <svg viewBox="0 0 120 120" className="size-36 -rotate-90" role="img" aria-label={`${t("health")} : ${score} %`}>
                  <circle cx="60" cy="60" r="52" fill="none" stroke="rgba(255,255,255,.18)" strokeWidth="10" />
                  <circle
                    cx="60"
                    cy="60"
                    r="52"
                    fill="none"
                    stroke="#fbbf24"
                    strokeWidth="10"
                    strokeLinecap="round"
                    strokeDasharray={circumference}
                    strokeDashoffset={circumference * (1 - score / 100)}
                    className="marka-health-ring"
                    style={{ "--from": circumference, "--to": circumference * (1 - score / 100) } as CSSProperties}
                  />
                </svg>
                <div className="absolute inset-0 grid place-items-center text-center">
                  <div>
                    <p className="text-4xl font-black tabular-nums">{shownScore} %</p>
                    <p className="px-4 text-xs font-bold text-emerald-50/85">{t("health")}</p>
                  </div>
                </div>
              </div>
              <ul className="mt-4 grid gap-1.5 text-sm font-semibold">
                {HEALTH_KEYS.map((key, index) => {
                  const done = !health.missing.includes(key);
                  return (
                    <li key={key} style={delay(350 + index * 70)} className={`marka-check-in flex items-center gap-2 ${done ? "" : "text-emerald-50/55"}`}>
                      <span aria-hidden="true" className={`grid size-5 place-items-center rounded-full ${done ? "bg-amber-300 text-emerald-950" : "bg-white/15"}`}>
                        {done && <Check className="size-3.5" strokeWidth={3.5} />}
                      </span>
                      {t(`checks.${key}`)}
                    </li>
                  );
                })}
              </ul>
              <p className="mt-3 max-w-56 text-xs font-medium text-emerald-50/75">{t("healthBody")}</p>
            </div>
          )}
        </div>
      </section>

      <Card className="marka-profile-in marka-living-shadow" style={delay(90)}>
        <CardHeader>
          <CardTitle className="text-2xl font-black tracking-tight">{t("identity")}</CardTitle>
          <CardDescription className="text-base">{t("identityBody")}</CardDescription>
        </CardHeader>
        <CardContent>
          <form
            className="grid gap-5"
            onSubmit={(event) => {
              event.preventDefault();
              save.mutate();
            }}
          >
            <Field label={t("fullName")} htmlFor="profile-name">
              <Input id="profile-name" className="h-14 text-base font-semibold" value={fullName} onChange={(e) => setFullName(e.target.value)} autoComplete="name" />
            </Field>
            <Field label={t("email")} htmlFor="profile-email">
              <Input id="profile-email" className="h-14 text-base" value={user.email ?? ""} disabled />
            </Field>
            <div className="grid gap-5 sm:grid-cols-2">
              <Field label={t("language")} htmlFor="profile-locale">
                <NativeSelect id="profile-locale" className="[&>select]:h-14 [&>select]:px-4 [&>select]:text-base [&>select]:font-semibold" value={locale} onChange={(e) => setLocale(e.target.value)}>
                  <option value="fr">Français</option>
                  <option value="en">English</option>
                </NativeSelect>
              </Field>
              <Field label={t("country")} htmlFor="profile-country">
                <NativeSelect id="profile-country" className="[&>select]:h-14 [&>select]:px-4 [&>select]:text-base [&>select]:font-semibold" value={country} onChange={(e) => setCountry(e.target.value)}>
                  {["GN", "SN", "ML", "CI", "SL", "LR", "FR", "BE", "CA", "US"].map((code) => (
                    <option key={code} value={code}>
                      {new Intl.DisplayNames([locale], { type: "region" }).of(code)}
                    </option>
                  ))}
                </NativeSelect>
              </Field>
            </div>
            <div className="flex flex-wrap items-center justify-end gap-3">
              {dirty && (
                <span className="inline-flex items-center gap-2 text-sm font-bold text-amber-700 dark:text-amber-300">
                  <span aria-hidden="true" className="size-2 animate-pulse rounded-full bg-amber-500" />
                  {t("unsaved")}
                </span>
              )}
              <Button type="submit" className="marka-profile-cta h-14 px-8 text-base font-black" disabled={save.isPending || !dirty}>
                {tc("save")}
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>

      <Card className="marka-profile-in marka-living-shadow" style={delay(170)}>
        <CardHeader>
          <CardTitle className="flex flex-wrap items-center gap-3 text-2xl font-black tracking-tight">
            <span className="grid size-12 place-items-center rounded-2xl bg-emerald-700/10 text-emerald-700 dark:text-emerald-300">
              <ShieldCheck className="marka-shield size-7" aria-hidden="true" />
            </span>
            {t("security")}
            <Badge variant={user.totpEnabled ? "default" : "secondary"} className="px-3 py-1 text-sm font-bold">
              {t("twoFactor")} : {user.totpEnabled ? t("twoFactorOn") : t("twoFactorOff")}
            </Badge>
          </CardTitle>
          <CardDescription className="text-base">
            {t("securityBody")} {t("twoFactorRequired")}
          </CardDescription>
        </CardHeader>
        <CardContent className="grid gap-4">
          {backupCodes && (
            <div className="rounded-2xl bg-muted p-5">
              <p className="mb-3 text-base font-black">{t("backupCodes")}</p>
              <ul className="grid grid-cols-2 gap-2 font-mono text-base font-bold sm:grid-cols-4">
                {backupCodes.map((c, index) => (
                  <li key={c} style={delay(index * 60)} className="marka-check-in rounded-lg bg-background px-3 py-2 text-center">
                    {c}
                  </li>
                ))}
              </ul>
            </div>
          )}
          {!user.totpEnabled && !totp && (
            <Button className="marka-profile-cta h-14 justify-self-start px-8 text-base font-black" onClick={() => api.auth.setup2fa().then(setTotp, onError)}>
              <ShieldCheck className="size-5" aria-hidden="true" />
              {t("enable2fa")} : {t("twoFactor")}
            </Button>
          )}
          {totp && (
            <>
              <p className="text-base font-medium">{t("scan")}</p>
              <Field label={t("secret")}>
                <code className="rounded-xl bg-muted px-4 py-3 font-mono text-base font-bold break-all">{totp.secret}</code>
              </Field>
              <div className="flex flex-wrap gap-3">
                <Input
                  className="h-14 max-w-56 text-center font-mono text-2xl font-black tracking-[0.35em]"
                  value={code}
                  onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  aria-label={t("code")}
                  placeholder="123456"
                />
                <Button className="marka-profile-cta h-14 px-8 text-base font-black" onClick={() => verify.mutate()} disabled={code.length !== 6 || verify.isPending}>
                  {t("verify")}
                </Button>
              </div>
            </>
          )}
        </CardContent>
      </Card>

      <Card className="marka-profile-in marka-living-shadow" style={delay(250)}>
        <CardHeader>
          <CardTitle className="text-2xl font-black tracking-tight">{t("data")}</CardTitle>
          <CardDescription className="text-base">{t("dataBody")}</CardDescription>
        </CardHeader>
        <CardContent className="flex flex-wrap gap-3">
          <Button
            variant="outline"
            className="marka-profile-cta h-14 px-7 text-base font-black"
            onClick={() =>
              api.me.exportData().then(({ url }) => {
                const link = document.createElement("a");
                link.href = url;
                link.download = "mes-donnees.json";
                link.click();
              }, onError)
            }
          >
            <Download className="size-5" aria-hidden="true" />
            {t("export")}
          </Button>
          <Button
            variant="destructive"
            className="marka-profile-cta h-14 px-7 text-base font-black"
            onClick={() => window.confirm(t("deleteConfirm")) && remove.mutate()}
            disabled={remove.isPending}
          >
            <Trash2 className="size-5" aria-hidden="true" />
            {t("delete")}
          </Button>
        </CardContent>
      </Card>
    </div>
  );
}

export default function ProfilePage() {
  const userId = useSessionStore((s) => s.user?.id);
  if (!userId) return null;
  return <ProfileForm key={userId} />;
}
