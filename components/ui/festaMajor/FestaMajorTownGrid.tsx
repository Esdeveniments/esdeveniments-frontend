import { getTranslations } from "next-intl/server";
import { LocalizedPressableAnchor } from "@components/ui/primitives/PressableAnchor";
import Thumbnail from "@components/ui/common/image/Thumbnail";
import { formatShortDateRange } from "@utils/date-helpers";
import { formatMonthHeading } from "@utils/festa-major";
import { isReferenceEdition } from "@utils/festa-major-calendar";
import { festaMajorPath, monthAnchorId } from "@utils/festa-major-paths";
import {
  buildDirectorySearchText,
  normalizeRegionSlug,
} from "@utils/directory-helpers";
import type { FestaMajorTownGridProps } from "types/props";

/** Towns grouped by month in a 1/2/3-column card grid; rows carry the data-* hooks DirectoryFilterBar filters on. */
export default async function FestaMajorTownGrid({
  groups,
  locale,
  today,
  headingLevel,
  monthAnchors,
  showRegion = true,
}: FestaMajorTownGridProps) {
  const t = await getTranslations({ locale, namespace: "Pages.FestaMajor" });
  const Heading = headingLevel;
  const currentMonth = today.slice(5, 7);
  const nextYear = Number(today.slice(0, 4)) + 1;

  return (
    <div className="stack gap-6 w-full" data-testid="festa-major-town-grid">
      {groups.map(([month, monthTowns]) => {
        const monthLabel = formatMonthHeading(`2000-${month}-01`, locale);
        const headingText =
          month < currentMonth ? `${monthLabel} ${nextYear}` : monthLabel;
        return (
        <section
          key={month}
          id={monthAnchors ? monthAnchorId(month) : undefined}
          data-directory-month={month}
          className="stack gap-3 w-full scroll-mt-16 nav:scroll-mt-sticky-offset"
        >
          <Heading className="heading-3 text-foreground-strong">
            {headingText}
          </Heading>
          <ul className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-element-gap w-full">
            {monthTowns.map((town) => {
              const dates = formatShortDateRange(
                town.main.start,
                town.main.end,
                locale,
              );
              const meta = [
                town.main.label,
                dates,
                dates && isReferenceEdition(town, today)
                  ? t("lastYearDates", { year: town.year })
                  : null,
                showRegion ? town.regionName : null,
              ]
                .filter(Boolean)
                .join(" · ");
              return (
                <li
                  key={town.slug}
                  data-directory-item="upcoming"
                  data-month={month}
                  data-region={normalizeRegionSlug(town.regionSlug)}
                  data-search={buildDirectorySearchText(
                    town.name,
                    town.main.label,
                  )}
                  className="rounded-card border border-border/50 bg-background hover:border-border transition-colors"
                >
                  <LocalizedPressableAnchor
                    href={festaMajorPath(town.slug)}
                    locale={locale}
                    variant="inline"
                    prefetch={false}
                    className="group flex items-center gap-3 p-3 min-h-button h-full"
                  >
                    <Thumbnail image={town.main.imageUrl} label={town.name} />
                    <span className="min-w-0 flex-1">
                      <span className="flex items-center justify-between gap-2">
                        <span className="body-normal font-semibold text-foreground-strong group-hover:text-primary transition-colors truncate">
                          {town.name}
                        </span>
                        <span className="badge-default shrink-0 whitespace-nowrap">
                          {t("actsCount", { count: town.count })}
                        </span>
                      </span>
                      {meta && (
                        <span className="block body-small text-muted-foreground line-clamp-2 mt-0.5">
                          {meta}
                        </span>
                      )}
                    </span>
                  </LocalizedPressableAnchor>
                </li>
              );
            })}
          </ul>
        </section>
        );
      })}
    </div>
  );
}
