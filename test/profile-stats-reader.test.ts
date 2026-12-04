import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("next/server", () => ({ connection: async () => undefined }));

import {
  fetchProfileStatsEvent,
  fetchProfileStatsOverview,
} from "@lib/api/profile-stats";
import {
  buildEventResponse,
  buildOverviewResponse,
  buildProfileStatsDataset,
} from "@lib/api/profile-stats-fixtures";
import {
  parseProfileStatsEvent,
  parseProfileStatsOverview,
} from "@lib/validation/profile-stats";
import { PROFILE_STATS_PAGE_SIZE } from "@utils/constants";
import { isProfileStatsPreviewEnabled } from "@config/profile-stats";
import { applyPageHeaders } from "@utils/proxy-page-headers";
import type { ProfileStatsView } from "types/profile-stats";

beforeEach(() => {
  vi.stubEnv("NEXT_PUBLIC_PROFILE_STATS_PREVIEW", "");
});

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("profile stats gate", () => {
  it("is closed unless the local preview flag is exactly 1", () => {
    expect(isProfileStatsPreviewEnabled()).toBe(false);
    for (const value of ["", "0", "true"]) {
      vi.stubEnv("NEXT_PUBLIC_PROFILE_STATS_PREVIEW", value);
      expect(isProfileStatsPreviewEnabled()).toBe(false);
    }
    vi.stubEnv("NEXT_PUBLIC_PROFILE_STATS_PREVIEW", "1");
    expect(isProfileStatsPreviewEnabled()).toBe(true);
  });

  it("refuses to read without the flag", async () => {
    await expect(fetchProfileStatsOverview(view(), "default")).rejects.toThrow(
      "not connected",
    );
    await expect(
      fetchProfileStatsEvent("any", "7d", "default"),
    ).rejects.toThrow("not connected");
  });

  it("serves fixtures with the flag, and fails the error scenario", async () => {
    vi.stubEnv("NEXT_PUBLIC_PROFILE_STATS_PREVIEW", "1");
    const overview = await fetchProfileStatsOverview(view(), "default");
    expect(overview.events.content.length).toBeGreaterThan(0);
    await expect(fetchProfileStatsOverview(view(), "error")).rejects.toThrow();
    await expect(
      fetchProfileStatsEvent("any", "7d", "error"),
    ).rejects.toThrow();
  });

  it("answers an unknown event with null, the contract's 404", async () => {
    vi.stubEnv("NEXT_PUBLIC_PROFILE_STATS_PREVIEW", "1");
    expect(await fetchProfileStatsEvent("nope", "7d", "default")).toBeNull();
    const [first] = (await fetchProfileStatsOverview(view(), "default")).events
      .content;
    const found = await fetchProfileStatsEvent(first.id, "7d", "default");
    expect(found?.event.id).toBe(first.id);
  });
});

const view = (over: Partial<ProfileStatsView> = {}): ProfileStatsView => ({
  period: "7d",
  filter: "all",
  page: 1,
  ...over,
});

describe("profile stats fixtures", () => {
  const today = "2026-12-03";

  it("cover the window, every metric state and a later coverage start", () => {
    const dataset = buildProfileStatsDataset(today);
    expect(dataset.window).toEqual({ from: "2026-11-23", to: "2026-11-29" });
    const statuses = new Set(
      dataset.events.flatMap((e) => [e.views.status, e.websiteClicks.status]),
    );
    expect(statuses).toEqual(
      new Set(["complete", "partial", "pending", "unavailable"]),
    );
    expect(
      dataset.events.some(
        (e) => e.websiteClicks.status === "complete" && e.websiteClicks.count === 0,
      ),
    ).toBe(true);
    expect(dataset.events.some((e) => e.coverageStart)).toBe(true);
  });

  it("has no events in the empty scenario", () => {
    expect(buildProfileStatsDataset(today, "empty").events).toEqual([]);
  });

  it("has more than one page of events in the many scenario", () => {
    expect(buildProfileStatsDataset(today, "many").events.length).toBeGreaterThan(
      PROFILE_STATS_PAGE_SIZE,
    );
  });

  it("lists upcoming by date then ID, past from the most recent, upcoming first", () => {
    const dataset = buildProfileStatsDataset(today, "many");
    const ids = buildOverviewResponse(dataset, { filter: "all", page: 0, size: 100 })
      .events.content;
    const phases = ids.map((e) => e.phase);
    expect(phases).toEqual([...phases].sort().reverse());
    const upcoming = ids.filter((e) => e.phase === "upcoming");
    const past = ids.filter((e) => e.phase === "past");
    const ties = (list: typeof ids) =>
      list.filter((e, i) => i > 0 && e.startDate === list[i - 1].startDate);
    expect(ties(upcoming).length).toBeGreaterThan(0);
    for (const [list, direction] of [[upcoming, 1], [past, -1]] as const) {
      list.forEach((event, i) => {
        if (i === 0) return;
        const before = list[i - 1];
        const order =
          direction * before.startDate.localeCompare(event.startDate) ||
          before.id.localeCompare(event.id);
        expect(order).toBeLessThan(0);
      });
    }
  });

  it("pages without repeats or gaps, and counts cover the whole account", () => {
    const dataset = buildProfileStatsDataset(today, "many");
    const size = PROFILE_STATS_PAGE_SIZE;
    const first = buildOverviewResponse(dataset, { filter: "all", page: 0, size });
    expect(first.counts.all).toBe(dataset.events.length);
    expect(first.counts.upcoming + first.counts.past).toBe(first.counts.all);
    expect(first.events.totalElements).toBe(first.counts.all);
    const seen = new Set<string>();
    for (let page = 0; page < first.events.totalPages; page++) {
      const { events } = buildOverviewResponse(dataset, { filter: "all", page, size });
      expect(events.last).toBe(page === first.events.totalPages - 1);
      for (const { id } of events.content) {
        expect(seen.has(id)).toBe(false);
        seen.add(id);
      }
    }
    expect(seen.size).toBe(dataset.events.length);
  });

  it("keeps a pending total, with the earliest expected day, when no event has counts yet", () => {
    const base = buildProfileStatsDataset(today);
    const pendingOnly = {
      ...base,
      events: base.events.slice(0, 2).map((event, i) => ({
        ...event,
        views: { status: "pending" as const, expectedOn: i ? "2026-12-05" : "2026-12-04" },
        websiteClicks: { status: "pending" as const },
      })),
    };
    const { totals } = buildOverviewResponse(pendingOnly, { filter: "all", page: 0, size: 20 });
    expect(totals.views).toEqual({ status: "pending", expectedOn: "2026-12-04" });
    expect(totals.websiteClicks.status).toBe("pending");
  });

  it("keeps a partial total without a coverage claim for a single event", () => {
    const dataset = buildProfileStatsDataset(today);
    const partial = { ...dataset, events: [dataset.events[3]] };
    const { totals } = buildOverviewResponse(partial, { filter: "all", page: 0, size: 20 });
    expect(totals.views).toEqual({ status: "partial", count: 21 });
  });

  it("filters the list but not the totals or counts", () => {
    const dataset = buildProfileStatsDataset(today, "many");
    const all = buildOverviewResponse(dataset, { filter: "all", page: 0, size: 20 });
    const past = buildOverviewResponse(dataset, { filter: "past", page: 0, size: 20 });
    expect(past.events.content.every((e) => e.phase === "past")).toBe(true);
    expect(past.events.totalElements).toBe(all.counts.past);
    expect(past.counts).toEqual(all.counts);
    expect(past.totals).toEqual(all.totals);
  });

  it("answers a page past the last with an empty page, not an error", () => {
    const dataset = buildProfileStatsDataset(today, "many");
    const { events } = buildOverviewResponse(dataset, { filter: "all", page: 99, size: 20 });
    expect(events.content).toEqual([]);
    expect(events.last).toBe(true);
  });

  it("builds one event, or null for an unknown ID", () => {
    const dataset = buildProfileStatsDataset(today);
    expect(buildEventResponse(dataset, dataset.events[0].id)?.event).toBe(
      dataset.events[0],
    );
    expect(buildEventResponse(dataset, "missing")).toBeNull();
  });

  it.each(["default", "empty", "many"] as const)(
    "pass the Zod contract in the %s scenario",
    (scenario) => {
      const dataset = buildProfileStatsDataset(today, scenario);
      const overview = buildOverviewResponse(dataset, { filter: "all", page: 0, size: 20 });
      expect(() => parseProfileStatsOverview(overview)).not.toThrow();
      for (const { id } of overview.events.content) {
        expect(() => parseProfileStatsEvent(buildEventResponse(dataset, id))).not.toThrow();
      }
    },
  );
});

describe("profile stats validation", () => {
  const valid = () =>
    buildOverviewResponse(buildProfileStatsDataset("2026-12-03"), {
      filter: "all",
      page: 0,
      size: 20,
    });

  it("rejects what the screens cannot render", () => {
    const withoutWindow: Record<string, unknown> = { ...valid() };
    delete withoutWindow.window;
    expect(() => parseProfileStatsOverview(withoutWindow)).toThrow();

    const unknownStatus = valid();
    (unknownStatus.events.content[0] as { views: unknown }).views = { status: "estimated", count: 3 };
    expect(() => parseProfileStatsOverview(unknownStatus)).toThrow();

    const badDay = valid();
    badDay.events.content[0].startDate = "2026-02-31";
    expect(() => parseProfileStatsOverview(badDay)).toThrow();

    const negative = valid();
    negative.events.content[0].favorites = -1;
    expect(() => parseProfileStatsOverview(negative)).toThrow();

    const wrongPhase = valid();
    (wrongPhase.events.content[0] as { phase: unknown }).phase = "canceled";
    expect(() => parseProfileStatsOverview(wrongPhase)).toThrow();
  });

  it("rejects a refresh time that is not a full instant, and inverted ranges", () => {
    const dateOnly = valid();
    dateOnly.lastRefreshedAt = "2026-12-03";
    expect(() => parseProfileStatsOverview(dateOnly)).toThrow();

    const inverted = valid();
    inverted.window = { from: "2026-11-30", to: "2026-11-24" };
    expect(() => parseProfileStatsOverview(inverted)).toThrow();

    const partial = valid();
    partial.events.content[0].views = {
      status: "partial",
      count: 1,
      coverage: { from: "2026-11-30", to: "2026-11-24" },
    };
    expect(() => parseProfileStatsOverview(partial)).toThrow();
  });

  it("rejects partial coverage that reaches outside the window", () => {
    const overview = valid();
    overview.events.content[0].views = {
      status: "partial",
      count: 1,
      coverage: { from: "2026-11-20", to: overview.window.to },
    };
    expect(() => parseProfileStatsOverview(overview)).toThrow(/outside the window/);

    const dataset = buildProfileStatsDataset("2026-12-03");
    const detail = buildEventResponse(dataset, dataset.events[0].id);
    detail!.event.websiteClicks = {
      status: "partial",
      count: 1,
      coverage: { from: detail!.window.from, to: "2026-12-03" },
    };
    expect(() => parseProfileStatsEvent(detail)).toThrow(/outside the window/);
  });

  it("drops a coverage range sent on a total, which never claims one", () => {
    const overview = valid();
    Object.assign(overview.totals, {
      views: {
        status: "partial",
        count: 3,
        coverage: { from: overview.window.from, to: overview.window.to },
      },
    });
    expect(parseProfileStatsOverview(overview).totals.views).toEqual({
      status: "partial",
      count: 3,
    });
  });

  it("accepts an instant with an offset", () => {
    const response = valid();
    response.lastRefreshedAt = "2026-12-03T06:00:00+01:00";
    expect(() => parseProfileStatsOverview(response)).not.toThrow();
  });

  it("ignores extra fields and accepts null slug, image and city", () => {
    const response = valid();
    Object.assign(response, { futureField: 1 });
    Object.assign(response.events.content[0], { slug: null, imageUrl: null, city: null });
    expect(() => parseProfileStatsOverview(response)).not.toThrow();
  });
});

describe("private report headers", () => {
  const privateHeaders = (path: string) => {
    const response = { headers: new Headers() };
    applyPageHeaders(
      {
        headers: new Headers({ host: "www.esdeveniments.cat" }),
        nextUrl: new URL(`https://www.esdeveniments.cat${path}`),
      } as never,
      response as never,
      path,
      "ca",
    );
    return response.headers;
  };

  it.each(["/perfil/me/estadistiques", "/perfil/me/estadistiques/abc"])(
    "keeps %s out of every cache",
    (path) => {
      const headers = privateHeaders(path);
      expect(headers.get("Cache-Control")).toBe("private, no-store");
      expect(headers.get("Cache-Tag")).toBeNull();
    },
  );

  it("still caches a public profile", () => {
    expect(privateHeaders("/perfil/sala-apolo").get("Cache-Control")).toContain(
      "s-maxage",
    );
  });
});
