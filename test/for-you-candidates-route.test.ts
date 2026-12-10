import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { readPage, fetchPlaces, fetchCities } = vi.hoisted(() => ({
  readPage: vi.fn(),
  fetchPlaces: vi.fn(),
  fetchCities: vi.fn(),
}));
vi.mock("@lib/api/events", () => ({ fetchForYouEventsPage: readPage }));
vi.mock("@lib/api/places", () => ({ fetchPlaces }));
vi.mock("@lib/api/cities", () => ({ fetchCities }));

import { GET } from "app/api/events/for-you/candidates/route";
import { madridTodayYmd } from "@lib/dates";
import { addDaysYmd } from "@utils/date-helpers";

const today = madridTodayYmd();
const to = addDaysYmd(today, 20);
const startDate = addDaysYmd(today, 5);
const city = {
  id: 1,
  name: "Vic",
  slug: "vic",
  latitude: 41.93,
  longitude: 2.254,
  postalCode: "08500",
  enabled: true,
};
const ev = (id: string, overrides: Record<string, unknown> = {}) => ({
  id,
  slug: `s-${id}`,
  title: `T ${id}`,
  hash: "h",
  isPromoted: false,
  url: null,
  description: "long text the card never reads",
  imageUrl: null,
  startDate,
  startTime: null,
  endDate: null,
  endTime: null,
  location: "Sala",
  visits: 3,
  origin: "SCRAPE",
  categories: [{ id: 1, name: "Concerts", slug: "musica" }],
  city,
  region: { id: 1, name: "Osona", slug: "osona" },
  ...overrides,
});
const page = (content: unknown[], totalElements = content.length) => ({
  content,
  currentPage: 0,
  pageSize: content.length,
  totalElements,
  totalPages: 1,
  last: true,
});
const request = (query: string) =>
  new Request(`http://localhost/api/events/for-you/candidates?${query}`);
const params = (call: number) => new URLSearchParams(readPage.mock.calls[call][0]);

beforeEach(() => {
  vi.stubEnv("NEXT_PUBLIC_FOR_YOU_PREVIEW", "1");
  readPage.mockReset();
  fetchPlaces.mockResolvedValue([
    { id: 1, type: "CITY", name: "Vic", slug: "vic" },
    { id: 2, type: "REGION", name: "Osona", slug: "osona" },
  ]);
  fetchCities.mockResolvedValue([city]);
});

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("GET /api/events/for-you/candidates", () => {
  it("is unavailable without the preview flag", async () => {
    vi.stubEnv("NEXT_PUBLIC_FOR_YOU_PREVIEW", "");

    expect((await GET(request("place=vic"))).status).toBe(404);
    expect(readPage).not.toHaveBeenCalled();
  });

  it("rejects a missing place, an unknown scope and a town that is not a canonical city", async () => {
    for (const query of ["", "place=vic&scope=far", "place=osona", "place=vic-2"]) {
      const response = await GET(request(query));
      expect(response.status, query).toBe(400);
      expect(response.headers.get("Cache-Control")).toBe("no-store");
    }
    expect(readPage).not.toHaveBeenCalled();
  });

  it("answers 503 when the places list is unavailable", async () => {
    fetchPlaces.mockResolvedValue([]);

    expect((await GET(request("place=vic"))).status).toBe(503);
    expect(readPage).not.toHaveBeenCalled();
  });

  it("reads one page of 24 for the town and returns what the card needs", async () => {
    readPage.mockResolvedValue(page([ev("a")]));

    const response = await GET(request("place=vic"));
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(response.headers.get("Cache-Control")).toBe(
      "public, s-maxage=1800, stale-while-revalidate=3600",
    );
    expect(readPage).toHaveBeenCalledTimes(1);
    expect(Object.fromEntries(params(0))).toEqual({
      page: "0",
      size: "24",
      place: "vic",
      from: today,
      to,
    });
    expect(body).toMatchObject({
      place: "vic",
      scope: "town",
      from: today,
      to,
      origin: { latitude: 41.93, longitude: 2.254 },
    });
    expect(body.events).toEqual([
      {
        id: "a",
        slug: "s-a",
        title: "T a",
        imageUrl: null,
        startDate,
        startTime: null,
        endDate: null,
        endTime: null,
        location: "Sala",
        isPromoted: false,
        hash: "h",
        city: { slug: "vic", name: "Vic", latitude: 41.93, longitude: 2.254 },
        region: { slug: "osona", name: "Osona" },
        categories: [{ slug: "musica", name: "Concerts" }],
      },
    ]);
  });

  it("tops up a truncated town page with one sample per category and dedupes by id", async () => {
    readPage.mockImplementation(async (query: string) => {
      const category = new URLSearchParams(query).get("category");
      return category ? page([ev("a"), ev(`${category}-1`)]) : page([ev("a")], 30);
    });

    const body = await (await GET(request("place=vic"))).json();

    expect(readPage).toHaveBeenCalledTimes(4);
    const samples = [1, 2, 3].map(params);
    expect(samples.map((sample) => sample.get("category")).sort()).toEqual([
      "familia-i-infants",
      "fires-i-mercats",
      "musica",
    ]);
    for (const sample of samples) {
      expect([sample.get("size"), sample.get("place"), sample.get("from"), sample.get("to")]).toEqual([
        "12",
        "vic",
        today,
        to,
      ]);
    }
    expect(body.events.map((event: { id: string }) => event.id)).toEqual([
      "a",
      "musica-1",
      "familia-i-infants-1",
      "fires-i-mercats-1",
    ]);
  });

  it("reads the nearby list per category within 15 km, minus the source town and the window", async () => {
    readPage.mockImplementation(async (query: string) => {
      const category = new URLSearchParams(query).get("category");
      return page([
        ev(`${category}-near`, { city: { ...city, slug: "taradell", name: "Taradell" } }),
        ev(`${category}-town`),
        ev(`${category}-early`, { startDate: "2020-01-01" }),
        ev(`${category}-late`, { startDate: addDaysYmd(to, 1) }),
      ]);
    });

    const body = await (await GET(request("place=vic&scope=nearby"))).json();

    expect(readPage).toHaveBeenCalledTimes(3);
    expect(Object.fromEntries(params(0))).toEqual({
      page: "0",
      size: "12",
      category: "musica",
      lat: "41.93",
      lon: "2.254",
      radius: "15",
    });
    expect(body.scope).toBe("nearby");
    expect(body.events.map((event: { id: string }) => event.id)).toEqual([
      "musica-near",
      "familia-i-infants-near",
      "fires-i-mercats-near",
    ]);
  });

  it("answers 502 without caching when a read fails", async () => {
    readPage.mockRejectedValue(new Error("upstream down"));

    const response = await GET(request("place=vic"));

    expect(response.status).toBe(502);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
  });

  it("answers 502 when the town has no coordinates", async () => {
    fetchCities.mockResolvedValue([{ ...city, latitude: null, longitude: null }]);

    expect((await GET(request("place=vic&scope=nearby"))).status).toBe(502);
  });
});
