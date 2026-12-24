"use client";

import { Suspense, useState, type CSSProperties } from "react";
import { useSearchParams } from "next/navigation";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useFormatter, useTranslations } from "next-intl";
import { Building2, Crown, DoorOpen, Eye, Link2, Mail, PencilLine, Trash2, UserMinus, Users } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Field } from "@/components/common/field";
import { NativeSelect } from "@/components/common/native-select";
import { useApiErrorToast } from "@/hooks/use-api-error";
import { useWorkspace } from "@/hooks/use-workspace";
import { api } from "@/lib/api";
import { qk } from "@/lib/query-keys";
import type { Member, WorkspaceRole } from "@/lib/types";
import { cn } from "@/lib/utils";
import { useSessionStore } from "@/stores/session";

const delay = (ms: number) => ({ "--d": `${ms}ms` }) as CSSProperties;

const ROLE_ICON = { OWNER: Crown, EDITOR: PencilLine, VIEWER: Eye } as const;
const ROLE_CLASS = {
  OWNER: "bg-primary text-primary-foreground",
  EDITOR: "bg-amber-100 text-amber-900",
  VIEWER: "bg-secondary text-secondary-foreground",
} as const;

function Avatar({ member, size = "size-14 text-xl" }: { member: Member; size?: string }) {
  const initial = (member.fullName.trim().slice(0, 1) || "?").toUpperCase();
  if (member.avatarUrl) {
    // Avatar hébergé par le fournisseur de connexion, relu https côté API et front.
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={member.avatarUrl} alt="" className={cn(size, "shrink-0 rounded-full object-cover ring-2 ring-background")} />;
  }
  return (
    <span aria-hidden className={cn(size, "flex shrink-0 items-center justify-center rounded-full bg-primary font-black text-primary-foreground ring-2 ring-background")}>
      {initial}
    </span>
  );
}

function WorkspaceContent() {
  const t = useTranslations("app.workspace");
  const tr = useTranslations("common.roles");
  const format = useFormatter();
  const queryClient = useQueryClient();
  const onError = useApiErrorToast();
  const searchParams = useSearchParams();
  const user = useSessionStore((s) => s.user);
  const setWorkspace = useSessionStore((s) => s.setWorkspace);
  const { workspace, can } = useWorkspace();
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<WorkspaceRole>("EDITOR");
  const [newName, setNewName] = useState("");
  const [confirmName, setConfirmName] = useState("");
  const wid = workspace?.id ?? "none";
  const isOwner = can("members.manage");
  const isOrganization = workspace?.kind === "ORGANIZATION";

  const membersQuery = useQuery({ queryKey: qk.members(wid), queryFn: () => api.workspaces.members(wid), enabled: Boolean(workspace) });
  const invitationsQuery = useQuery({ queryKey: qk.invitations(wid), queryFn: () => api.workspaces.invitations(wid), enabled: Boolean(workspace) && isOwner });
  const members = membersQuery.data ?? [];
  const invitations = invitationsQuery.data ?? [];
  const refresh = () => {
    queryClient.invalidateQueries({ queryKey: qk.members(wid) });
    queryClient.invalidateQueries({ queryKey: qk.invitations(wid) });
    queryClient.invalidateQueries({ queryKey: qk.workspaces });
  };

  const invite = useMutation({
    mutationFn: (asLink: boolean) => api.workspaces.invite(wid, { email: asLink ? undefined : email, role, asLink }),
    onSuccess: async (invitation, asLink) => {
      if (asLink && invitation.link) {
        await navigator.clipboard.writeText(`${window.location.origin}${invitation.link}`).catch(() => undefined);
        toast.success(t("linkCreated"));
      } else {
        toast.success(t("invited"));
        setEmail("");
      }
      refresh();
    },
    onError,
  });
  const changeRole = useMutation({
    mutationFn: ({ uid, role }: { uid: string; role: WorkspaceRole }) => api.workspaces.updateMember(wid, uid, role),
    onSuccess: () => {
      toast.success(t("roleUpdated"));
      refresh();
    },
    onError,
  });
  const remove = useMutation({
    mutationFn: (uid: string) => api.workspaces.removeMember(wid, uid),
    onSuccess: () => {
      toast.success(t("removed"));
      refresh();
    },
    onError,
  });
  const afterLeaving = () => {
    queryClient.invalidateQueries({ queryKey: qk.workspaces });
    const personal = queryClient.getQueryData<{ id: string; kind: string }[]>(qk.workspaces)?.find((w) => w.kind === "PERSONAL");
    if (personal) setWorkspace(personal.id);
  };
  const settings = useMutation({
    mutationFn: (viewerDownloads: boolean) => api.workspaces.update(wid, { viewerDownloads }),
    onSuccess: () => {
      toast.success(t("settingsSaved"));
      queryClient.invalidateQueries({ queryKey: qk.workspaces });
    },
    onError,
  });
  const leave = useMutation({
    mutationFn: () => api.workspaces.removeMember(wid, user!.id),
    onSuccess: () => {
      toast.success(t("left"));
      afterLeaving();
    },
    onError,
  });
  const destroy = useMutation({
    mutationFn: () => api.workspaces.remove(wid, confirmName.trim().replace(/\s+/g, " ")),
    onSuccess: () => {
      toast.success(t("deleted"));
      setConfirmName("");
      afterLeaving();
    },
    onError,
  });
  const owners = members.filter((m) => m.role === "OWNER").length;
  const soleOwner = isOwner && owners <= 1;
  // Places dites par le serveur ; la liste réelle prend le relais si elle est là.
  const memberCount = members.length || workspace?.memberCount || 0;
  const maxMembers = workspace?.maxMembers ?? null;
  const seatsFull = maxMembers !== null && memberCount >= maxMembers;
  const seatPercent = maxMembers ? Math.min(100, Math.round((memberCount / maxMembers) * 100)) : 0;

  const create = useMutation({
    mutationFn: () => api.workspaces.create({ name: newName.trim().replace(/\s+/g, " ") }),
    onSuccess: (created) => {
      toast.success(t("created"));
      setNewName("");
      queryClient.invalidateQueries({ queryKey: qk.workspaces });
      setWorkspace(created.id);
    },
    onError,
  });

  const card = "rounded-[1.75rem] border bg-card p-5 shadow-sm sm:p-6";
  const cardTitle = "text-xl font-black tracking-tight sm:text-2xl";
  const bigButton = "h-14 w-full rounded-full text-base font-bold";

  return (
    <div className="grid gap-6">
      {/* Scène d'équipe : fond propre, avatars réels, places dites par le serveur. */}
      <section className="marka-team-in rounded-[2rem] border bg-card p-6 shadow-sm sm:p-8" style={delay(0)}>
        <div className="flex flex-wrap items-start justify-between gap-6">
          <div className="min-w-0 max-w-2xl">
            <p className="inline-flex items-center gap-2 rounded-full bg-primary/10 px-4 py-2 text-sm font-bold text-primary">
              <Users className="size-4" aria-hidden />
              {t("heroKicker")}
              {workspace && <span className="font-semibold text-muted-foreground">{t(`kind.${workspace.kind}`)}</span>}
            </p>
            <h1 className="mt-4 text-4xl font-black tracking-tight text-balance sm:text-5xl">{workspace?.name ?? t("title")}</h1>
            <p className="mt-3 text-lg text-muted-foreground">{t("heroBody")}</p>
            {members.length > 0 && (
              <div className="mt-6 flex items-center" aria-hidden>
                {members.slice(0, 8).map((member, index) => (
                  <span key={member.userId} className={cn("marka-team-avatar", index > 0 && "-ml-3")} style={delay(index * 70)}>
                    <Avatar member={member} size="size-14 text-xl sm:size-16 sm:text-2xl" />
                  </span>
                ))}
                {members.length > 8 && (
                  <span className="-ml-3 flex size-14 items-center justify-center rounded-full bg-amber-100 text-lg font-black text-amber-900 ring-2 ring-background sm:size-16">
                    +{members.length - 8}
                  </span>
                )}
              </div>
            )}
          </div>
          <div className="w-full max-w-sm rounded-[1.5rem] border bg-background p-5">
            <p className="text-base font-bold">
              {maxMembers ? t("seats", { count: memberCount, max: maxMembers }) : t("seatsCount", { count: memberCount })}
            </p>
            {maxMembers !== null && (
              <div
                className="mt-3 h-3 overflow-hidden rounded-full bg-secondary"
                role="progressbar"
                aria-valuemin={0}
                aria-valuemax={maxMembers}
                aria-valuenow={Math.min(memberCount, maxMembers)}
                aria-label={t("seats", { count: memberCount, max: maxMembers })}
              >
                <div className={cn("marka-team-gauge h-full rounded-full", seatsFull ? "bg-amber-500" : "bg-primary")} style={{ width: `${seatPercent}%` }} />
              </div>
            )}
            <ul className="mt-4 flex flex-wrap gap-2">
              {(["OWNER", "EDITOR", "VIEWER"] as const).map((r) => {
                const count = members.filter((m) => m.role === r).length;
                if (!count) return null;
                const Icon = ROLE_ICON[r];
                return (
                  <li key={r} className={cn("inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-sm font-bold", ROLE_CLASS[r])}>
                    <Icon className="size-4" aria-hidden />
                    {t("roleCount", { count, role: tr(r) })}
                  </li>
                );
              })}
            </ul>
            {isOwner && isOrganization && (
              <a
                href="#inviter"
                className="marka-team-cta mt-5 flex h-14 w-full items-center justify-center gap-2 rounded-full bg-primary text-base font-bold text-primary-foreground"
              >
                <Mail className="size-5" aria-hidden />
                {t("invite")}
              </a>
            )}
          </div>
        </div>
      </section>

      <div className="grid items-start gap-6 lg:grid-cols-[1fr_380px]">
        <div className="grid content-start gap-6">
          <section className={cn(card, "marka-team-in")} style={delay(80)} aria-label={t("members")}>
            <h2 className={cardTitle}>{t("members")}</h2>
            <p className="mt-1 text-base text-muted-foreground">{isOwner ? t("membersBody") : t("ownerOnly")}</p>
            {membersQuery.isPending ? (
              <div className="mt-5 grid gap-3" role="status" aria-label={t("loading")}>
                {[0, 1, 2].map((i) => (
                  <div key={i} className="flex items-center gap-4 rounded-3xl border p-4">
                    <span className="size-14 animate-pulse rounded-full bg-secondary" />
                    <span className="grid flex-1 gap-2">
                      <span className="h-5 w-2/5 animate-pulse rounded-full bg-secondary" />
                      <span className="h-4 w-3/5 animate-pulse rounded-full bg-secondary" />
                    </span>
                  </div>
                ))}
              </div>
            ) : membersQuery.isError ? (
              <div className="mt-5 rounded-3xl border border-amber-300 bg-amber-50 p-5">
                <p className="text-lg font-bold text-amber-950">{t("loadError")}</p>
                <Button className="mt-4 h-14 rounded-full px-8 text-base font-bold" onClick={() => membersQuery.refetch()}>
                  {t("retry")}
                </Button>
              </div>
            ) : (
              <ul className="mt-5 grid gap-3">
                {members.map((member, index) => {
                  const Icon = ROLE_ICON[member.role];
                  const joined = member.joinedAt ? new Date(member.joinedAt) : null;
                  return (
                    <li
                      key={member.userId}
                      className="marka-team-row flex flex-wrap items-center gap-4 rounded-3xl border bg-background p-4 transition-shadow hover:shadow-md"
                      style={delay(index * 60)}
                    >
                      <Avatar member={member} />
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-lg font-black">
                          {member.fullName}
                          {member.userId === user?.id && <span className="font-semibold text-muted-foreground"> ({t("you")})</span>}
                        </p>
                        {member.email && <p className="truncate text-base text-muted-foreground">{member.email}</p>}
                        {joined && !Number.isNaN(joined.getTime()) && (
                          <p className="text-sm text-muted-foreground">{t("joined", { date: format.dateTime(joined, { dateStyle: "medium" }) })}</p>
                        )}
                      </div>
                      {isOwner && member.userId !== user?.id ? (
                        <div className="flex items-center gap-2">
                          <NativeSelect
                            className="w-40 [&_select]:h-12 [&_select]:rounded-full [&_select]:pl-4 [&_select]:text-base [&_select]:font-semibold"
                            value={member.role}
                            disabled={changeRole.isPending}
                            onChange={(e) => changeRole.mutate({ uid: member.userId, role: e.target.value as WorkspaceRole })}
                            aria-label={t("inviteRole")}
                          >
                            {(["OWNER", "EDITOR", "VIEWER"] as const).map((r) => (
                              <option key={r} value={r}>
                                {tr(r)}
                              </option>
                            ))}
                          </NativeSelect>
                          <Button
                            variant="outline"
                            className="size-12 rounded-full"
                            disabled={remove.isPending}
                            onClick={() => window.confirm(t("removeConfirm", { name: member.fullName })) && remove.mutate(member.userId)}
                            aria-label={`${t("remove")} ${member.fullName}`}
                          >
                            <UserMinus aria-hidden />
                          </Button>
                        </div>
                      ) : (
                        <span className={cn("inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-base font-bold", ROLE_CLASS[member.role])}>
                          <Icon className="size-4" aria-hidden />
                          {tr(member.role)}
                        </span>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
          </section>

          {isOwner && invitations.length > 0 && (
            <section className={cn(card, "marka-team-in")} style={delay(140)} aria-label={t("pending")}>
              <h2 className={cardTitle}>{t("pending")}</h2>
              <p className="mt-1 text-base text-muted-foreground">{t("pendingBody")}</p>
              <ul className="mt-5 grid gap-3">
                {invitations.map((invitation, index) => {
                  const expires = new Date(invitation.expiresAt);
                  const daysLeft = Math.max(0, Math.ceil((expires.getTime() - invitationsQuery.dataUpdatedAt) / 86_400_000));
                  const percent = Math.min(100, Math.round((daysLeft / 7) * 100));
                  return (
                    <li key={invitation.id} className="marka-team-row rounded-3xl border bg-background p-4" style={delay(index * 60)}>
                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <p className="flex min-w-0 items-center gap-3 text-lg font-bold">
                          <span className="flex size-11 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary">
                            {invitation.email ? <Mail className="size-5" aria-hidden /> : <Link2 className="size-5" aria-hidden />}
                          </span>
                          <span className="truncate">{invitation.email || t("linkInvitation")}</span>
                        </p>
                        <span className={cn("rounded-full px-3 py-1.5 text-sm font-bold", ROLE_CLASS[invitation.role])}>{tr(invitation.role)}</span>
                      </div>
                      <div className="mt-3 h-2 overflow-hidden rounded-full bg-secondary" aria-hidden>
                        <div className="marka-team-gauge h-full rounded-full bg-amber-500" style={{ width: `${percent}%` }} />
                      </div>
                      <p className="mt-2 text-base text-muted-foreground">
                        {daysLeft === 0 ? t("expiresToday") : t("daysLeft", { days: daysLeft })} · {t("expires", { date: format.dateTime(expires, { dateStyle: "medium" }) })}
                      </p>
                    </li>
                  );
                })}
              </ul>
            </section>
          )}
        </div>

        <div className="grid content-start gap-6">
          {isOwner && isOrganization && (
            <section id="inviter" className={cn(card, "marka-team-in scroll-mt-24")} style={delay(100)} aria-label={t("invite")}>
              <h2 className={cardTitle}>{t("invite")}</h2>
              <p className="mt-1 text-base text-muted-foreground">{t("inviteBody")}</p>
              {seatsFull ? (
                <p className="mt-4 rounded-3xl border border-amber-300 bg-amber-50 p-4 text-base font-semibold text-amber-950">{t("seatsFull")}</p>
              ) : (
                <div className="mt-5 grid gap-4">
                  <Field label={t("inviteEmail")} htmlFor="invite-email">
                    <Input id="invite-email" type="email" className="h-14 rounded-2xl text-base" value={email} onChange={(e) => setEmail(e.target.value)} />
                  </Field>
                  <Field label={t("inviteRole")} htmlFor="invite-role">
                    <NativeSelect id="invite-role" className="[&_select]:h-14 [&_select]:rounded-2xl [&_select]:pl-4 [&_select]:text-base [&_select]:font-semibold" value={role} onChange={(e) => setRole(e.target.value as WorkspaceRole)}>
                      <option value="EDITOR">{tr("EDITOR")}</option>
                      <option value="VIEWER">{tr("VIEWER")}</option>
                    </NativeSelect>
                  </Field>
                  <Button className={cn(bigButton, "marka-team-cta")} onClick={() => invite.mutate(false)} disabled={!/^\S+@\S+\.\S+$/.test(email.trim()) || invite.isPending}>
                    <Mail aria-hidden />
                    {t("inviteByEmail")}
                  </Button>
                  <Button variant="outline" className={bigButton} onClick={() => invite.mutate(true)} disabled={invite.isPending}>
                    <Link2 aria-hidden />
                    {t("inviteByLink")}
                  </Button>
                </div>
              )}
            </section>
          )}
          {isOwner && (
            <section className={cn(card, "marka-team-in")} style={delay(160)} aria-label={t("settings")}>
              <h2 className={cardTitle}>{t("settings")}</h2>
              <label className="mt-4 flex cursor-pointer items-start justify-between gap-4 rounded-3xl border bg-background p-4">
                <span>
                  <span className="text-lg font-bold">{t("viewerDownloads")}</span>
                  <span className="mt-1 block text-base text-muted-foreground">{t("viewerDownloadsBody")}</span>
                </span>
                <Switch className="mt-1 scale-125" checked={Boolean(workspace?.viewerDownloads)} onCheckedChange={(checked) => settings.mutate(checked)} disabled={settings.isPending} />
              </label>
            </section>
          )}
          <section className={cn(card, "marka-team-in", searchParams.get("nouveau") && "ring-2 ring-primary")} style={delay(220)} aria-label={t("createTitle")}>
            <h2 className={cardTitle}>{t("createTitle")}</h2>
            <p className="mt-1 text-base text-muted-foreground">{t("createBody")}</p>
            <form
              className="mt-5 grid gap-4"
              onSubmit={(event) => {
                event.preventDefault();
                if (newName.trim().length >= 2) create.mutate();
              }}
            >
              <Input className="h-14 rounded-2xl text-base" value={newName} onChange={(e) => setNewName(e.target.value)} aria-label={t("name")} placeholder={t("name")} autoFocus={Boolean(searchParams.get("nouveau"))} />
              <Button type="submit" variant="outline" className={bigButton} disabled={newName.trim().length < 2 || create.isPending}>
                <Building2 aria-hidden />
                {t("create")}
              </Button>
            </form>
          </section>
          {isOrganization && (!isOwner || !soleOwner) && (
            <section className={cn(card, "marka-team-in")} style={delay(280)} aria-label={t("leaveTitle")}>
              <h2 className={cardTitle}>{t("leaveTitle")}</h2>
              <p className="mt-1 text-base text-muted-foreground">{t("leaveBody")}</p>
              <Button variant="outline" className={cn(bigButton, "mt-5")} onClick={() => window.confirm(t("leaveConfirm")) && leave.mutate()} disabled={leave.isPending}>
                <DoorOpen aria-hidden />
                {t("leave")}
              </Button>
            </section>
          )}
          {isOrganization && can("workspace.delete") && (
            <section className={cn(card, "marka-team-in border-destructive/40")} style={delay(340)} aria-label={t("deleteTitle")}>
              <h2 className={cn(cardTitle, "text-destructive")}>{t("deleteTitle")}</h2>
              <p className="mt-1 text-base text-muted-foreground">{t("deleteBody")}</p>
              <form
                className="mt-5 grid gap-4"
                onSubmit={(event) => {
                  event.preventDefault();
                  if (confirmName.trim() === workspace?.name) destroy.mutate();
                }}
              >
                <Field label={t("deleteConfirm", { name: workspace?.name ?? "" })} htmlFor="delete-confirm">
                  <Input id="delete-confirm" className="h-14 rounded-2xl text-base" value={confirmName} onChange={(e) => setConfirmName(e.target.value)} autoComplete="off" />
                </Field>
                <Button type="submit" variant="destructive" className={bigButton} disabled={confirmName.trim() !== workspace?.name || destroy.isPending}>
                  <Trash2 aria-hidden />
                  {t("delete")}
                </Button>
              </form>
            </section>
          )}
        </div>
      </div>
    </div>
  );
}

export default function WorkspacePage() {
  return (
    <Suspense>
      <WorkspaceContent />
    </Suspense>
  );
}
