import { afterEach, describe, it, expect, vi } from "vitest";
import {
  buildStatsEventHref,
  buildStatsOverviewHref,
  parseStatsView,
} from "@utils/profile-stats";
import {
  formatStatsDay,
  formatStatsEventDates,
  formatStatsRange,
} from "@utils/profile-stats-dates";

describe("parseStatsView", () => {
  it("falls back to the defaults for missing or unknown values", () => {
    const expected = { period: "7d", filter: "all", page: 1 };
    expect(parseStatsView(new URLSearchParams())).toEqual(expected);
    expect(
      parseStatsView(new URLSearchParams("filtre=xyz&periode=90d&pagina=abc")),
    ).toEqual(expected);
  });

  it("reads the list filter and the 1-based page", () => {
    expect(
      parseStatsView(new URLSearchParams("filtre=passats&pagina=3")),
    ).toMatchObject({ filter: "past", page: 3 });
  });

  it.each(["0", "-2", "1.5", "NaN", "1e3", "007", "9007199254740993", ""])(
    "ignores the page %j",
    (page) => {
      expect(parseStatsView(new URLSearchParams({ pagina: page })).page).toBe(1);
    },
  );
});

describe("stats URLs", () => {
  const view = { period: "7d", filter: "all", page: 1 } as const;

  it("omits defaults", () => {
    expect(buildStatsOverviewHref(view)).toBe("/perfil/me/estadistiques");
  });

  it("keeps the filter and the page for the overview and the detail", () => {
    const state = { ...view, filter: "upcoming", page: 2 } as const;
    expect(buildStatsOverviewHref(state)).toBe(
      "/perfil/me/estadistiques?filtre=propers&pagina=2",
    );
    expect(buildStatsEventHref("abc", state)).toBe(
      "/perfil/me/estadistiques/abc?filtre=propers&pagina=2",
    );
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("ignores ?escenari= unless the local preview flag is on", () => {
    vi.stubEnv("NEXT_PUBLIC_PROFILE_STATS_PREVIEW", "");
    expect(
      parseStatsView(new URLSearchParams("escenari=many")).scenario,
    ).toBeUndefined();
  });

  it("carries the preview scenario so paging and filters keep the fixture", () => {
    vi.stubEnv("NEXT_PUBLIC_PROFILE_STATS_PREVIEW", "1");
    const state = { ...view, page: 2, scenario: "many" } as const;
    expect(buildStatsOverviewHref(state)).toBe(
      "/perfil/me/estadistiques?pagina=2&escenari=many",
    );
    expect(buildStatsEventHref("abc", state)).toBe(
      "/perfil/me/estadistiques/abc?pagina=2&escenari=many",
    );
    expect(parseStatsView(new URLSearchParams("escenari=many")).scenario).toBe(
      "many",
    );
    expect(
      parseStatsView(new URLSearchParams("escenari=nope")).scenario,
    ).toBeUndefined();
  });

  it("round-trips through the parser", () => {
    const state = { period: "7d", filter: "past", page: 4 } as const;
    const query = buildStatsOverviewHref(state).split("?")[1];
    expect(parseStatsView(new URLSearchParams(query))).toEqual(state);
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
