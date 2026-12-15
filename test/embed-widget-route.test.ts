import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { NextRequest } from "next/server";

const mockSentryCapture = vi.fn();

vi.mock("@sentry/nextjs", () => ({
  captureException: (...args: unknown[]) => mockSentryCapture(...args),
}));

vi.mock("next-intl/server", () => ({
  getTranslations: vi.fn(async ({ namespace }: { namespace: string }) => {
    return (key: string, values?: Record<string, string | number>) => {
      if (namespace === "Config.Categories") return key;
      if (values?.placeIn) return `${key}:${values.placeIn}`;
      if (values?.count !== undefined) return `${key}:${values.count}`;
      return key;
    };
  }),
}));

vi.mock("../lib/api/places", () => ({
  fetchPlaceBySlug: vi.fn(),
}));

vi.mock("../lib/api/events", () => ({
  fetchEventsCached: vi.fn(),
  fetchEventsCachedStrict: vi.fn(),
}));

vi.mock("../lib/helpers/event-fallback", () => ({
  fetchEventsWithFallback: vi.fn(),
  twoWeeksDefaultCached: vi.fn(() => ({ from: "2026-06-01", to: "2026-06-15" })),
}));

import { GET } from "../app/widget/[locale]/[place]/route";
import { fetchPlaceBySlug } from "../lib/api/places";
import { fetchEventsWithFallback } from "../lib/helpers/event-fallback";

const SAMPLE_EVENT = {
  id: "evt-1",
  hash: "h1",
  slug: "festa-major-cardedeu",
  title: "Festa Major de Cardedeu",
  isPromoted: false,
  url: null,
  description: "Actes populars",
  imageUrl: "https://cdn.example.com/fm.jpg",
  startDate: "2026-08-14",
  startTime: "19:00",
  endDate: null,
  endTime: null,
  location: "Plaça Sant Joan",
  visits: 100,
  origin: "MANUAL" as const,
  city: {
    id: 2,
    name: "Cardedeu",
    slug: "cardedeu",
    latitude: 41.64,
    longitude: 2.36,
    postalCode: "08440",
    rssFeed: null,
    enabled: true,
  },
  categories: [{ id: 1, name: "Festes", slug: "festes" }],
};

describe("GET /widget/[locale]/[place] route handler", () => {
  const originalCdnHost = process.env.NEXT_PUBLIC_CDN_HOST;

  beforeEach(() => {
    vi.clearAllMocks();
    process.env.NEXT_PUBLIC_CDN_HOST = "cdn.esdeveniments.cat";
    vi.mocked(fetchPlaceBySlug).mockResolvedValue({
      id: 2,
      type: "CITY",
      name: "Cardedeu",
      slug: "cardedeu",
    });
    vi.mocked(fetchEventsWithFallback).mockResolvedValue({
      eventsResponse: null,
      events: [SAMPLE_EVENT],
      noEventsFound: false,
    });
  });

  afterEach(() => {
    if (originalCdnHost === undefined) {
      delete process.env.NEXT_PUBLIC_CDN_HOST;
    } else {
      process.env.NEXT_PUBLIC_CDN_HOST = originalCdnHost;
    }
  });

  it("returns SSR HTML with canonical Link header, X-Robots-Tag, CSP frame-ancestors *, and CDN cache tags", async () => {
    const req = new NextRequest(
      "https://www.esdeveniments.cat/widget/ca/cardedeu?accent=99A797&host=hotelmolicardedeu.com"
    );
    const res = await GET(req, {
      params: Promise.resolve({ locale: "ca", place: "cardedeu" }),
    });

    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toBe("text/html; charset=utf-8");
    expect(res.headers.get("x-robots-tag")).toBe("noindex, follow");
    expect(res.headers.get("link")).toMatch(
      /^<https?:\/\/[^>]+\/cardedeu>; rel="canonical"$/
    );
    expect(res.headers.get("content-security-policy")).toContain(
      "frame-ancestors *"
    );
    expect(res.headers.get("x-frame-options")).toBeNull();
    expect(res.headers.get("cache-tag")).toContain(":html");
    expect(res.headers.get("cache-tag")).toContain(":place:cardedeu");

    const html = await res.text();
    expect(html).toContain("Festa Major de Cardedeu");
    expect(html).toContain('rel="canonical"');
    expect(html).toContain('<footer class="esd-footer">');
  });

  it("honors footer=0 and localizes canonical Link header for /es and /en", async () => {
    const req = new NextRequest(
      "https://www.esdeveniments.cat/widget/es/cardedeu?footer=0"
    );
    const res = await GET(req, {
      params: Promise.resolve({ locale: "es", place: "cardedeu" }),
    });

    expect(res.status).toBe(200);
    expect(res.headers.get("link")).toMatch(
      /^<https?:\/\/[^>]+\/es\/cardedeu>; rel="canonical"$/
    );
    const html = await res.text();
    expect(html).toContain('lang="es"');
    expect(html).not.toContain('<footer class="esd-footer">');
  });

  it("returns 404 with noindex, nofollow when place does not exist", async () => {
    vi.mocked(fetchPlaceBySlug).mockResolvedValue(null);
    const req = new NextRequest(
      "https://www.esdeveniments.cat/widget/ca/unknown-place"
    );
    const res = await GET(req, {
      params: Promise.resolve({ locale: "ca", place: "unknown-place" }),
    });

    expect(res.status).toBe(404);
    expect(res.headers.get("x-robots-tag")).toBe("noindex, nofollow");
  });

  it("returns non-cacheable 503 when place lookup or event read throws during an outage", async () => {
    vi.mocked(fetchPlaceBySlug).mockRejectedValueOnce(new Error("API timeout"));
    const placeErrReq = new NextRequest(
      "https://www.esdeveniments.cat/widget/ca/cardedeu"
    );
    const placeErrRes = await GET(placeErrReq, {
      params: Promise.resolve({ locale: "ca", place: "cardedeu" }),
    });
    expect(placeErrRes.status).toBe(503);
    expect(placeErrRes.headers.get("cache-control")).toBe("no-store");
    expect(placeErrRes.headers.get("content-security-policy")).toContain(
      "frame-ancestors *"
    );

    vi.mocked(fetchEventsWithFallback).mockRejectedValueOnce(
      new Error("Events backend down")
    );
    const eventsErrReq = new NextRequest(
      "https://www.esdeveniments.cat/widget/ca/catalunya"
    );
    const eventsErrRes = await GET(eventsErrReq, {
      params: Promise.resolve({ locale: "ca", place: "catalunya" }),
    });
    expect(eventsErrRes.status).toBe(503);
    expect(eventsErrRes.headers.get("cache-control")).toBe("no-store");
  });

  it("reports 503 outages to Sentry in production with low-cardinality tags and throttling", async () => {
    vi.stubEnv("NODE_ENV", "production");
    try {
      vi.mocked(fetchPlaceBySlug).mockRejectedValueOnce(new Error("API down"));
      const req = new NextRequest(
        "https://www.esdeveniments.cat/widget/ca/cardedeu"
      );
      const res = await GET(req, {
        params: Promise.resolve({ locale: "ca", place: "cardedeu" }),
      });
      expect(res.status).toBe(503);
      expect(mockSentryCapture).toHaveBeenCalledTimes(1);
      expect(mockSentryCapture).toHaveBeenCalledWith(
        expect.any(Error),
        expect.objectContaining({
          tags: expect.objectContaining({
            route: "/widget/[locale]/[place]",
            failure: "place_lookup",
            locale: "ca",
          }),
          extra: expect.objectContaining({
            place: "cardedeu",
          }),
        })
      );

      vi.mocked(fetchPlaceBySlug).mockRejectedValueOnce(new Error("API still down"));
      const secondRes = await GET(req, {
        params: Promise.resolve({ locale: "ca", place: "barcelona" }),
      });
      expect(secondRes.status).toBe(503);
      expect(mockSentryCapture).toHaveBeenCalledTimes(1);
    } finally {
      vi.unstubAllEnvs();
    }
  });

  it("skips fetchPlaceBySlug for catalunya and normalizes unknown locale to ca", async () => {
    const req = new NextRequest(
      "https://www.esdeveniments.cat/widget/fr/catalunya"
    );
    const res = await GET(req, {
      params: Promise.resolve({ locale: "fr", place: "catalunya" }),
    });

    expect(res.status).toBe(200);
    expect(fetchPlaceBySlug).not.toHaveBeenCalled();
    expect(res.headers.get("link")).toMatch(
      /^<https?:\/\/[^>]+\/catalunya>; rel="canonical"$/
    );
    const html = await res.text();
    expect(html).toContain('lang="ca"');
  });
});
