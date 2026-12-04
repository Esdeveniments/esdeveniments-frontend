"use client";

import { useLocale, useTranslations } from "next-intl";
import { UserCircleIcon } from "@heroicons/react/24/outline";
import { Link } from "@i18n/routing";
import { buildLoginHref } from "@utils/i18n-routing";
import { PROFILE_STATS_PATH } from "@utils/profile-stats";
import type { AppLocale } from "types/i18n";

export default function ProfileStatsAuthGate({
  redirectTo = PROFILE_STATS_PATH,
}: { redirectTo?: string }) {
  const t = useTranslations("Components.ProfileStats");
  const locale = useLocale() as AppLocale;

  return (
    <div
      className="card-bordered card-body stack text-center items-center"
      data-testid="profile-stats-auth-gate"
    >
      <div className="flex-center w-14 h-14 rounded-full bg-primary/10 text-primary">
        <UserCircleIcon aria-hidden="true" className="h-7 w-7" />
      </div>
      <h2 className="heading-3">{t("authTitle")}</h2>
      <p className="body-normal text-muted-foreground">{t("authDescription")}</p>
      <Link
        href={buildLoginHref(redirectTo, locale)}
        rel="nofollow"
        className="btn-primary"
        data-analytics-action="profile_stats_gate_login"
      >
        {t("authLogin")}
      </Link>
    </div>
  );
}
