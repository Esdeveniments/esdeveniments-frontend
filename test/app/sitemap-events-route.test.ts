import { describe, it, expect, vi } from "vitest";
import { XMLParser } from "fast-xml-parser";

const tomorrow = new Date(Date.now() + 24 * 60 * 60 * 1000)
  .toISOString()
  .slice(0, 10);
// Older than EXPIRED_EVENT_NOINDEX_DAYS (60), so it must leave the sitemap.
const longAgo = new Date(Date.now() - 90 * 24 * 60 * 60 * 1000)
  .toISOString()
  .slice(0, 10);

vi.mock("@lib/api/events", () => ({
  fetchEvents: vi.fn().mockResolvedValue({
    content: [
      {
        slug: "upcoming-without-updated-at",
        title: "Upcoming",
        startDate: tomorrow,
        endDate: tomorrow,
        imageUrl: "not-a-valid-image-url",
      },
      {
        slug: "upcoming-future-updated-at",
        title: "Future edit date",
        startDate: tomorrow,
        endDate: tomorrow,
        updatedAt: `${tomorrow}T10:00:00Z`,
        imageUrl: "javascript:alert(1)",
      },
      {
        slug: "upcoming-edited",
        title: "Edited",
        startDate: tomorrow,
        endDate: tomorrow,
        updatedAt: "2026-01-02T10:00:00Z",
        imageUrl:
          "https://agenda.cultura.gencat.cat/annexos/germà%20petit2.jpg?itok=abc&v=1",
      },
      {
        slug: "expired-long-ago",
        title: "Expired",
        startDate: longAgo,
        endDate: longAgo,
      },
      {
        slug: "expired-single-day",
        title: "Single day, no end date",
        startDate: longAgo,
        endDate: null,
      },
      {
        slug: "cancelled-act",
        title: "Cancelled",
        startDate: tomorrow,
        endDate: tomorrow,
        cancelled: true,
      },
    ],
  }),
}));

describe("app/sitemap-events/[...parts]/route", () => {
  it("never emits a future lastmod and only uses real edit dates", async () => {
    const { GET } = await import("../../app/sitemap-events/[...parts]/route");
    const context: RouteContext<"/sitemap-events/[...parts]"> = {
      params: Promise.resolve({ parts: ["1.xml"] }),
    };

    const response = await GET(new Request("https://x/sitemap-events/1.xml"), context);
    const urls = new XMLParser().parse(await response.text()).urlset.url as {
      loc: string;
      lastmod?: string;
    }[];

    const bySlug = Object.fromEntries(
      urls.map((url) => [url.loc.split("/e/")[1], url.lastmod])
    );
    expect(bySlug["upcoming-without-updated-at"]).toBeUndefined();
    expect(bySlug["upcoming-future-updated-at"]).toBeUndefined();
    expect(bySlug["upcoming-edited"]).toBe("2026-01-02T10:00:00.000Z");
    expect(Object.keys(bySlug)).not.toContain("expired-long-ago");
    expect(Object.keys(bySlug)).not.toContain("expired-single-day");
    expect(Object.keys(bySlug)).not.toContain("cancelled-act");
    expect(Object.keys(bySlug)).toHaveLength(3);

    const { fetchEvents } = await import("@lib/api/events");
    expect(fetchEvents).toHaveBeenCalledWith({ page: 0, size: 100 });
  });

  it("lists every locale version as its own <url> with the same alternates", async () => {
    const { GET } = await import("../../app/sitemap-events/[...parts]/route");
    const context: RouteContext<"/sitemap-events/[...parts]"> = {
      params: Promise.resolve({ parts: ["1.xml"] }),
    };

    const response = await GET(new Request("https://x/sitemap-events/1.xml"), context);
    const xml = await response.text();
    const locs = [...xml.matchAll(/<loc>([^<]*upcoming-edited)<\/loc>/g)].map(
      ([, loc]) => new URL(loc).pathname,
    );

    expect(locs).toEqual([
      "/e/upcoming-edited",
      "/es/e/upcoming-edited",
      "/en/e/upcoming-edited",
    ]);
    // ca + es + en + x-default on each of the three entries
    expect(xml.match(/hreflang="es" href="[^"]*\/es\/e\/upcoming-edited"/g)).toHaveLength(3);
  });

  it("percent-encodes non-ASCII image URLs and omits invalid image URLs", async () => {
    const { GET } = await import("../../app/sitemap-events/[...parts]/route");
    const context: RouteContext<"/sitemap-events/[...parts]"> = {
      params: Promise.resolve({ parts: ["1.xml"] }),
    };

    const response = await GET(new Request("https://x/sitemap-events/1.xml"), context);
    const xml = await response.text();

    // 3 locale entries for upcoming-edited carry the encoded, XML-escaped image URL.
    expect(
      xml.match(
        /<image:loc>https:\/\/agenda\.cultura\.gencat\.cat\/annexos\/germ%C3%A0%20petit2\.jpg\?itok=abc&amp;v=1<\/image:loc>/g,
      ),
    ).toHaveLength(3);
    // Invalid / non-HTTP(S) image URLs are omitted completely.
    expect(xml).not.toContain("not-a-valid-image-url");
    expect(xml).not.toContain("javascript:alert");
    expect(xml.match(/<image:image>/g)).toHaveLength(3);
  });
});
