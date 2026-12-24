"use client";

import { useState, type ReactNode } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useFormatter, useLocale, useTranslations } from "next-intl";
import { FileArchive, FileText, Layers, Link2, Loader2, Lock, Package, PackageCheck, RotateCcw } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ButtonLink } from "@/components/common/button-link";
import { CreditCost } from "@/components/common/credit-cost";
import { EmptyState } from "@/components/common/empty-state";
import { Field } from "@/components/common/field";
import { JobProgress } from "@/components/common/job-progress";
import { KitView } from "@/components/kit/kit-view";
import { BrandTextsCard } from "@/components/kit/brand-texts-card";
import { SocialKitSection } from "@/components/kit/social-kit-section";
import { MockupGallery } from "@/components/logos/mockup-gallery";
import { CommentsPanel } from "@/components/projects/comments-panel";
import { useApiErrorToast } from "@/hooks/use-api-error";
import { useJob } from "@/hooks/use-job";
import { useProject } from "@/hooks/use-project";
import { useCredits } from "@/hooks/use-workspace";
import { api } from "@/lib/api";
import { slugify } from "@/lib/format";
import { qk } from "@/lib/query-keys";
import { downloadBlob } from "@/lib/render/export";
import { buildKitZip } from "@/lib/render/kit-zip";
import type { BrandKit } from "@/lib/types";
import { cn } from "@/lib/utils";
import { ComingSoon } from "@/components/common/coming-soon";

const delay = (ms: number) => ({ animationDelay: `${ms}ms` });

/** Les liens signés de l'API valent 15 min : la liste est relue avant leur expiration. */
const KIT_REFRESH_MS = 10 * 60_000;

export default function KitPage() {
  return api.isAvailable("brandKits") ? <KitContent /> : <KitComingSoon />;
}

function KitComingSoon() {
  const t = useTranslations("kit");
  return <ComingSoon feature="brandKits" title={t("title")} />;
}

/** Lien de téléchargement : URL signée de l'API (nouvel onglet) ou page interne (mode simulé). */
function FileLink({ href, children, variant = "outline", className }: { href: string; children: ReactNode; variant?: "outline" | "default"; className?: string }) {
  if (/^https?:\/\//.test(href)) {
    return (
      <a href={href} target="_blank" rel="noopener noreferrer" className={cn(buttonVariants({ variant }), className)}>
        {children}
      </a>
    );
  }
  return (
    <ButtonLink href={href} variant={variant} className={className}>
      {children}
    </ButtonLink>
  );
}

/** Date choisie (AAAA-MM-JJ) : le lien reste valable jusqu'à la fin de cette journée. */
function endOfDay(date: string) {
  return new Date(`${date}T23:59:59`).toISOString();
}

function KitHeader({ count, current, action }: { count: number; current?: number; action?: ReactNode }) {
  const t = useTranslations("kit");
  return (
    <header className="marka-rise mb-8 flex flex-wrap items-end justify-between gap-5">
      <div className="min-w-0">
        <p className="inline-flex items-center gap-2 rounded-full bg-primary/10 px-4 py-2 text-sm font-black text-primary">
          <PackageCheck className="size-4" aria-hidden="true" />
          {t("heroBadge")}
        </p>
        <h1 className="mt-4 max-w-3xl text-4xl font-black tracking-tight sm:text-5xl">{t("heroTitle")}</h1>
        <p className="mt-3 max-w-2xl text-lg text-muted-foreground">{t("description")}</p>
        {count > 0 && (
          <p className="mt-3 flex flex-wrap items-center gap-2 text-base font-black text-primary">
            {t("count", { count })}
            {current !== undefined && (
              <span className="rounded-full bg-amber-400/20 px-3 py-1 text-sm font-black text-amber-700 dark:text-amber-300">
                {t("version", { version: current })} · {t("current")}
              </span>
            )}
          </p>
        )}
      </div>
      {action}
    </header>
  );
}

function KitContent() {
  const t = useTranslations("kit");
  const format = useFormatter();
  const locale = useLocale();
  const queryClient = useQueryClient();
  const onError = useApiErrorToast();
  const { project, pid, can } = useProject();
  const credits = useCredits();
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [guideJob, setGuideJob] = useState<string | null>(null);
  const [zipJob, setZipJob] = useState<string | null>(null);
  const [zipping, setZipping] = useState(false);
  const [password, setPassword] = useState("");
  const [expires, setExpires] = useState("");

  const { data: kits = [] } = useQuery({
    queryKey: qk.brandKits(pid),
    queryFn: () => api.brandKits.list(pid),
    refetchInterval: KIT_REFRESH_MS,
  });
  const { data: logos = [] } = useQuery({ queryKey: qk.logos(pid), queryFn: () => api.logos.list(pid) });
  const { data: signatures = [] } = useQuery({ queryKey: qk.signatures(pid), queryFn: () => api.signatures.list(pid) });
  const kit = kits.find((k) => k.id === selectedId) ?? kits[0] ?? null;
  const invalidate = [qk.brandKits(pid)];
  const guide = useJob(guideJob, { invalidate });
  const zip = useJob(zipJob, { invalidate });

  const onCreated = (created: BrandKit, message: string) => {
    toast.success(message);
    setSelectedId(created.id);
    queryClient.invalidateQueries({ queryKey: qk.brandKits(pid) });
    queryClient.invalidateQueries({ queryKey: qk.project(pid) });
  };
  const create = useMutation({
    mutationFn: () => api.brandKits.create(pid),
    onSuccess: (created) => onCreated(created, t("created", { version: created.version })),
    onError,
  });
  const restore = useMutation({
    mutationFn: (kid: string) => api.brandKits.restore(kid),
    onSuccess: (created) => onCreated(created, t("restored", { version: created.restoredFrom ?? "", newVersion: created.version })),
    onError,
  });
  const share = useMutation({
    mutationFn: (enabled: boolean) =>
      api.brandKits.share(kit!.id, {
        enabled,
        // Révocation : ne rien envoyer des champs du formulaire, couper le
        // lien ne doit jamais dépendre d'un mot de passe ou d'une date périmés.
        password: enabled ? password.trim() || undefined : undefined,
        expiresAt: enabled && expires ? endOfDay(expires) : null,
      }),
    onSuccess: (updated) => {
      toast.success(t("shareUpdated"));
      setPassword("");
      queryClient.setQueryData<BrandKit[]>(qk.brandKits(pid), (list) => list?.map((k) => (k.id === updated.id ? updated : k)));
    },
    onError,
  });

  const startGuide = () =>
    api.brandKits.generateGuide(kit!.id, crypto.randomUUID()).then(({ jobId }) => {
      setGuideJob(jobId);
      toast.info(t("jobQueued"));
    }, onError);
  const startZip = () =>
    api.brandKits.generateZip(kit!.id).then(({ jobId }) => {
      setZipJob(jobId);
      toast.info(t("jobQueued"));
    }, onError);

  const name = project?.chosenName?.value ?? project?.title ?? "";
  const isFree = credits.data?.planCode === "FREE";
  const canEdit = can("content.edit");
  // Le serveur juge le mot de passe trimé (4 à 100) : le bouton aussi,
  // sinon «  ab  » semble valide puis est refusé à l'envoi.
  const trimmedPassword = password.trim();
  const passwordInvalid = trimmedPassword.length > 0 && (trimmedPassword.length < 4 || trimmedPassword.length > 100);
  const shareUrl = kit?.shareToken && typeof window !== "undefined" ? `${window.location.origin}${locale === "fr" ? "" : `/${locale}`}/kit/${kit.shareToken}` : null;
  const today = new Date().toISOString().slice(0, 10);

  // Mode simulé : l'archive est assemblée dans le navigateur.
  const buildClientZip = async () => {
    if (!kit) return;
    setZipping(true);
    try {
      const logo = kit.logoSpec;
      const blob = await buildKitZip(kit, {
        projectName: kit.name ?? name,
        signatures,
        brand: { name: kit.name ?? name, slogan: kit.slogan ?? undefined, logoUrl: null, primary: logo?.colors.primary ?? "#0f766e", secondary: logo?.colors.secondary ?? "#f59e0b" },
      });
      downloadBlob(blob, `kit-${slugify(kit.name ?? name) || "marque"}-v${kit.version}.zip`);
    } catch (error) {
      onError(error);
    } finally {
      setZipping(false);
    }
  };

  if (!kits.length) {
    return (
      <>
        <KitHeader count={0} />
        <EmptyState
          icon={Package}
          title={t("empty")}
          description={logos.length ? t("emptyBody") : t("noLogo")}
          action={
            canEdit &&
            (logos.length ? (
              <Button onClick={() => create.mutate()} disabled={create.isPending} className="marka-living-shadow h-14 rounded-full px-7 text-base font-black">
                {t("create")}
              </Button>
            ) : (
              <ButtonLink href={`/app/projets/${pid}/logos`} className="marka-living-shadow h-14 rounded-full px-7 text-base font-black">
                {t("logo")}
              </ButtonLink>
            ))
          }
        />
      </>
    );
  }

  return (
    <>
      <KitHeader
        count={kits.length}
        current={kits[0]?.version}
        action={
          canEdit && (
            <Button onClick={() => create.mutate()} disabled={create.isPending} className="marka-living-shadow h-14 rounded-full px-7 text-base font-black">
              <Layers className="size-5" />
              {t("create")}
            </Button>
          )
        }
      />
      <div className="grid gap-6 lg:grid-cols-[1fr_320px]">
        <div className="grid min-w-0 content-start gap-6">
          {kit && <KitView kit={kit} projectName={name} acronym={project?.chosenName?.acronym} meaning={project?.chosenName?.meaning} />}
          {kit?.logoSpec && !kit.logoSvg && <div className="marka-rise" style={delay(300)}><MockupGallery spec={kit.logoSpec} canDownload={can("export.download")} isFree={isFree} /></div>}
          {kit?.logoSpec && !kit.logoSvg && <div className="marka-rise" style={delay(360)}><SocialKitSection spec={kit.logoSpec} name={kit.name ?? name} canDownload={can("export.download")} isFree={isFree} /></div>}
          {kit && <div className="marka-rise" style={delay(420)}><BrandTextsCard name={kit.name ?? name} slogan={kit.slogan} mission={kit.mission} devise={kit.devise} brief={project?.brief} /></div>}
          {kit && <div className="marka-rise" style={delay(480)}><CommentsPanel pid={pid} targetType="KIT" targetId={kit.id} /></div>}
        </div>
        <div className="grid content-start gap-6">
          <section className="marka-rise rounded-[2rem] border bg-card p-6 shadow-sm" style={delay(180)} aria-label={t("versions")}>
            <h2 className="mb-4 text-2xl font-black tracking-tight">{t("versions")}</h2>
            <div className="grid gap-2.5">
              {kits.map((k, index) => (
                <div key={k.id} style={delay(220 + index * 60)} className={cn("marka-pop flex items-center gap-1 rounded-2xl border-2 transition duration-200 hover:-translate-y-0.5 motion-reduce:transition-none motion-reduce:hover:translate-y-0", kit?.id === k.id ? "border-primary bg-primary/5" : "hover:bg-muted")}>
                  <button type="button" onClick={() => setSelectedId(k.id)} aria-pressed={kit?.id === k.id} className="min-h-16 min-w-0 flex-1 px-4 py-3 text-left">
                    <span className="flex items-center gap-2 text-base font-black">
                      {t("version", { version: k.version })}
                      {index === 0 && <Badge variant="secondary">{t("current")}</Badge>}
                    </span>
                    <span className="mt-0.5 block text-sm text-muted-foreground">
                      {k.restoredFrom ? t("restoredFrom", { version: k.restoredFrom }) : t("createdAt", { date: format.dateTime(new Date(k.createdAt), { dateStyle: "medium" }) })}
                    </span>
                  </button>
                  {canEdit && index > 0 && (
                    <Button
                      variant="ghost"
                      size="icon"
                      className="mr-2 size-11 shrink-0 rounded-full"
                      onClick={() => restore.mutate(k.id)}
                      disabled={restore.isPending}
                      aria-label={`${t("restore")} — ${t("version", { version: k.version })}`}
                      title={t("restore")}
                    >
                      <RotateCcw />
                    </Button>
                  )}
                </div>
              ))}
            </div>
          </section>

          {kit && can("export.download") && (
            <section className="marka-rise rounded-[2rem] border bg-card p-6 shadow-sm" style={delay(260)} aria-label={t("deliverables")}>
              <h2 className="text-2xl font-black tracking-tight">{t("deliverables")}</h2>
              <p className="mt-2 text-sm text-muted-foreground">{t("asyncNote")}</p>
              <div className="mt-5 grid gap-6">
                <div className="grid gap-2">
                  <p className="flex items-center gap-2.5 text-lg font-black">
                    <span className="flex size-10 items-center justify-center rounded-full bg-primary/10 text-primary"><FileText className="size-5" aria-hidden="true" /></span>
                    {t("guide")}
                  </p>
                  <p className="text-base text-muted-foreground">{t("guideBody")}</p>
                  {kit.guidePdfUrl ? (
                    <div className="flex flex-wrap items-center gap-2">
                      <FileLink href={kit.guidePdfUrl} variant="default" className="marka-living-shadow h-14 rounded-full px-6 text-base font-black">{t("openGuide")}</FileLink>
                      {canEdit && (
                        <Button variant="ghost" onClick={startGuide} disabled={guide.running} className="h-11 rounded-full px-4 text-base font-bold">
                          {t("regenerate")}
                        </Button>
                      )}
                    </div>
                  ) : (
                    <div className="flex items-center gap-3">
                      <Button onClick={startGuide} disabled={guide.running || isFree || !canEdit} className="marka-living-shadow h-14 rounded-full px-6 text-base font-black">
                        {t("generateGuide")}
                      </Button>
                      <CreditCost cost={kit.guideCost} />
                    </div>
                  )}
                  {isFree && <p className="text-sm text-muted-foreground">{t("guideFree")}</p>}
                  <JobProgress event={guide.event} running={guide.running} />
                </div>
                <div className="grid gap-2 border-t pt-4">
                  <p className="flex items-center gap-2.5 text-lg font-black">
                    <span className="flex size-10 items-center justify-center rounded-full bg-amber-400/20 text-amber-700 dark:text-amber-300"><FileArchive className="size-5" aria-hidden="true" /></span>
                    {t("zip")}
                  </p>
                  <p className="text-base text-muted-foreground">{t("zipBody")}</p>
                  {kit.zipUrl === "client" ? (
                    <Button onClick={buildClientZip} disabled={zipping} className="marka-living-shadow h-14 rounded-full px-6 text-base font-black">
                      {zipping && <Loader2 className="animate-spin" />}
                      {zipping ? t("preparing") : t("downloadZip")}
                    </Button>
                  ) : kit.zipUrl ? (
                    <div className="flex flex-wrap items-center gap-2">
                      <FileLink href={kit.zipUrl} variant="default" className="marka-living-shadow h-14 rounded-full px-6 text-base font-black">
                        {t("downloadZip")}
                      </FileLink>
                      {canEdit && (
                        <Button variant="ghost" onClick={startZip} disabled={zip.running} className="h-11 rounded-full px-4 text-base font-bold">
                          {t("regenerate")}
                        </Button>
                      )}
                    </div>
                  ) : (
                    <Button onClick={startZip} disabled={zip.running || !can("export.download")} className="marka-living-shadow h-14 rounded-full px-6 text-base font-black">
                      {t("generateZip")}
                    </Button>
                  )}
                  {isFree && <p className="text-sm text-muted-foreground">{t("zipFree")}</p>}
                  <JobProgress event={zip.event} running={zip.running} />
                </div>
                {isFree && (
                  <ButtonLink href="/app/facturation" className="h-14 rounded-full px-6 text-base font-black">
                    {t("upgrade")}
                  </ButtonLink>
                )}
              </div>
            </section>
          )}

          {kit && canEdit && (
            <section className="marka-rise rounded-[2rem] border bg-card p-6 shadow-sm" style={delay(340)} aria-label={t("share")}>
              <h2 className="flex items-center gap-2.5 text-2xl font-black tracking-tight">
                <span className="flex size-10 items-center justify-center rounded-full bg-primary/10 text-primary"><Link2 className="size-5" aria-hidden="true" /></span>
                {t("share")}
              </h2>
              <p className="mt-2 text-base text-muted-foreground">{t("shareBody")}</p>
              <div className="mt-5 grid gap-4">
                {shareUrl ? (
                  <>
                    <Input value={shareUrl} readOnly aria-label={t("share")} onFocus={(e) => e.target.select()} className="h-14 rounded-full px-5 text-base" />
                    {kit.hasPassword && (
                      <p className="inline-flex w-fit items-center gap-1.5 rounded-full bg-amber-400/20 px-3 py-1.5 text-sm font-black text-amber-700 dark:text-amber-300">
                        <Lock className="size-4" aria-hidden="true" />
                        {t("protected")}
                      </p>
                    )}
                    {kit.shareExpiresAt && <p className="text-sm font-semibold text-muted-foreground">{format.dateTime(new Date(kit.shareExpiresAt), { dateStyle: "long" })}</p>}
                    <div className="flex gap-2">
                      <Button onClick={() => navigator.clipboard.writeText(shareUrl).then(() => toast.success(t("shareCopied")))} className="h-12 flex-1 rounded-full px-5 text-base font-black">
                        {t("shareCopy")}
                      </Button>
                      <Button variant="outline" onClick={() => share.mutate(false)} disabled={share.isPending} className="h-12 flex-1 rounded-full px-5 text-base font-black">
                        {t("shareDisable")}
                      </Button>
                    </div>
                  </>
                ) : (
                  <>
                    <Field label={t("sharePassword")} htmlFor="share-password" hint={t("sharePasswordHint")} error={passwordInvalid ? t("sharePasswordHint") : undefined}>
                      <Input className="h-14 rounded-full px-5 text-base" id="share-password" type="password" autoComplete="new-password" aria-invalid={passwordInvalid || undefined} value={password} onChange={(e) => setPassword(e.target.value)} />
                    </Field>
                    <Field label={t("shareExpires")} htmlFor="share-expires">
                      <Input className="h-14 rounded-full px-5 text-base" id="share-expires" type="date" min={today} value={expires} onChange={(e) => setExpires(e.target.value)} />
                    </Field>
                    <Button onClick={() => share.mutate(true)} disabled={share.isPending || passwordInvalid} className="marka-living-shadow h-14 w-full rounded-full px-6 text-base font-black">
                      {t("shareEnable")}
                    </Button>
                  </>
                )}
              </div>
            </section>
          )}
        </div>
      </div>
    </>
  );
}
