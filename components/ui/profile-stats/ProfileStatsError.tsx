"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useAuth } from "@components/hooks/useAuth";

export default function ProfileStatsError() {
  const t = useTranslations("Components.ProfileStats");
  const router = useRouter();
  const { refetchUser } = useAuth();
  const [isPending, startTransition] = useTransition();

  return (
    <div
      role="alert"
      className="card-bordered card-body stack text-center items-center"
      data-testid="profile-stats-error"
    >
      <h2 className="heading-3">{t("errorTitle")}</h2>
      <p className="body-normal text-muted-foreground">{t("errorText")}</p>
      <button
        type="button"
        className="btn-outline"
        disabled={isPending}
        // Only /api/auth/me renews or clears the session cookies, so ask it
        // first: router.refresh() alone can't fix an expired id_token.
        onClick={() =>
          startTransition(async () => {
            await refetchUser();
            router.refresh();
          })
        }
      >
        {t("retry")}
      </button>
    </div>
  );
}
