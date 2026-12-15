"use client";

import { useAuth } from "@components/hooks/useAuth";
import type { AccountShellClientProps } from "types/props";
import AccountSidebar, {
  AccountMobileNav,
  AccountMobileNavSkeleton,
} from "./AccountSidebar";

export default function AccountShellClient({
  active,
  mode = "private",
  showStats,
  labels,
  children,
}: AccountShellClientProps) {
  const { user, isAuthenticated, isLoading } = useAuth();
  const hasAccountNav =
    isAuthenticated &&
    !!user &&
    !user.profileEnrichmentFailed &&
    user.profileCompleted !== false;

  const isGuestAdaptive = mode === "adaptive" && !isLoading && !hasAccountNav;
  const isLoadingAdaptive = mode === "adaptive" && isLoading;

  const outerClass =
    mode === "private"
      ? "flex w-full flex-1 bg-muted"
      : isLoadingAdaptive
        ? "flex w-full flex-1 account-adaptive-bg"
        : hasAccountNav
          ? "flex w-full flex-1 bg-muted"
          : "flex w-full flex-1";

  const contentOuterClass = isGuestAdaptive
    ? "min-w-0 flex-1"
    : isLoadingAdaptive
      ? "min-w-0 flex-1 account-adaptive-outer"
      : "min-w-0 flex-1 px-section-x py-section-y-sm lg:px-6 xl:px-8 lg:py-section-y";

  const contentInnerClass = isGuestAdaptive
    ? "container py-section-y flex flex-col justify-center items-center"
    : isLoadingAdaptive
      ? "container py-section-y flex flex-col justify-center items-center account-adaptive-inner"
      : "mx-auto flex w-full max-w-5xl flex-col gap-section-y-sm";

  return (
    <div className={outerClass} data-account-workspace={hasAccountNav ? "true" : undefined}>
      <AccountSidebar active={active} showStats={showStats} labels={labels} />
      <div className="flex min-w-0 flex-1 flex-col">
        {isLoading ? (
          <AccountMobileNavSkeleton showStats={showStats} />
        ) : (
          hasAccountNav && (
            <AccountMobileNav active={active} showStats={showStats} labels={labels} />
          )
        )}
        <div className={contentOuterClass}>
          <div className={contentInnerClass}>{children}</div>
        </div>
      </div>
    </div>
  );
}
