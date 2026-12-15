import { Suspense } from "react";
import type { JSX } from "react";
import dynamic from "next/dynamic";
import HybridEventsList from "@components/ui/hybridEventsList";
import {
  getPromotedEvents,
  PromotedEventsRow,
} from "@components/ui/promotedEvents/PromotedEventsSection";
import JsonLdServer from "./JsonLdServer";
import { EventsListSkeleton } from "@components/ui/common/skeletons";
import { FilterLoadingProvider } from "@components/context/FilterLoadingContext";
import { UrlFiltersProvider } from "@components/context/UrlFiltersContext";
import FilterLoadingGate from "@components/ui/common/FilterLoadingGate";
import type { PlacePageShellProps } from "types/props";
import { getTranslations } from "next-intl/server";
import { getLocaleSafely, toLocalizedUrl } from "@utils/i18n-seo";
import { generateBreadcrumbList } from "@components/partials/seo-meta";
import {
  DEFAULT_FILTER_VALUE,
  getDateLabelKey,
} from "@utils/constants";
import {
  addPlaceBreadcrumb,
  addRegionBreadcrumb,
  addIntermediateDateBreadcrumb,
  addCurrentPageBreadcrumb,
  handleCatalunyaHomepage,
  updatePlaceBreadcrumbUrl,
} from "@utils/breadcrumb-helpers";
import type { BreadcrumbItem } from "types/common";
import type { AppLocale } from "types/i18n";
import CardImagePreload from "@components/ui/common/image/CardImagePreload";
import { TOWN_TEST_CONTENT_GROUP } from "@config/town-seo-test";
import { DATE_COUNT_TEST_DATES } from "@config/date-count-test";
import { connection } from "next/server";

// Lazy load below-the-fold client component via client component wrapper
// This allows us to use ssr: false in Next.js 16 (required for client components)
import LazyClientInteractiveLayer from "./LazyClientInteractiveLayer";

// Lazy load explore navigation - below the fold, server component
const PlacePageExploreNav = dynamic(
  () => import("@components/ui/placePageExploreNav"),
  { loading: () => null }
);

// Lazy load nearby places cross-links - below the fold, server component
const ExploreNearby = dynamic(
  () => import("@components/ui/exploreNearby/ExploreNearby"),
  { loading: () => null }
);

// Festa major and Nadal hub links - below the fold, server component
const PlaceFestesLinks = dynamic(
  () => import("@components/ui/festaMajor/PlaceFestesLinks"),
  { loading: () => null }
);

const PlaceEmbedCta = dynamic(
  () => import("@components/ui/embed/PlaceEmbedCta"),
  { loading: () => null }
);

// Town-page test, group B only (config/town-seo-test.ts)
const TownGuide = dynamic(
  () => import("@components/ui/townGuide/TownGuide"),
  { loading: () => null }
);


function buildPlaceBreadcrumbs({
  homeLabel,
  place,
  placeLabel,
  regionLabel,
  regionSlug,
  date,
  category,
  categoryLabel,
  locale,
  currentUrl,
  dateLabel,
}: {
  homeLabel: string;
  place: string;
  placeLabel: string;
  regionLabel?: string;
  regionSlug?: string;
  date?: string;
  category?: string;
  categoryLabel?: string;
  locale: AppLocale;
  currentUrl: string;
  dateLabel?: string;
}): BreadcrumbItem[] {
  const breadcrumbs: BreadcrumbItem[] = [
    { name: homeLabel, url: toLocalizedUrl("/", locale) },
  ];

  // For cities, add parent region breadcrumb first (SEO: geographic hierarchy)
  if (regionLabel && regionSlug && place !== "catalunya") {
    addRegionBreadcrumb(breadcrumbs, regionLabel, regionSlug, locale);
  }

  // Add place breadcrumb if not catalunya
  addPlaceBreadcrumb(breadcrumbs, place, placeLabel, locale);

  const hasSpecificDate = !!date && date !== DEFAULT_FILTER_VALUE;
  const hasSpecificCategory = !!category && category !== DEFAULT_FILTER_VALUE;

  // Handle different breadcrumb scenarios
  if (hasSpecificDate && !hasSpecificCategory) {
    // Current page is date only
    addCurrentPageBreadcrumb(
      breadcrumbs,
      hasSpecificDate,
      hasSpecificCategory,
      date,
      dateLabel,
      category,
      categoryLabel,
      currentUrl
    );
  } else if (hasSpecificCategory) {
    // Category is present - may have intermediate date
    if (hasSpecificDate) {
      addIntermediateDateBreadcrumb(
        breadcrumbs,
        place,
        date as string,
        dateLabel,
        locale
      );
    }
    addCurrentPageBreadcrumb(
      breadcrumbs,
      hasSpecificDate,
      hasSpecificCategory,
      date,
      dateLabel,
      category,
      categoryLabel,
      currentUrl
    );
  } else if (place === "catalunya") {
    // Homepage canonical
    handleCatalunyaHomepage(breadcrumbs, homeLabel, currentUrl);
  } else {
    // Current page is place only
    updatePlaceBreadcrumbUrl(breadcrumbs, currentUrl);
  }

  return breadcrumbs;
}

const buildFilterLabels = async () => {
  const tFilters = await getTranslations("Config.Filters");
  const tFiltersUi = await getTranslations("Components.Filters");
  const tByDates = await getTranslations("Config.ByDates");

  return {
    triggerLabel: tFiltersUi("triggerLabel"),
    displayNameMap: {
      place: tFilters("place"),
      category: tFilters("category"),
      byDate: tFilters("date"),
      distance: tFilters("distance"),
      searchTerm: tFilters("search"),
      price: tFilters("price"),
    },
    byDates: {
      avui: tByDates("today"),
      dema: tByDates("tomorrow"),
      setmana: tByDates("week"),
      "cap-de-setmana": tByDates("weekend"),
    },
    prices: {
      gratis: tFiltersUi("priceFree"),
      pagament: tFiltersUi("pricePaid"),
    },
  };
};

export default async function PlacePageShell({
  eventsPromise,
  shellDataPromise,
  place,
  category,
  date,
  categories = [],
  webPageSchemaFactory,
}: PlacePageShellProps) {
  const { placeTypeLabel } = await shellDataPromise;
  const filterLabels = await buildFilterLabels();

  return (
    <FilterLoadingProvider>
      <UrlFiltersProvider categories={categories}>
        <Suspense fallback={<EventsListSkeleton />}>
          <PlacePageContent
            shellDataPromise={shellDataPromise}
            eventsPromise={eventsPromise}
            place={place}
            category={category}
            date={date}
            categories={categories}
            webPageSchemaFactory={webPageSchemaFactory}
          />
        </Suspense>

        {/* Client Interactive Layer - Lazy loaded (filters, below fold) */}
        <Suspense fallback={null}>
          <LazyClientInteractiveLayer
            categories={categories}
            placeTypeLabel={placeTypeLabel}
            filterLabels={filterLabels}
          />
        </Suspense>
      </UrlFiltersProvider>
    </FilterLoadingProvider>
  );
}

export async function ClientLayerWithPlaceLabel({
  shellDataPromise,
  categories = [],
  filterLabels: filterLabelsOverride,
}: Pick<PlacePageShellProps, "shellDataPromise" | "categories"> & {
  filterLabels?: Awaited<ReturnType<typeof buildFilterLabels>>;
}) {
  const filterLabels =
    filterLabelsOverride ??
    (await buildFilterLabels().catch(() => ({
      triggerLabel: "",
      displayNameMap: {
        place: "place",
        category: "category",
        byDate: "date",
        distance: "distance",
        searchTerm: "search",
        price: "price",
      },
      byDates: {},
      prices: { gratis: "gratis", pagament: "pagament" },
    })));
  const { placeTypeLabel } = await shellDataPromise;

  return (
    <FilterLoadingProvider>
      <UrlFiltersProvider categories={categories}>
        <Suspense fallback={null}>
          <LazyClientInteractiveLayer
            categories={categories}
            placeTypeLabel={placeTypeLabel}
            filterLabels={filterLabels}
          />
        </Suspense>
      </UrlFiltersProvider>
    </FilterLoadingProvider>
  );
}

async function PlacePageContent({
  shellDataPromise,
  eventsPromise,
  place,
  category,
  date,
  categories,
  webPageSchemaFactory,
}: Pick<
  PlacePageShellProps,
  | "shellDataPromise"
  | "eventsPromise"
  | "place"
  | "category"
  | "date"
  | "categories"
  | "webPageSchemaFactory"
>): Promise<JSX.Element> {
  // Opt out of cacheComponents caching — the conditional JSON-LD tree below
  // depends on event data (variable structuredScripts count, optional webPageSchema,
  // optional LCP preload link). Without this, React caches one tree shape and
  // the replay produces a different one → "Expected Fragment but got script".
  await connection();

  // Await shell data and events in parallel
  // placeIsExpandable gates filter quicklinks on event depth. Mirrors sitemap
  // policy: cities with fewer than SITEMAP_MIN_EVENTS_FOR_EXPANSION (40) events
  // shouldn't emit /[place]/[date] or /[place]/[category] internal links — those
  // URLs are near-duplicates of the parent page and end up in GSC's "Crawled —
  // currently not indexed" bucket. Regions always expand.
  // Promoted events load with the list (not in their own Suspense), so the
  // row never pops in later and pushes the list down.
  const [
    { placeTypeLabel, pageData },
    { events, noEventsFound, serverHasMore, ssrPageSize, structuredScripts, placeIsExpandable, totalEvents },
    promotedEvents,
  ] = await Promise.all([shellDataPromise, eventsPromise, getPromotedEvents(place)]);

  const tBreadcrumbs = await getTranslations("Components.Breadcrumbs");
  const tByDates = await getTranslations("Config.ByDates");
  const locale = await getLocaleSafely();

  // Generate webPageSchema after shell data is available
  const webPageSchema = webPageSchemaFactory
    ? webPageSchemaFactory({ placeTypeLabel, pageData })
    : null;

  const hasSpecificCategory = !!category && category !== DEFAULT_FILTER_VALUE;
  const categoryName =
    hasSpecificCategory
      ? categories?.find((c) => c.slug === category)?.name || category
      : undefined;

  const dateSlug = date && date !== DEFAULT_FILTER_VALUE ? date : undefined;
  const hasSpecificDate = !!dateSlug;
  const dateLabelKey = dateSlug ? getDateLabelKey(dateSlug) : undefined;
  const dateLabel = dateSlug && dateLabelKey ? tByDates(dateLabelKey) : dateSlug;

  // Count-line test (#748). Fallback lists report totalEvents 0, so they get none.
  const countLine =
    dateSlug &&
    dateLabelKey &&
    DATE_COUNT_TEST_DATES.has(dateSlug) &&
    !hasSpecificCategory &&
    totalEvents
      ? (await getTranslations({ locale, namespace: "Components.DateCountLine" }))(
        dateLabelKey,
        { count: totalEvents }
      )
      : undefined;

  const breadcrumbItems = buildPlaceBreadcrumbs({
    homeLabel: tBreadcrumbs("home"),
    place,
    placeLabel: placeTypeLabel.label || place,
    regionLabel: placeTypeLabel.regionLabel,
    regionSlug: placeTypeLabel.regionSlug,
    date,
    category,
    categoryLabel: categoryName,
    locale,
    currentUrl: pageData.canonical,
    dateLabel,
  });

  const breadcrumbListSchema = generateBreadcrumbList(breadcrumbItems);

  const showTownGuide =
    placeTypeLabel.type === "town" &&
    TOWN_TEST_CONTENT_GROUP.has(place) &&
    !hasSpecificDate &&
    !hasSpecificCategory &&
    totalEvents !== undefined;

  return (
    <>
      {/* Preload LCP card image for faster Largest Contentful Paint */}
      <CardImagePreload events={events} />

      {webPageSchema && (
        <JsonLdServer id="webpage-schema" data={webPageSchema} />
      )}

      {breadcrumbListSchema && (
        <JsonLdServer id="breadcrumbs-schema" data={breadcrumbListSchema} />
      )}

      {structuredScripts?.map((script) => (
        <JsonLdServer key={script.id} id={script.id} data={script.data} />
      ))}

      <FilterLoadingGate>
        <HybridEventsList
          initialEvents={events}
          placeTypeLabel={placeTypeLabel}
          pageData={pageData}
          noEventsFound={noEventsFound}
          place={place}
          category={category}
          date={date}
          serverHasMore={serverHasMore}
          ssrPageSize={ssrPageSize}
          categories={categories}
          promotedSlot={<PromotedEventsRow events={promotedEvents} placeSlug={place} />}
          countLine={countLine}
        />
      </FilterLoadingGate>

      {showTownGuide && (
        <Suspense fallback={null}>
          <TownGuide
            placeLabel={placeTypeLabel.label || place}
            regionLabel={placeTypeLabel.regionLabel}
            regionSlug={placeTypeLabel.regionSlug}
            events={events}
            totalEvents={totalEvents ?? 0}
          />
        </Suspense>
      )}

      {/* Explore Navigation - SEO internal links (below events) */}
      <Suspense fallback={null}>
        <PlacePageExploreNav
          place={place}
          date={date}
          category={category}
          categories={categories}
          placeLabel={placeTypeLabel.label || place}
          placeType={placeTypeLabel.type}
          expandable={placeIsExpandable}
        />
      </Suspense>

      {/* Explore Nearby - SEO cross-links to related places */}
      <Suspense fallback={null}>
        <ExploreNearby
          place={place}
          placeType={placeTypeLabel.type}
        />
      </Suspense>

      {/* Festa major and Nadal hubs - SEO links to the festivity pages */}
      <Suspense fallback={null}>
        <PlaceFestesLinks
          place={place}
          placeType={placeTypeLabel.type}
          placeLabel={placeTypeLabel.label || place}
        />
      </Suspense>

      <Suspense fallback={null}>
        <PlaceEmbedCta
          place={place}
          placeType={placeTypeLabel.type}
          placeLabel={placeTypeLabel.label || place}
        />
      </Suspense>

    </>
  );
}
