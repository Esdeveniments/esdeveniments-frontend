import { getTranslations } from "next-intl/server";
import { LocalizedPressableAnchor } from "@components/ui/primitives/PressableAnchor";
import DirectoryFilterBar from "@components/ui/directory/DirectoryFilterBar";
import FestaMajorSpotlight from "@components/ui/festaMajor/FestaMajorSpotlight";
import FestaMajorTownGrid from "@components/ui/festaMajor/FestaMajorTownGrid";
import {
  buildDirectoryMonthOptions,
  buildFestaMajorRegionOptions,
  groupByMonth,
  listRegions,
  orderMonthGroupsFrom,
  splitSpotlightTowns,
} from "@utils/festa-major-calendar";
import { festaMajorPath } from "@utils/festa-major-paths";
import { formatPlacePhrases } from "@utils/string-helpers";
import type {
  FestaMajorDirectoryProps,
  FestaMajorStatsProps,
} from "types/props";

/** HubHeader stat line shared by /festes-majors and /festa-major/<region>. */
export async function FestaMajorStats({
  townCount,
  weekendCount,
  upcomingCount,
  locale,
}: FestaMajorStatsProps) {
  if (townCount === 0) return null;
  const t = await getTranslations({ locale, namespace: "Pages.FestesMajors" });
  const liveCount = weekendCount > 0 ? weekendCount : upcomingCount;
  const liveKey = weekendCount > 0 ? "weekendStat" : "upcomingStat";
  return (
    <>
      <span>{t("townsStat", { count: townCount })}</span>
      {liveCount > 0 && (
        <>
          <span aria-hidden="true">·</span>
          <span className="inline-flex items-center gap-1.5 font-semibold text-primary-dark">
            <span
              className="inline-block h-2 w-2 rounded-full bg-primary"
              aria-hidden="true"
            />
            <span>{t(liveKey, { count: liveCount })}</span>
          </span>
        </>
      )}
    </>
  );
}

/** The festes majors directory: spotlights, month rail + filters, town grid, region link grid. */
export default async function FestaMajorDirectory({
  calendar,
  locale,
  today,
  showRegion = true,
  calendarTitle,
}: FestaMajorDirectoryProps) {
  const t = await getTranslations({ locale, namespace: "Pages.FestesMajors" });
  const { thisWeekend, upcoming } = splitSpotlightTowns(calendar, today);
  const groups = orderMonthGroupsFrom(groupByMonth(calendar.towns), today);
  const months = buildDirectoryMonthOptions(groups, today, locale);
  const indexableRegions = showRegion ? listRegions(calendar) : [];
  const regionOptions = showRegion
    ? buildFestaMajorRegionOptions(calendar, locale, (regionName) => {
        const { placeOf } = formatPlacePhrases(regionName, "region", locale);
        return t("viewRegionPage", { placeOf });
      })
    : [];

  return (
    <>
      <FestaMajorSpotlight
        title={t("weekendTitle")}
        towns={thisWeekend}
        locale={locale}
        today={today}
        showRegion={showRegion}
        testId="festa-major-spotlight-weekend"
      />
      <FestaMajorSpotlight
        title={t("nowTitle")}
        towns={upcoming}
        locale={locale}
        today={today}
        showRegion={showRegion}
        testId="festa-major-spotlight-upcoming"
      />
      <DirectoryFilterBar
        regions={regionOptions}
        totalUpcoming={calendar.towns.length}
        totalPending={0}
        totalPast={0}
        showWhenFilter={false}
        months={months}
      >
        <section data-directory-section="upcoming" className="stack gap-4 w-full">
          {calendarTitle && (
            <h2 className="heading-2 text-foreground-strong">{calendarTitle}</h2>
          )}
          <FestaMajorTownGrid
            groups={groups}
            locale={locale}
            today={today}
            headingLevel={calendarTitle ? "h3" : "h2"}
            monthAnchors
            showRegion={showRegion}
          />
        </section>
      </DirectoryFilterBar>
      {showRegion && indexableRegions.length > 0 && (
        <nav
          aria-labelledby="festes-majors-regions-heading"
          data-testid="festa-major-regions-grid"
          className="stack gap-3 w-full pt-4 border-t border-border/50"
        >
          <h2
            id="festes-majors-regions-heading"
            className="heading-2 text-foreground-strong"
          >
            {t("regionsGridTitle")}
          </h2>
          <ul className="flex flex-wrap gap-element-gap-sm">
            {indexableRegions.map((region) => (
              <li key={region.slug}>
                <LocalizedPressableAnchor
                  href={festaMajorPath(region.slug)}
                  locale={locale}
                  variant="chip"
                  prefetch={false}
                  className="inline-flex items-center min-h-button-sm rounded-badge border border-border bg-background px-3 py-1 body-small font-medium text-foreground hover:bg-muted hover:text-foreground-strong transition-colors"
                >
                  {region.name}
                </LocalizedPressableAnchor>
              </li>
            ))}
          </ul>
        </nav>
      )}
    </>
  );
}
