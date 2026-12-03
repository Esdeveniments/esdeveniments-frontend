import { useTranslations } from "next-intl";
import { Link } from "@i18n/routing";
import { buildStatsOverviewHref } from "@utils/profile-stats";
import type { ProfileStatsPagerProps } from "types/props";

// Plain links, like the news lists: a page is a URL you can share and reload.
// A page past the last one is empty; "previous" returns to the last real page.
export default function ProfileStatsPager({
  view,
  totalPages,
}: ProfileStatsPagerProps) {
  const t = useTranslations("Components.ProfileStats");
  // Past the last page there is still a way back, even when one page is all there is.
  const beyondLast = view.page > Math.max(totalPages, 1);
  if (totalPages <= 1 && !beyondLast) return null;

  const goTo = (page: number) => buildStatsOverviewHref({ ...view, page });

  return (
    <nav aria-label={t("pagerLabel")} className="flex-between gap-element-gap">
      {view.page > 1 ? (
        <Link href={goTo(Math.max(1, Math.min(view.page - 1, totalPages)))} prefetch={false} rel="prev" className="btn-outline">
          {t("pagerPrev")}
        </Link>
      ) : (
        <span />
      )}
      {beyondLast ? (
        <span />
      ) : (
        <span className="body-small text-muted-foreground">
          {t("pagerPage", { page: view.page, total: totalPages })}
        </span>
      )}
      {view.page < totalPages ? (
        <Link href={goTo(view.page + 1)} prefetch={false} rel="next" className="btn-outline">
          {t("pagerNext")}
        </Link>
      ) : (
        <span />
      )}
    </nav>
  );
}
