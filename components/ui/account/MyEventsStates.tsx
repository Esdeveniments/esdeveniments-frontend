"use client";

import { useTransition, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { useLocale } from "next-intl";
import { UserCircleIcon } from "@heroicons/react/24/outline";
import { Link } from "@i18n/routing";
import { useAuth } from "@components/hooks/useAuth";
import { buildLoginHref } from "@utils/i18n-routing";
import type { AppLocale } from "types/i18n";
import type { MyEventsAuthGateProps, MyEventsErrorProps } from "types/props";
import AccountSessionGuard from "./AccountSessionGuard";

export function MyEventsAuthGate({
  redirectTo,
  title,
  description,
  loginLabel,
}: MyEventsAuthGateProps) {
  const locale = useLocale() as AppLocale;

  return (
    <div
      className="card-bordered border-border/50 card-body stack text-center items-center"
      data-testid="my-events-auth-gate"
    >
      <div className="flex-center w-14 h-14 rounded-full bg-primary/10 text-primary">
        <UserCircleIcon aria-hidden="true" className="h-7 w-7" />
      </div>
      <h2 className="heading-3">{title}</h2>
      <p className="body-normal text-muted-foreground">{description}</p>
      <Link
        href={buildLoginHref(redirectTo, locale)}
        rel="nofollow"
        className="btn-primary"
        data-analytics-action="my_events_gate_login"
      >
        {loginLabel}
      </Link>
    </div>
  );
}

export function MyEventsError({
  title,
  description,
  retryLabel,
  onRetry,
}: MyEventsErrorProps) {
  const router = useRouter();
  const { refetchUser } = useAuth();
  const [isPending, startTransition] = useTransition();

  return (
    <div
      role="alert"
      className="card-bordered border-border/50 card-body stack text-center items-center"
      data-testid="my-events-error"
    >
      <h2 className="heading-3">{title}</h2>
      <p className="body-normal text-muted-foreground">{description}</p>
      <button
        type="button"
        className="btn-outline"
        disabled={isPending}
        onClick={() =>
          onRetry
            ? onRetry()
            : startTransition(async () => {
                await refetchUser();
                router.refresh();
              })
        }
      >
        {retryLabel}
      </button>
    </div>
  );
}

export function MyEventsSessionGuard({
  owner,
  authProps,
  errorProps,
  children,
}: {
  owner: string;
  authProps: MyEventsAuthGateProps;
  errorProps: Omit<MyEventsErrorProps, "onRetry">;
  children: ReactNode;
}) {
  return (
    <AccountSessionGuard
      owner={owner}
      authGate={<MyEventsAuthGate {...authProps} />}
      renderError={(onRetry) => <MyEventsError {...errorProps} onRetry={onRetry} />}
    >
      {children}
    </AccountSessionGuard>
  );
}
