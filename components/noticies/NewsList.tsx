import { connection } from "next/server";
import { getTranslations } from "next-intl/server";
import type { NewsListProps } from "types/props";
import type { PlaceRelation } from "types/common";
import type { NewsSummaryResponseDTO } from "types/api/news";
import JsonLdServer from "@components/partials/JsonLdServer";
import ImagePreload from "@components/ui/common/image/ImagePreload";
import NewsCard from "@components/ui/newsCard";
import NewsCardGrid from "@components/noticies/NewsCardGrid";
import PressableAnchor from "@components/ui/primitives/PressableAnchor";
import NewsCitiesSection from "@components/noticies/NewsCitiesSection";
import NewsPagination from "@components/noticies/NewsPagination";
import { getLocaleSafely, toLocalizedUrl, withLocalePath } from "@utils/i18n-seo";
import { buildNewsPageHref, resolveNewsItemPlace } from "@utils/news-helpers";
import { formatPlacePreposition } from "@utils/string-helpers";
import { NO_VIGNETTE_LINK_ATTRS } from "@utils/constants";

export default async function NewsList({
  newsPromise,
  citiesPromise,
  place,
  placeLabel,
  placeType = "",
  page,
  basePath,
}: NewsListProps) {
  // Opt out of cacheComponents caching: an empty list renders a different
  // tree (no JSON-LD, empty state) than a full one.
  await connection();

  const [locale, response] = await Promise.all([getLocaleSafely(), newsPromise]);
  const t = await getTranslations({ locale, namespace: "Components.NewsList" });
  if (response.kind === "unavailable") {
    return (
      <div className="flex-center-col gap-element-gap py-section-y text-center">
        <h2 className="heading-3 text-foreground-strong">{t("unavailableTitle")}</h2>
        <p className="body-normal">{t("unavailableBody")}</p>
        <a
          href={withLocalePath(buildNewsPageHref(basePath, page), locale)}
          className="btn-primary"
          {...NO_VIGNETTE_LINK_ATTRS}
        >
          {t("retry")}
        </a>
      </div>
    );
  }

  const citiesResponse = await citiesPromise;
  const cities = Array.isArray(citiesResponse.content) ? citiesResponse.content : [];
  const fallbackPlace = place ?? "catalunya";
  // The article's own city/region is its canonical place; any other place
  // redirects.
  const itemPlace = (item: NewsSummaryResponseDTO) =>
    resolveNewsItemPlace(item, fallbackPlace, placeLabel);
  const placePhrase = (relation: PlaceRelation) =>
    formatPlacePreposition(placeLabel, placeType, locale, false, relation);
  const items = response.data.content;
  const [featured, ...rest] = items;

  const chips = <NewsCitiesSection cities={cities} currentPlace={place} />;

  if (!featured) {
    const empty =
      page > 1
        ? { title: t("emptyPageTitle"), body: null, href: basePath, cta: t("firstPage") }
        : place
          ? { title: t("emptyTitle"), body: t("emptyBody", { placeIn: placePhrase("in") }), href: "/noticies", cta: t("viewAll") }
          : { title: t("emptyTitle"), body: t("emptyBodyIndex"), href: "/catalunya", cta: t("viewAgenda") };

    return (
      <>
        {chips}
        <div className="flex-center-col gap-element-gap py-section-y text-center">
          <h2 className="heading-3 text-foreground-strong" data-testid="not-found-title">
            {empty.title}
          </h2>
          {empty.body && <p className="body-normal max-w-2xl">{empty.body}</p>}
          <PressableAnchor href={empty.href} className="btn-primary" variant="plain">
            {empty.cta}
          </PressableAnchor>
        </div>
      </>
    );
  }

  const itemUrl = (item: NewsSummaryResponseDTO) =>
    toLocalizedUrl(`/noticies/${itemPlace(item).slug}/${item.slug}`, locale);
  const featuredPlace = itemPlace(featured);
  const newsItemList = {
    "@context": "https://schema.org",
    "@type": "ItemList",
    "@id": `${toLocalizedUrl(basePath, locale)}#news-itemlist`,
    name: t("itemListName", { placeOf: placePhrase("of") }),
    numberOfItems: items.length,
    itemListElement: items.map((item, index) => ({
      "@type": "ListItem",
      position: index + 1,
      item: {
        "@type": "NewsArticle",
        "@id": itemUrl(item),
        url: itemUrl(item),
        headline: item.title,
        ...(item.imageUrl ? { image: item.imageUrl } : {}),
      },
    })),
  };

  return (
    <>
      {featured.imageUrl && (
        <ImagePreload
          image={featured.imageUrl}
          cacheKey={featured.updatedAt}
          context="featured"
        />
      )}
      <JsonLdServer id="news-place-itemlist" data={newsItemList} />
      {chips}
      {/* gap-5 matches the List grid, so the featured card sits like a row */}
      <div className="flex flex-col gap-5">
        <NewsCard
          event={featured}
          placeSlug={featuredPlace.slug}
          placeLabel={featuredPlace.label}
          variant="featured"
          priority
          headingLevel="h2"
        />
        {rest.length > 0 && (
          <NewsCardGrid
            items={rest}
            place={fallbackPlace}
            placeLabel={placeLabel}
            headingLevel="h2"
          />
        )}
        <NewsPagination basePath={basePath} page={page} totalPages={response.data.totalPages} />
      </div>
    </>
  );
}
