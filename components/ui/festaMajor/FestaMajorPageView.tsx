import JsonLdServer from "@components/partials/JsonLdServer";
import SitemapLayout from "@components/ui/sitemap/SitemapLayout";
import HubHeader from "@components/ui/directory/HubHeader";
import SponsorBannerSlot from "@components/ui/sponsor/SponsorBannerSlot";
import FestaMajorDirectory, {
  FestaMajorStats,
} from "@components/ui/festaMajor/FestaMajorDirectory";
import FestaMajorFestaList from "@components/ui/festaMajor/FestaMajorFestaList";
import FestaMajorLinkList from "@components/ui/festaMajor/FestaMajorLinkList";
import FestaMajorProgramme from "@components/ui/festaMajor/FestaMajorProgramme";
import FestaMajorPreviousYear from "@components/ui/festaMajor/FestaMajorPreviousYear";
import FestaMajorSingleEventCard from "@components/ui/festaMajor/FestaMajorSingleEventCard";
import {
  buildFestaMajorSchemas,
  getFestaMajorCopy,
} from "@lib/seo/festa-major";
import { formatShortDateRange } from "@utils/date-helpers";
import {
  extractUrlHost,
  formatPlacePhrases,
} from "@utils/string-helpers";
import {
  festaDayForInstant,
  festaDayOf,
  getActDisplayState,
  mainEdition,
} from "@utils/festa-major";
import { splitSpotlightTowns } from "@utils/festa-major-calendar";
import { festaMajorPath } from "@utils/festa-major-paths";
import {
  FESTA_MAJOR_PROGRAMME_ID,
  FESTES_MAJORS_SEGMENT,
} from "@utils/constants";
import type { FestaMajorPageViewProps } from "types/props";

/** The body of /festa-major/<place> (town or region). */
export default async function FestaMajorPageView({
  data,
  locale,
  now: propNow,
}: FestaMajorPageViewProps) {
  const { t, title, metaDescription, breadcrumbs, placeOf } =
    await getFestaMajorCopy(data, locale);
  const { place, currentYear, today, region, town: shown } = data;
  const ownFestaLabel = t("ownFesta", { placeOf });
  const { collection, itemList } = buildFestaMajorSchemas({
    data,
    locale,
    title,
    description: metaDescription,
    breadcrumbs,
  });

  const now = propNow ?? new Date();
  const festaToday = festaDayForInstant(now);

  // The hub gives its main festa's dates; the primary edition is the live or
  // next one, and it leads the programme and the header stats.
  const main = shown ? mainEdition(shown.editions) : null;
  const primary = shown
    ? (shown.editions.find((e) => e.end >= festaToday) ?? mainEdition(shown.editions))
    : null;
  const orderedEditions = shown
    ? primary
      ? [primary, ...shown.editions.filter((e) => e !== primary)]
      : shown.editions
    : [];
  const regionPhrases = place.regionLabel
    ? formatPlacePhrases(place.regionLabel, "region", locale)
    : null;

  const links = [
    { href: `/${place.slug}`, label: t("townAgenda", { placeOf }) },
    ...(place.regionSlug && regionPhrases
      ? [
          {
            href: festaMajorPath(place.regionSlug),
            label: t("regionHub", regionPhrases),
          },
        ]
      : []),
    { href: `/${FESTES_MAJORS_SEGMENT}`, label: t("allFestes") },
  ];

  if (place.type === "region") {
    const { thisWeekend, upcoming } = region
      ? splitSpotlightTowns(region, today)
      : { thisWeekend: [], upcoming: [] };
    return (
      <>
        <JsonLdServer id="festa-major-collection" data={collection} />
        <SitemapLayout testId="festa-major-region-page">
          <HubHeader
            breadcrumbs={breadcrumbs}
            title={title}
            lead={t("regionLead")}
            stats={
              region && region.towns.length > 0 ? (
                <FestaMajorStats
                  townCount={region.towns.length}
                  weekendCount={thisWeekend.length}
                  upcomingCount={upcoming.length}
                  locale={locale}
                />
              ) : undefined
            }
          />

          {!data.available && (
            <p className="body-normal text-muted-foreground">
              {t("unavailable")}
            </p>
          )}
          {region && region.towns.length === 0 && (
            <p className="body-normal text-muted-foreground">
              {t("regionEmpty", { placeOf })}
            </p>
          )}

          <SponsorBannerSlot
            place={place.slug}
            fallbackPlaces={["catalunya"]}
          />

          {region && region.towns.length > 0 && (
            <FestaMajorDirectory
              calendar={region}
              locale={locale}
              today={today}
              showRegion={false}
            />
          )}

          <FestaMajorLinkList title={t("moreTitle")} links={links} />
        </SitemapLayout>
      </>
    );
  }

  const statsActs = primary ? primary.acts : (shown?.acts ?? []);
  const statsDates = primary
    ? formatShortDateRange(primary.start, primary.end, locale)
    : main
      ? formatShortDateRange(main.start, main.end, locale)
      : "";
  const totalDays = new Set(statsActs.map(festaDayOf)).size;
  const townStats =
    shown && statsActs.length > 0 ? (
      <>
        {statsDates && <span>{statsDates}</span>}
        {statsDates && <span aria-hidden="true">·</span>}
        <span>{t("actsCount", { count: statsActs.length })}</span>
        <span aria-hidden="true">·</span>
        <span>{t("daysCount", { count: totalDays })}</span>
      </>
    ) : undefined;
  const officialUrl =
    shown?.officialUrl ?? shown?.acts.find((act) => act.url)?.url;
  const officialHost = officialUrl ? extractUrlHost(officialUrl) : null;
  const isSingleEvent = Boolean(
    shown &&
      (shown.coverageMode === "SINGLE_EVENT" ||
        (shown.editions.length === 1 && shown.acts.length === 1)),
  );
  const singleAct = isSingleEvent ? shown?.acts[0] : undefined;
  const showPastNotice = Boolean(
    shown &&
      shown.acts.length > 0 &&
      (!shown.isCurrentYear ||
        shown.acts.every(
          (act) => getActDisplayState(act, now) === "past",
        )),
  );

  return (
    <>
      <JsonLdServer id="festa-major-collection" data={collection} />
      {itemList && <JsonLdServer id="festa-major-itemlist" data={itemList} />}
      <SitemapLayout testId="festa-major-town-page">
        <HubHeader
          breadcrumbs={breadcrumbs}
          title={title}
          lead={main?.label ?? undefined}
          stats={townStats}
        />

        {shown && singleAct && (
          <FestaMajorSingleEventCard
            act={singleAct}
            officialUrl={officialUrl}
            today={today}
            locale={locale}
          />
        )}

        {shown?.coverageMode === "INCOMPLETE_AGENDA" && (
          <div
            data-testid="festa-incomplete-notice"
            className="rounded-card border border-border bg-muted p-card-padding-sm stack gap-2 w-full"
          >
            <p className="body-small text-foreground">
              <strong className="font-semibold text-foreground-strong">
                {t("incompleteAgendaTitle")}
              </strong>{" "}
              {t("incompleteAgendaNotice")}
            </p>
            {officialUrl && (
              <a
                href={officialUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="body-small font-semibold text-primary-dark hover:underline rounded-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2"
              >
                {officialHost
                  ? t("openOfficialProgrammeAt", { host: officialHost })
                  : t("officialSourceLink")}
              </a>
            )}
          </div>
        )}

        {shown &&
          showPastNotice &&
          !(
            shown.coverageMode === "INCOMPLETE_AGENDA" && shown.isCurrentYear
          ) && (
          <p className="body-small text-muted-foreground">
            {t("previousYearNotice", { year: shown.year })}
            {officialUrl && shown.coverageMode !== "INCOMPLETE_AGENDA" && (
              <>
                {" "}
                <a
                  href={officialUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="font-semibold text-primary-dark hover:underline rounded-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2"
                >
                  {t("officialSourceLink")}
                </a>
              </>
            )}
          </p>
        )}

        {!data.available && (
          <p className="body-normal text-muted-foreground">{t("unavailable")}</p>
        )}
        {shown && shown.acts.length === 0 && (
          <p className="body-normal text-muted-foreground">
            {t("empty", { placeOf })}
          </p>
        )}

        {shown && shown.announced.length > 0 && (
          <FestaMajorProgramme
            title={t("announcedTitle", { year: currentYear })}
            editions={[
              {
                key: "",
                label: null,
                start: shown.announced[0].startDate,
                end: shown.announced[shown.announced.length - 1].startDate,
                acts: shown.announced,
              },
            ]}
            locale={locale}
            today={festaToday}
            calendarToday={today}
            now={now}
            mutePast
            ownFestaLabel={ownFestaLabel}
          />
        )}

        <SponsorBannerSlot
          place={place.slug}
          fallbackPlaces={[
            ...(place.regionSlug ? [place.regionSlug] : []),
            "catalunya",
          ]}
        />

        {shown && !singleAct && orderedEditions.length > 0 && (
          <FestaMajorProgramme
            id={FESTA_MAJOR_PROGRAMME_ID}
            title={t("programmeTitle")}
            editions={orderedEditions}
            locale={locale}
            today={festaToday}
            calendarToday={today}
            now={now}
            mutePast={shown.isCurrentYear}
            showControls
            ownFestaLabel={ownFestaLabel}
          />
        )}

        <FestaMajorFestaList
          festes={data.festes}
          townSlug={place.slug}
          currentYear={currentYear}
          locale={locale}
          title={t("festesTitle", { placeOf })}
          ownFestaLabel={ownFestaLabel}
        />

        {data.barriFestes && (
          <FestaMajorFestaList
            festes={data.barriFestes}
            townSlug={place.slug}
            currentYear={currentYear}
            locale={locale}
            title={t("barriFestesTitle", { placeOf })}
            ownFestaLabel={ownFestaLabel}
            minCount={1}
          />
        )}

        {shown && shown.previousEditions.length > 0 && (
          <FestaMajorPreviousYear
            title={t("previousTitle", { year: shown.year - 1 })}
            linkLabel={t("previousLink")}
            editions={shown.previousEditions}
            townSlug={place.slug}
            year={shown.year - 1}
            locale={locale}
            ownFestaLabel={ownFestaLabel}
          />
        )}

        <FestaMajorLinkList title={t("moreTitle")} links={links} />
      </SitemapLayout>
    </>
  );
}
