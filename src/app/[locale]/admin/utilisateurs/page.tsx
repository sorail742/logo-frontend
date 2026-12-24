"use client";

import { useDeferredValue, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useFormatter, useTranslations } from "next-intl";
import { toast } from "sonner";
import { Ban, Check, Coins, KeyRound, RefreshCw, Search, ShieldCheck, TriangleAlert, UserCheck, Users } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Field } from "@/components/common/field";
import { useApiErrorToast } from "@/hooks/use-api-error";
import { api } from "@/lib/api";
import { canAdmin, outranks } from "@/lib/permissions";
import type { CreditRequest, PlatformRole } from "@/lib/types";
import { qk } from "@/lib/query-keys";
import { cn } from "@/lib/utils";
import { useSessionStore } from "@/stores/session";

type StatusFilter = "all" | "active" | "suspended";
const ROLES: PlatformRole[] = ["USER", "SUPPORT", "ADMIN", "SUPER_ADMIN"];

function initials(name: string) {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]!.toUpperCase())
    .join("") || "?";
}

function FilterPill({
  active,
  onClick,
  children,
}: {
  active: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={onClick}
      className={cn(
        "min-h-14 rounded-full border-2 px-5 text-base font-black transition duration-200 motion-reduce:transition-none",
        active
          ? "border-primary bg-primary text-primary-foreground shadow-lg shadow-primary/25"
          : "border-border bg-card text-foreground hover:border-primary/50 hover:text-primary",
      )}
    >
      {children}
    </button>
  );
}

export default function AdminUsersPage() {
  const t = useTranslations("admin.users");
  const ta = useTranslations("admin");
  const tr = useTranslations("common.roles");
  const format = useFormatter();
  const queryClient = useQueryClient();
  const onError = useApiErrorToast();
  const role = useSessionStore((s) => s.user?.role);
  const [q, setQ] = useState("");
  const query = useDeferredValue(q).trim().replace(/\s+/g, " ");
  const [status, setStatus] = useState<StatusFilter>("all");
  const [roleFilter, setRoleFilter] = useState<PlatformRole | "ALL">("ALL");
  const [workspaceId, setWorkspaceId] = useState("");
  const [delta, setDelta] = useState("");
  const [reason, setReason] = useState("");
  const actorId = useSessionStore((s) => s.user?.id);
  // Suspension et 2FA : admin, sur un rang inférieur. Crédits : l'admin applique, le support propose.
  const canManage = canAdmin("users.manage", role);
  const canAdjust = canAdmin("credits.adjust", role);
  const canRequest = canAdmin("credits.request", role);
  const filtered = query !== "" || status !== "all" || roleFilter !== "ALL";

  const {
    data: users = [],
    isPending,
    isError,
    refetch,
  } = useQuery({
    queryKey: qk.admin("users", `${query}|${status}|${roleFilter}`),
    queryFn: () =>
      api.admin.users({
        q: query || undefined,
        role: roleFilter === "ALL" ? undefined : roleFilter,
        suspended: status === "all" ? undefined : status === "suspended",
      }),
  });
  const update = useMutation({
    mutationFn: ({ uid, patch }: { uid: string; patch: { suspended?: boolean; reset2fa?: boolean } }) => api.admin.updateUser(uid, patch),
    onSuccess: () => {
      toast.success(t("updated"));
      queryClient.invalidateQueries({ queryKey: ["admin", "users"] });
    },
    onError,
  });
  const { data: requests = [] } = useQuery({ queryKey: qk.admin("credit-requests"), queryFn: () => api.admin.creditRequests(), enabled: canRequest });
  const refreshRequests = () => queryClient.invalidateQueries({ queryKey: qk.admin("credit-requests") });
  const adjust = useMutation({
    mutationFn: () => {
      const input = { workspaceId: workspaceId.trim(), delta: Number(delta), reason: reason.trim().replace(/\s+/g, " ") };
      return canAdjust ? api.admin.adjustCredits(input) : api.admin.requestCredits(input).then(() => undefined);
    },
    onSuccess: () => {
      toast.success(canAdjust ? t("adjusted") : t("requested"));
      setDelta("");
      setReason("");
      refreshRequests();
    },
    onError,
  });
  const decide = useMutation({
    mutationFn: ({ id, approve }: { id: string; approve: boolean }) => api.admin.decideCreditRequest(id, approve),
    onSuccess: (request: CreditRequest) => {
      toast.success(request.status === "APPROVED" ? t("approved") : t("rejected"));
      refreshRequests();
    },
    onError,
  });

  const counters = [
    { label: t("shown"), value: users.length, icon: Users },
    { label: t("active"), value: users.filter((u) => !u.suspendedAt).length, icon: UserCheck },
    { label: t("suspended"), value: users.filter((u) => u.suspendedAt).length, icon: Ban },
    { label: t("twoFactorOn"), value: users.filter((u) => u.totpEnabled).length, icon: ShieldCheck },
  ];
  const pendingCount = requests.filter((r) => r.status === "PENDING").length;

  return (
    <div className="grid gap-6">
      <div className="marka-rise grid gap-2">
        <p className="flex items-center gap-2 text-base font-black tracking-wide text-primary uppercase">
          <span className="size-2.5 rounded-full bg-brand-accent" aria-hidden="true" />
          {ta("title")}
        </p>
        <h1 className="text-4xl font-black tracking-tight text-balance sm:text-6xl">{ta("nav.users")}</h1>
        <p className="max-w-2xl text-lg font-medium text-muted-foreground">{t("subtitle")}</p>
      </div>

      <div className="grid gap-3">
        <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
          {counters.map((counter, i) => (
            <div
              key={counter.label}
              className="marka-rise marka-living-shadow grid content-start gap-2 rounded-[1.75rem] border bg-card p-5"
              style={{ animationDelay: `${i * 70}ms` }}
            >
              <span className="grid size-12 place-items-center rounded-2xl bg-primary/10 text-primary">
                <counter.icon className="size-6" aria-hidden="true" />
              </span>
              <p className="text-3xl font-black tabular-nums sm:text-4xl">{format.number(counter.value)}</p>
              <p className="text-base font-black text-muted-foreground">{counter.label}</p>
            </div>
          ))}
        </div>
        <p className="text-base font-medium text-muted-foreground">{t("onPage")}</p>
      </div>

      <div className="marka-rise grid gap-4 rounded-[1.75rem] border bg-card p-5 shadow-sm sm:p-6" style={{ animationDelay: "120ms" }}>
        <label className="relative block">
          <Search className="pointer-events-none absolute top-1/2 left-5 size-6 -translate-y-1/2 text-primary" aria-hidden="true" />
          <Input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder={t("search")}
            aria-label={t("search")}
            className="h-14 rounded-full border-2 pl-14 text-lg font-medium"
          />
        </label>
        <div className="flex flex-wrap gap-2.5" role="group" aria-label={t("status")}>
          <FilterPill active={status === "all"} onClick={() => setStatus("all")}>
            {t("all")}
          </FilterPill>
          <FilterPill active={status === "active"} onClick={() => setStatus("active")}>
            {t("active")}
          </FilterPill>
          <FilterPill active={status === "suspended"} onClick={() => setStatus("suspended")}>
            {t("suspended")}
          </FilterPill>
        </div>
        <div className="flex flex-wrap gap-2.5" role="group" aria-label={t("role")}>
          <FilterPill active={roleFilter === "ALL"} onClick={() => setRoleFilter("ALL")}>
            {t("allRoles")}
          </FilterPill>
          {ROLES.map((r) => (
            <FilterPill key={r} active={roleFilter === r} onClick={() => setRoleFilter(r)}>
              {tr(r)}
            </FilterPill>
          ))}
        </div>
      </div>

      {isPending ? (
        <div className="grid gap-4" aria-busy="true">
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} className="h-36 rounded-[1.75rem] motion-reduce:animate-none" />
          ))}
        </div>
      ) : isError ? (
        <div className="grid justify-items-center gap-5 rounded-[2rem] border-2 border-brand-accent/60 bg-card px-6 py-14 text-center shadow-sm">
          <span className="grid size-20 place-items-center rounded-full bg-brand-accent/15 text-brand-accent">
            <TriangleAlert className="size-10" aria-hidden="true" />
          </span>
          <p className="max-w-lg text-2xl font-black text-balance">{t("error")}</p>
          <Button type="button" onClick={() => void refetch()} className="h-14 rounded-full px-8 text-lg font-black">
            <RefreshCw className="size-5" aria-hidden="true" />
            {t("retry")}
          </Button>
        </div>
      ) : users.length === 0 ? (
        <div className="grid justify-items-center gap-5 rounded-[2rem] border bg-card px-6 py-14 text-center shadow-sm">
          <span className="marka-pop grid size-20 place-items-center rounded-full bg-primary/10 text-primary">
            <Users className="size-10" aria-hidden="true" />
          </span>
          <p className="max-w-lg text-2xl font-black text-balance">{t("empty")}</p>
          {filtered && (
            <Button
              type="button"
              onClick={() => {
                setQ("");
                setStatus("all");
                setRoleFilter("ALL");
              }}
              className="h-14 rounded-full px-8 text-lg font-black"
            >
              {t("clearFilters")}
            </Button>
          )}
        </div>
      ) : (
        <ul className="grid gap-4">
          {users.map((user, i) => (
            <li
              key={user.id}
              className="marka-rise marka-living-shadow grid gap-4 rounded-[1.75rem] border bg-card p-5 sm:p-6 lg:grid-cols-[1fr_auto] lg:items-center"
              style={{ animationDelay: `${Math.min(i, 10) * 60}ms` }}
            >
              <div className="flex min-w-0 items-start gap-4">
                <span
                  className={cn(
                    "grid size-16 shrink-0 place-items-center rounded-3xl text-xl font-black",
                    user.suspendedAt ? "bg-destructive/10 text-destructive" : "bg-primary text-primary-foreground",
                  )}
                  aria-hidden="true"
                >
                  {initials(user.fullName)}
                </span>
                <div className="grid min-w-0 gap-1.5">
                  <p className="truncate text-xl font-black">{user.fullName}</p>
                  <p className="truncate text-base font-medium text-muted-foreground">{user.email}</p>
                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    <span className="rounded-full bg-primary/10 px-3.5 py-1 text-base font-black text-primary">{tr(user.role)}</span>
                    <span
                      className={cn(
                        "flex items-center gap-2 rounded-full px-3.5 py-1 text-base font-black",
                        user.suspendedAt ? "bg-destructive/10 text-destructive" : "bg-primary/10 text-primary",
                      )}
                    >
                      <span
                        className={cn(
                          "size-2.5 rounded-full",
                          user.suspendedAt ? "bg-destructive" : "animate-pulse bg-primary motion-reduce:animate-none",
                        )}
                        aria-hidden="true"
                      />
                      {user.suspendedAt ? t("suspended") : t("active")}
                    </span>
                    <span className="flex items-center gap-1.5 rounded-full bg-muted px-3.5 py-1 text-base font-bold text-muted-foreground">
                      <ShieldCheck className="size-4" aria-hidden="true" />
                      {user.totpEnabled ? t("twoFactorOn") : t("twoFactorOff")}
                    </span>
                    <span className="rounded-full bg-muted px-3.5 py-1 text-base font-bold text-muted-foreground">
                      {t("workspaces", { count: user.workspaces })}
                    </span>
                    <span className="text-base font-medium text-muted-foreground">
                      {t("created")} {format.dateTime(new Date(user.createdAt), { dateStyle: "medium" })}
                    </span>
                  </div>
                </div>
              </div>
              {canManage && user.id !== actorId && outranks(role, user.role) && (
                <div className="flex flex-wrap gap-2.5">
                  <Button
                    type="button"
                    variant={user.suspendedAt ? "default" : "outline"}
                    disabled={update.isPending}
                    onClick={() => update.mutate({ uid: user.id, patch: { suspended: !user.suspendedAt } })}
                    className={cn(
                      "h-14 rounded-full px-6 text-base font-black",
                      !user.suspendedAt && "border-2 border-destructive/50 text-destructive hover:bg-destructive/10 hover:text-destructive",
                    )}
                  >
                    {user.suspendedAt ? <UserCheck className="size-5" aria-hidden="true" /> : <Ban className="size-5" aria-hidden="true" />}
                    {user.suspendedAt ? t("reactivate") : t("suspend")}
                  </Button>
                  {user.totpEnabled && (
                    <Button
                      type="button"
                      variant="outline"
                      disabled={update.isPending}
                      onClick={() => update.mutate({ uid: user.id, patch: { reset2fa: true } })}
                      className="h-14 rounded-full border-2 px-6 text-base font-black"
                    >
                      <KeyRound className="size-5" aria-hidden="true" />
                      {t("reset2fa")}
                    </Button>
                  )}
                </div>
              )}
            </li>
          ))}
        </ul>
      )}

      {canRequest && (
        <section className="marka-rise grid gap-5 rounded-[1.75rem] border bg-card p-5 shadow-sm sm:p-7">
          <div className="grid gap-1.5">
            <h2 className="flex items-center gap-3 text-2xl font-black sm:text-3xl">
              <span className="grid size-12 shrink-0 place-items-center rounded-2xl bg-brand-accent/15 text-brand-accent">
                <Coins className="size-6" aria-hidden="true" />
              </span>
              {canAdjust ? t("credits") : t("requestCredits")}
            </h2>
            {!canAdjust && <p className="text-base font-medium text-muted-foreground">{t("requestHelp")}</p>}
          </div>
          <form
            className="grid gap-4 sm:grid-cols-3"
            onSubmit={(event) => {
              event.preventDefault();
              adjust.mutate();
            }}
          >
            <Field label={t("workspaceId")} htmlFor="adj-ws">
              <Input id="adj-ws" value={workspaceId} onChange={(e) => setWorkspaceId(e.target.value)} placeholder="w_demo" className="h-14 text-lg" />
            </Field>
            <Field label={t("delta")} htmlFor="adj-delta">
              <Input id="adj-delta" type="number" step={1} value={delta} onChange={(e) => setDelta(e.target.value)} className="h-14 text-lg" />
            </Field>
            <Field label={t("reason")} htmlFor="adj-reason">
              <Input id="adj-reason" value={reason} onChange={(e) => setReason(e.target.value)} className="h-14 text-lg" />
            </Field>
            <Button
              type="submit"
              disabled={!workspaceId.trim() || !Number.isInteger(Number(delta)) || Number(delta) === 0 || Math.abs(Number(delta)) > 2_147_483_647 || reason.trim().replace(/\s+/g, " ").length < 5 || reason.trim().replace(/\s+/g, " ").length > 500 || adjust.isPending}
              className="h-14 rounded-full px-8 text-lg font-black sm:col-span-3 sm:justify-self-start"
            >
              {canAdjust ? t("adjust") : t("request")}
            </Button>
          </form>
        </section>
      )}

      {canRequest && requests.length > 0 && (
        <section className="marka-rise grid gap-5 rounded-[1.75rem] border bg-card p-5 shadow-sm sm:p-7">
          <h2 className="flex flex-wrap items-center gap-3 text-2xl font-black sm:text-3xl">
            {t("requests")}
            {pendingCount > 0 && (
              <span className="marka-pop rounded-full bg-brand-accent px-3.5 py-1 text-base font-black text-amber-950">
                {t("pending", { count: pendingCount })}
              </span>
            )}
          </h2>
          <ul className="grid gap-4">
            {requests.map((request, i) => (
              <li
                key={request.id}
                className="marka-rise grid gap-4 rounded-3xl border bg-background p-5 lg:grid-cols-[1fr_auto] lg:items-center"
                style={{ animationDelay: `${Math.min(i, 10) * 60}ms` }}
              >
                <div className="grid min-w-0 gap-1.5">
                  <p className="flex flex-wrap items-baseline gap-x-3 text-xl font-black">
                    {request.workspaceName}
                    <span className={cn("tabular-nums", request.delta > 0 ? "text-primary" : "text-destructive")}>
                      {request.delta > 0 ? `+${format.number(request.delta)}` : format.number(request.delta)}
                    </span>
                  </p>
                  <p className="truncate text-base font-medium text-muted-foreground" title={request.reason}>
                    {request.reason}
                  </p>
                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    <span
                      className={cn(
                        "rounded-full px-3.5 py-1 text-base font-black",
                        request.status === "PENDING"
                          ? "bg-brand-accent/15 text-brand-accent"
                          : request.status === "APPROVED"
                            ? "bg-primary/10 text-primary"
                            : "bg-destructive/10 text-destructive",
                      )}
                    >
                      {t(`requestStatus.${request.status}`)}
                    </span>
                    <span className="text-base font-medium text-muted-foreground">
                      {t("requestedBy")} {request.requestedBy} · {format.dateTime(new Date(request.createdAt), { dateStyle: "medium" })}
                      {request.decidedBy ? ` · ${request.decidedBy}` : ""}
                    </span>
                  </div>
                </div>
                {canAdjust && request.status === "PENDING" && (
                  <div className="flex flex-wrap gap-2.5">
                    <Button
                      type="button"
                      disabled={decide.isPending}
                      onClick={() => decide.mutate({ id: request.id, approve: true })}
                      className="h-14 rounded-full px-6 text-base font-black"
                    >
                      <Check className="size-5" aria-hidden="true" />
                      {t("approve")}
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      disabled={decide.isPending}
                      onClick={() => decide.mutate({ id: request.id, approve: false })}
                      className="h-14 rounded-full border-2 border-destructive/50 px-6 text-base font-black text-destructive hover:bg-destructive/10 hover:text-destructive"
                    >
                      <Ban className="size-5" aria-hidden="true" />
                      {t("reject")}
                    </Button>
                  </div>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
