import JsonLdServer from "@components/partials/JsonLdServer";
import SitemapLayout from "@components/ui/sitemap/SitemapLayout";
import SitemapBreadcrumb from "@components/ui/sitemap/SitemapBreadcrumb";
import HubHeader from "@components/ui/directory/HubHeader";
import SponsorBannerSlot from "@components/ui/sponsor/SponsorBannerSlot";
import Image from "@components/ui/common/image";
import ImagePreload from "@components/ui/common/image/ImagePreload";
import FestaMajorDirectory, {
  FestaMajorStats,
} from "@components/ui/festaMajor/FestaMajorDirectory";
import FestaMajorFestaList from "@components/ui/festaMajor/FestaMajorFestaList";
import FestaMajorLinkList from "@components/ui/festaMajor/FestaMajorLinkList";
import FestaMajorProgramme from "@components/ui/festaMajor/FestaMajorProgramme";
import FestaMajorPreviousYear from "@components/ui/festaMajor/FestaMajorPreviousYear";
import {
  buildFestaMajorSchemas,
  getFestaMajorCopy,
} from "@lib/seo/festa-major";
import { formatShortDateRange } from "@utils/date-helpers";
import { formatPlacePhrases } from "@utils/string-helpers";
import { mainEdition } from "@utils/festa-major";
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

  // The hub gives its main festa's dates.
  const main = shown ? mainEdition(shown.editions) : null;
  const dates = main ? formatShortDateRange(main.start, main.end, locale) : "";
  // The first act with an image (often the festa's poster) is the page's LCP.
  const cover = [...(main?.acts ?? []), ...(shown?.announced ?? [])].find(
    (act) => act.imageUrl,
  );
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

  return (
    <>
      <JsonLdServer id="festa-major-collection" data={collection} />
      {itemList && <JsonLdServer id="festa-major-itemlist" data={itemList} />}
      <SitemapLayout>
        <SitemapBreadcrumb items={breadcrumbs} />
        <header className="stack gap-2 text-center">
          <h1 className="heading-2">{title}</h1>
          {shown && shown.acts.length > 0 && (
            <p className="body-normal text-foreground/80">
              {t("intro", { count: shown.acts.length })}
              {dates &&
                ` ${
                  main?.label
                    ? t("introFestaDates", { festa: main.label, dates })
                    : t("introDates", { dates })
                }`}
            </p>
          )}
          {shown && !shown.isCurrentYear && (
            <p className="body-small text-muted-foreground">
              {t("previousYearNotice", { currentYear, year: shown.year })}
            </p>
          )}
        </header>

        {cover?.imageUrl && (
          <>
            <ImagePreload image={cover.imageUrl} context="featured" />
            <div className="relative w-full max-w-2xl mx-auto aspect-[3/2] overflow-hidden rounded-card bg-muted">
              <Image
                image={cover.imageUrl}
                title={cover.title}
                priority
                context="featured"
                className="w-full h-full"
              />
            </div>
          </>
        )}

        {!data.available && (
          <p className="body-normal text-center">{t("unavailable")}</p>
        )}
        {shown && shown.acts.length === 0 && (
          <p className="body-normal text-center">{t("empty", { placeOf })}</p>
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
            today={today}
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

        <FestaMajorFestaList
          festes={data.festes}
          townSlug={place.slug}
          currentYear={currentYear}
          locale={locale}
          title={t("festesTitle", { placeOf })}
          ownFestaLabel={ownFestaLabel}
        />

        {shown && shown.editions.length > 0 && (
          <FestaMajorProgramme
            id={FESTA_MAJOR_PROGRAMME_ID}
            title={t("programmeTitle")}
            editions={shown.editions}
            locale={locale}
            today={today}
            mutePast={shown.isCurrentYear}
            ownFestaLabel={ownFestaLabel}
          />
        )}

        {shown && shown.previousEditions.length > 0 && (
          <FestaMajorPreviousYear
            title={t("previousTitle", { year: currentYear - 1 })}
            linkLabel={t("previousLink")}
            editions={shown.previousEditions}
            townSlug={place.slug}
            year={currentYear - 1}
            locale={locale}
            ownFestaLabel={ownFestaLabel}
          />
        )}

        <FestaMajorLinkList title={t("moreTitle")} links={links} />
      </SitemapLayout>
    </>
  );
}
