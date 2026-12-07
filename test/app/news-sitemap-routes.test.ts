import { beforeEach, describe, expect, it, vi } from "vitest";
import type {
  NewsDetailResponseDTO,
  NewsSummaryResponseDTO,
} from "types/api/news";
import { readNewsList, fetchNewsBySlug } from "@lib/api/news";
import { GET as newsSitemap } from "../../app/server-news-sitemap.xml/route";
import { GET as googleNewsSitemap } from "../../app/server-google-news-sitemap.xml/route";

vi.mock("@lib/api/news", () => ({
  readNewsList: vi.fn(),
  fetchNewsBySlug: vi.fn(),
}));

const today = new Date().toISOString().slice(0, 10);
const article = (slug: string, city: string, endDate = today) =>
  ({ slug, endDate, city: { slug: city } }) as NewsSummaryResponseDTO;

const list = (content: NewsSummaryResponseDTO[]) =>
  ({ kind: "fresh", data: { content } }) as Awaited<
    ReturnType<typeof readNewsList>
  >;

beforeEach(() => {
  vi.mocked(readNewsList).mockResolvedValue(
    list([
      article("cap-de-setmana-girona", "girona"),
      article("setmana-mataro", "mataro"),
      article("febrer-mataro", "mataro", "2026-02-08"),
    ]),
  );
});

describe("server-news-sitemap.xml", () => {
  it("lists every city with news, with no made-up lastmod", async () => {
    const xml = await (await newsSitemap()).text();

    expect(xml).toContain("/noticies/girona</loc>");
    expect(xml).toContain("/noticies/girona/cap-de-setmana-girona</loc>");
    expect(xml).toContain("/noticies/mataro</loc>");
    expect(xml).not.toContain("/noticies/lleida");
    expect(xml).not.toContain("<lastmod>");
  });
});

describe("server-google-news-sitemap.xml", () => {
  it("returns 200 with an empty urlset when nothing is from the last 48 hours", async () => {
    vi.mocked(fetchNewsBySlug).mockResolvedValue({
      title: "Old",
      createdAt: "2020-01-01T10:00:00Z",
    } as NewsDetailResponseDTO);

    const res = await googleNewsSitemap();
    const xml = await res.text();

    expect(res.status).toBe(200);
    expect(xml).toContain("<urlset");
    expect(xml).not.toContain("<url>");
  });

  it("lists recent articles under their own city", async () => {
    vi.mocked(fetchNewsBySlug).mockImplementation(
      async (slug) =>
        ({
          title: slug,
          createdAt:
            slug === "cap-de-setmana-girona"
              ? new Date().toISOString()
              : "2020-01-01T10:00:00Z",
        }) as NewsDetailResponseDTO,
    );

    const xml = await (await googleNewsSitemap()).text();

    expect(xml).toContain("/noticies/girona/cap-de-setmana-girona</loc>");
    expect(xml).not.toContain("setmana-mataro");
    // An article whose dates ended long ago isn't fetched at all
    expect(fetchNewsBySlug).not.toHaveBeenCalledWith("febrer-mataro");
  });
});

describe.each([
  [
    "server-news-sitemap.xml",
    () => newsSitemap(),
    "public, s-maxage=600, stale-while-revalidate=86400",
  ],
  [
    "server-google-news-sitemap.xml",
    () => googleNewsSitemap(),
    "public, s-maxage=300, stale-while-revalidate=86400",
  ],
])("%s outage policy", (_name, call, publicCache) => {
  beforeEach(() => {
    vi.mocked(fetchNewsBySlug).mockResolvedValue({
      title: "Old",
      createdAt: "2020-01-01T10:00:00Z",
    } as NewsDetailResponseDTO);
  });

  it("answers 503 without caching when the news read is unavailable", async () => {
    vi.mocked(readNewsList).mockResolvedValue({ kind: "unavailable" });
    const res = await call();
    expect(res.status).toBe(503);
    expect(res.headers.get("Cache-Control")).toBe("private, no-store");
    expect(res.headers.get("Retry-After")).toBe("30");
  });

  it("serves a stale list without caching it", async () => {
    vi.mocked(fetchNewsBySlug).mockResolvedValue({
      title: "Recent",
      createdAt: new Date().toISOString(),
    } as NewsDetailResponseDTO);
    vi.mocked(readNewsList).mockResolvedValue({
      kind: "stale",
      data: { content: [article("a", "girona")] },
    } as Awaited<ReturnType<typeof readNewsList>>);
    const res = await call();
    expect(res.status).toBe(200);
    expect(res.headers.get("Cache-Control")).toBe("private, no-store");
    expect(await res.text()).toContain("/noticies/girona/a</loc>");
  });

  it("keeps the public cache for a fresh list", async () => {
    const res = await call();
    expect(res.status).toBe(200);
    expect(res.headers.get("Cache-Control")).toBe(publicCache);
  });
});

describe("server-google-news-sitemap.xml detail failures", () => {
  it("answers 503 when an article detail read fails", async () => {
    vi.mocked(fetchNewsBySlug).mockRejectedValue(new Error("backend down"));
    const res = await googleNewsSitemap();
    expect(res.status).toBe(503);
    expect(res.headers.get("Cache-Control")).toBe("private, no-store");
    expect(res.headers.get("Retry-After")).toBe("30");
    expect(fetchNewsBySlug).toHaveBeenCalledWith("cap-de-setmana-girona", {
      throwOnError: true,
    });
  });

  it("serves the successful details as no-store when only some reads fail", async () => {
    vi.mocked(fetchNewsBySlug).mockImplementation(async (slug) => {
      if (slug === "setmana-mataro") throw new Error("backend down");
      return {
        title: slug,
        createdAt: new Date().toISOString(),
      } as NewsDetailResponseDTO;
    });

    const res = await googleNewsSitemap();
    const xml = await res.text();

    expect(res.status).toBe(200);
    expect(res.headers.get("Cache-Control")).toBe("private, no-store");
    expect(xml).toContain("/noticies/girona/cap-de-setmana-girona</loc>");
    expect(xml).not.toContain("setmana-mataro");
  });
});
