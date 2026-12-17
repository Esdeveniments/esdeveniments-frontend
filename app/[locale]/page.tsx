import { Suspense } from "react";
import type { JSX } from "react";
import { locale as rootLocale } from "next/root-params";
import { getTranslations } from "next-intl/server";
import { getCategorizedEventsCached } from "@lib/api/events";
import { fetchCategories } from "@lib/api/categories";
import { generatePagesData } from "@components/partials/generatePagesData";
import {
  buildPageMeta,
  generateCollectionPageSchema,
  generateItemListStructuredData,
  generateSiteNavigationElementSchema,
  generateWebPageSchema,
} from "@components/partials/seo-meta";
import JsonLdServer from "@components/partials/JsonLdServer";
import type { NavigationItem, PageData } from "types/common";
import type { AppLocale } from "types/i18n";
import type { CategorySummaryResponseDTO } from "types/api/category";
import { CategorizedEvents } from "types/api/event";
import ServerEventsCategorized from "@components/ui/serverEventsCategorized";
import type { SeoLinkItem, SeoLinkSection } from "types/props";
import {
  selectDynamicHomepageTerritories,
  selectHomepageCuratedSections,
} from "@utils/homepage-curation";
import { buildTopAgendaLinks } from "@config/top-agenda-links";
import { connection } from "next/server";
import { madridTodayYmd } from "@lib/dates";
import { requireLocale } from "@lib/i18n/require-locale";
import { FESTES_MAJORS_SEGMENT } from "@utils/constants";
import {
  inSeasonFestivities,
  seasonalFestivityLinks,
} from "@utils/festivity";
import HomePageSkeleton from "@components/ui/common/skeletons/HomePageSkeleton";
import { getHeroSkeletonCopy } from "@components/ui/hero/HeroSectionSkeleton";

export async function generateMetadata() {
  const locale = requireLocale(await rootLocale());
  const pageData: PageData = await generatePagesData({
    place: "",
    byDate: "",
    locale,
  });
  return buildPageMeta({
    title: pageData.metaTitle,
    description: pageData.metaDescription,
    canonical: pageData.canonical,
    locale,
  });
}

// PPR static shell fallback: rendered into prerendered HTML per locale.
// Intentionally omits <h1>/<h2> so the streamed HeroSection supplies the sole <h1>
// without producing duplicate <h1> tags or an <h2> before <h1> in raw HTML.
const STATIC_FALLBACK_CONTENT: Record<
  AppLocale,
  { summary: string; description: string; apiNote: string }
> = {
  ca: {
    summary:
      "Agenda cultural a Catalunya amb concerts, exposicions, teatre, activitats familiars i plans per a totes les edats.",
    description:
      "Esdeveniments.cat és la plataforma gratuïta més completa per descobrir esdeveniments culturals a Catalunya. Consulta l'agenda de concerts, teatre, exposicions, festivals, activitats familiars i molt més en més de 900 municipis catalans. Troba què fer avui, demà o aquest cap de setmana a prop teu.",
    apiNote:
      "API pública gratuïta disponible a /llms.txt i /openapi.json — sense autenticació necessària.",
  },
  es: {
    summary:
      "Agenda cultural en Cataluña con conciertos, exposiciones, teatro, actividades familiares y planes para todas las edades.",
    description:
      "Esdeveniments.cat es la plataforma gratuita más completa para descubrir eventos culturales en Cataluña. Consulta la agenda de conciertos, teatro, exposiciones, festivales, actividades familiares y mucho más en más de 900 municipios catalanes. Encuentra qué hacer hoy, mañana o este fin de semana cerca de ti.",
    apiNote:
      "API pública gratuita disponible en /llms.txt y /openapi.json — sin autenticación necesaria.",
  },
  en: {
    summary:
      "Cultural agenda in Catalonia with concerts, exhibitions, theater, family activities and plans for all ages.",
    description:
      "Esdeveniments.cat is the most complete free platform to discover cultural events in Catalonia. Browse the agenda of concerts, theater, exhibitions, festivals, family activities and more across 900+ Catalan municipalities. Find what to do today, tomorrow or this weekend near you.",
    apiNote:
      "Free public API available at /llms.txt and /openapi.json — no authentication required.",
  },
};

function HomeStaticFallback({ locale }: { locale: AppLocale }) {
  const content = STATIC_FALLBACK_CONTENT[locale] ?? STATIC_FALLBACK_CONTENT.ca;
  return (
    <>
      {/* API doc links for agent discovery; <a> is used because these are machine-readable endpoints. */}
      {/* eslint-disable @next/next/no-html-link-for-pages */}
      <nav aria-label="Developer resources" className="sr-only">
        <a href="/openapi.json">API Documentation (OpenAPI)</a>
        <a href="/llms.txt">LLM Integration Guide</a>
        <a href="/api/llms.txt">API Reference</a>
        <a href="/.well-known/mcp">MCP Server</a>
      </nav>
      {/* eslint-enable @next/next/no-html-link-for-pages */}
      <noscript>
        <div>
          <p>{content.summary}</p>
          <p data-speakable="description">{content.description}</p>
          <p>{content.apiNote}</p>
          <p>
            <a href="/openapi.json">API Documentation (OpenAPI)</a>
            {" · "}
            <a href="/llms.txt">LLM Integration Guide</a>
          </p>
        </div>
      </noscript>
    </>
  );
}

export default async function Page({
  params,
}: PageProps<"/[locale]">) {
  const appLocale = requireLocale((await params).locale);
  const heroCopy = await getHeroSkeletonCopy(appLocale);

  return (
    <>
      <Suspense
        fallback={
          <>
            <HomeStaticFallback locale={appLocale} />
            <HomePageSkeleton heroCopy={heroCopy} />
          </>
        }
      >
        <HomeContent locale={appLocale} />
      </Suspense>
    </>
  );
}

async function HomeContent({
  locale,
}: {
  locale: AppLocale;
}): Promise<JSX.Element> {
  const categorizedEventsPromise = getCategorizedEventsCached(8);
  const categoriesPromise = fetchCategories();

  // generatePagesData awaits connection(), so reading today's date below is safe.
  const [t, tTopAgenda, tFestes, tHub, tFestivity, pageData] =
    await Promise.all([
      getTranslations({ locale, namespace: "App.Home" }),
      getTranslations({ locale, namespace: "Config.TopAgenda" }),
      getTranslations({ locale, namespace: "Components.PlaceFestesLinks" }),
      getTranslations({ locale, namespace: "Pages.FestaMajor" }),
      getTranslations({ locale, namespace: "Pages.Festivity" }),
      generatePagesData({ place: "", byDate: "", locale }),
    ]);

  const seasonalLinks: SeoLinkItem[] = [
    ...seasonalFestivityLinks(inSeasonFestivities(madridTodayYmd()), (type) =>
      tFestivity(`types.${type.messageKey}.name`),
    ),
    { href: `/${FESTES_MAJORS_SEGMENT}`, label: tHub("allFestes") },
  ];

  // Indexable 1- and 2-segment hubs only (no 3-segment noindex date+category URLs).
  // Excludes /catalunya/{avui,dema,cap-de-setmana} already linked in the hero above.
  const homeSeoLinkSections: SeoLinkSection[] = [
    {
      id: "weekend",
      title: t("seoSections.weekend.title"),
      links: [
        {
          href: "/barcelona/cap-de-setmana",
          label: t("seoSections.weekend.links.barcelona"),
        },
        {
          href: "/girona/cap-de-setmana",
          label: t("seoSections.weekend.links.girona"),
        },
        {
          href: "/tarragona/cap-de-setmana",
          label: t("seoSections.weekend.links.tarragona"),
        },
        {
          href: "/lleida/cap-de-setmana",
          label: t("seoSections.weekend.links.lleida"),
        },
        {
          href: "/maresme/cap-de-setmana",
          label: t("seoSections.weekend.links.maresme"),
        },
        {
          href: "/valles-oriental/cap-de-setmana",
          label: t("seoSections.weekend.links.vallesOriental"),
        },
      ],
    },
    {
      id: "today",
      title: t("seoSections.today.title"),
      links: [
        { href: "/barcelona/avui", label: t("seoSections.today.links.barcelona") },
        { href: "/girona/avui", label: t("seoSections.today.links.girona") },
        { href: "/tarragona/avui", label: t("seoSections.today.links.tarragona") },
        { href: "/lleida/avui", label: t("seoSections.today.links.lleida") },
        { href: "/maresme/avui", label: t("seoSections.today.links.maresme") },
        {
          href: "/valles-oriental/avui",
          label: t("seoSections.today.links.vallesOriental"),
        },
        { href: "/mataro/avui", label: t("seoSections.today.links.mataro") },
      ],
    },
    {
      id: "tomorrow",
      title: t("seoSections.tomorrow.title"),
      links: [
        { href: "/barcelona/dema", label: t("seoSections.tomorrow.links.barcelona") },
        { href: "/girona/dema", label: t("seoSections.tomorrow.links.girona") },
        { href: "/tarragona/dema", label: t("seoSections.tomorrow.links.tarragona") },
        {
          href: "/baix-llobregat/dema",
          label: t("seoSections.tomorrow.links.baixLlobregat"),
        },
        {
          href: "/valles-oriental/dema",
          label: t("seoSections.tomorrow.links.vallesOriental"),
        },
      ],
    },
    {
      id: "festes",
      title: tFestes("title"),
      links: seasonalLinks,
    },
  ];

  const topAgendaLinks = buildTopAgendaLinks(
    (placeOf) => tTopAgenda("agendaOf", { placeOf }),
    locale,
  );

  return (
    <>
      <Suspense fallback={null}>
        <HomeStructuredData
          categorizedEventsPromise={categorizedEventsPromise}
          categoriesPromise={categoriesPromise}
          pageData={pageData}
          locale={locale}
          seoLinkSections={homeSeoLinkSections}
          topAgendaLinks={topAgendaLinks}
        />
      </Suspense>

      <ServerEventsCategorized
        categorizedEventsPromise={categorizedEventsPromise}
        pageData={pageData}
        categoriesPromise={categoriesPromise}
        seasonalLinks={seasonalLinks}
        seoLinkSections={homeSeoLinkSections}
      />
    </>
  );
}

async function HomeStructuredData({
  categorizedEventsPromise,
  categoriesPromise,
  pageData,
  locale,
  seoLinkSections,
  topAgendaLinks,
}: {
  categorizedEventsPromise: Promise<CategorizedEvents>;
  categoriesPromise: Promise<CategorySummaryResponseDTO[]>;
  pageData: PageData;
  locale: AppLocale;
  seoLinkSections: SeoLinkSection[];
  topAgendaLinks: SeoLinkItem[];
}): Promise<JSX.Element> {
  // Opt out of cacheComponents caching because the JSON-LD tree shape depends on live events.
  await connection();

  const [categorizedEvents, categories] = await Promise.all([
    categorizedEventsPromise.catch(() => ({} as CategorizedEvents)),
    categoriesPromise.catch(() => [] as CategorySummaryResponseDTO[]),
  ]);

  const dynamicTerritories =
    selectDynamicHomepageTerritories(categorizedEvents);

  const homeNavigationItems: NavigationItem[] = [
    ...dynamicTerritories.map((territory) => ({
      name: territory.label,
      href: `/${territory.slug}` as `/${string}`,
    })),
    ...seoLinkSections.flatMap((section) =>
      section.links.map((link) => ({
        name: link.label,
        href: link.href,
      })),
    ),
    ...topAgendaLinks.map((link) => ({
      name: link.label,
      href: link.href,
    })),
  ];

  const siteNavigationSchema =
    generateSiteNavigationElementSchema(homeNavigationItems, locale);

  const { orderedEvents: homepageEvents } = selectHomepageCuratedSections(
    categorizedEvents,
    categories,
  );

  const itemListSchema =
    homepageEvents.length > 0
      ? generateItemListStructuredData(
          homepageEvents,
          pageData.title,
          pageData.subTitle,
          locale,
          pageData.canonical,
        )
      : null;

  const webPageSchema = generateWebPageSchema({
    title: pageData.title,
    description: pageData.metaDescription,
    url: pageData.canonical,
    // Reference the ItemList by @id instead of inlining it (~130 KB savings).
    mainContentOfPage: itemListSchema
      ? { "@id": itemListSchema["@id"] }
      : undefined,
    locale,
    speakableCssSelectors: ["h1", "[data-speakable='description']"],
  });

  const collectionSchema =
    homepageEvents.length > 0
      ? generateCollectionPageSchema({
          title: pageData.title,
          description: pageData.metaDescription,
          url: pageData.canonical,
          mainEntity: itemListSchema
            ? { "@id": itemListSchema["@id"] }
            : undefined,
          locale,
        })
      : null;

  const structuredSchemas = [
    ...(siteNavigationSchema
      ? [{ id: "site-navigation", data: siteNavigationSchema }]
      : []),
    { id: "webpage-schema", data: webPageSchema },
    ...(collectionSchema
      ? [{ id: "collection-schema", data: collectionSchema }]
      : []),
    ...(itemListSchema
      ? [{ id: "homepage-events", data: itemListSchema }]
      : []),
  ];

  return (
    <>
      {structuredSchemas.map((schema) => (
        <JsonLdServer key={schema.id} id={schema.id} data={schema.data} />
      ))}
    </>
  );
}
