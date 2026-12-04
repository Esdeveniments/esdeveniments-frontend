import { siteUrl } from "@config/index";
import { readNewsList } from "@lib/api/news";
import { feedResponse, serviceUnavailableResponse } from "@utils/feed-response";
import {
  NEWS_FEED_READ_BUDGET_MS,
  NEWS_RETRY_AFTER_SECONDS,
} from "@utils/constants";
import { buildSitemap } from "@utils/sitemap";
import { resolveNewsItemPlace } from "@utils/news-helpers";
import type { SitemapField } from "types/sitemap";
import { buildAlternateLinks } from "@utils/i18n-seo";

// Newest articles across every city (the API sorts by startDate, newest first).
const ARTICLE_LIMIT = 100;
const XML_CONTENT_TYPE = "application/xml; charset=utf-8";

export async function GET() {
  const res = await readNewsList(
    { page: 0, size: ARTICLE_LIMIT },
    {
      budgetMs: NEWS_FEED_READ_BUDGET_MS,
    },
  );
  if (res.kind === "unavailable")
    return serviceUnavailableResponse({
      retryAfterSeconds: NEWS_RETRY_AFTER_SECONDS,
      contentType: XML_CONTENT_TYPE,
    });
  const items = res.data.content;

  // No <lastmod>: the list API has no publish or edit date, and Google ignores
  // a lastmod that isn't accurate (an article's event dates aren't edit dates).
  const places = new Set<string>();
  const articleEntries: SitemapField[] = [];
  for (const item of items) {
    if (!item.slug) continue;
    const place = resolveNewsItemPlace(item, "catalunya", "").slug;
    places.add(place);
    const loc = `${siteUrl}/noticies/${place}/${item.slug}`;
    articleEntries.push({ loc, alternates: buildAlternateLinks(loc) });
  }

  const placeEntries: SitemapField[] = [...places].map((place) => {
    const loc = `${siteUrl}/noticies/${place}`;
    return { loc, alternates: buildAlternateLinks(loc) };
  });

  const xml = buildSitemap([...placeEntries, ...articleEntries], {});
  return feedResponse(res.kind, xml, {
    contentType: XML_CONTENT_TYPE,
    cacheControl: "public, s-maxage=600, stale-while-revalidate=86400",
  });
}
