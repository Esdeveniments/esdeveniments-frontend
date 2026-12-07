import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { connection } from "next/server";
import type { NewsSummaryResponseDTO } from "types/api/news";

const mockFetchNewsStrictExternal = vi.fn();
const mockFetchNewsBySlugExternal = vi.fn();
const mockFetchNewsCitiesStrictExternal = vi.fn();

vi.mock("@lib/api/news-external", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@lib/api/news-external")>()),
  fetchNewsStrictExternal: (...args: unknown[]) =>
    mockFetchNewsStrictExternal(...args),
  fetchNewsBySlugExternal: (...args: unknown[]) =>
    mockFetchNewsBySlugExternal(...args),
  fetchNewsCitiesStrictExternal: (...args: unknown[]) =>
    mockFetchNewsCitiesStrictExternal(...args),
}));

vi.mock("@utils/news-cache", () => ({
  addCacheKeyToNewsList: vi.fn((list: unknown[]) => list),
}));

vi.mock("next/cache", () => ({
  cacheLife: vi.fn(),
  cacheTag: vi.fn(),
}));

vi.mock("react", async () => {
  const actual = await vi.importActual("react");
  return {
    ...actual,
    cache: (fn: Function) => fn,
  };
});

const EMPTY_PAGED = {
  content: [],
  currentPage: 0,
  pageSize: 0,
  totalElements: 0,
  totalPages: 0,
  last: true,
};

describe("lib/api/news", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.spyOn(console, "error").mockImplementation(() => {});
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it("fetchNews returns paged news on success and caches by query", async () => {
    const mockData = {
      content: [
        { id: "1", title: "Notícia 1", slug: "noticia-1" },
        { id: "2", title: "Notícia 2", slug: "noticia-2" },
      ],
      currentPage: 0,
      pageSize: 10,
      totalElements: 2,
      totalPages: 1,
      last: true,
    };
    mockFetchNewsStrictExternal.mockResolvedValue(mockData);

    const { fetchNews } = await import("lib/api/news");
    const first = await fetchNews({ page: 0, size: 10 });
    const second = await fetchNews({ page: 0, size: 10 });

    expect(first.content).toHaveLength(2);
    expect(first.last).toBe(true);
    expect(second).toEqual(first);
    expect(mockFetchNewsStrictExternal).toHaveBeenCalledTimes(1);
    expect(connection).toHaveBeenCalledTimes(2);
  });

  it("fetchNews returns empty paged result on error without caching the failure", async () => {
    const mockData = {
      content: [{ id: "1", title: "Recovered", slug: "recovered" }],
      currentPage: 0,
      pageSize: 100,
      totalElements: 1,
      totalPages: 1,
      last: true,
    };
    mockFetchNewsStrictExternal
      .mockRejectedValueOnce(new Error("HTTP 500"))
      .mockResolvedValueOnce(mockData);

    const { fetchNews } = await import("lib/api/news");
    expect(await fetchNews({ page: 0 })).toEqual(EMPTY_PAGED);
    expect((await fetchNews({ page: 0 })).content).toHaveLength(1);
    expect(mockFetchNewsStrictExternal).toHaveBeenCalledTimes(2);
  });

  it("retains a last success for listing readers only, up to its original expiry", async () => {
    vi.useFakeTimers();
    const data = { ...EMPTY_PAGED, pageSize: 10 };
    mockFetchNewsStrictExternal
      .mockResolvedValueOnce(data)
      .mockRejectedValue(new Error("HTTP 503"));
    const { fetchNews, readNewsList } = await import("lib/api/news");
    const params = { size: 10, place: "barcelona" };

    expect(await readNewsList(params)).toEqual({ kind: "fresh", data });
    vi.advanceTimersByTime(600_000);
    expect(await readNewsList(params)).toEqual({ kind: "stale", data });
    expect(await readNewsList(params)).toEqual({ kind: "stale", data });
    expect(mockFetchNewsStrictExternal).toHaveBeenCalledTimes(2);
    expect(await fetchNews(params)).toEqual(EMPTY_PAGED);
    vi.advanceTimersByTime(3_000_000);
    expect(await readNewsList(params)).toEqual({ kind: "unavailable" });
  });

  it("bounds its wait when a legacy caller already started the same read", async () => {
    vi.useFakeTimers();
    const data = { ...EMPTY_PAGED, pageSize: 10 };
    const pending = Promise.withResolvers<typeof data>();
    mockFetchNewsStrictExternal.mockReturnValue(pending.promise);
    const { fetchNews, readNewsList } = await import("lib/api/news");
    const params = { size: 10, place: "girona" };
    const legacy = fetchNews(params);
    await Promise.resolve();
    expect(mockFetchNewsStrictExternal).toHaveBeenCalledTimes(1);

    const listing = readNewsList(params, { skipConnection: true });
    await vi.advanceTimersByTimeAsync(1500);
    expect(await listing).toEqual({ kind: "unavailable" });
    expect(mockFetchNewsStrictExternal).toHaveBeenCalledTimes(1);
    expect(connection).toHaveBeenCalledTimes(1);

    pending.resolve(data);
    expect(await legacy).toEqual(data);
    expect(await readNewsList(params)).toEqual({ kind: "fresh", data });
    expect(mockFetchNewsStrictExternal).toHaveBeenCalledTimes(1);
  });

  it("does not cache a partially valid page returned to legacy readers", async () => {
    const { IncompleteNewsPageError } = await import("@lib/api/news-external");
    const { fetchNews, readNewsList } = await import("lib/api/news");
    const partial = {
      ...EMPTY_PAGED,
      content: [{ id: "n1", slug: "a" } as NewsSummaryResponseDTO],
      pageSize: 10,
      totalElements: 2,
    };
    const valid = { ...EMPTY_PAGED, pageSize: 10 };
    mockFetchNewsStrictExternal
      .mockRejectedValueOnce(new IncompleteNewsPageError(partial))
      .mockResolvedValueOnce(valid);
    const params = { size: 10, place: "lleida" };

    expect(await fetchNews(params)).toEqual(partial);
    expect(await readNewsList(params)).toEqual({ kind: "fresh", data: valid });
    expect(mockFetchNewsStrictExternal).toHaveBeenCalledTimes(2);
  });

  it("serves the valid items of an incomplete page as stale, within the retry window", async () => {
    const { IncompleteNewsPageError } = await import("@lib/api/news-external");
    const { readNewsList } = await import("lib/api/news");
    const partial = {
      ...EMPTY_PAGED,
      content: [{ id: "n1", slug: "a" } as NewsSummaryResponseDTO],
      pageSize: 10,
      totalElements: 2,
    };
    mockFetchNewsStrictExternal.mockRejectedValue(
      new IncompleteNewsPageError(partial),
    );
    const params = { size: 10, place: "tarragona" };

    expect(await readNewsList(params)).toEqual({
      kind: "stale",
      data: partial,
    });
    expect(await readNewsList(params)).toEqual({
      kind: "stale",
      data: partial,
    });
    expect(mockFetchNewsStrictExternal).toHaveBeenCalledTimes(1);
  });

  it("waits for a slow success when given a larger budget", async () => {
    vi.useFakeTimers();
    const data = { ...EMPTY_PAGED, pageSize: 10 };
    mockFetchNewsStrictExternal.mockImplementation(
      () => new Promise((resolve) => setTimeout(() => resolve(data), 3000)),
    );
    const { readNewsList } = await import("lib/api/news");

    const pending = readNewsList(
      { size: 10, place: "manresa" },
      { budgetMs: 8000 },
    );
    await vi.advanceTimersByTimeAsync(3000);
    expect(await pending).toEqual({ kind: "fresh", data });
  });

  it("keeps an incomplete page that lands after the budget for the next call", async () => {
    vi.useFakeTimers();
    const { IncompleteNewsPageError } = await import("@lib/api/news-external");
    const { readNewsList } = await import("lib/api/news");
    const partial = {
      ...EMPTY_PAGED,
      content: [{ id: "n1", slug: "a" } as NewsSummaryResponseDTO],
      pageSize: 10,
      totalElements: 2,
    };
    mockFetchNewsStrictExternal.mockImplementation(
      () =>
        new Promise((_, reject) =>
          setTimeout(() => reject(new IncompleteNewsPageError(partial)), 2000),
        ),
    );
    const params = { size: 10, place: "vic" };

    const first = readNewsList(params, { budgetMs: 500 });
    await vi.advanceTimersByTimeAsync(500);
    expect(await first).toEqual({ kind: "unavailable" });
    await vi.advanceTimersByTimeAsync(1500);
    expect(await readNewsList(params, { budgetMs: 500 })).toEqual({
      kind: "stale",
      data: partial,
    });
    expect(mockFetchNewsStrictExternal).toHaveBeenCalledTimes(1);
  });

  it("treats an incomplete page with no valid items as unavailable", async () => {
    const { IncompleteNewsPageError } = await import("@lib/api/news-external");
    const { readNewsList } = await import("lib/api/news");
    mockFetchNewsStrictExternal.mockRejectedValue(
      new IncompleteNewsPageError({ ...EMPTY_PAGED, totalElements: 2 }),
    );

    expect(await readNewsList({ size: 10, place: "berga" })).toEqual({
      kind: "unavailable",
    });
  });

  it("reports unavailable on a genuine failure with nothing cached", async () => {
    const { readNewsList } = await import("lib/api/news");
    mockFetchNewsStrictExternal.mockRejectedValue(new Error("HTTP 503"));

    expect(await readNewsList({ size: 10, place: "reus" })).toEqual({
      kind: "unavailable",
    });
  });

  it("fetchNewsBySlug returns article on success and caches by slug", async () => {
    const mockArticle = {
      id: "1",
      title: "Test News",
      slug: "test-news",
      description: "content",
    };
    mockFetchNewsBySlugExternal.mockResolvedValue(mockArticle);

    const { fetchNewsBySlug } = await import("lib/api/news");
    const first = await fetchNewsBySlug("test-news");
    const second = await fetchNewsBySlug("test-news");

    expect(first).toEqual(mockArticle);
    expect(second).toEqual(mockArticle);
    expect(mockFetchNewsBySlugExternal).toHaveBeenCalledTimes(1);
    expect(mockFetchNewsBySlugExternal).toHaveBeenCalledWith("test-news", {
      skipConnection: true,
    });
  });

  it("fetchNewsBySlug returns null on 404 without pinning 404 in cache", async () => {
    const publishedArticle = { id: "2", title: "Published", slug: "new-slug" };
    mockFetchNewsBySlugExternal
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce(publishedArticle);

    const { fetchNewsBySlug } = await import("lib/api/news");
    expect(await fetchNewsBySlug("new-slug")).toBeNull();
    expect(await fetchNewsBySlug("new-slug")).toEqual(publishedArticle);
    expect(mockFetchNewsBySlugExternal).toHaveBeenCalledTimes(2);
  });

  it("fetchNewsBySlug returns null on error unless throwOnError is set", async () => {
    mockFetchNewsBySlugExternal.mockRejectedValue(new Error("Network failure"));

    const { fetchNewsBySlug } = await import("lib/api/news");
    expect(await fetchNewsBySlug("test")).toBeNull();
    await expect(
      fetchNewsBySlug("test", { throwOnError: true }),
    ).rejects.toThrow("Network failure");
  });

  it("getNewsBySlugForMetadata skips connection() and throws on transient failure", async () => {
    mockFetchNewsBySlugExternal.mockRejectedValueOnce(new Error("HTTP 503"));

    const { getNewsBySlugForMetadata } = await import("lib/api/news");
    await expect(getNewsBySlugForMetadata("test")).rejects.toThrow("HTTP 503");
    expect(connection).not.toHaveBeenCalled();
  });

  it("fetchNewsCities returns paged cities on success", async () => {
    const mockData = {
      content: [{ id: 1, name: "Barcelona", slug: "barcelona" }],
      currentPage: 0,
      pageSize: 10,
      totalElements: 1,
      totalPages: 1,
      last: true,
    };
    mockFetchNewsCitiesStrictExternal.mockResolvedValue(mockData);

    const { fetchNewsCities } = await import("lib/api/news");
    const result = await fetchNewsCities({ page: 0, size: 10 });

    expect(result.content).toHaveLength(1);
  });

  it("fetchNewsCities returns empty on error", async () => {
    mockFetchNewsCitiesStrictExternal.mockRejectedValue(new Error("HTTP 500"));

    const { fetchNewsCities } = await import("lib/api/news");
    const result = await fetchNewsCities();

    expect(result).toEqual(EMPTY_PAGED);
  });

  it("GET /api/news/[slug] returns upstream status with no-store on backend outage", async () => {
    const err = Object.assign(new Error("fetchNewsBySlug: HTTP 503"), {
      status: 503,
    });
    mockFetchNewsBySlugExternal.mockRejectedValueOnce(err);

    const { GET } = await import("app/api/news/[slug]/route");
    const response = await GET(new Request("https://example.com/api/news/a"), {
      params: Promise.resolve({ slug: "a" }),
    } as never);

    expect(response.status).toBe(503);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
  });
});
