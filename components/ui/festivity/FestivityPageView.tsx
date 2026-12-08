import { locale as rootLocale } from "next/root-params";
import JsonLdServer from "@components/partials/JsonLdServer";
import {
  generateCollectionPageSchema,
  generateItemListStructuredData,
} from "@components/partials/seo-meta";
import EventCardList from "@components/ui/card/EventCardList";
import CardImagePreload from "@components/ui/common/image/CardImagePreload";
import SitemapLayout from "@components/ui/sitemap/SitemapLayout";
import SponsorBannerSlot from "@components/ui/sponsor/SponsorBannerSlot";
import HubHeader from "@components/ui/directory/HubHeader";
import DirectoryFilterBar from "@components/ui/directory/DirectoryFilterBar";
import FestaMajorLinkList from "@components/ui/festaMajor/FestaMajorLinkList";
import FestivityActList from "@components/ui/festivity/FestivityActList";
import { fetchFestivityPage } from "@lib/api/festivities";
import { getFestivityCopy } from "@lib/seo/festivity";
import { FESTIVITY_TYPES } from "@config/festivities";
import { FESTES_MAJORS_SEGMENT } from "@utils/constants";
import { hasCardImage } from "@utils/event-helpers";
import {
  buildDirectorySearchText,
  collectFestivityRegions,
  festivityPath,
  getFestivityType,
  isThisWeekend,
  normalizeRegionSlug,
} from "@utils/festivity";
import { toLocalizedUrl } from "@utils/i18n-seo";
import { isEventSummaryResponseDTO } from "types/api/isEventSummaryResponseDTO";
import type { AppLocale } from "types/i18n";
import type { FestivityPageViewProps } from "types/props";

/** The body of every festivity page (/fires-de-nadal, /carnaval, …). */
export default async function FestivityPageView({
  slug,
}: FestivityPageViewProps) {
  const locale = (await rootLocale()) as AppLocale;
  const data = await fetchFestivityPage(slug);
  const { t, tHub, path, title, lead, metaDescription, breadcrumbs } =
    await getFestivityCopy(data, locale);
  const { upcoming, past, pending, towns } = data;
  // Selects the season's wording ("el Nadal passat", "el Carnaval passat").
  const season = { type: getFestivityType(slug).messageKey };
  const pageUrl = toLocalizedUrl(path, locale);
  const itemList = generateItemListStructuredData(
    upcoming,
    title,
    metaDescription,
    locale,
    pageUrl,
  );
  const collection = generateCollectionPageSchema({
    title,
    description: metaDescription,
    url: pageUrl,
    breadcrumbs,
    mainEntity: itemList ? { "@id": itemList["@id"] } : undefined,
    locale,
  });
  const priorityIndex = upcoming.findIndex(hasCardImage);
  const isEmpty = upcoming.length + past.length + pending.length === 0;
  const weekendCount = upcoming.filter((event) =>
    isThisWeekend(event, data.today),
  ).length;
  const regions = collectFestivityRegions(data, locale);
  const stats =
    towns > 0 ? (
      <>
        <span>{t("townsStat", { count: towns })}</span>
        {weekendCount > 0 && (
          <>
            <span aria-hidden="true">·</span>
            <span className="inline-flex items-center gap-1.5 font-semibold text-primary-dark">
              <span
                className="inline-block h-2 w-2 rounded-full bg-primary"
                aria-hidden="true"
              />
              {t("weekendStat", { count: weekendCount })}
            </span>
          </>
        )}
      </>
    ) : undefined;

  return (
    <>
      <CardImagePreload events={upcoming} />
      <JsonLdServer id="festivity-collection" data={collection} />
      {itemList && <JsonLdServer id="festivity-itemlist" data={itemList} />}
      <SitemapLayout testId="festivity-page">
        <HubHeader
          breadcrumbs={breadcrumbs}
          title={title}
          lead={lead}
          stats={stats}
        />

        {!data.available && (
          <p className="body-normal text-muted-foreground">
            {t("unavailable")}
          </p>
        )}
        {data.available && isEmpty && (
          <p className="body-normal text-muted-foreground">
            {t("empty", season)}
          </p>
        )}

        <SponsorBannerSlot place="catalunya" />

        {data.available && !isEmpty && (
          <DirectoryFilterBar
            regions={regions}
            totalUpcoming={upcoming.length}
            totalPending={pending.length}
            totalPast={past.length}
            showWhenFilter={upcoming.length > 0}
          >
            <section
              data-directory-section="upcoming"
              className="stack gap-4 w-full"
            >
              <h2 className="heading-2 text-foreground-strong">
                {t("upcomingTitle")}
              </h2>
              {upcoming.length > 0 ? (
                <EventCardList
                  events={upcoming}
                  priorityIndex={priorityIndex}
                  headingLevel="h3"
                  getItemProps={(event) => {
                    if (!isEventSummaryResponseDTO(event)) return undefined;
                    return {
                      "data-directory-item": "upcoming",
                      "data-region": normalizeRegionSlug(event.region?.slug),
                      "data-weekend": isThisWeekend(event, data.today)
                        ? "1"
                        : "0",
                      "data-search": buildDirectorySearchText(
                        event.city?.name,
                        event.title,
                      ),
                    };
                  }}
                />
              ) : (
                <p className="body-normal text-muted-foreground">
                  {t("noUpcoming", season)}
                </p>
              )}
            </section>

            <FestivityActList
              title={t("pendingTitle")}
              intro={t("pendingIntro", season)}
              items={pending}
              locale={locale}
              section="pending"
            />
            <FestivityActList
              title={t("pastTitle")}
              items={past}
              locale={locale}
              section="past"
              defaultOpen={upcoming.length === 0 && pending.length === 0}
              muted
            />
          </DirectoryFilterBar>
        )}

        <FestaMajorLinkList
          title={t("moreTitle")}
          links={[
            ...FESTIVITY_TYPES.filter((type) => type.slug !== slug).map(
              (type) => ({
                href: festivityPath(type.slug),
                label: t(`types.${type.messageKey}.name`),
              }),
            ),
            { href: `/${FESTES_MAJORS_SEGMENT}`, label: tHub("allFestes") },
            { href: "/catalunya", label: t("catalunyaAgenda") },
          ]}
        />
      </SitemapLayout>
    </>
  );
}
