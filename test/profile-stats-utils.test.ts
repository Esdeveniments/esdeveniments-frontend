import { describe, it, expect } from "vitest";
import {
  buildStatsEventHref,
  buildStatsOverviewHref,
  countStatsEvents,
  filterStatsEvents,
  parseStatsView,
} from "@utils/profile-stats";
import {
  formatStatsDay,
  formatStatsEventDates,
  formatStatsRange,
} from "@utils/profile-stats-dates";
import type { ProfileStatsEvent } from "types/api/profile-stats";

const event = (
  id: string,
  startDate: string,
  phase: ProfileStatsEvent["phase"],
): ProfileStatsEvent => ({
  id,
  title: id,
  startDate,
  endDate: null,
  city: null,
  phase,
  views: { status: "complete", count: 0 },
  websiteClicks: { status: "complete", count: 0 },
  favorites: 0,
});

describe("parseStatsView", () => {
  it("falls back to the defaults for missing or unknown values", () => {
    const expected = { period: "7d", filter: "all" };
    expect(parseStatsView(new URLSearchParams())).toEqual(expected);
    expect(
      parseStatsView(new URLSearchParams("filtre=xyz&periode=90d")),
    ).toEqual(expected);
  });

  it("reads the list filter", () => {
    expect(parseStatsView(new URLSearchParams("filtre=passats")).filter).toBe(
      "past",
    );
  });
});

describe("stats URLs", () => {
  it("omits defaults and keeps the filter for the overview and the detail", () => {
    const upcoming = { period: "7d", filter: "upcoming" } as const;
    expect(buildStatsOverviewHref({ period: "7d", filter: "all" })).toBe(
      "/perfil/me/estadistiques",
    );
    expect(buildStatsOverviewHref(upcoming)).toBe(
      "/perfil/me/estadistiques?filtre=propers",
    );
    expect(buildStatsEventHref("abc", upcoming)).toBe(
      "/perfil/me/estadistiques/abc?filtre=propers",
    );
  });
});

describe("filterStatsEvents", () => {
  const events = [
    event("b", "2026-12-10", "upcoming"),
    event("a", "2026-12-10", "upcoming"),
    event("c", "2026-12-05", "upcoming"),
    event("old", "2026-10-01", "past"),
    event("recent", "2026-11-20", "past"),
  ];

  it("sorts upcoming by date with the ID as tie-breaker, past from the most recent", () => {
    expect(filterStatsEvents(events, "all").map((e) => e.id)).toEqual([
      "c",
      "a",
      "b",
      "recent",
      "old",
    ]);
  });

  it("filters by phase without changing the counts of the whole list", () => {
    expect(filterStatsEvents(events, "past").map((e) => e.id)).toEqual([
      "recent",
      "old",
    ]);
    expect(countStatsEvents(events)).toEqual({ all: 5, upcoming: 3, past: 2 });
  });
});

describe("Catalan dates", () => {
  it("uses l’ before 1 and 11 and the plain article elsewhere", () => {
    expect(formatStatsDay("2026-12-01", "ca")).toBe("l’1 de desembre");
    expect(formatStatsDay("2026-11-11", "ca")).toBe("l’11 de novembre");
    expect(formatStatsDay("2026-11-18", "ca")).toBe("el 18 de novembre");
    expect(formatStatsDay("2026-11-18", "ca", "of")).toBe("del 18 de novembre");
    expect(formatStatsDay("2026-12-01", "ca", "of")).toBe("de l’1 de desembre");
  });

  it("elides de before vowel months", () => {
    expect(formatStatsDay("2026-04-03", "ca")).toBe("el 3 d’abril");
    expect(formatStatsDay("2026-08-21", "ca")).toBe("el 21 d’agost");
    expect(formatStatsDay("2026-10-05", "ca")).toBe("el 5 d’octubre");
  });

  it("writes ranges inside one month and across months", () => {
    expect(formatStatsRange("2026-11-22", "2026-11-28", "ca")).toBe(
      "del 22 al 28 de novembre",
    );
    expect(formatStatsRange("2026-12-01", "2026-12-07", "ca")).toBe(
      "de l’1 al 7 de desembre",
    );
    expect(formatStatsRange("2026-11-05", "2026-11-11", "ca")).toBe(
      "del 5 a l’11 de novembre",
    );
    expect(formatStatsRange("2026-11-28", "2026-12-04", "ca")).toBe(
      "del 28 de novembre al 4 de desembre",
    );
    expect(formatStatsRange("2026-09-27", "2026-10-03", "ca")).toBe(
      "del 27 de setembre al 3 d’octubre",
    );
  });
});

describe("one-day ranges", () => {
  it("keep the preposition the copy expects before the date", () => {
    expect(formatStatsRange("2026-12-01", "2026-12-01", "ca")).toBe("de l’1 de desembre");
    expect(formatStatsRange("2026-11-18", "2026-11-18", "ca")).toBe("del 18 de novembre");
    expect(formatStatsRange("2026-12-01", "2026-12-01", "es")).toBe("del 1 de diciembre");
    expect(formatStatsRange("2026-12-01", "2026-12-01", "en")).toBe("on 1 December");
  });
});

describe("Spanish and English dates", () => {
  it("formats days and ranges", () => {
    expect(formatStatsDay("2026-12-01", "es")).toBe("el 1 de diciembre");
    expect(formatStatsRange("2026-11-22", "2026-11-28", "es")).toBe(
      "del 22 al 28 de noviembre",
    );
    expect(formatStatsDay("2026-12-01", "en")).toBe("1 December");
    expect(formatStatsRange("2026-11-28", "2026-12-04", "en")).toBe(
      "from 28 November to 4 December",
    );
  });
});

describe("event dates", () => {
  it("writes a day, a range in one month and a range across months", () => {
    expect(formatStatsEventDates("2026-12-12", null, "ca")).toBe("12 de desembre");
    expect(formatStatsEventDates("2026-11-21", "2026-11-22", "ca")).toBe("21–22 de novembre");
    expect(formatStatsEventDates("2026-10-24", "2026-10-31", "ca")).toBe("24–31 d’octubre");
    expect(formatStatsEventDates("2026-11-28", "2026-12-02", "es")).toBe(
      "28 de noviembre – 2 de diciembre",
    );
    expect(formatStatsEventDates("2026-11-21", "2026-11-22", "en")).toBe("21–22 November");
    expect(formatStatsEventDates("2026-11-21", "2026-11-21", "en")).toBe("21 November");
  });

  it.each(["ca", "es", "en"] as const)(
    "uses no ICU-dependent space characters in %s, so the server and browser agree",
    (locale) => {
      const text = [
        formatStatsEventDates("2026-11-21", "2026-11-22", locale),
        formatStatsEventDates("2026-11-28", "2026-12-02", locale),
        formatStatsRange("2026-11-22", "2026-11-28", locale),
        formatStatsDay("2026-12-01", locale),
      ].join(" ");
      expect(text).not.toMatch(/[\u2009\u202f\u00a0]/);
    },
  );
});
