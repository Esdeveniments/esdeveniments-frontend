"use client";

import {
  CalendarDaysIcon,
  ChartBarIcon,
  HeartIcon,
  UserCircleIcon,
} from "@heroicons/react/24/outline";
import { Link } from "@i18n/routing";
import ProfileAvatar from "@components/ui/profile/ProfileAvatar";
import { useAuth } from "@components/hooks/useAuth";
import { getProfileDisplayName } from "@utils/profile-name";
import { PROFILE_STATS_PATH } from "@utils/profile-stats";
import { getProfileSlug } from "@utils/user-helpers";
import type { Href } from "types/common";
import type { AccountSection, AccountSidebarProps } from "types/props";

const SIDEBAR_CLASS =
  "w-52 xl:w-56 shrink-0 flex-col bg-background border-r border-border/50";
const SIDEBAR_INNER_CLASS = "sticky top-14 flex flex-col gap-5 px-3 py-6";
const SKELETON_BLOCK = "bg-border/40 animate-pulse";

function buildNavItems(
  showStats: boolean,
  labels: AccountSidebarProps["labels"],
) {
  const items: Array<{
    id: AccountSection;
    label: string;
    shortLabel: string;
    href: Href;
    icon: typeof CalendarDaysIcon;
  }> = [
    {
      id: "catalog",
      label: labels.catalog,
      shortLabel: labels.catalogShort,
      href: "/perfil/me/actes",
      icon: CalendarDaysIcon,
    },
    {
      id: "favorites",
      label: labels.favorites,
      shortLabel: labels.favorites,
      href: "/preferits",
      icon: HeartIcon,
    },
  ];
  if (showStats) {
    items.push({
      id: "stats",
      label: labels.stats,
      shortLabel: labels.stats,
      href: PROFILE_STATS_PATH,
      icon: ChartBarIcon,
    });
  }
  return items;
}

export function AccountMobileNavSkeleton({ showStats }: { showStats: boolean }) {
  const keys = showStats ? (["a", "b", "c", "d"] as const) : (["a", "b", "c"] as const);
  return (
    <div
      aria-hidden="true"
      className="hidden account-mobile-nav-skeleton lg:hidden border-b border-border/50 bg-background"
    >
      <div className="flex w-full min-h-11 items-center justify-between sm:justify-start sm:gap-4 px-3 sm:px-section-x">
        {keys.map((key) => (
          <div key={key} className={`h-4 w-16 rounded ${SKELETON_BLOCK}`} />
        ))}
      </div>
    </div>
  );
}

export function AccountMobileNav({
  active,
  showStats,
  labels,
}: AccountSidebarProps) {
  const items = [
    ...buildNavItems(showStats, labels),
    {
      id: "profile" as const,
      label: labels.profile,
      shortLabel: labels.profileShort,
      href: "/perfil/edita" as const,
      icon: UserCircleIcon,
    },
  ];

  return (
    <nav
      aria-label={labels.nav}
      className="lg:hidden border-b border-border/50 bg-background"
      data-testid="account-mobile-nav"
    >
      <div className="flex items-center justify-between sm:justify-start sm:gap-2 overflow-x-auto px-2 sm:px-section-x">
        {items.map(({ id, shortLabel, href, icon: Icon }) => {
          const isActive = active === id;
          return (
            <Link
              key={id}
              href={href}
              prefetch={false}
              aria-current={isActive ? "page" : undefined}
              className={`flex min-h-11 shrink-0 items-center gap-1 sm:gap-1.5 border-b-2 -mb-px px-1.5 sm:px-2.5 py-2 text-xs sm:text-sm whitespace-nowrap transition-colors duration-fast focus-ring ${
                isActive
                  ? "border-primary font-semibold text-foreground-strong"
                  : "border-transparent text-muted-foreground hover:text-foreground-strong"
              }`}
            >
              <Icon
                aria-hidden="true"
                className={`h-3.5 w-3.5 sm:h-4 sm:w-4 shrink-0 ${isActive ? "text-primary" : "text-muted-foreground"}`}
              />
              <span>{shortLabel}</span>
            </Link>
          );
        })}
      </div>
    </nav>
  );
}

export default function AccountSidebar({
  active,
  showStats,
  labels,
}: AccountSidebarProps) {
  const { user, isAuthenticated, isLoading } = useAuth();
  const skeletonKeys = showStats ? (["a", "b", "c"] as const) : (["a", "b"] as const);

  if (isLoading) {
    return (
      <aside
        aria-hidden="true"
        className={`hidden account-sidebar-skeleton ${SIDEBAR_CLASS}`}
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
            {skeletonKeys.map((key) => (
              <div key={key} className={`h-12 w-full rounded-input ${SKELETON_BLOCK}`} />
            ))}
          </div>
        </div>
      </aside>
    );
  }

  if (
    !isAuthenticated ||
    !user ||
    user.profileEnrichmentFailed ||
    user.profileCompleted === false
  ) {
    return null;
  }

  const profileSlug = getProfileSlug(user);
  const displayName = getProfileDisplayName(user);
  const isProfileActive = active === "profile";
  const navItems = buildNavItems(showStats, labels);

  return (
    <aside
      className={`hidden lg:flex ${SIDEBAR_CLASS}`}
      data-testid="account-sidebar"
    >
      <div className={SIDEBAR_INNER_CLASS}>
        <Link
          href="/perfil/edita"
          prefetch={false}
          aria-current={isProfileActive ? "page" : undefined}
          className={`flex items-center gap-element-gap-sm rounded-input px-2 py-2 transition-colors duration-fast focus-ring ${
            isProfileActive
              ? "bg-muted font-semibold text-foreground-strong"
              : "hover:bg-muted"
          }`}
        >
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
        </Link>

        <nav aria-label={labels.nav} className="flex flex-col gap-1">
          {navItems.map(({ id, label, href, icon: Icon }) => {
            const isActive = active === id;
            return (
              <Link
                key={id}
                href={href}
                prefetch={false}
                aria-current={isActive ? "page" : undefined}
                className={`flex min-h-12 items-center gap-element-gap rounded-input px-3 body-small transition-colors duration-fast focus-ring ${
                  isActive
                    ? "bg-muted font-semibold text-foreground-strong"
                    : "text-foreground hover:bg-muted/70 hover:text-foreground-strong"
                }`}
              >
                <Icon
                  aria-hidden="true"
                  className={`h-5 w-5 shrink-0 ${isActive ? "text-primary" : "text-muted-foreground"}`}
                />
                <span className="truncate">{label}</span>
              </Link>
            );
          })}
        </nav>
      </div>
    </aside>
  );
}
