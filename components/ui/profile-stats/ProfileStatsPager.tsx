import { useTranslations } from "next-intl";
import Pagination from "@components/ui/common/Pagination";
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
  const previous = Math.max(1, Math.min(view.page - 1, totalPages));

  return (
    <Pagination
      label={t("pagerLabel")}
      position={
        beyondLast ? undefined : t("pagerPage", { page: view.page, total: totalPages })
      }
      previous={
        view.page > 1 ? { href: goTo(previous), label: t("pagerPrev") } : undefined
      }
      next={
        view.page < totalPages ? { href: goTo(view.page + 1), label: t("pagerNext") } : undefined
      }
    />
  );
}
