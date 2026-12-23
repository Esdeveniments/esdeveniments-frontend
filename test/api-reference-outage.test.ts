import { beforeEach, describe, expect, it, vi } from "vitest";
import { GET as getRegionsOptions } from "app/api/regions/options/route";
import { GET as getRegions } from "app/api/regions/route";
import { GET as getCities } from "app/api/cities/route";
import { GET as getCategories } from "app/api/categories/route";
import { GET as getPlaces } from "app/api/places/route";
import { GET as getCategorizedEvents } from "app/api/events/categorized/route";
import { GET as getNews } from "app/api/news/route";
import { GET as getNewsCities } from "app/api/news/cities/route";
import { fetchWithHmac } from "@lib/api/fetch-wrapper";
import {
  fetchRegionsExternal,
  fetchRegionsOptionsExternal,
} from "@lib/api/regions-external";
import { fetchCitiesExternal } from "@lib/api/cities-external";
import { fetchCategoriesExternal } from "@lib/api/categories-external";
import { fetchCategorizedEventsExternal } from "@lib/api/events-external";
import {
  fetchNewsCitiesExternal,
  fetchNewsExternal,
} from "@lib/api/news-external";
import { handleApiError } from "@utils/api-error-handler";
import * as Sentry from "@sentry/nextjs";

vi.mock("@lib/api/fetch-wrapper", () => ({ fetchWithHmac: vi.fn() }));
vi.mock("@sentry/nextjs", () => ({ captureException: vi.fn() }));

const validRegionOption = {
  id: 1,
  name: "Baix Llobregat",
  cities: [
    {
      id: 10,
      value: "viladecans",
      label: "Viladecans",
      latitude: 41.314,
      longitude: 2.014,
    },
  ],
};

const validRegion = { id: 1, name: "Baix Llobregat", slug: "baix-llobregat" };

const validCity = {
  id: 10,
  name: "Viladecans",
  slug: "viladecans",
  latitude: 41.314,
  longitude: 2.014,
  postalCode: "08840",
  rssFeed: null,
  enabled: true,
};

const validCategory = { id: 1, name: "Música", slug: "musica" };

const emptyPaged = {
  content: [],
  currentPage: 0,
  pageSize: 10,
  totalElements: 0,
  totalPages: 0,
  last: true,
};

const routes = [
  {
    name: "GET /api/regions/options",
    call: () => getRegionsOptions(),
    okPayload: () => Response.json([validRegionOption]),
    emptyPayload: () => Response.json([]),
    expectedCache: "s-maxage=86400",
  },
  {
    name: "GET /api/regions",
    call: () => getRegions(),
    okPayload: () => Response.json([validRegion]),
    emptyPayload: () => Response.json([]),
    expectedCache: "s-maxage=86400",
  },
  {
    name: "GET /api/cities",
    call: () => getCities(),
    okPayload: () => Response.json([validCity]),
    emptyPayload: () => Response.json([]),
    expectedCache: "s-maxage=86400",
  },
  {
    name: "GET /api/categories",
    call: () => getCategories(),
    okPayload: () => Response.json([validCategory]),
    emptyPayload: () => Response.json([]),
    expectedCache: "s-maxage=86400",
  },
  {
    name: "GET /api/places",
    call: () => getPlaces(),
    okPayload: () => Response.json([validRegion]),
    emptyPayload: () => Response.json([]),
    expectedCache: "s-maxage=86400",
  },
  {
    name: "GET /api/events/categorized",
    call: () => getCategorizedEvents(new Request("http://localhost/api/events/categorized")),
    okPayload: () => Response.json({}),
    emptyPayload: () => Response.json({}),
    expectedCache: "s-maxage=1800",
  },
  {
    name: "GET /api/news",
    call: () => getNews(new Request("http://localhost/api/news")),
    okPayload: () => Response.json(emptyPaged),
    emptyPayload: () => Response.json(emptyPaged),
    expectedCache: "s-maxage=600",
  },
  {
    name: "GET /api/news/cities",
    call: () => getNewsCities(new Request("http://localhost/api/news/cities")),
    okPayload: () => Response.json(emptyPaged),
    emptyPayload: () => Response.json(emptyPaged),
    expectedCache: "s-maxage=3600",
  },
] as const;

beforeEach(() => {
  vi.mocked(fetchWithHmac).mockReset();
  vi.mocked(Sentry.captureException).mockReset();
  vi.unstubAllEnvs();
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe.each(routes)("$name outage handling", ({ call, okPayload, emptyPayload, expectedCache }) => {
  it("returns valid upstream data as HTTP 200 with cache headers", async () => {
    vi.mocked(fetchWithHmac).mockImplementation(async () => okPayload());

    const response = await call();

    expect(response.status).toBe(200);
    expect(response.headers.get("Cache-Control")).toContain(expectedCache);
  });

  it("keeps a genuine empty response successful and cacheable", async () => {
    vi.mocked(fetchWithHmac).mockImplementation(async () => emptyPayload());

    const response = await call();

    expect(response.status).toBe(200);
    expect(response.headers.get("Cache-Control")).toContain(expectedCache);
  });

  it.each([401, 429, 500, 503])(
    "preserves upstream HTTP %i with no-store instead of caching empty data",
    async (status) => {
      vi.stubEnv("NODE_ENV", "production");
      vi.mocked(fetchWithHmac).mockImplementation(
        async () => new Response("private upstream details", { status }),
      );

      const response = await call();

      expect(response.status).toBe(status);
      expect(response.headers.get("Cache-Control")).toBe("no-store");
      expect(await response.json()).toEqual({ error: expect.any(String) });
      expect(Sentry.captureException).not.toHaveBeenCalled();
    },
  );

  it.each([
    ["redirect", () => new Response(null, { status: 302, headers: { Location: "/x" } })],
    ["HTML 200", () => new Response("<html>unavailable</html>")],
    ["malformed JSON shape", () => Response.json({ unexpected: true })],
  ])("rejects %s as HTTP 502 with no-store", async (_label, makeResponse) => {
    vi.mocked(fetchWithHmac).mockImplementation(async () => makeResponse());

    const response = await call();

    expect(response.status).toBe(502);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
  });

  it.each([
    [new TypeError("fetch failed"), 502],
    [new DOMException("aborted", "AbortError"), 504],
    [new DOMException("timed out", "TimeoutError"), 504],
  ])("reports transport failure %s as HTTP %i with no-store", async (error, status) => {
    vi.mocked(fetchWithHmac).mockRejectedValue(error);

    const response = await call();

    expect(response.status).toBe(status);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
  });
});

describe("GET /api/places partial failure", () => {
  it("fails with upstream status when only one of the two backend endpoints fails", async () => {
    vi.mocked(fetchWithHmac).mockImplementation(async (url) => {
      if (String(url).endsWith("/places/regions")) {
        return new Response(null, { status: 503 });
      }
      return Response.json([validCity]);
    });

    const response = await getPlaces();

    expect(response.status).toBe(503);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
  });
});

describe("server external readers keep safe fallbacks", () => {
  it("returns empty fallbacks on transport failure", async () => {
    vi.mocked(fetchWithHmac).mockRejectedValue(new TypeError("fetch failed"));

    expect(await fetchRegionsOptionsExternal()).toEqual([]);
    expect(await fetchRegionsExternal()).toEqual([]);
    expect(await fetchCitiesExternal()).toEqual([]);
    expect(await fetchCategoriesExternal()).toEqual([]);
    expect(await fetchCategorizedEventsExternal()).toEqual({});
    expect((await fetchNewsExternal({})).content).toEqual([]);
    expect((await fetchNewsCitiesExternal({})).content).toEqual([]);
  });
});

describe("handleApiError cache headers", () => {
  it("marks error responses as Cache-Control: no-store", () => {
    const response = handleApiError(new Error("boom"), "/api/test");

    expect(response.status).toBe(500);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
  });
});
