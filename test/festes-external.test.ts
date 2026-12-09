import { describe, it, expect, vi, beforeEach } from "vitest";
import * as fetchWrapper from "../lib/api/fetch-wrapper";
import {
  fetchFestesExternal,
  fetchFestaBySlugExternal,
  fetchFestivityCollectionExternal,
} from "../lib/api/festes-external";

vi.mock("../lib/api/fetch-wrapper", () => ({
  fetchWithHmac: vi.fn(),
}));

const { apiConfigured } = vi.hoisted(() => ({
  apiConfigured: { value: true },
}));
vi.mock("@utils/api-helpers", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@utils/api-helpers")>()),
  getApiUrl: () => "http://localhost:8080/api",
  isApiUrlConfigured: () => apiConfigured.value,
}));

const mockFetchWithHmac = vi.mocked(fetchWrapper.fetchWithHmac);

function response(data: unknown, status = 200) {
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: new Headers(),
    json: () => Promise.resolve(data),
    text: () => Promise.resolve(JSON.stringify(data)),
  } as Response;
}

const detailPayload = {
  id: 10,
  slug: "festa-major-de-cardedeu",
  name: "Festa Major de Cardedeu",
  kind: "FESTA_MAJOR",
  city: {
    id: 148,
    name: "Cardedeu",
    slug: "cardedeu",
    latitude: 41.6,
    longitude: 2.35,
    postalCode: "08440",
    enabled: true,
  },
  region: null,
  edition: null,
  editions: [],
  acts: [],
};

beforeEach(() => {
  mockFetchWithHmac.mockReset();
  apiConfigured.value = true;
});

describe("fetchFestesExternal", () => {
  it("builds the query string from params", async () => {
    mockFetchWithHmac.mockResolvedValue(response([]));

    await fetchFestesExternal({
      place: "cardedeu",
      from: "2024-01-01",
      to: "2027-12-31",
      season: 2026,
      kind: "FESTA_MAJOR",
    });

    const [url] = mockFetchWithHmac.mock.calls[0] as unknown as [string];
    expect(url).toBe(
      "http://localhost:8080/api/festes?place=cardedeu&from=2024-01-01&to=2027-12-31&season=2026&kind=FESTA_MAJOR",
    );
  });

  it("omits unset params", async () => {
    mockFetchWithHmac.mockResolvedValue(response([]));

    await fetchFestesExternal({ place: "cardedeu" });

    const [url] = mockFetchWithHmac.mock.calls[0] as unknown as [string];
    expect(url).toBe("http://localhost:8080/api/festes?place=cardedeu");
  });

  it("returns [] when the API is not configured", async () => {
    apiConfigured.value = false;

    await expect(fetchFestesExternal({ place: "x" })).resolves.toEqual([]);
    expect(mockFetchWithHmac).not.toHaveBeenCalled();
  });

  it("throws on non-OK responses", async () => {
    mockFetchWithHmac.mockResolvedValue(response({}, 500));

    await expect(fetchFestesExternal()).rejects.toThrow(
      "fetchFestesExternal: HTTP 500",
    );
  });

  it("throws on an invalid payload", async () => {
    mockFetchWithHmac.mockResolvedValue(response({ not: "an array" }));

    await expect(fetchFestesExternal()).rejects.toThrow(
      "fetchFestesExternal: invalid payload",
    );
  });
});

describe("fetchFestaBySlugExternal", () => {
  it("appends ?edition= when an edition id is given", async () => {
    mockFetchWithHmac.mockResolvedValue(response(detailPayload));

    await fetchFestaBySlugExternal("festa-major-de-cardedeu", {
      editionId: 20,
    });

    const [url] = mockFetchWithHmac.mock.calls[0] as unknown as [string];
    expect(url).toBe(
      "http://localhost:8080/api/festes/festa-major-de-cardedeu?edition=20",
    );
  });

  it.each([404, 400])("returns null on %i", async (status) => {
    mockFetchWithHmac.mockResolvedValue(response({}, status));

    await expect(
      fetchFestaBySlugExternal("missing-festa"),
    ).resolves.toBeNull();
  });

  it("throws on 5xx", async () => {
    mockFetchWithHmac.mockResolvedValue(response({}, 503));

    await expect(fetchFestaBySlugExternal("x")).rejects.toThrow(
      "fetchFestaBySlugExternal: HTTP 503",
    );
  });

  it("throws on an invalid payload", async () => {
    mockFetchWithHmac.mockResolvedValue(response({ slug: 42 }));

    await expect(fetchFestaBySlugExternal("x")).rejects.toThrow(
      "fetchFestaBySlugExternal: invalid payload",
    );
  });
});

describe("fetchFestivityCollectionExternal", () => {
  it("builds slug + season query", async () => {
    mockFetchWithHmac.mockResolvedValue(
      response({ slug: "nadal", seasonYear: 2026, current: [], previous: [] }),
    );

    await fetchFestivityCollectionExternal("nadal", 2026);

    const [url] = mockFetchWithHmac.mock.calls[0] as unknown as [string];
    expect(url).toBe(
      "http://localhost:8080/api/festivities?slug=nadal&season=2026",
    );
  });

  it("returns an empty collection when the API is not configured", async () => {
    apiConfigured.value = false;

    await expect(
      fetchFestivityCollectionExternal("nadal", 2026),
    ).resolves.toEqual({
      slug: "nadal",
      seasonYear: 2026,
      current: [],
      previous: [],
    });
  });

  it("throws on non-OK responses", async () => {
    mockFetchWithHmac.mockResolvedValue(response({}, 502));

    await expect(
      fetchFestivityCollectionExternal("nadal", 2026),
    ).rejects.toThrow("fetchFestivityCollectionExternal: HTTP 502");
  });
});
