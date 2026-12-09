import { getTranslations } from "next-intl/server";
import { siteUrl } from "@config/index";
import { Feed } from "feed";
import { readNewsList } from "@lib/api/news";
import { feedResponse, serviceUnavailableResponse } from "@utils/feed-response";
import {
  NEWS_FEED_READ_BUDGET_MS,
  NEWS_RETRY_AFTER_SECONDS,
} from "@utils/constants";
import { getPlaceTypeAndLabelCached } from "@utils/location-helpers";
import { getLocaleSafely, toLocalizedUrl } from "@utils/i18n-seo";
import { resolveNewsItemPlace } from "@utils/news-helpers";
import { formatPlacePreposition } from "@utils/string-helpers";
import { localeToHrefLang } from "types/i18n";

const RSS_CONTENT_TYPE = "text/xml; charset=utf-8";

export async function GET(
  _req: Request,
  { params }: RouteContext<"/[locale]/noticies/[place]/rss.xml">,
) {
  const { place } = await params;
  const locale = await getLocaleSafely();
  const [t, { type, label }] = await Promise.all([
    getTranslations({ locale, namespace: "App.NewsPlaceRss" }),
    getPlaceTypeAndLabelCached(place).catch(() => ({
      type: "" as const,
      label: place,
    })),
  ]);
  const language = localeToHrefLang[locale] ?? locale;
  const feed = new Feed({
    id: toLocalizedUrl(`/noticies/${place}`, locale),
    link: toLocalizedUrl(`/noticies/${place}`, locale),
    title: t("title", { place: label }),
    description: t("description", {
      placeOf: formatPlacePreposition(label, type, locale, false, "of"),
    }),
    copyright: "Esdeveniments.cat",
    updated: new Date(),
    language,
    author: {
      name: "Esdeveniments.cat",
      link: siteUrl,
    },
  });

  const res = await readNewsList(
    { page: 0, size: 20, place },
    {
      budgetMs: NEWS_FEED_READ_BUDGET_MS,
    },
  );
  if (res.kind === "unavailable")
    return serviceUnavailableResponse({
      retryAfterSeconds: NEWS_RETRY_AFTER_SECONDS,
      contentType: RSS_CONTENT_TYPE,
    });
  for (const item of res.data.content) {
    // A region's feed lists its cities' articles: link each under its own
    // city/region, the canonical URL, not under the feed's place.
    const itemPlace = resolveNewsItemPlace(item, place, place).slug;
    const articleUrl = toLocalizedUrl(
      `/noticies/${itemPlace}/${item.slug}`,
      locale,
    );
    feed.addItem({
      id: item.id,
      title: item.title,
      link: articleUrl,
      description: item.description,
      content: item.description,
      date: new Date(item.startDate),
      image: item.imageUrl,
    });
  }

  return feedResponse(res.kind, feed.rss2(), {
    contentType: RSS_CONTENT_TYPE,
    cacheControl: "public, s-maxage=600, stale-while-revalidate=86400",
  });
}
