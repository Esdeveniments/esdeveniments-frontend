import { siteUrl } from "@config/index";
import { readNewsList, fetchNewsBySlug } from "@lib/api/news";
import { feedResponse, serviceUnavailableResponse } from "@utils/feed-response";
import {
  NEWS_FEED_READ_BUDGET_MS,
  NEWS_RETRY_AFTER_SECONDS,
} from "@utils/constants";
import { resolveNewsItemPlace } from "@utils/news-helpers";
import {
  SUPPORTED_LOCALES,
  localeToHrefLang,
  type AppLocale,
} from "types/i18n";
import { buildLocalizedUrls } from "@utils/i18n-seo";
import { escapeXml } from "@utils/xml-escape";

// Google News sitemaps list only articles from the last 2 days, so this is
// often empty. Google's docs say an empty news sitemap is fine (Search Console
// shows a harmless "Empty Sitemap" warning), so an empty list returns 200; a 404
// shows up as an error on the /sitemap.xml index. A backend outage returns 503
// with no-store.
// https://developers.google.com/search/docs/crawling-indexing/sitemaps/news-sitemap

const XML_CONTENT_TYPE = "application/xml; charset=utf-8";

function buildNewsSitemap(
  items: {
    loc: string;
    publicationName: string;
    language: string;
    title: string;
    publicationDate: string;
  }[]
): string {
  const header =
    `<?xml version="1.0" encoding="UTF-8"?>\n` +
    `<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:news="http://www.google.com/schemas/sitemap-news/0.9">\n`;
  const urls = items
    .map((i) => {
      // Use publicationDate for lastmod (ISO 8601 format)
      const lastmod = i.publicationDate;
      return (
        `  <url>\n` +
        `    <loc>${escapeXml(i.loc)}</loc>\n` +
        `    <lastmod>${escapeXml(lastmod)}</lastmod>\n` +
        `    <news:news>\n` +
        `      <news:publication>\n` +
        `        <news:name>${escapeXml(i.publicationName)}</news:name>\n` +
        `        <news:language>${escapeXml(i.language)}</news:language>\n` +
        `      </news:publication>\n` +
        `      <news:publication_date>${escapeXml(i.publicationDate)}</news:publication_date>\n` +
        `      <news:title>${escapeXml(i.title)}</news:title>\n` +
        `    </news:news>\n` +
        `  </url>`
      );
    })
    .join("\n");
  return `${header}${urls}\n</urlset>`;
}

export async function GET() {
  const now = Date.now();
  const cutoffMs = 48 * 60 * 60 * 1000; // 48 hours
  const candidates: {
    loc: string;
    publicationName: string;
    language: string;
    title: string;
    publicationDate: string;
  }[] = [];

  // The list has no publish time, so recent articles' details are fetched,
  // DETAIL_CONCURRENCY at a time to stay gentle on the API. Articles are
  // written before the dates they cover, so one whose endDate is over 48 hours
  // old can't be recent and is skipped without a detail fetch. endDate is a
  // date, parsed as its first moment, so allow one more day.
  const DETAIL_CONCURRENCY = 5;
  const res = await readNewsList(
    { page: 0, size: 100 },
    {
      budgetMs: NEWS_FEED_READ_BUDGET_MS,
    },
  );
  if (res.kind === "unavailable")
    return serviceUnavailableResponse({
      retryAfterSeconds: NEWS_RETRY_AFTER_SECONDS,
      contentType: XML_CONTENT_TYPE,
    });
  const items = res.data.content.filter(
    (item) => Date.parse(item.endDate) >= now - cutoffMs - 24 * 60 * 60 * 1000,
  );
  const resolved: {
    item: (typeof items)[number];
    detail: Awaited<ReturnType<typeof fetchNewsBySlug>>;
  }[] = [];
  let failedReads = 0;
  for (let i = 0; i < items.length; i += DETAIL_CONCURRENCY) {
    const chunk = items.slice(i, i + DETAIL_CONCURRENCY);
    resolved.push(
      ...(await Promise.all(
        chunk.map(async (item) => ({
          item,
          detail: await fetchNewsBySlug(item.slug, {
            throwOnError: true,
          }).catch(() => {
            failedReads++;
            return null;
          }),
        })),
      )),
    );
  }
  if (items.length > 0 && failedReads === items.length) {
    return serviceUnavailableResponse({
      retryAfterSeconds: NEWS_RETRY_AFTER_SECONDS,
      contentType: XML_CONTENT_TYPE,
    });
  }

  for (const { item, detail } of resolved) {
    if (!detail || !detail.createdAt) continue;
    const pubMs = Date.parse(detail.createdAt);
    if (isNaN(pubMs) || now - pubMs > cutoffMs) continue;
    const place = resolveNewsItemPlace(item, "catalunya", "").slug;
    const basePath = `/noticies/${place}/${item.slug}`;
    const localizedUrls = buildLocalizedUrls(basePath);

    SUPPORTED_LOCALES.forEach((locale) => {
      const loc = localizedUrls[locale] ?? `${siteUrl}${basePath}`;
      candidates.push({
        loc,
        publicationName: "Esdeveniments.cat",
        language: localeToHrefLang[locale as AppLocale] ?? locale,
        title: detail.title,
        publicationDate: new Date(pubMs).toISOString(),
      });
    });
  }

  const xml = buildNewsSitemap(candidates);
  return feedResponse(failedReads > 0 ? "stale" : res.kind, xml, {
    contentType: XML_CONTENT_TYPE,
    cacheControl: "public, s-maxage=300, stale-while-revalidate=86400",
  });
}
