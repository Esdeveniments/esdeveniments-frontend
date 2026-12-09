import { describe, it, expect, vi, beforeEach } from "vitest";

const {
  captureException,
  captureMessage,
  cacheLife,
  fetchAllEventPagesExternal,
  madridTodayYmd,
  summarizeTowns,
} = vi.hoisted(() => ({
  captureException: vi.fn(),
  captureMessage: vi.fn(),
  cacheLife: vi.fn(),
  fetchAllEventPagesExternal: vi.fn(),
  madridTodayYmd: vi.fn(),
  summarizeTowns: vi.fn(),
}));
vi.mock("@sentry/nextjs", () => ({ captureException, captureMessage }));
vi.mock("next/cache", () => ({ cacheLife, cacheTag: vi.fn() }));
vi.mock("@lib/api/events-external", () => ({ fetchAllEventPagesExternal }));
vi.mock("@lib/dates", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@lib/dates")>();
  madridTodayYmd.mockImplementation(actual.madridTodayYmd);
  return { ...actual, madridTodayYmd };
});
vi.mock("@utils/festa-major-calendar", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@utils/festa-major-calendar")>();
  summarizeTowns.mockImplementation(actual.summarizeTowns);
  return { ...actual, summarizeTowns };
});

import { reportCachedReadFailure } from "@lib/api/report-cached-read";
import { fetchFestaMajorCalendar, fetchFestaMajorPlace, getFestaDayActs } from "@lib/api/festes-majors";
import { fetchFestivityPage } from "@lib/api/festivities";

const backendFailure = new Error("fetchAllEventPagesExternal: HTTP 503");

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
    fetchAllEventPagesExternal.mockReset();
    fetchAllEventPagesExternal.mockRejectedValue(backendFailure);
  });

  it("festa major place: this year and last year each report", async () => {
    await expect(fetchFestaMajorPlace("cardedeu")).resolves.toBeNull();

    expect(captureException).toHaveBeenCalledTimes(2);
    expect(captureException).toHaveBeenCalledWith(backendFailure, {
      tags: { section: "festes-majors" },
      extra: { place: "cardedeu", year: expect.any(Number) },
    });
  });

  it("festa major calendar: both years are one read, so one report", async () => {
    await expect(fetchFestaMajorCalendar()).resolves.toBeNull();

    expect(captureException).toHaveBeenCalledTimes(1);
    expect(captureException).toHaveBeenCalledWith(backendFailure, {
      tags: { section: "festes-majors" },
      extra: { place: "catalunya", year: expect.any(Number) },
    });
  });

  it("festa major calendar: an error after the reads is reported too", async () => {
    const bug = new TypeError("summarizeTowns bug");
    fetchAllEventPagesExternal.mockResolvedValue({ events: [], complete: true });
    summarizeTowns.mockImplementationOnce(() => {
      throw bug;
    });

    await expect(fetchFestaMajorCalendar()).resolves.toBeNull();

    expect(captureException).toHaveBeenCalledOnce();
    expect(captureException).toHaveBeenCalledWith(bug, expect.anything());
  });

  it.each([
    [true, { stale: 3600, revalidate: 21600, expire: 172800 }],
    [false, { stale: 300, revalidate: 3600, expire: 86400 }],
  ])("festa major calendar: a read that is complete=%s is stored accordingly", async (complete, life) => {
    fetchAllEventPagesExternal.mockResolvedValue({ events: [], complete });

    await expect(fetchFestaMajorCalendar()).resolves.toMatchObject({ complete });

    expect(cacheLife).toHaveBeenCalledWith(life);
    expect(captureException).not.toHaveBeenCalled();
  });

  it("festa major day acts: reports the failed read and rethrows", async () => {
    await expect(getFestaDayActs("cardedeu", "2026-08-15")).rejects.toBe(
      backendFailure,
    );

    expect(captureException).toHaveBeenCalledOnce();
    expect(captureException).toHaveBeenCalledWith(backendFailure, {
      tags: { section: "festes-majors" },
      extra: { place: "cardedeu", festaDay: "2026-08-15" },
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

describe("festa major calendar: January lookahead", () => {
  beforeEach(() => {
    captureException.mockReset();
    fetchAllEventPagesExternal.mockReset();
    fetchAllEventPagesExternal.mockResolvedValue({ events: [], complete: true });
    summarizeTowns.mockClear();
  });

  it("fetches next January too in December", async () => {
    madridTodayYmd.mockReturnValue("2026-12-08");

    await expect(fetchFestaMajorCalendar()).resolves.toMatchObject({
      complete: true,
    });

    expect(fetchAllEventPagesExternal).toHaveBeenCalledTimes(3);
    expect(fetchAllEventPagesExternal).toHaveBeenLastCalledWith(
      expect.objectContaining({ from: "2027-01-01", to: "2027-01-31" }),
      expect.anything(),
    );
    expect(summarizeTowns).toHaveBeenLastCalledWith(
      [],
      [],
      2026,
      true,
      [],
    );
  });

  it("still resolves when only the January lookahead fails", async () => {
    madridTodayYmd.mockReturnValue("2026-12-08");
    fetchAllEventPagesExternal
      .mockResolvedValueOnce({ events: [], complete: true })
      .mockResolvedValueOnce({ events: [], complete: true })
      .mockRejectedValueOnce(backendFailure);

    await expect(fetchFestaMajorCalendar()).resolves.toMatchObject({
      complete: true,
    });

    expect(fetchAllEventPagesExternal).toHaveBeenCalledTimes(3);
    // The optional lookahead's failure is swallowed by design, not reported.
    expect(captureException).not.toHaveBeenCalled();
  });

  it("skips the January fetch the rest of the year", async () => {
    madridTodayYmd.mockReturnValue("2026-06-15");

    await expect(fetchFestaMajorCalendar()).resolves.toMatchObject({
      complete: true,
    });

    expect(fetchAllEventPagesExternal).toHaveBeenCalledTimes(2);
    expect(summarizeTowns).toHaveBeenLastCalledWith(
      [],
      [],
      2026,
      true,
      [],
    );
  });
});
