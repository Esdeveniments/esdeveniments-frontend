import { beforeEach, describe, expect, it, vi } from "vitest";
import { siteUrl } from "@config/index";
import { fetchWithHmac } from "@lib/api/fetch-wrapper";
import {
  clearMcpEventsCache,
  getEventForMcp,
  searchEvents,
  toMcpEventDetail,
  toMcpEventSummary,
} from "@lib/mcp/events";
import { McpToolError } from "@lib/mcp/tool-result";
import type {
  EventDetailResponseDTO,
  EventSummaryResponseDTO,
} from "types/api/event";
import type { McpSearchArgs } from "types/mcp";

vi.mock("@lib/api/fetch-wrapper", () => ({ fetchWithHmac: vi.fn() }));

const UNAVAILABLE = "The events service is temporarily unavailable. Try again in a moment.";

const city = {
  id: 1,
  name: "Cardedeu",
  slug: "cardedeu",
  latitude: 41.6,
  longitude: 2.4,
  postalCode: "08440",
  enabled: true,
};
const region = { id: 2, name: "Vallès Oriental", slug: "valles-oriental" };
const province = { id: 3, name: "Barcelona", slug: "barcelona" };

function summary(overrides: Record<string, unknown> = {}) {
  return {
    id: "e1",
    hash: "h1",
    slug: "e1",
    title: "Concert",
    isPromoted: false,
    url: "https://example.com",
    description: "Una descripció",
    imageUrl: null,
    startDate: "2026-12-11",
    startTime: "10:00",
    endDate: null,
    endTime: null,
    location: "Sala",
    visits: 0,
    origin: "MANUAL",
    categories: [],
    ...overrides,
  };
}

function respondWith(content: unknown[], totalElements: number, last = true) {
  vi.mocked(fetchWithHmac).mockImplementation(
    async () =>
      Response.json({
        content,
        currentPage: 0,
        pageSize: 100,
        totalElements,
        totalPages: Math.max(1, Math.ceil(totalElements / 100)),
        last,
      }),
  );
}

function respondWithDetail(overrides: Record<string, unknown>) {
  vi.mocked(fetchWithHmac).mockResolvedValue(
    Response.json(summary({ city, region, province, ...overrides })),
  );
}

function args(overrides: Partial<McpSearchArgs>): McpSearchArgs {
  return { page: 0, size: 8, ...overrides };
}

beforeEach(() => {
  vi.mocked(fetchWithHmac).mockReset();
  clearMcpEventsCache();
});

describe("searchEvents", () => {
  it("sorts a dated search by date and time", async () => {
    respondWith(
      [
        summary({ id: "e2", slug: "e2", startDate: "2026-12-12", startTime: "19:00" }),
        summary({ id: "e1", slug: "e1", startDate: "2026-12-11", startTime: "10:00" }),
      ],
      2,
    );

    const result = await searchEvents(
      args({ place: "cardedeu", from: "2026-12-11", to: "2026-12-13" }),
    );

    expect(result.events.map((event) => event.startDate)).toEqual([
      "2026-12-11",
      "2026-12-12",
    ]);
    expect(result.complete).toBe(true);
    expect(result.range).toEqual({ from: "2026-12-11", to: "2026-12-13" });
    expect(result.total).toBe(2);
  });

  it("slices a dated search by page and size", async () => {
    respondWith(
      [
        summary({ id: "e1", slug: "e1", startDate: "2026-12-11" }),
        summary({ id: "e2", slug: "e2", startDate: "2026-12-12" }),
        summary({ id: "e3", slug: "e3", startDate: "2026-12-13" }),
      ],
      3,
    );

    const result = await searchEvents(
      args({ place: "girona", from: "2026-12-11", to: "2026-12-13", page: 1, size: 2 }),
    );

    expect(result.events.map((event) => event.slug)).toEqual(["e3"]);
    expect(result.hasMore).toBe(false);
    expect(result.total).toBe(3);
  });

  it("reports a partial result when the request budget runs out", async () => {
    respondWith(
      [
        summary({ id: "e1", slug: "e1", startDate: "2026-12-11" }),
        summary({ id: "e2", slug: "e2", startDate: "2026-12-12" }),
      ],
      500,
    );

    const result = await searchEvents(
      args({ place: "tarragona", from: "2026-12-11", to: "2026-12-12" }),
    );

    expect(result.complete).toBe(false);
    expect(fetchWithHmac).toHaveBeenCalledTimes(4);
  });

  it("caps a dated result at 1000 events and marks it partial", async () => {
    respondWith(
      Array.from({ length: 1001 }, (_, index) =>
        summary({ id: `e${index}`, slug: `e${index}` }),
      ),
      1001,
    );

    const result = await searchEvents(
      args({ place: "lleida", from: "2026-12-11", to: "2026-12-11", size: 1000 }),
    );

    expect(result.events).toHaveLength(1000);
    expect(result.complete).toBe(false);
  });

  it("reads an undated search with plain paging", async () => {
    respondWith([summary()], 10, false);

    const result = await searchEvents(args({ place: "barcelona" }));

    expect(result.hasMore).toBe(true);
    expect(result.total).toBe(10);
    expect(result.range).toBeNull();
    expect(fetchWithHmac).toHaveBeenCalledTimes(1);
    const url = String(vi.mocked(fetchWithHmac).mock.calls[0][0]);
    expect(url).toContain("size=8");
    expect(url).not.toContain("from=");
  });

  it("maps a sparse event to empty values, not nulls in text", async () => {
    respondWith(
      [
        summary({
          startTime: null,
          endDate: null,
          imageUrl: null,
          location: "",
          description: "",
          categories: [],
        }),
      ],
      1,
    );

    const result = await searchEvents(args({ place: "vic" }));
    const [event] = result.events;

    expect(event.startTime).toBeNull();
    expect(event.endDate).toBeNull();
    expect(event.city).toBeNull();
    expect(event.categories).toEqual([]);
    expect(event.image).toBeNull();
    expect(event.place).toBe("");
    expect(event.excerpt).toBe("");
  });

  it("builds an absolute image proxy URL at 480 px", async () => {
    respondWith([summary({ imageUrl: "https://example.com/poster.jpg" })], 1);

    const result = await searchEvents(args({ place: "reus" }));
    const image = result.events[0].image ?? "";

    expect(image.startsWith(`${siteUrl}/api/image-proxy?`)).toBe(true);
    expect(image).toContain("w=480");
    expect(image).toContain("format=webp");
  });

  it("keys the image URL by the event hash, so a new poster gets a new URL", async () => {
    respondWith([summary({ hash: "abc123", imageUrl: "https://example.com/poster.jpg" })], 1);

    const result = await searchEvents(args({ place: "reus" }));
    const image = decodeURIComponent(result.events[0].image ?? "");

    expect(image).toContain("poster.jpg?v=abc123");
  });

  it("keys the image URL by updatedAt when the event has no hash", async () => {
    respondWith(
      [
        summary({
          hash: "",
          updatedAt: "2026-12-01T10:00:00Z",
          imageUrl: "https://example.com/poster.jpg",
        }),
      ],
      1,
    );

    const result = await searchEvents(args({ place: "reus" }));
    const image = decodeURIComponent(decodeURIComponent(result.events[0].image ?? ""));

    expect(image).toContain("poster.jpg?v=2026-12-01T10:00:00Z");
  });

  it("leaves the start time out for an all-day event", async () => {
    respondWith([summary({ startTime: "00:00" })], 1);

    const result = await searchEvents(args({ place: "vic" }));

    expect(result.events[0].startTime).toBeNull();
  });

  it("keeps a real start time", async () => {
    respondWith([summary({ startTime: "17:30:00" })], 1);

    const result = await searchEvents(args({ place: "vic" }));

    expect(result.events[0].startTime).toBe("17:30");
  });

  it("leaves the end time out when it equals the start time", async () => {
    respondWith([summary({ startTime: "10:00", endDate: "2026-12-11", endTime: "10:00" })], 1);

    const result = await searchEvents(args({ place: "vic" }));

    expect(result.events[0].endTime).toBeNull();
  });

  it("leaves the end time out for an all-day event", async () => {
    respondWith([summary({ startTime: "00:00", endDate: "2026-12-11", endTime: "18:00" })], 1);

    const result = await searchEvents(args({ place: "vic" }));

    expect(result.events[0].startTime).toBeNull();
    expect(result.events[0].endTime).toBeNull();
  });

  it("keeps a real end time", async () => {
    respondWith([summary({ startTime: "10:00", endDate: "2026-12-11", endTime: "22:00" })], 1);

    const result = await searchEvents(args({ place: "vic" }));

    expect(result.events[0].endTime).toBe("22:00");
  });

  it("throws a tool error when the backend fails", async () => {
    vi.mocked(fetchWithHmac).mockResolvedValue(new Response("boom", { status: 500 }));

    const failure = searchEvents(
      args({ place: "olot", from: "2026-12-11", to: "2026-12-12" }),
    );

    await expect(failure).rejects.toBeInstanceOf(McpToolError);
    await expect(failure).rejects.toThrow(UNAVAILABLE);
  });

  it("reads a dated search once for two pages", async () => {
    respondWith([summary()], 1);
    const query = { place: "sabadell", from: "2026-12-11", to: "2026-12-12" };

    await searchEvents(args(query));
    const afterFirstPage = vi.mocked(fetchWithHmac).mock.calls.length;
    await searchEvents(args({ ...query, page: 1 }));
    const afterSecondPage = vi.mocked(fetchWithHmac).mock.calls.length;

    expect(afterSecondPage).toBe(afterFirstPage);
  });

  it("turns a relative image path into an absolute site URL", async () => {
    respondWith([summary({ imageUrl: "/static/poster.jpg" })], 1);

    const result = await searchEvents(args({ place: "vic" }));
    const image = result.events[0].image ?? "";

    expect(image.startsWith(`${siteUrl}/static/poster.jpg`)).toBe(true);
  });

  it.each(["   ", "javascript:alert(1)", "ftp://example.com/a.jpg"])(
    "drops the unusable image URL %j",
    async (imageUrl) => {
      respondWith([summary({ imageUrl })], 1);

      const result = await searchEvents(args({ place: "vic" }));

      expect(result.events[0].image).toBeNull();
    },
  );

  it("sorts all-day events after timed events on the same day", async () => {
    respondWith(
      [
        summary({ id: "e1", slug: "e1", title: "All day null", startTime: null }),
        summary({ id: "e2", slug: "e2", title: "Timed", startTime: "10:00" }),
        summary({ id: "e3", slug: "e3", title: "All day zero", startTime: "00:00" }),
      ],
      3,
    );

    const result = await searchEvents(
      args({ place: "vic", from: "2026-12-11", to: "2026-12-11" }),
    );

    expect(result.events.map((event) => event.slug)).toEqual(["e2", "e1", "e3"]);
  });

  it("rolls an overnight event's end onto the next day", async () => {
    respondWith(
      [summary({ startDate: "2026-12-11", startTime: "22:00", endDate: "2026-12-11", endTime: "02:00" })],
      1,
    );

    const result = await searchEvents(args({ place: "vic" }));

    expect(result.events[0].endDate).toBe("2026-12-12");
    expect(result.events[0].endTime).toBe("02:00");
  });

  it("rolls an overnight event with no endDate onto the next day", async () => {
    respondWith(
      [summary({ startDate: "2026-12-11", startTime: "22:00", endDate: null, endTime: "02:00" })],
      1,
    );

    const result = await searchEvents(args({ place: "vic" }));

    expect(result.events[0].endDate).toBe("2026-12-12");
    expect(result.events[0].endTime).toBe("02:00");
  });

  it("drops an endDate before the startDate", async () => {
    respondWith(
      [summary({ startDate: "2026-12-11", startTime: "10:00", endDate: "2026-12-10" })],
      1,
    );

    const result = await searchEvents(args({ place: "vic" }));

    expect(result.events[0].endDate).toBeNull();
  });

  it("passes an abort signal to a dated search", async () => {
    respondWith([summary()], 1);

    await searchEvents(args({ place: "vic", from: "2026-12-11", to: "2026-12-12" }));

    expect(fetchWithHmac).toHaveBeenCalledWith(
      expect.any(String),
      expect.objectContaining({ signal: expect.any(AbortSignal) }),
    );
  });
});

describe("getEventForMcp", () => {
  it("returns the price and venue coordinates on the detail", async () => {
    respondWithDetail({
      price: "10 €",
      locationPrecision: "VENUE",
      latitude: 41.6,
      longitude: 2.4,
    });

    const event = await getEventForMcp("e1");

    expect(event?.price).toBe("10 €");
    expect(event?.coordinates).toEqual({ lat: 41.6, lon: 2.4 });
  });

  it("leaves coordinates out when the location is only the town", async () => {
    respondWithDetail({
      locationPrecision: "CITY",
      latitude: 41.6,
      longitude: 2.4,
    });

    const event = await getEventForMcp("e2");

    expect(event?.coordinates).toBeNull();
  });

  it("returns null for an unknown slug", async () => {
    vi.mocked(fetchWithHmac).mockResolvedValue(new Response(null, { status: 404 }));

    await expect(getEventForMcp("no-such-event")).resolves.toBeNull();
  });

  it("throws a tool error when the detail read fails", async () => {
    vi.mocked(fetchWithHmac).mockResolvedValue(new Response("boom", { status: 500 }));

    const failure = getEventForMcp("e3");

    await expect(failure).rejects.toBeInstanceOf(McpToolError);
    await expect(failure).rejects.toThrow(UNAVAILABLE);
  });
});

describe("locale", () => {
  it("localizes search result urls and echoes the locale", async () => {
    respondWith([summary({ slug: "gota" })], 1);

    const ca = await searchEvents(args({ place: "vic", from: "2026-12-11", to: "2026-12-12" }));
    const es = await searchEvents(
      args({ place: "vic", from: "2026-12-11", to: "2026-12-12", locale: "es" }),
    );
    const en = await searchEvents(
      args({ place: "vic", from: "2026-12-11", to: "2026-12-12", locale: "en" }),
    );

    expect(ca.locale).toBeNull();
    expect(ca.events[0].url).toBe(`${siteUrl}/e/gota`);
    expect(es.locale).toBe("es");
    expect(es.events[0].url).toBe(`${siteUrl}/es/e/gota`);
    expect(en.locale).toBe("en");
    expect(en.events[0].url).toBe(`${siteUrl}/en/e/gota`);
    // The dated rangeCache is shared across locales: one backend read.
    expect(vi.mocked(fetchWithHmac)).toHaveBeenCalledTimes(1);
  });

  it("localizes undated search result urls", async () => {
    respondWith([summary({ slug: "gota" })], 1);

    const result = await searchEvents(args({ place: "vic", locale: "es" }));

    expect(result.locale).toBe("es");
    expect(result.events[0].url).toBe(`${siteUrl}/es/e/gota`);
  });

  it("localizes the detail url and echoes the locale", async () => {
    const event = summary({ slug: "gota", city, region, province });
    vi.mocked(fetchWithHmac).mockImplementation(async () => Response.json(event));

    const ca = await getEventForMcp("gota");
    const es = await getEventForMcp("gota", "es");

    expect(ca?.url).toBe(`${siteUrl}/e/gota`);
    expect(ca?.locale).toBeNull();
    expect(es?.url).toBe(`${siteUrl}/es/e/gota`);
    expect(es?.locale).toBe("es");
  });
});

describe("promoted flag", () => {
  it("drops isPromoted from summaries and details", () => {
    const dto = summary({ isPromoted: true, city, region, province });

    const summaryResult = toMcpEventSummary(dto as unknown as EventSummaryResponseDTO);
    const detailResult = toMcpEventDetail(dto as unknown as EventDetailResponseDTO);

    expect("promoted" in summaryResult).toBe(false);
    expect("promoted" in detailResult).toBe(false);
    expect(JSON.stringify(summaryResult)).not.toContain("promoted");
    expect(JSON.stringify(detailResult)).not.toContain("promoted");
  });
});
