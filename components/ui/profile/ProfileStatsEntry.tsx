"use client";

import { useAuth } from "@components/hooks/useAuth";
import { useTranslations } from "next-intl";
import { Link } from "@i18n/routing";
import { PROFILE_STATS_PATH } from "@utils/profile-stats";

// Owner-only. It renders after auth loads, so it is the header's last row and
// nothing above it moves. ProfileHeader renders it only in the local preview.
export default function ProfileStatsEntry({ username }: { username: string }) {
  const { user } = useAuth();
  const t = useTranslations("Components.Profile");

  if (user?.username !== username) return null;

  return (
    <div data-testid="profile-stats-entry">
      <Link href={PROFILE_STATS_PATH} prefetch={false} className="btn-neutral">
        {t("statsLink")}
      </Link>
    </div>
  );
}
