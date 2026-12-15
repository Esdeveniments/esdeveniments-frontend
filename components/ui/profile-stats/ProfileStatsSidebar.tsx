"use client";

import { useTranslations } from "next-intl";
import {
  ChartBarIcon,
  Cog6ToothIcon,
  HeartIcon,
  PlusCircleIcon,
  UserCircleIcon,
} from "@heroicons/react/24/outline";
import { Link } from "@i18n/routing";
import ProfileAvatar from "@components/ui/profile/ProfileAvatar";
import { useAuth } from "@components/hooks/useAuth";
import { getProfileDisplayName } from "@utils/profile-name";
import { PROFILE_STATS_PATH } from "@utils/profile-stats";
import { getProfileSlug } from "@utils/user-helpers";
import type { Href } from "types/common";

const SIDEBAR_CLASS =
  "w-52 xl:w-56 shrink-0 flex-col bg-background border-r border-border/50";
const SIDEBAR_INNER_CLASS = "sticky top-14 flex flex-col gap-5 px-3 py-6";
const SKELETON_BLOCK = "bg-border/40 animate-pulse";
const SKELETON_NAV_KEYS = ["a", "b", "c", "d"] as const;

export default function ProfileStatsSidebar() {
  const { user, isAuthenticated, isLoading } = useAuth();
  const t = useTranslations("Components.ProfileStats");

  if (isLoading) {
    return (
      <aside
        aria-hidden="true"
        className={`hidden stats-sidebar-skeleton ${SIDEBAR_CLASS}`}
      >
        <div className={SIDEBAR_INNER_CLASS}>
          <div className="flex items-center gap-element-gap-sm px-2 py-1">
            <div className={`h-8 w-8 shrink-0 rounded-full ${SKELETON_BLOCK}`} />
            <div className="flex min-w-0 flex-1 flex-col gap-1.5">
              <div className={`h-4 w-24 rounded ${SKELETON_BLOCK}`} />
              <div className={`h-3 w-16 rounded ${SKELETON_BLOCK}`} />
            </div>
          </div>
          <div className="flex flex-col gap-1">
            {SKELETON_NAV_KEYS.map((key) => (
              <div key={key} className={`h-12 w-full rounded-input ${SKELETON_BLOCK}`} />
            ))}
          </div>
        </div>
      </aside>
    );
  }

  if (!isAuthenticated || !user || user.profileEnrichmentFailed) {
    return null;
  }

  const profileSlug = getProfileSlug(user);
  const displayName = getProfileDisplayName(user);
  const publicProfileHref: Href | null =
    user.profileCompleted !== false && profileSlug
      ? `/perfil/${encodeURIComponent(profileSlug)}`
      : null;
  const identityHref: Href | null =
    user.profileCompleted === false ? "/perfil/edita" : publicProfileHref;

  const identityBody = (
    <>
      <ProfileAvatar
        avatarUrl={user.avatarUrl}
        name={displayName || profileSlug}
        size="sm"
      />
      <div className="min-w-0 flex-1">
        <p className="body-small font-semibold text-foreground-strong truncate">
          {displayName || profileSlug}
        </p>
        {profileSlug && (
          <p className="text-xs text-muted-foreground truncate">
            @{profileSlug}
          </p>
        )}
      </div>
    </>
  );

  const navItems: {
    id: string;
    label: string;
    href: Href;
    icon: typeof ChartBarIcon;
    active?: boolean;
  }[] = [
    ...(publicProfileHref
      ? [
          {
            id: "profile",
            label: t("sidebarProfile"),
            href: publicProfileHref,
            icon: UserCircleIcon,
          },
        ]
      : []),
    {
      id: "stats",
      label: t("title"),
      href: PROFILE_STATS_PATH,
      icon: ChartBarIcon,
      active: true,
    },
    {
      id: "favorites",
      label: t("sidebarFavorites"),
      href: "/preferits",
      icon: HeartIcon,
    },
    {
      id: "publish",
      label: t("sidebarPublish"),
      href: "/publica",
      icon: PlusCircleIcon,
    },
    {
      id: "edit",
      label: t("sidebarEditProfile"),
      href: "/perfil/edita",
      icon: Cog6ToothIcon,
    },
  ];

  return (
    <aside
      className={`hidden lg:flex ${SIDEBAR_CLASS}`}
      data-testid="profile-stats-sidebar"
    >
      <div className={SIDEBAR_INNER_CLASS}>
        {identityHref ? (
          <Link
            href={identityHref}
            prefetch={false}
            className="flex items-center gap-element-gap-sm rounded-input px-2 py-2 transition-colors duration-fast hover:bg-muted focus-ring"
          >
            {identityBody}
          </Link>
        ) : (
          <div className="flex items-center gap-element-gap-sm px-2 py-2">
            {identityBody}
          </div>
        )}

        <nav aria-label={t("sidebarNav")} className="flex flex-col gap-1">
          {navItems.map(({ id, label, href, icon: Icon, active }) => (
            <Link
              key={id}
              href={href}
              prefetch={false}
              aria-current={active ? "page" : undefined}
              className={`flex min-h-12 items-center gap-element-gap rounded-input px-3 body-small transition-colors duration-fast focus-ring ${
                active
                  ? "bg-muted font-semibold text-foreground-strong"
                  : "text-foreground hover:bg-muted/70 hover:text-foreground-strong"
              }`}
            >
              <Icon
                aria-hidden="true"
                className={`h-5 w-5 shrink-0 ${active ? "text-primary" : "text-muted-foreground"}`}
              />
              <span className="truncate">{label}</span>
            </Link>
          ))}
        </nav>
      </div>
    </aside>
  );
}
