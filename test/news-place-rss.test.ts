import { describe, it, expect, vi } from "vitest";
import type { NewsSummaryResponseDTO } from "types/api/news";

const readNewsList = vi.fn();
vi.mock("@lib/api/news", () => ({
  readNewsList: (...args: unknown[]) => readNewsList(...args),
}));

import { GET as latestGET } from "../app/[locale]/noticies/rss.xml/route";
import { GET } from "../app/[locale]/noticies/[place]/rss.xml/route";

const baseNews: NewsSummaryResponseDTO = {
  id: "n1",
  title: "News",
  startDate: "2026-11-01",
  endDate: "2026-11-02",
  description: "",
  imageUrl: "",
  readingTime: 3,
  visits: 0,
  slug: "news-one",
};

describe("news place RSS", () => {
  it("links each article under its own city, with the feed's place as fallback", async () => {
    readNewsList.mockResolvedValue({
      kind: "fresh",
      data: {
        content: [
          {
            ...baseNews,
            city: {
              id: 1,
              name: "Mataró",
              slug: "mataro",
            } as NewsSummaryResponseDTO["city"],
            region: {
              id: 2,
              name: "Maresme",
              slug: "maresme",
            } as NewsSummaryResponseDTO["region"],
          },
          { ...baseNews, id: "n2", slug: "no-place" },
        ],
      },
    });
    const res = await GET(
      new Request("http://localhost/noticies/maresme/rss.xml"),
      {
        params: Promise.resolve({ locale: "ca", place: "maresme" }),
      },
    );
    const xml = await res.text();
    expect(xml).toContain("/noticies/mataro/news-one</link>");
    expect(xml).not.toContain("/noticies/maresme/news-one");
    expect(xml).toContain("/noticies/maresme/no-place</link>");
  });
});

const PUBLIC_CACHE = "public, s-maxage=600, stale-while-revalidate=86400";
const callPlace = () =>
  GET(new Request("http://localhost/noticies/maresme/rss.xml"), {
    params: Promise.resolve({ locale: "ca", place: "maresme" }),
  });
const callLatest = () => latestGET();

describe.each([
  ["latest news RSS", callLatest],
  ["place news RSS", callPlace],
])("%s outage policy", (_name, call) => {
  it("answers 503 without caching when the news read is unavailable", async () => {
    readNewsList.mockResolvedValue({ kind: "unavailable" });
    const res = await call();
    expect(res.status).toBe(503);
    expect(res.headers.get("Cache-Control")).toBe("private, no-store");
    expect(res.headers.get("Retry-After")).toBe("30");
  });

  it("serves stale news without caching it", async () => {
    readNewsList.mockResolvedValue({
      kind: "stale",
      data: { content: [baseNews] },
    });
    const res = await call();
    expect(res.status).toBe(200);
    expect(res.headers.get("Cache-Control")).toBe("private, no-store");
  });

  it("keeps the public cache for fresh news", async () => {
    readNewsList.mockResolvedValue({
      kind: "fresh",
      data: { content: [baseNews] },
    });
    const res = await call();
    expect(res.status).toBe(200);
    expect(res.headers.get("Cache-Control")).toBe(PUBLIC_CACHE);
  });
});
