import { describe, it, expect, vi, beforeEach } from "vitest";

const {
  captureException,
  captureMessage,
  cacheLife,
  fetchFestesExternal,
  fetchFestaBySlugExternal,
  fetchFestivityCollectionExternal,
  madridTodayYmd,
  getPlaceTypeAndLabelCached,
} = vi.hoisted(() => ({
  captureException: vi.fn(),
  captureMessage: vi.fn(),
  cacheLife: vi.fn(),
  fetchFestesExternal: vi.fn(),
  fetchFestaBySlugExternal: vi.fn(),
  fetchFestivityCollectionExternal: vi.fn(),
  madridTodayYmd: vi.fn(),
  getPlaceTypeAndLabelCached: vi.fn(),
}));
vi.mock("@sentry/nextjs", () => ({ captureException, captureMessage }));
vi.mock("next/cache", () => ({ cacheLife, cacheTag: vi.fn() }));
vi.mock("next/server", async (importOriginal) => ({
  ...(await importOriginal<typeof import("next/server")>()),
  connection: vi.fn().mockResolvedValue(undefined),
}));
vi.mock("@lib/api/festes-external", () => ({
  fetchFestesExternal,
  fetchFestaBySlugExternal,
  fetchFestivityCollectionExternal,
}));
vi.mock("@lib/dates", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@lib/dates")>();
  madridTodayYmd.mockImplementation(actual.madridTodayYmd);
  return { ...actual, madridTodayYmd };
});
vi.mock("@utils/location-helpers", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@utils/location-helpers")>()),
  getPlaceTypeAndLabelCached,
}));

import { reportCachedReadFailure } from "@lib/api/report-cached-read";
import {
  fetchFestaMajorCalendar,
  fetchFestaMajorPage,
  getFestaEditionForEvent,
} from "@lib/api/festes-majors";
import { fetchFestivityPage } from "@lib/api/festivities";

const backendFailure = new Error("fetchFestesExternal: HTTP 503");

describe("reportCachedReadFailure", () => {
  beforeEach(() => captureException.mockReset());

  it("returns the value and reports nothing", async () => {
    await expect(reportCachedReadFailure(async () => 42, {})).resolves.toBe(42);

    expect(captureException).not.toHaveBeenCalled();
  });

  it("reports the original error with its context and rethrows that same error", async () => {
    const context = { tags: { section: "test" } };

    await expect(
      reportCachedReadFailure(async () => {
        throw backendFailure;
      }, context),
    ).rejects.toBe(backendFailure);

    expect(captureException).toHaveBeenCalledOnce();
    expect(captureException).toHaveBeenCalledWith(backendFailure, context);
  });
});

// "use cache" functions hand their callers an error without its message, so
// the read reports it itself, once per failed read, and the caller only falls
// back.
describe("reads inside use cache report their own failure", () => {
  beforeEach(() => {
    captureException.mockReset();
    cacheLife.mockReset();
    fetchFestesExternal.mockReset();
    fetchFestaBySlugExternal.mockReset();
    fetchFestivityCollectionExternal.mockReset();
    getPlaceTypeAndLabelCached.mockReset();
    fetchFestesExternal.mockRejectedValue(backendFailure);
    fetchFestaBySlugExternal.mockRejectedValue(backendFailure);
    fetchFestivityCollectionExternal.mockRejectedValue(backendFailure);
    getPlaceTypeAndLabelCached.mockResolvedValue({
      type: "town",
      label: "Cardedeu",
      regionSlug: "valles-oriental",
      regionLabel: "Vallès Oriental",
    });
  });

  it("festa major calendar: one editions read, so one report", async () => {
    madridTodayYmd.mockReturnValue("2026-12-08");

    await expect(fetchFestaMajorCalendar()).resolves.toBeNull();

    expect(captureException).toHaveBeenCalledTimes(1);
    expect(captureException).toHaveBeenCalledWith(backendFailure, {
      tags: { section: "festes" },
      extra: { from: "2024-01-01", to: "2027-12-31", kind: "FESTA_MAJOR" },
    });
  });

  it("festa major calendar: a stored read uses the Catalonia-wide life", async () => {
    madridTodayYmd.mockReturnValue("2026-06-15");
    fetchFestesExternal.mockResolvedValue([]);

    await expect(fetchFestaMajorCalendar()).resolves.toMatchObject({
      complete: true,
      towns: [],
    });

    expect(fetchFestesExternal).toHaveBeenCalledTimes(1);
    expect(cacheLife).toHaveBeenCalledWith({
      stale: 3600,
      revalidate: 21600,
      expire: 172800,
    });
    expect(captureException).not.toHaveBeenCalled();
  });

  it("festa major town page: a failed read renders the page unavailable", async () => {
    madridTodayYmd.mockReturnValue("2026-06-15");

    const data = await fetchFestaMajorPage("cardedeu");

    expect(data.available).toBe(false);
    expect(data.indexable).toBe(false);
    expect(captureException).toHaveBeenCalledTimes(1);
    expect(captureException).toHaveBeenCalledWith(backendFailure, {
      tags: { section: "festes" },
      extra: expect.objectContaining({ place: "cardedeu" }),
    });
  });

  it("festa edition read for an act page: reports slug and edition", async () => {
    await expect(
      getFestaEditionForEvent("festa-major-de-cardedeu", 21, "cardedeu"),
    ).rejects.toBe(backendFailure);

    expect(captureException).toHaveBeenCalledTimes(1);
    expect(captureException).toHaveBeenCalledWith(backendFailure, {
      tags: { section: "festes" },
      extra: { slug: "festa-major-de-cardedeu", editionId: 21 },
    });
  });

  it("festivity page: reports once and renders as unavailable", async () => {
    const data = await fetchFestivityPage("fires-de-nadal");

    expect(data.available).toBe(false);
    expect(captureException).toHaveBeenCalledTimes(1);
    expect(captureException).toHaveBeenCalledWith(backendFailure, {
      tags: { section: "festivities" },
      extra: { slug: "fires-de-nadal", seasonYear: expect.any(Number) },
    });
  });
});
