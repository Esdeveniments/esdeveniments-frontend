import { beforeEach, describe, expect, it, vi } from "vitest";
import { randomBytes } from "node:crypto";
import { NextRequest } from "next/server";
import { headers } from "next/headers";
import { readNewsList } from "@lib/api/news";
import { NEWS_PAGE_SNAPSHOT_HEADER, readNewsPage } from "@lib/api/news-page";
import { prepareNewsDocument } from "@utils/proxy-news";

vi.mock("@lib/api/news", () => ({ readNewsList: vi.fn() }));
vi.mock("next/headers", () => ({ headers: vi.fn() }));

const emptyPage = {
  content: [],
  currentPage: 1,
  pageSize: 10,
  totalElements: 0,
  totalPages: 0,
  last: true,
};

function prepare(
  path = "/noticies",
  accept = "text/html",
  mode?: string,
  method = "GET",
) {
  const request = new NextRequest(`https://www.esdeveniments.cat${path}?page=2`, {
    method,
    headers: {
      accept,
      ...(mode && { "sec-fetch-mode": mode }),
    },
  });
  const forwardedHeaders = new Headers(request.headers);
  vi.mocked(headers).mockResolvedValue(forwardedHeaders);
  return prepareNewsDocument(request, path, forwardedHeaders);
}

describe("News listing cache admission", () => {
  beforeEach(() => vi.resetAllMocks());

  it("uses the same validated page for cache admission and rendering", async () => {
    vi.mocked(readNewsList).mockResolvedValueOnce({ kind: "fresh", data: emptyPage });

    await expect(prepare("/noticies/sant%2Dceloni", "text/html", "cors")).resolves.toEqual({
      cacheable: true,
      unavailable: false,
    });
    await expect(readNewsPage(2, "sant-celoni")).resolves.toEqual({ kind: "fresh", data: emptyPage });
    expect(readNewsList).toHaveBeenCalledExactlyOnceWith(
      { page: 1, size: 10, place: "sant-celoni" },
      { skipConnection: true },
    );
  });

  it("renders a last good copy without allowing shared caching", async () => {
    vi.mocked(readNewsList).mockResolvedValueOnce({ kind: "stale", data: emptyPage });
    await expect(prepare()).resolves.toEqual({ cacheable: false, unavailable: false });
    await expect(readNewsPage(2)).resolves.toEqual({ kind: "stale", data: emptyPage });
    expect(readNewsList).toHaveBeenCalledTimes(1);
  });

  it("does not fetch again on a cold failure", async () => {
    vi.mocked(readNewsList).mockResolvedValueOnce({ kind: "unavailable" });
    await expect(prepare()).resolves.toEqual({ cacheable: false, unavailable: true });
    await expect(readNewsPage(2)).resolves.toEqual({ kind: "unavailable" });
    expect(readNewsList).toHaveBeenCalledTimes(1);
  });

  it("keeps oversized payloads out of the request header and shared cache", async () => {
    vi.mocked(readNewsList).mockResolvedValueOnce({
      kind: "fresh",
      data: {
        ...emptyPage,
        content: [{
          id: "article",
          slug: "article",
          title: "Article",
          description: "x".repeat(65 * 1024),
          startDate: "2026-12-01",
          endDate: "2026-12-01",
          imageUrl: "",
          visits: 0,
          readingTime: 1,
        }],
      },
    });
    await expect(prepare()).resolves.toEqual({ cacheable: false, unavailable: false });
    expect((await headers()).has(NEWS_PAGE_SNAPSHOT_HEADER)).toBe(false);
  });

  it("keeps a payload that fits 64 KB but not the 4 KB header out of the shared cache", async () => {
    vi.mocked(readNewsList).mockResolvedValueOnce({
      kind: "fresh",
      data: {
        ...emptyPage,
        content: [{
          id: "article",
          slug: "article",
          title: "Article",
          description: randomBytes(6000).toString("base64"),
          startDate: "2026-12-01",
          endDate: "2026-12-01",
          imageUrl: "",
          visits: 0,
          readingTime: 1,
        }],
      },
    });
    await expect(prepare()).resolves.toEqual({ cacheable: false, unavailable: false });
    expect((await headers()).has(NEWS_PAGE_SNAPSHOT_HEADER)).toBe(false);
  });

  it("checks HEAD requests that accept anything", async () => {
    vi.mocked(readNewsList).mockResolvedValueOnce({ kind: "unavailable" });
    await expect(prepare("/noticies", "*/*", undefined, "HEAD")).resolves.toEqual({
      cacheable: false,
      unavailable: true,
    });
  });

  it("leaves the read to the page on client navigations", async () => {
    await expect(prepare("/noticies", "*/*", "cors")).resolves.toEqual({
      cacheable: false,
      unavailable: false,
    });
    expect((await headers()).has(NEWS_PAGE_SNAPSHOT_HEADER)).toBe(false);
    expect(readNewsList).not.toHaveBeenCalled();
  });

  it.each(["/noticies/rss.xml", "/noticies/barcelona/article", "/barcelona"])(
    "does not preflight %s",
    async (path) => {
      await expect(prepare(path)).resolves.toBeNull();
      expect(readNewsList).not.toHaveBeenCalled();
    },
  );
});
