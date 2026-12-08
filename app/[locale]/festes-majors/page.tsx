import { getTranslations } from "next-intl/server";
import { locale as rootLocale } from "next/root-params";
import { siteUrl } from "@config/index";
import JsonLdServer from "@components/partials/JsonLdServer";
import {
  buildPageMeta,
  generateCollectionPageSchema,
} from "@components/partials/seo-meta";
import SitemapLayout from "@components/ui/sitemap/SitemapLayout";
import HubHeader from "@components/ui/directory/HubHeader";
import SponsorBannerSlot from "@components/ui/sponsor/SponsorBannerSlot";
import FestaMajorDirectory, {
  FestaMajorStats,
} from "@components/ui/festaMajor/FestaMajorDirectory";
import FestaMajorLinkList from "@components/ui/festaMajor/FestaMajorLinkList";
import { FESTIVITY_TYPES } from "@config/festivities";
import { fetchFestaMajorCalendar } from "@lib/api/festes-majors";
import { madridTodayYmd } from "@lib/dates";
import { FESTES_MAJORS_SEGMENT } from "@utils/constants";
import { splitSpotlightTowns } from "@utils/festa-major-calendar";
import { festivityPath } from "@utils/festivity";
import { toLocalizedUrl } from "@utils/i18n-seo";
import type { AppLocale } from "types/i18n";

const PATH = `/${FESTES_MAJORS_SEGMENT}`;

/** fetchFestaMajorCalendar awaits connection(), so the year is safe to read. */
async function loadCalendar() {
  const calendar = await fetchFestaMajorCalendar();
  const today = madridTodayYmd();
  return { calendar, today, year: Number(today.slice(0, 4)) };
}

export async function generateMetadata() {
  const locale = (await rootLocale()) as AppLocale;
  const [t, { calendar, year }] = await Promise.all([
    getTranslations({ locale, namespace: "Pages.FestesMajors" }),
    loadCalendar(),
  ]);
  return buildPageMeta({
    title: t("metaTitle", { year }),
    description: t("metaDescription", { year }),
    canonical: `${siteUrl}${PATH}`,
    locale,
    robotsOverride:
      calendar && calendar.towns.length === 0 ? "noindex, follow" : undefined,
  });
}

export default async function Page() {
  const locale = (await rootLocale()) as AppLocale;
  const [t, tHub, tFestivity, { calendar, today, year }] = await Promise.all([
    getTranslations({ locale, namespace: "Pages.FestesMajors" }),
    getTranslations({ locale, namespace: "Pages.FestaMajor" }),
    getTranslations({ locale, namespace: "Pages.Festivity" }),
    loadCalendar(),
  ]);
  const title = t("title", { year });
  const towns = calendar?.towns ?? [];
  const { thisWeekend, upcoming } = calendar
    ? splitSpotlightTowns(calendar, today)
    : { thisWeekend: [], upcoming: [] };
  const breadcrumbs = [
    { name: tHub("breadcrumbHome"), url: toLocalizedUrl("/", locale) },
    { name: tHub("breadcrumbAll"), url: toLocalizedUrl(PATH, locale) },
  ];
  const collection = generateCollectionPageSchema({
    title,
    description: t("metaDescription", { year }),
    url: toLocalizedUrl(PATH, locale),
    breadcrumbs,
    locale,
  });

  return (
    <>
      <JsonLdServer id="festes-majors-collection" data={collection} />
      <SitemapLayout testId="festes-majors-page">
        <HubHeader
          breadcrumbs={breadcrumbs}
          title={title}
          lead={t("lead")}
          stats={
            towns.length > 0 ? (
              <FestaMajorStats
                townCount={towns.length}
                weekendCount={thisWeekend.length}
                upcomingCount={upcoming.length}
                locale={locale}
              />
            ) : undefined
          }
        />

        {!calendar && (
          <p className="body-normal text-muted-foreground">
            {t("unavailable")}
          </p>
        )}
        {calendar && towns.length === 0 && (
          <p className="body-normal text-muted-foreground">{t("empty")}</p>
        )}

        <SponsorBannerSlot place="catalunya" />

        {calendar && towns.length > 0 && (
          <FestaMajorDirectory
            calendar={calendar}
            locale={locale}
            today={today}
            showRegion
            calendarTitle={t("calendarTitle", { year })}
          />
        )}

        <FestaMajorLinkList
          title={t("festivitiesTitle")}
          links={FESTIVITY_TYPES.map((type) => ({
            href: festivityPath(type.slug),
            label: tFestivity(`types.${type.messageKey}.name`),
          }))}
        />
      </SitemapLayout>
    </>
  );
}
