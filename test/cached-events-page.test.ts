import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

const { cacheLife, cacheTag, connection, captureException } = vi.hoisted(() => ({
  cacheLife: vi.fn(),
  cacheTag: vi.fn(),
  connection: vi.fn(async () => {}),
  captureException: vi.fn(),
}));
vi.mock("next/cache", () => ({ cacheLife, cacheTag }));
vi.mock("@sentry/nextjs", () => ({ captureException }));
vi.mock("next/server", async (importOriginal) => ({
  ...(await importOriginal<typeof import("next/server")>()),
  connection,
}));

vi.mock("@lib/validation/event", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@lib/validation/event")>()),
  parseCategorizedEvents: vi.fn((raw: unknown) => raw),
  parsePagedEvents: vi.fn((raw: unknown) => raw),
}));

import {
  fetchCategorizedEventsCached,
  fetchEventsCached,
} from "@lib/api/events";

const page = (title: string) => ({
  content: [{ id: "1", title }],
  currentPage: 0,
  pageSize: 10,
  totalElements: 1,
  totalPages: 1,
  last: true,
});
const fetchMock = vi.fn();

beforeEach(() => {
  vi.stubGlobal("fetch", fetchMock);
  vi.spyOn(console, "error").mockImplementation(() => {});
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  fetchMock.mockReset();
  cacheLife.mockReset();
  cacheTag.mockReset();
  connection.mockClear();
  captureException.mockReset();
});

describe("fetchEventsCached", () => {
  it("reads the events page inside the cache without connection()", async () => {
    fetchMock.mockResolvedValue(new Response(JSON.stringify(page("Cached")), { status: 200 }));

    const result = await fetchEventsCached({ page: 0, size: 10, place: "cardedeu" });

    expect(result.content[0]).toMatchObject({ title: "Cached" });
    expect(cacheTag).toHaveBeenCalledWith("events");
    expect(cacheLife).toHaveBeenCalledWith({ stale: 300, revalidate: 600, expire: 3600 });
    expect(connection).not.toHaveBeenCalled();
    expect(captureException).not.toHaveBeenCalled();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(String(fetchMock.mock.calls[0][0])).toMatch(/\/events\?page=0&size=10&place=cardedeu$/);
  });

  it("falls back to fetchEvents when the cached read fails, so the error is not cached", async () => {
    fetchMock
      .mockResolvedValueOnce(new Response("boom", { status: 503 }))
      .mockResolvedValue(new Response(JSON.stringify(page("Fresh")), { status: 200 }));

    const result = await fetchEventsCached({ page: 0, size: 10, place: "cardedeu" });

    expect(result.content[0]).toMatchObject({ title: "Fresh" });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("reports a failed cached read once, inside the cache, with its own message", async () => {
    fetchMock
      .mockResolvedValueOnce(new Response("boom", { status: 503 }))
      .mockResolvedValue(new Response(JSON.stringify(page("Fresh")), { status: 200 }));

    await fetchEventsCached({ page: 0, size: 10, place: "cardedeu" });

    expect(captureException).toHaveBeenCalledTimes(1);
    expect(captureException).toHaveBeenCalledWith(
      expect.objectContaining({ message: "getCachedEventsPage: HTTP 503" }),
      {
        tags: { section: "events-fetch", fallback: "cached-read-failed" },
        extra: { query: "page=0&size=10&place=cardedeu" },
      },
    );
  });

  it("returns an empty page after a timeout instead of waiting for a second one", async () => {
    const now = vi.spyOn(performance, "now");
    now.mockReturnValueOnce(0);
    now.mockReturnValue(8000);
    fetchMock.mockRejectedValue(new Error("generic error, as after use cache"));

    const result = await fetchEventsCached({ page: 0, size: 10, place: "cardedeu" });

    expect(result.content).toEqual([]);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});

describe("fetchCategorizedEventsCached", () => {
  it("reads categorized events inside the cache with events and events:categorized tags without connection()", async () => {
    const payload = { concerts: [{ id: "1", title: "Concert" }] };
    fetchMock.mockResolvedValue(
      new Response(JSON.stringify(payload), { status: 200 }),
    );

    const result = await fetchCategorizedEventsCached(8);

    expect(result).toEqual(payload);
    expect(cacheTag).toHaveBeenCalledWith("events", "events:categorized");
    expect(cacheLife).toHaveBeenCalledWith({
      stale: 300,
      revalidate: 600,
      expire: 3600,
    });
    expect(connection).not.toHaveBeenCalled();
    expect(captureException).not.toHaveBeenCalled();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(String(fetchMock.mock.calls[0][0])).toMatch(
      /\/events\/categorized\?maxEventsPerCategory=8$/,
    );
  });

  it("falls back without caching when the cached read fails or returns an empty object", async () => {
    const fresh = { teatre: [{ id: "2", title: "Obra" }] };
    fetchMock
      .mockResolvedValueOnce(new Response(JSON.stringify({}), { status: 200 }))
      .mockResolvedValueOnce(
        new Response(JSON.stringify(fresh), { status: 200 }),
      );

    const result = await fetchCategorizedEventsCached(8);

    expect(result).toEqual(fresh);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(captureException).toHaveBeenCalledTimes(1);
  });

  it("returns an empty object after a timeout instead of retrying", async () => {
    const now = vi.spyOn(performance, "now");
    now.mockReturnValueOnce(0);
    now.mockReturnValue(8000);
    fetchMock.mockRejectedValue(new Error("timeout"));

    const result = await fetchCategorizedEventsCached(8);

    expect(result).toEqual({});
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});
