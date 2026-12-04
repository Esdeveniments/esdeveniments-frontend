import { ArrowLeftIcon } from "@heroicons/react/24/outline";
import { Link } from "@i18n/routing";
import type { ProfileStatsBackLinkProps } from "types/props";

export default function ProfileStatsBackLink({
  href,
  label,
}: ProfileStatsBackLinkProps) {
  return (
    <Link
      href={href}
      prefetch={false}
      className="inline-flex items-center gap-1 self-start min-h-11 body-small underline underline-offset-4 focus-ring"
    >
      <ArrowLeftIcon aria-hidden="true" className="h-4 w-4" />
      {label}
    </Link>
  );
}
