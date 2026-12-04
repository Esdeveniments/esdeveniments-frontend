import { getTranslations } from "next-intl/server";
import { siteUrl } from "@config/index";
import { Feed } from "feed";
import { readNewsList } from "@lib/api/news";
import { feedResponse, serviceUnavailableResponse } from "@utils/feed-response";
import {
  NEWS_FEED_READ_BUDGET_MS,
  NEWS_RETRY_AFTER_SECONDS,
} from "@utils/constants";
import { getLocaleSafely, toLocalizedUrl } from "@utils/i18n-seo";
import { localeToHrefLang } from "types/i18n";

const RSS_CONTENT_TYPE = "text/xml; charset=utf-8";

export async function GET() {
  const locale = await getLocaleSafely();
  const t = await getTranslations({ locale, namespace: "App.NewsRss" });
  const language = localeToHrefLang[locale] ?? locale;
  const feed = new Feed({
    id: toLocalizedUrl("/noticies", locale),
    link: toLocalizedUrl("/noticies", locale),
    title: t("title"),
    description: t("description"),
    copyright: "Esdeveniments.cat",
    updated: new Date(),
    language,
    author: {
      name: "Esdeveniments.cat",
      link: siteUrl,
    },
  });

  const res = await readNewsList(
    { page: 0, size: 50 },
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
    const placeSlug = item.city?.slug || item.region?.slug || "catalunya";
    const articleUrl = toLocalizedUrl(
      `/noticies/${placeSlug}/${item.slug}`,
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
