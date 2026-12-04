import { Link } from "@i18n/routing";
import { NO_VIGNETTE_LINK_ATTRS } from "@utils/constants";
import type { PaginationProps } from "types/props";

export default function Pagination({
  label,
  position,
  previous,
  next,
  showNavigationProgress,
}: PaginationProps) {
  const renderLink = (
    destination: PaginationProps["previous"],
    rel: "prev" | "next",
  ) =>
    destination ? (
      <Link
        href={destination.href}
        className="btn-outline"
        prefetch={false}
        rel={rel}
        {...NO_VIGNETTE_LINK_ATTRS}
        data-pressable-link={showNavigationProgress ? "plain" : undefined}
      >
        {destination.label}
      </Link>
    ) : (
      <span />
    );

  return (
    <nav aria-label={label} className="flex-between gap-element-gap">
      {renderLink(previous, "prev")}
      {position ? (
        <span className="body-small text-muted-foreground">{position}</span>
      ) : (
        <span />
      )}
      {renderLink(next, "next")}
    </nav>
  );
}
