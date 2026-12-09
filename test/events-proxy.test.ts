import { describe, it, expect, vi } from "vitest";
import { getExpiredFestaActTown } from "@lib/api/events-proxy";

const { fetchEventBySlug, fetchFestesExternal } = vi.hoisted(() => ({
  fetchEventBySlug: vi.fn(),
  fetchFestesExternal: vi.fn(),
}));
vi.mock("@lib/api/events-external", () => ({ fetchEventBySlug }));
// Default: the hub lookup fails, so indexability fails open (redirect as before).
vi.mock("@lib/api/festes-external", () => ({ fetchFestesExternal }));
fetchFestesExternal.mockRejectedValue(new Error("down"));
vi.mock("@utils/api-helpers", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@utils/api-helpers")>()),
  isApiUrlConfigured: () => true,
}));

const lastWeek = new Date(Date.now() - 7 * 86_400_000)
  .toISOString()
  .slice(0, 10);

describe("getExpiredFestaActTown", () => {
  it.each([
    [
      "an old act with no end date",
      {
        title: "Correfoc",
        startDate: "2025-08-13",
        festaSlug: "festa-major-de-cardedeu",
        festaEditionId: 4,
      },
      "cardedeu",
    ],
    [
      "an act that ended last week",
      {
        title: "Correfoc",
        startDate: "2025-08-13",
        endDate: lastWeek,
        festaSlug: "festa-major-de-cardedeu",
        festaEditionId: 4,
      },
      null,
    ],
    ["an old event that isn't a festa act", { title: "Concert", startDate: "2025-08-13" }, null],
    ["a deleted event", null, null],
  ])("%s", async (name, event, town) => {
    fetchEventBySlug.mockResolvedValue(
      event && { ...event, city: { slug: "cardedeu" } },
    );
    // One slug per case: results are cached by slug.
    expect(await getExpiredFestaActTown(name)).toBe(town);
  });

  it("does not redirect the generic 1-act page when the hub has < 5 acts", async () => {
    fetchEventBySlug.mockResolvedValue({
      title: "Cagar el tió",
      startDate: "2025-12-25",
      endDate: "2025-12-25",
      festaSlug: "festa-de-llinars-del-valles",
      festaEditionId: 5,
      city: { slug: "llinars-del-valles" },
    });
    fetchFestesExternal.mockResolvedValueOnce([
      { season: 2025, actCount: 1 },
    ]);

    expect(await getExpiredFestaActTown("tio-single")).toBeNull();
  });

  it("redirects an expired festa act when the hub is indexable", async () => {
    fetchEventBySlug.mockResolvedValue({
      title: "Correfoc",
      startDate: "2025-08-10",
      endDate: "2025-08-10",
      festaSlug: "festa-major-de-granollers",
      festaEditionId: 7,
      city: { slug: "granollers" },
    });
    fetchFestesExternal.mockResolvedValueOnce([
      { season: 2025, actCount: 6 },
    ]);

    expect(await getExpiredFestaActTown("granollers-correfoc")).toBe(
      "granollers",
    );
  });

  it("does not redirect a cancelled festa act", async () => {
    fetchEventBySlug.mockResolvedValue({
      title: "Concert",
      startDate: "2025-08-10",
      endDate: "2025-08-10",
      festaSlug: "festa-major-de-vic",
      festaEditionId: 9,
      cancelled: true,
      city: { slug: "vic" },
    });

    const hubLookups = fetchFestesExternal.mock.calls.length;
    expect(await getExpiredFestaActTown("vic-cancelled")).toBeNull();
    expect(fetchFestesExternal.mock.calls.length).toBe(hubLookups);
  });

  it("serves the event page as before when the backend fails", async () => {
    fetchEventBySlug.mockRejectedValue(
      Object.assign(new Error("timed out"), { status: 504 }),
    );
    expect(await getExpiredFestaActTown("backend-down")).toBeNull();
  });
});
