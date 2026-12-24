"use client";

import { useParams } from "next/navigation";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useTranslations } from "next-intl";
import { LoaderCircle, ShieldCheck, UserPlus } from "lucide-react";
import { toast } from "sonner";
import { useRouter } from "@/i18n/navigation";
import { Button } from "@/components/ui/button";
import { ButtonLink } from "@/components/common/button-link";
import { api, errorMessage } from "@/lib/api";
import { qk } from "@/lib/query-keys";
import { useSessionStore } from "@/stores/session";
import { AuthCard } from "./auth-card";

export function AcceptInvitation() {
  const t = useTranslations("auth.invitation");
  const { token } = useParams<{ token: string }>();
  const status = useSessionStore((s) => s.status);
  const setWorkspace = useSessionStore((s) => s.setWorkspace);
  const router = useRouter();
  const queryClient = useQueryClient();
  const accept = useMutation({
    mutationFn: () => api.workspaces.acceptInvitation(token),
    onSuccess: (workspace) => {
      toast.success(t("accepted", { name: workspace.name }));
      queryClient.invalidateQueries({ queryKey: qk.workspaces });
      setWorkspace(workspace.id);
      router.replace("/app");
    },
    onError: (error) => toast.error(errorMessage(error)),
  });

  return (
    <AuthCard title={t("title")} description={t("body")}>
      <div className="flex items-center gap-4">
        <span className="marka-invit-medal grid size-16 shrink-0 place-items-center rounded-3xl bg-gradient-to-br from-emerald-600 to-emerald-800 text-white shadow-lg shadow-emerald-900/30">
          <UserPlus className="size-8" aria-hidden="true" />
        </span>
        <p className="flex items-start gap-2 text-base font-semibold text-emerald-950">
          <ShieldCheck className="mt-0.5 size-5 shrink-0 text-emerald-700" aria-hidden="true" />
          {t("secureNote")}
        </p>
      </div>
      {status === "loading" ? (
        <p className="flex min-h-14 items-center justify-center gap-3 rounded-2xl bg-emerald-50 px-6 text-base font-black text-emerald-900" role="status">
          <LoaderCircle className="marka-invit-spin size-5" aria-hidden="true" />
          {t("checking")}
        </p>
      ) : status === "authenticated" ? (
        <Button
          size="lg"
          className="marka-invit-cta min-h-14 w-full rounded-2xl text-base font-black"
          onClick={() => accept.mutate()}
          disabled={accept.isPending}
        >
          {accept.isPending ? (
            <>
              <LoaderCircle className="marka-invit-spin size-5" aria-hidden="true" />
              {t("joining")}
            </>
          ) : (
            t("accept")
          )}
        </Button>
      ) : (
        <>
          <p className="rounded-2xl bg-amber-100 px-5 py-4 text-base font-bold text-amber-950">{t("loginFirst")}</p>
          <ButtonLink
            href={`/connexion?next=${encodeURIComponent(`/invitation/${token}`)}`}
            size="lg"
            className="marka-invit-cta min-h-14 w-full rounded-2xl text-base font-black"
          >
            {t("accept")}
          </ButtonLink>
        </>
      )}
    </AuthCard>
  );
}
