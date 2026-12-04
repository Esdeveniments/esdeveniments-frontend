import { cache } from "react";
import { connection } from "next/server";
import { cacheLife, cacheTag } from "next/cache";
import type {
  NewsSummaryResponseDTO,
  NewsDetailResponseDTO,
  FetchNewsParams,
  NewsListResult,
} from "types/api/news";
import type { CitySummaryResponseDTO } from "types/api/city";
import type { PagedResponseDTO } from "types/api/event";
import type { ServerReaderOptions } from "types/api/internal";
import { buildNewsQuery, emptyPagedResponse } from "@utils/api-helpers";
import { addCacheKeyToNewsList } from "@utils/news-cache";
import { newsTag, newsSlugTag } from "../cache/tags";
import { createKeyedCache } from "./cache";
import {
  fetchNewsBySlugExternal,
  fetchNewsCitiesStrictExternal,
  fetchNewsStrictExternal,
  IncompleteNewsPageError,
} from "./news-external";

// Re-export for backward compatibility
export type { FetchNewsParams } from "types/api/news";

const NEWS_LIST_TTL_MS = 10 * 60 * 1000;
const NEWS_LIST_MAX_AGE_MS = 60 * 60 * 1000;
const NEWS_LIST_READ_BUDGET_MS = 1500;
const NEWS_LIST_BODY_TIMEOUT_MS = 10_000;
const NEWS_LIST_RETRY_MS = 5000;
const NEWS_LIST_MAX_ENTRIES = 500;
const NEWS_CITIES_TTL_MS = 60 * 60 * 1000; // 1 hour
const NEWS_DETAIL_TTL_MS = 24 * 60 * 60 * 1000; // 24 hours

const newsListCache = createKeyedCache<PagedResponseDTO<NewsSummaryResponseDTO>>(
  NEWS_LIST_TTL_MS,
  { maxEntries: NEWS_LIST_MAX_ENTRIES, globalKey: "news:list" },
);

const newsListFailures = createKeyedCache<true>(NEWS_LIST_RETRY_MS, {
  maxEntries: NEWS_LIST_MAX_ENTRIES,
  globalKey: "news:list:failures",
});

const newsListPartial = createKeyedCache<
  PagedResponseDTO<NewsSummaryResponseDTO>
>(NEWS_LIST_RETRY_MS, {
  maxEntries: NEWS_LIST_MAX_ENTRIES,
  globalKey: "news:list:partial",
});

const { cache: newsCitiesCache } = createKeyedCache<
  PagedResponseDTO<CitySummaryResponseDTO>
>(NEWS_CITIES_TTL_MS, { maxEntries: 100, globalKey: "news:cities" });

// Shared across Server Components and GET /api/news/[slug] (24h TTL) to avoid
// incrementing backend article visits on refresh. `storeEmpty: false` ensures a
// genuine 404 is not pinned for 24h if an article is published shortly after.
export const { cache: newsDetailCache } =
  createKeyedCache<NewsDetailResponseDTO | null>(NEWS_DETAIL_TTL_MS, {
    storeEmpty: false,
    maxEntries: 5000,
    globalKey: "news:detail",
  });

function normalizeNewsListParams(params: FetchNewsParams): FetchNewsParams {
  return {
    page: params.page ?? 0,
    size: params.size ?? 100,
    ...(params.place ? { place: params.place } : {}),
  };
}

function withNewsCacheKeys(
  data: PagedResponseDTO<NewsSummaryResponseDTO>,
): PagedResponseDTO<NewsSummaryResponseDTO> {
  return { ...data, content: addCacheKeyToNewsList(data.content) };
}

function loadNewsList(key: string, params: FetchNewsParams) {
  return newsListCache.cache(key, async () => {
    try {
      const data = await fetchNewsStrictExternal(params, {
        skipConnection: true,
        // fetchWithHmac's own timeout ends at the response headers.
        signal: AbortSignal.timeout(NEWS_LIST_BODY_TIMEOUT_MS),
      });
      return withNewsCacheKeys(data);
    } catch (error) {
      if (
        error instanceof IncompleteNewsPageError &&
        error.data.content.length > 0
      ) {
        await newsListPartial.cache(key, async () =>
          withNewsCacheKeys(error.data),
        );
      }
      throw error;
    }
  });
}

export async function readNewsList(
  params: FetchNewsParams,
  options: { skipConnection?: boolean; budgetMs?: number } = {},
): Promise<NewsListResult> {
  if (!options.skipConnection) await connection();
  const normalized = normalizeNewsListParams(params);
  const key = buildNewsQuery(normalized).toString();
  const fresh = newsListCache.get(key);
  if (fresh) return { kind: "fresh", data: fresh };

  if (!newsListFailures.get(key)) {
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      const data = await Promise.race([
        loadNewsList(key, normalized),
        new Promise<never>((_, reject) => {
          timer = setTimeout(
            () => reject(new Error("News list exceeded its read budget")),
            options.budgetMs ?? NEWS_LIST_READ_BUDGET_MS,
          );
        }),
      ]);
      return { kind: "fresh", data };
    } catch (error) {
      await newsListFailures.cache(key, async () => {
        console.error("Error fetching news:", error);
        return true;
      });
    } finally {
      clearTimeout(timer);
    }
  }

  const recovered = newsListCache.get(key);
  if (recovered) return { kind: "fresh", data: recovered };
  const partial = newsListPartial.get(key);
  if (partial) return { kind: "stale", data: partial };
  const stale = newsListCache.get(key, NEWS_LIST_MAX_AGE_MS);
  return stale ? { kind: "stale", data: stale } : { kind: "unavailable" };
}

export async function fetchNews(
  params: FetchNewsParams,
): Promise<PagedResponseDTO<NewsSummaryResponseDTO>> {
  // A warm cache must not change what Next.js prerenders.
  await connection();
  const normalized = normalizeNewsListParams(params);
  try {
    return await loadNewsList(buildNewsQuery(normalized).toString(), normalized);
  } catch (error) {
    if (error instanceof IncompleteNewsPageError) {
      return withNewsCacheKeys(error.data);
    }
    console.error("Error fetching news:", error);
    return emptyPagedResponse();
  }
}

export async function fetchNewsBySlug(
  slug: string,
  options: ServerReaderOptions = {},
): Promise<NewsDetailResponseDTO | null> {
  // Keep the request-time signal fetchWithHmac gives on a cache miss so a warm
  // in-memory cache cannot change what Next.js prerenders. Outside try/catch so
  // prerender rejections propagate instead of being swallowed as null.
  if (!options.skipConnection) await connection();
  try {
    return await newsDetailCache(slug, () =>
      fetchNewsBySlugExternal(slug, { skipConnection: true }),
    );
  } catch (e) {
    console.error("Error fetching news by slug:", e);
    // Transient failure: re-throw for cached metadata readers so the error is
    // not cached as a null (a real 404 returned above, which is fine to cache).
    if (options.throwOnError) {
      throw e instanceof Error ? e : new Error(String(e));
    }
    return null;
  }
}

export async function fetchNewsCities(params?: {
  page?: number;
  size?: number;
}): Promise<PagedResponseDTO<CitySummaryResponseDTO>> {
  await connection();
  const normalized = params ?? {};
  const cacheKey = `${normalized.page ?? ""}:${normalized.size ?? ""}`;
  try {
    return await newsCitiesCache(cacheKey, () =>
      fetchNewsCitiesStrictExternal(normalized),
    );
  } catch (e) {
    console.error("Error fetching news cities:", e);
    return emptyPagedResponse();
  }
}

// Cached wrapper to deduplicate news fetches within the same request.
// Used by the page component (explicitly dynamic).
export const getNewsBySlug = cache(fetchNewsBySlug);

// Metadata-only reader: calls the backend wrapper directly with
// skipConnection: true so generateMetadata stays prerenderable under
// cacheComponents without looping back through /api/news/[slug].
export async function getNewsBySlugForMetadata(
  slug: string,
): Promise<NewsDetailResponseDTO | null> {
  "use cache";
  cacheTag(newsTag, newsSlugTag(slug));
  const detail = await fetchNewsBySlug(slug, {
    skipConnection: true,
    throwOnError: true,
  });
  if (!detail) {
    // Genuine 404: cache briefly so a newly-published article isn't stuck on
    // "not found" metadata for hours. "minutes" not "seconds" — seconds is a
    // PPR dynamic hole and would re-break the static shell.
    cacheLife("minutes");
    return null;
  }
  cacheLife("hours");
  return detail;
}
