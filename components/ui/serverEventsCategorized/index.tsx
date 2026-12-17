import { Suspense } from "react";
import { captureException } from "@sentry/nextjs";
import dynamic from "next/dynamic";
import { getTranslations } from "next-intl/server";
import { ChevronRightIcon } from "@heroicons/react/24/solid";
import {
  SparklesIcon,
  ShoppingBagIcon,
  FaceSmileIcon as EmojiHappyIcon,
  MusicalNoteIcon as MusicNoteIcon,
  TicketIcon,
  PhotoIcon as PhotographIcon,
  CalendarDaysIcon,
} from "@heroicons/react/24/outline";
import SponsorBannerSlot from "@components/ui/sponsor/SponsorBannerSlot";
import { EventSummaryResponseDTO } from "types/api/event";
import NoEventsFound from "@components/ui/common/noEventsFound";
import type {
  SeoLinkSection,
  ServerEventsCategorizedContentProps,
  ServerEventsCategorizedProps,
} from "types/props";
import { formatCatalanDe } from "@utils/helpers";
import { LocalizedPressableAnchor } from "@components/ui/primitives/PressableAnchor";
import type { CategorySummaryResponseDTO } from "types/api/category";
import {
  PRIORITY_CATEGORY_SLUGS,
  MAX_CATEGORY_SECTIONS,
} from "@config/categories";
import { SEE_ALL_LINK_CLASS } from "@utils/constants";
import { filterActiveEvents } from "@utils/event-helpers";
import {
  selectCategoryHomepageEvents,
  selectPopularHomepageEvents,
} from "@utils/homepage-curation";
import { CategoryEventsSection } from "./CategoryEventsSection";
import { HomeTerritoryHub } from "./HomeTerritoryHub";
import EventsAroundServer from "@components/ui/eventsAround/EventsAroundServer";
import PromotedEventsSection from "@components/ui/promotedEvents/PromotedEventsSection";
import HeroSectionSkeleton, {
  getHeroSkeletonCopy,
} from "../hero/HeroSectionSkeleton";
import { getLocaleSafely } from "@utils/i18n-seo";
import { DEFAULT_LOCALE } from "types/i18n";
import { getCategoryLabel } from "@utils/category-helpers";
import HomeHero from "@components/ui/hero/HomeHero";
import HomeEventsSkeleton from "@components/ui/common/skeletons/HomeEventsSkeleton";

// Enable streaming with Suspense; dynamic typing doesn’t yet expose `suspense`.
const HeroSection = (dynamic as any)(
  () => import("../hero/HeroSection"),
  { suspense: true },
);

const CATEGORY_ICONS: Record<string, typeof SparklesIcon> = {
  "festes-populars": SparklesIcon,
  "fires-i-mercats": ShoppingBagIcon,
  "familia-i-infants": EmojiHappyIcon,
  musica: MusicNoteIcon,
  teatre: TicketIcon,
  exposicions: PhotographIcon,
} as const;

const PRIORITY_CATEGORY_ORDER = new Map(
  PRIORITY_CATEGORY_SLUGS.map((slug, index) => [slug, index]),
);

const resolveCategoryDetails = (
  categoryKey: string,
  firstEvent: EventSummaryResponseDTO | undefined,
  allCategories: CategorySummaryResponseDTO[] | undefined,
): { categoryName: string; categorySlug: string } => {
  const safeToLowerCase = (value: unknown): string => {
    if (typeof value !== "string" || !value) return "";
    return value.toLowerCase();
  };

  const normalizedKey = safeToLowerCase(categoryKey);

  const findMatchingCategory = (
    categories: Array<{ name?: string; slug?: string }>,
  ): { name: string; slug: string } | undefined => {
    const found = categories.find((cat) => {
      if (!cat?.name || !cat.slug) return false;
      const catName = safeToLowerCase(cat.name);
      const catSlug = safeToLowerCase(cat.slug);
      return catName === normalizedKey || catSlug === normalizedKey;
    });
    if (found?.name && found.slug) {
      return { name: found.name, slug: found.slug };
    }
    return undefined;
  };

  if (firstEvent?.categories?.length) {
    const matchingCategory = findMatchingCategory(firstEvent.categories);
    if (matchingCategory) {
      return {
        categoryName: matchingCategory.name,
        categorySlug: matchingCategory.slug,
      };
    }
    const firstValid = firstEvent.categories.find(
      (cat) => cat?.name && cat.slug,
    );
    if (firstValid) {
      return {
        categoryName: firstValid.name,
        categorySlug: firstValid.slug,
      };
    }
  }

  if (allCategories?.length) {
    const matchingCategory = findMatchingCategory(allCategories);
    if (matchingCategory) {
      return {
        categoryName: matchingCategory.name,
        categorySlug: matchingCategory.slug,
      };
    }
  }

  const safeCategory = typeof categoryKey === "string" ? categoryKey : "";
  const categoryName =
    safeCategory.length > 0
      ? safeCategory.charAt(0).toUpperCase() +
        safeCategory.slice(1).replace(/-/g, " ")
      : "";
  return {
    categoryName,
    categorySlug: safeCategory,
  };
};

async function ServerEventsCategorized({
  pageData,
  seasonalLinks = [],
  seoLinkSections = [],
  ...contentProps
}: ServerEventsCategorizedProps) {
  const locale = await getLocaleSafely();
  const [tCategories, tServerCategories, heroSkeletonCopy] = await Promise.all([
    getTranslations({ locale, namespace: "Config.Categories" }),
    getTranslations({ locale, namespace: "Components.ServerEventsCategorized" }),
    getHeroSkeletonCopy(locale, pageData?.subTitle ?? ""),
  ]);

  const prefix = locale === DEFAULT_LOCALE ? "" : `/${locale}`;
  const withLocale = (path: string) => {
    if (!path.startsWith("/")) return path;
    if (!prefix) return path;
    if (path === "/") return prefix;
    if (path.startsWith(prefix)) return path;
    return `${prefix}${path}`;
  };

  const quickCategoryLinks = Object.entries(CATEGORY_ICONS).map(
    ([slug, Icon]) => ({
      label: getCategoryLabel(slug, slug, tCategories),
      url: withLocale(`/catalunya/${slug}`),
      categorySlug: slug,
      Icon,
    }),
  );

  return (
    <div className="w-full bg-background">
      <HomeHero>
        <Suspense fallback={<HeroSectionSkeleton copy={heroSkeletonCopy} />}>
          <HeroSection subTitle={pageData?.subTitle} />
        </Suspense>
      </HomeHero>

      <nav
        aria-label={tServerCategories("interestsAriaLabel")}
        className="border-b border-border/50 bg-background"
        data-testid="home-interests-bar"
      >
        <div className="container py-3">
          <div className="flex items-center gap-2 overflow-x-auto no-scrollbar py-0.5">
            {seasonalLinks.slice(0, 1).map((item) => (
              <LocalizedPressableAnchor
                locale={locale}
                key={item.href}
                href={withLocale(item.href)}
                prefetch={false}
                variant="plain"
                className="inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 rounded-badge border border-primary/40 bg-primary/5 px-3.5 py-2 text-xs font-semibold uppercase tracking-wide text-primary hover:border-primary hover:bg-primary/10 transition-colors focus-ring"
                data-analytics-event-name="home_chip_click"
                data-analytics-context="home_festivity_strip"
              >
                <CalendarDaysIcon
                  className="h-4 w-4 shrink-0"
                  aria-hidden="true"
                />
                <span>{item.shortLabel ?? item.label}</span>
              </LocalizedPressableAnchor>
            ))}

            {quickCategoryLinks.map(({ label, url, categorySlug, Icon }) => (
              <LocalizedPressableAnchor
                locale={locale}
                key={url}
                href={url}
                prefetch={false}
                variant="plain"
                className="btn-category whitespace-nowrap shrink-0 text-xs py-2 px-3.5"
                data-analytics-event-name="select_category"
                data-analytics-context="home_quick_categories"
                data-analytics-place-slug="catalunya"
                data-analytics-category-slug={categorySlug}
              >
                <Icon
                  className="h-4 w-4 text-primary shrink-0"
                  aria-hidden="true"
                />
                <span>{label}</span>
              </LocalizedPressableAnchor>
            ))}
          </div>
        </div>
      </nav>

      <Suspense fallback={<HomeEventsSkeleton />}>
        <ServerEventsCategorizedContent
          localePrefix={prefix}
          seoLinkSections={seoLinkSections}
          {...contentProps}
        />
      </Suspense>
    </div>
  );
}

export async function ServerEventsCategorizedContent({
  categorizedEventsPromise,
  categoriesPromise,
  seoLinkSections = [],
  localePrefix = "",
}: ServerEventsCategorizedContentProps & {
  localePrefix?: string;
  seoLinkSections?: SeoLinkSection[];
}) {
  const locale = await getLocaleSafely();

  const safeCategoriesPromise = (
    categoriesPromise || Promise.resolve([])
  ).catch((err) => {
    captureException(err, { tags: { section: "categories-fetch" } });
    return [] as CategorySummaryResponseDTO[];
  });

  const safeCategorizedEventsPromise = categorizedEventsPromise.catch((err) => {
    captureException(err, { tags: { section: "categorized-events-fetch" } });
    return {};
  });

  const [categorizedEvents, categories] = await Promise.all([
    safeCategorizedEventsPromise,
    safeCategoriesPromise,
  ]);

  const filteredCategorizedEvents = Object.entries(categorizedEvents).reduce(
    (acc, [category, events]) => {
      const activeEvents = filterActiveEvents(events);
      if (activeEvents.length > 0) {
        acc[category] = activeEvents;
      }
      return acc;
    },
    {} as Record<string, EventSummaryResponseDTO[]>,
  );

  const popularEvents = selectPopularHomepageEvents(
    filteredCategorizedEvents,
    8,
  );
  const shownEventIds = new Set(popularEvents.map((event) => event.id));

  const categoryCandidates = Object.entries(filteredCategorizedEvents).map(
    ([category, events]) => {
      const firstEvent = events[0];
      const { categoryName, categorySlug } = resolveCategoryDetails(
        category,
        firstEvent,
        categories,
      );
      const normalizedSlug = categorySlug?.toLowerCase() ?? "";

      return {
        key: category,
        rawEvents: events,
        categoryName,
        categorySlug,
        normalizedSlug,
        categoryPhrase: formatCatalanDe(categoryName, true, true),
      };
    },
  );

  const prioritizedSections: typeof categoryCandidates = [];
  const otherSections: typeof categoryCandidates = [];

  for (const section of categoryCandidates) {
    if (
      section.normalizedSlug &&
      PRIORITY_CATEGORY_ORDER.has(
        section.normalizedSlug as (typeof PRIORITY_CATEGORY_SLUGS)[number],
      )
    ) {
      prioritizedSections.push(section);
    } else {
      otherSections.push(section);
    }
  }

  prioritizedSections.sort(
    (a, b) =>
      PRIORITY_CATEGORY_ORDER.get(
        a.normalizedSlug as (typeof PRIORITY_CATEGORY_SLUGS)[number],
      )! -
      PRIORITY_CATEGORY_ORDER.get(
        b.normalizedSlug as (typeof PRIORITY_CATEGORY_SLUGS)[number],
      )!,
  );

  const categorySectionsToRender = [...prioritizedSections, ...otherSections]
    .slice(0, MAX_CATEGORY_SECTIONS)
    .map((section) => {
      const selectedEvents = selectCategoryHomepageEvents(
        section.rawEvents,
        shownEventIds,
        5,
      );
      for (const event of selectedEvents) {
        shownEventIds.add(event.id);
      }
      return {
        ...section,
        events: selectedEvents,
      };
    });

  const hasEvents =
    categorySectionsToRender.length > 0 || popularEvents.length > 0;

  if (!hasEvents) {
    return (
      <>
        <Suspense fallback={null}>
          <PromotedEventsSection />
        </Suspense>
        <NoEventsFound />
      </>
    );
  }

  const [tCategory, tCategories, tCta] = await Promise.all([
    getTranslations({ locale, namespace: "Components.CategoryEventsSection" }),
    getTranslations({ locale, namespace: "Config.Categories" }),
    getTranslations({ locale, namespace: "Components.ServerEventsCategorized" }),
  ]);

  const withLocale = (path: string) => {
    if (!path.startsWith("/")) return path;
    if (!localePrefix) return path;
    if (path === "/") return localePrefix;
    if (path.startsWith(localePrefix)) return path;
    return `${localePrefix}${path}`;
  };

  return (
    <>
      <Suspense fallback={null}>
        <PromotedEventsSection />
      </Suspense>

      {popularEvents.length > 0 && (
        <div className="container">
          <section
            className="py-section-y border-b border-border/40"
            data-analytics-container="true"
            data-analytics-context="home_popular"
            data-analytics-place-slug="catalunya"
          >
            <div className="flex justify-between items-center gap-element-gap-sm">
              <h2 className="heading-2 text-foreground-strong">
                {tCta("popularTitle")}
              </h2>
              <LocalizedPressableAnchor
                locale={locale}
                href={withLocale("/catalunya")}
                className={SEE_ALL_LINK_CLASS}
                prefetch={false}
                variant="inline"
              >
                {tCategory("seeMore")}{" "}
                <ChevronRightIcon className="w-5 h-5" aria-hidden="true" />
              </LocalizedPressableAnchor>
            </div>
            <EventsAroundServer
              events={popularEvents}
              usePriority={false}
              showJsonLd={false}
              title={tCta("popularTitle")}
              jsonLdId="popular-events"
              analyticsListName="home_popular"
              analyticsContext={{ placeSlug: "catalunya" }}
            />
          </section>
        </div>
      )}

      <SponsorBannerSlot place="catalunya" hideHouseAd />

      <div className="container">
        {categorySectionsToRender.map((section) => {
          const localizedCategoryName = getCategoryLabel(
            section.categorySlug,
            section.categoryName,
            tCategories,
          );
          const categoryPhrase = formatCatalanDe(
            localizedCategoryName,
            true,
            true,
          );

          return (
            <div key={section.key} className="content-auto-section">
              <CategoryEventsSection
                events={section.events}
                categoryName={localizedCategoryName}
                categorySlug={section.categorySlug}
                categoryPhrase={categoryPhrase}
                categories={categories}
                shouldUsePriority={false}
                labels={{
                  heading:
                    locale === DEFAULT_LOCALE
                      ? tCategory("heading", { categoryPhrase })
                      : tCategory("headingNoArticle", {
                          categoryName: localizedCategoryName,
                        }),
                  seeMore: tCategory("seeMore"),
                }}
              />
            </div>
          );
        })}
      </div>

      <HomeTerritoryHub
        locale={locale}
        withLocale={withLocale}
        seoLinkSections={seoLinkSections}
        labels={{
          title: tCta("territoryTitle"),
          subtitle: tCta("territorySubtitle"),
          capital: tCta("territoryCapital"),
          comarca: tCta("territoryComarca"),
        }}
      />

      <section className="pb-section-y container">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-element-gap">
          <div className="rounded-card border border-border/50 bg-muted/40 p-card-padding flex flex-col justify-between gap-element-gap">
            <div className="stack gap-1.5">
              <h2 className="heading-3 text-foreground-strong">
                {tCta("consumerTitle")}
              </h2>
              <p className="body-small text-muted-foreground">
                {tCta("consumerDescription")}
              </p>
            </div>
            <div>
              <LocalizedPressableAnchor
                locale={locale}
                href={withLocale("/catalunya")}
                prefetch={false}
                variant="plain"
                className="btn-neutral w-full sm:w-auto"
              >
                {tCta("ctaButton")}
              </LocalizedPressableAnchor>
            </div>
          </div>

          <div className="rounded-card border border-border/50 bg-muted/40 p-card-padding flex flex-col justify-between gap-element-gap">
            <div className="stack gap-1.5">
              <h2 className="heading-3 text-foreground-strong">
                {tCta("organizerTitle")}
              </h2>
              <p className="body-small text-muted-foreground">
                {tCta("organizerDescription")}
              </p>
            </div>
            <div>
              <LocalizedPressableAnchor
                locale={locale}
                href={withLocale("/publica")}
                prefetch={false}
                variant="plain"
                className="btn-outline w-full sm:w-auto"
                data-analytics-event-name="home_organizer_cta_click"
                data-analytics-context="home_utility_strip"
              >
                {tCta("organizerButton")}
              </LocalizedPressableAnchor>
            </div>
          </div>
        </div>
      </section>
    </>
  );
}

export default ServerEventsCategorized;
