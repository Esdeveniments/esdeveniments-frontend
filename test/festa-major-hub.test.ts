import { describe, expect, it } from "vitest";
import type {
  FestaMajorPlaceInfo,
  FestaMajorPlacedAct,
  FestaMajorPlaceYears,
} from "types/festa-major";
import { buildFestaMajorPageData } from "@utils/festa-major-hub";
import { getFestaMajorCopy } from "@lib/seo/festa-major";
import {
  buildDirectoryMonthOptions,
  buildFestaMajorRegionOptions,
  groupByRollingMonth,
  indexableHubPaths,
  isReferenceEdition,
  listRegions,
  splitSpotlightTowns,
  summarizeTowns,
  townsBetween,
} from "@utils/festa-major-calendar";
import {
  festaLinkPath,
  festaMajorHubPathsFor,
} from "@utils/festa-major-paths";
import { formatPlacePhrases } from "@utils/string-helpers";

let nextId = 0;
const act = (
  title: string,
  startDate: string,
  town = "malgrat-de-mar",
  region = "maresme",
): FestaMajorPlacedAct => ({
  id: String(++nextId),
  slug: `act-${nextId}`,
  title,
  startDate,
  startTime: null,
  endDate: startDate,
  endTime: null,
  location: "",
  citySlug: town,
  cityName: town,
  regionSlug: region,
  regionName: region,
});

/** `count` acts of one festa, a day apart from `start` (YYYY-MM-DD, days 10+). */
const acts = (
  title: string,
  start: string,
  count: number,
  town?: string,
  region?: string,
): FestaMajorPlacedAct[] =>
  Array.from({ length: count }, (_, i) =>
    act(
      `${title} ${i}`,
      `${start.slice(0, 8)}${String(Number(start.slice(8)) + i).padStart(2, "0")}`,
      town,
      region,
    ),
  );

const town: FestaMajorPlaceInfo = {
  slug: "malgrat-de-mar",
  label: "Malgrat de Mar",
  type: "town",
  regionSlug: "maresme",
  regionLabel: "Maresme",
};
const region: FestaMajorPlaceInfo = {
  slug: "maresme",
  label: "Maresme",
  type: "region",
  regionSlug: null,
  regionLabel: null,
};

const page = (
  place: FestaMajorPlaceInfo,
  years: FestaMajorPlaceYears | null,
) =>
  buildFestaMajorPageData({
    place,
    years,
    currentYear: 2026,
    today: "2026-07-20",
  });

const years = (
  current: FestaMajorPlacedAct[],
  previous: FestaMajorPlacedAct[] = [],
): FestaMajorPlaceYears => ({ year: 2026, current, previous, complete: true });

describe("buildFestaMajorPageData", () => {
  it("keeps default robots and shows nothing when the backend failed", () => {
    const data = page(town, null);
    expect(data).toMatchObject({
      available: false,
      indexable: false,
      town: null,
    });
  });

  it("indexes a town hub with enough acts this year", () => {
    const data = page(
      town,
      years(acts("Festa Major: correfoc", "2026-08-10", 5)),
    );
    expect(data.indexable).toBe(true);
    expect(data.town).toMatchObject({ year: 2026, isCurrentYear: true });
    expect(data.canonicalPath).toBe("/festa-major/malgrat-de-mar");
  });

  it("shows a hub cut short by the request cap, but noindexes it", () => {
    const data = page(town, {
      ...years(acts("Festa Major: correfoc", "2026-08-10", 5)),
      complete: false,
    });
    expect(data).toMatchObject({ available: true, indexable: false });
    expect(data.town?.acts).toHaveLength(5);
  });

  it("noindexes a thin town hub, and one with no acts at all", () => {
    expect(
      page(town, years(acts("Festa Major: ball", "2026-08-10", 4))).indexable,
    ).toBe(false);
    const empty = page(town, years([]));
    expect(empty).toMatchObject({ available: true, indexable: false });
    expect(empty.town?.acts).toEqual([]);
  });

  it("promotes next January's acts for a town with none this or last year", () => {
    const data = page(town, {
      ...years([]),
      next: acts("Festa Major: ball", "2027-01-10", 5),
    });
    expect(data.town).toMatchObject({ year: 2027, isCurrentYear: true });
    expect(data.town?.acts).toHaveLength(5);
    expect(data.indexable).toBe(true);
  });

  it("promotes next January's edition when it beats this year's and keeps it as previous", () => {
    const data = page(town, {
      ...years(acts("Festa Major: ball", "2026-01-10", 5)),
      next: acts("Festa Major: concert", "2027-01-10", 7),
    });
    expect(data.town).toMatchObject({ year: 2027, isCurrentYear: true });
    expect(data.town?.acts).toHaveLength(7);
    expect(data.town?.previousEditions).toHaveLength(1);
    expect(data.town?.previousEditions[0].start).toBe("2026-01-10");
  });

  it("does not promote next January when this year already has a December edition", () => {
    const data = page(town, {
      ...years(acts("Festa Major: ball", "2026-12-10", 6)),
      next: acts("Festa Major: concert", "2027-01-10", 8),
    });
    expect(data.town).toMatchObject({ year: 2026, isCurrentYear: true });
    expect(data.town?.acts).toHaveLength(6);
  });

  it("shows last year's programme until this year's is out, listing what is announced", () => {
    const data = page(
      town,
      years(
        acts("Festa Major: pregó", "2026-08-10", 2),
        acts("Festa Major: concert", "2025-08-10", 8),
      ),
    );
    expect(data.town).toMatchObject({ year: 2025, isCurrentYear: false });
    expect(data.town?.acts).toHaveLength(8);
    expect(data.town?.announced).toHaveLength(2);
    expect(data.indexable).toBe(true);
  });

  it("links each festa to its part of the hub programme", () => {
    const data = page(
      town,
      years([
        ...acts("Festa Major: correfoc", "2026-05-10", 3),
        ...acts("Festa Major de Sant Roc: concert", "2026-08-10", 6),
        ...acts("Festa Major de Sant Nicolau: ball", "2026-12-10", 2),
      ]),
    );
    expect(
      data.festes.map((festa) => festaLinkPath(town.slug, festa)),
    ).toEqual([
      "/festa-major/malgrat-de-mar#festa-major",
      "/festa-major/malgrat-de-mar#festa-sant-roc",
      "/festa-major/malgrat-de-mar#festa-sant-nicolau",
    ]);
  });

  it("links a festa from another year than the programme to its first act while it has a page", () => {
    const nicolau = acts("Festa Major de Sant Nicolau: ball", "2026-12-10", 2);
    const data = page(
      town,
      years(nicolau, acts("Festa Major de Sant Roc: concert", "2025-08-10", 6)),
    );
    expect(data.town?.year).toBe(2025);
    expect(
      data.festes.map((festa) => festaLinkPath(town.slug, festa)),
    ).toEqual([
      "/festa-major/malgrat-de-mar#festa-sant-roc",
      `/e/${nicolau[0].slug}`,
    ]);
  });

  it("doesn't link a festa whose first act's page is gone", () => {
    const data = page(
      town,
      years(
        acts("Festa Major de Sant Roc: concert", "2026-08-10", 6),
        acts("Festa Major de Sant Nicolau: ball", "2025-12-10", 5),
      ),
    );
    expect(
      data.festes.map((festa) => festaLinkPath(town.slug, festa)),
    ).toEqual(["/festa-major/malgrat-de-mar#festa-sant-roc", null]);
  });

  it("indexes a region hub with two towns of five or more acts", () => {
    const one = acts("Festa Major: concert", "2026-08-10", 5, "calella");
    const two = acts("Festa Major: ball", "2026-07-10", 5, "pineda-de-mar");
    const thin = acts("Festa Major: ball", "2026-07-10", 2, "tordera");
    expect(page(region, years([...one, ...thin])).indexable).toBe(false);
    const data = page(region, years([...one, ...two, ...thin]));
    expect(data.indexable).toBe(true);
    expect(data.region?.towns.map((t) => t.slug)).toEqual([
      "pineda-de-mar",
      "tordera",
      "calella",
    ]);
  });
});

describe("calendar helpers", () => {
  const calendar = summarizeTowns(
    [
      ...acts(
        "Festa Major de Sant Roc: concert",
        "2026-08-10",
        6,
        "malgrat-de-mar",
      ),
      ...acts(
        "Festa Major de Sant Nicolau: ball",
        "2026-12-10",
        5,
        "malgrat-de-mar",
      ),
      ...acts("Festa Major: ball", "2026-07-25", 5, "calella"),
      ...acts("Festa Major: ball", "2026-07-18", 3, "tordera"),
      ...acts("Festa Major: ball", "2026-07-21", 7, "girona", "girones"),
    ],
    acts("Festa Major: ball", "2025-07-22", 9, "blanes", "selva"),
    2026,
    true,
  );

  it("lists festes on between two dates by start, skipping last-year guesses", () => {
    const upcoming = townsBetween(calendar, "2026-07-20", "2026-08-03");
    expect(upcoming.map((t) => [t.slug, t.main.start])).toEqual([
      ["tordera", "2026-07-18"],
      ["girona", "2026-07-21"],
      ["calella", "2026-07-25"],
    ]);
    expect(
      townsBetween(calendar, "2026-12-12", "2026-12-26").map(
        (t) => t.main.key,
      ),
    ).toEqual(["sant-nicolau"]);
  });

  it("orders month groups as a rolling 12-month window from today", () => {
    const janCalendar = summarizeTowns(
      [
        ...acts("Festa Major: ball", "2026-01-10", 5, "vic", "osona"),
        ...acts("Festa Major: ball", "2026-07-25", 5, "calella"),
        ...acts("Festa Major: ball", "2026-08-10", 5, "manlleu", "osona"),
        ...acts("Festa Major: ball", "2026-12-10", 5, "tordera"),
      ],
      [],
      2026,
      true,
    );
    const janMonths = (today: string) =>
      groupByRollingMonth(janCalendar.towns, today).map(([month]) => month);
    expect(janMonths("2026-12-08")).toEqual(["12", "01", "07", "08"]);
    expect(janMonths("2026-01-15")).toEqual(["01", "07", "08", "12"]);
    expect(janMonths("2026-08-01")).toEqual(["08", "12", "01", "07"]);
  });

  it("keeps an ongoing cross-month festa in today's month, an ended one in its start month", () => {
    const decCalendar = summarizeTowns(
      [
        act("Festa Major: ongoing 1", "2026-11-29", "calella"),
        act("Festa Major: ongoing 2", "2026-12-03", "calella"),
        act("Festa Major: ongoing 3", "2026-12-07", "calella"),
        act("Festa Major: ongoing 4", "2026-12-10", "calella"),
        act("Festa Major: ended 1", "2026-11-29", "tordera"),
        act("Festa Major: ended 2", "2026-12-02", "tordera"),
      ],
      [],
      2026,
      true,
    );
    const groups = groupByRollingMonth(decCalendar.towns, "2026-12-08");
    expect(groups.map(([month]) => month)).toEqual(["12", "11"]);
    expect(groups[0][1].map((t) => t.slug)).toEqual(["calella"]);
    expect(groups[1][1].map((t) => t.slug)).toEqual(["tordera"]);
  });

  it("marks past reference editions by today, not by year alone", () => {
    const ref = (town: {
      isCurrentYear: boolean;
      start: string;
      end: string;
    }) =>
      isReferenceEdition(
        {
          isCurrentYear: town.isCurrentYear,
          main: { start: town.start, end: town.end } as Parameters<
            typeof isReferenceEdition
          >[0]["main"],
        },
        "2026-12-08",
      );
    expect(
      ref({ isCurrentYear: false, start: "2025-07-22", end: "2025-07-26" }),
    ).toBe(true);
    // This year's edition ended in an earlier month: next year's guess.
    expect(
      ref({ isCurrentYear: true, start: "2026-01-15", end: "2026-01-20" }),
    ).toBe(true);
    // A festa that started in November and ended Dec 2 is still a guess.
    expect(
      ref({ isCurrentYear: true, start: "2026-11-29", end: "2026-12-02" }),
    ).toBe(true);
    // Confirmed next-year edition: a real programme, not a guess.
    expect(
      ref({ isCurrentYear: true, start: "2027-01-15", end: "2027-01-20" }),
    ).toBe(false);
    // Ended earlier in the current month: still this December's, not dated.
    expect(
      ref({ isCurrentYear: true, start: "2026-12-05", end: "2026-12-06" }),
    ).toBe(false);
    // Active or upcoming this month.
    expect(
      ref({ isCurrentYear: true, start: "2026-12-10", end: "2026-12-13" }),
    ).toBe(false);
  });

  it("promotes a brand-new January town in December's lookahead", () => {
    const cal = summarizeTowns(
      [],
      [],
      2026,
      true,
      acts("Festa Major: ball", "2027-01-05", 5, "valls", "alt-camp"),
    );
    const town = cal.towns.find((t) => t.slug === "valls")!;
    expect(town).toMatchObject({ year: 2027, isCurrentYear: true });
    const { upcoming } = splitSpotlightTowns(cal, "2026-12-25");
    expect(upcoming.map((t) => t.slug)).toContain("valls");
  });

  it("promotes a full January edition over a thin January current year", () => {
    const cal = summarizeTowns(
      acts("Festa Major: ball", "2026-01-15", 5, "valls", "alt-camp"),
      [],
      2026,
      true,
      acts("Festa Major: ball", "2027-01-15", 7, "valls", "alt-camp"),
    );
    const town = cal.towns.find((t) => t.slug === "valls")!;
    expect(town).toMatchObject({
      year: 2027,
      isCurrentYear: true,
      count: 7,
    });
    expect(town.main.start).toBe("2027-01-15");
  });

  it("keeps a summer town's main edition but still spotlights its January teaser", () => {
    const cal = summarizeTowns(
      acts("Festa Major: ball", "2026-07-10", 10, "calella"),
      [],
      2026,
      true,
      acts("Festa Major: concert", "2027-01-10", 2, "calella"),
    );
    const town = cal.towns.find((t) => t.slug === "calella")!;
    // 2 acts is below the programme threshold, so 2026 stays the town's year.
    expect(town).toMatchObject({
      year: 2026,
      isCurrentYear: true,
      count: 10,
    });
    expect(town.main.start).toBe("2026-07-10");
    const january = townsBetween(cal, "2027-01-01", "2027-01-31");
    expect(january.map((t) => t.slug)).toEqual(["calella"]);
    expect(january[0].main.start).toBe("2027-01-10");
  });

  it("keeps the December edition main and spotlights January in late December", () => {
    const cal = summarizeTowns(
      acts("Festa Major: ball", "2026-12-10", 6, "vic", "osona"),
      [],
      2026,
      true,
      acts("Festa Major: concert", "2027-01-08", 3, "vic", "osona"),
    );
    const town = cal.towns.find((t) => t.slug === "vic")!;
    expect(town.main.start).toBe("2026-12-10");
    expect(town.year).toBe(2026);
    const january = townsBetween(cal, "2027-01-01", "2027-01-31");
    expect(january.map((t) => t.slug)).toEqual(["vic"]);
    expect(january[0].main.start).toBe("2027-01-08");
  });

  it("does not let a bigger January edition hijack a December town's main", () => {
    const cal = summarizeTowns(
      acts("Festa Major: ball", "2026-12-10", 6, "vic", "osona"),
      [],
      2026,
      true,
      acts("Festa Major: concert", "2027-01-08", 8, "vic", "osona"),
    );
    const town = cal.towns.find((t) => t.slug === "vic")!;
    expect(town).toMatchObject({
      year: 2026,
      isCurrentYear: true,
      count: 6,
    });
    expect(town.main.start).toBe("2026-12-10");
    const january = townsBetween(cal, "2027-01-01", "2027-01-31");
    expect(january).toHaveLength(1);
    expect(january[0].main).toMatchObject({
      start: "2027-01-08",
      count: 8,
    });
  });

  it("keeps a December edition that spills into January as this year's", () => {
    const decFesta = [
      act("Festa Major: ball 0", "2026-12-28", "vic", "osona"),
      act("Festa Major: ball 1", "2026-12-29", "vic", "osona"),
      act("Festa Major: ball 2", "2026-12-30", "vic", "osona"),
      act("Festa Major: ball 3", "2026-12-31", "vic", "osona"),
      {
        ...act("Festa Major: ball 4", "2026-12-31", "vic", "osona"),
        endDate: "2027-01-02",
      },
    ];
    const cal = summarizeTowns(
      decFesta,
      [],
      2026,
      true,
      acts("Festa Major: ball", "2027-01-15", 8, "vic", "osona"),
    );
    const town = cal.towns.find((t) => t.slug === "vic")!;
    // The edition overlaps December even though it ends 2027-01-02: the
    // bigger January edition must not replace it.
    expect(town).toMatchObject({ year: 2026, isCurrentYear: true, count: 5 });
    expect(town.main.start).toBe("2026-12-28");
    expect(town.main.end).toBe("2027-01-02");
  });

  it("groups towns by month, festes already on under today's month", () => {
    const slugsByMonth = (today: string) =>
      groupByRollingMonth(calendar.towns, today).map(([month, towns]) => [
        month,
        towns.map((t) => t.slug),
      ]);
    expect(slugsByMonth("2026-07-15")).toEqual([
      ["07", ["tordera", "girona", "blanes", "calella"]],
      ["08", ["malgrat-de-mar"]],
    ]);
    expect(slugsByMonth("2026-08-01")).toEqual([
      ["08", ["malgrat-de-mar"]],
      ["07", ["tordera", "girona", "blanes", "calella"]],
    ]);
  });

  it("links only regions with two indexable towns", () => {
    expect(listRegions(calendar)).toEqual([
      { slug: "maresme", name: "maresme", towns: 2 },
    ]);
  });

  it("splits spotlight towns: weekend first, then the next 14 days, each once", () => {
    // 2026-07-20 is a Monday; its weekend runs 07-24 to 07-26, overlapping
    // girona's 07-21/27 and calella's 07-25/29 editions.
    const { thisWeekend, upcoming } = splitSpotlightTowns(
      calendar,
      "2026-07-20",
    );
    expect(thisWeekend.map((t) => t.slug)).toEqual(["girona", "calella"]);
    expect(upcoming.map((t) => t.slug)).toEqual(["tordera"]);
    // No town is in both lists.
    expect(upcoming.some((t) => t.slug === "calella")).toBe(false);
  });

  it("counts a festa spanning the weekend as thisWeekend even when it started earlier", () => {
    const spanning = summarizeTowns(
      acts("Festa Major: correfoc", "2026-07-22", 5, "vic", "osona"),
      [],
      2026,
      true,
    );
    // Edition runs 2026-07-22 to 2026-07-26, overlapping the 07-24/26 weekend.
    expect(
      splitSpotlightTowns(spanning, "2026-07-20").thisWeekend.map(
        (t) => t.slug,
      ),
    ).toEqual(["vic"]);
  });

  it("keeps last-year-only towns out of the spotlights", () => {
    // blanes only has a 2025 edition, so it can never be a spotlight.
    const { thisWeekend, upcoming } = splitSpotlightTowns(
      calendar,
      "2025-07-21",
    );
    expect([...thisWeekend, ...upcoming].map((t) => t.slug)).not.toContain(
      "blanes",
    );
  });

  it("puts href and linkLabel only on listRegions-eligible comarques", () => {
    const options = buildFestaMajorRegionOptions(calendar, "ca", (name) => {
      const { placeOf } = formatPlacePhrases(name, "region", "ca");
      return `Veure pàgina ${placeOf}`;
    });
    // All comarques appear: maresme (3 towns), girones (1), selva (1).
    expect(options.map((o) => o.slug).sort()).toEqual([
      "girones",
      "maresme",
      "selva",
    ]);
    const maresme = options.find((o) => o.slug === "maresme")!;
    expect(maresme).toMatchObject({
      count: 3,
      href: "/festa-major/maresme",
      linkLabel: "Veure pàgina del maresme",
    });
    // 1-town comarca and a thin-only comarca get no link (noindex thin hubs).
    for (const slug of ["girones", "selva"]) {
      const option = options.find((o) => o.slug === slug)!;
      expect(option.href).toBeUndefined();
      expect(option.linkLabel).toBeUndefined();
    }
  });

  it("lists a comarca of only thin towns in the select but never links it", () => {
    const thinCalendar = summarizeTowns(
      [
        ...acts("Festa Major: ball", "2026-07-10", 3, "vic", "osona"),
        ...acts("Festa Major: ball", "2026-08-10", 4, "manlleu", "osona"),
      ],
      [],
      2026,
      true,
    );
    const options = buildFestaMajorRegionOptions(thinCalendar);
    expect(options).toEqual([
      {
        slug: "osona",
        name: "osona",
        count: 2,
        href: undefined,
        linkLabel: undefined,
      },
    ]);
  });

  it("builds month options with short labels, anchors and counts", () => {
    const groups = groupByRollingMonth(calendar.towns, "2026-07-20");
    const months = buildDirectoryMonthOptions(groups, "2026-07-20", "ca");
    expect(months).toHaveLength(2);
    expect(months[0]).toMatchObject({
      month: "07",
      anchorId: "mes-07",
      count: 4,
      isCurrent: true,
    });
    expect(months[0].label).toMatch(/^J/i);
    expect(months[1]).toMatchObject({
      month: "08",
      anchorId: "mes-08",
      count: 1,
      isCurrent: false,
    });
  });

  it("puts indexable regions and towns in the sitemap", () => {
    expect(indexableHubPaths(calendar).sort()).toEqual(
      [
        "/festa-major/maresme",
        "/festa-major/malgrat-de-mar",
        "/festa-major/calella",
        "/festa-major/girona",
        "/festa-major/blanes",
      ].sort(),
    );
  });
});

describe("festaMajorHubPathsFor", () => {
  it("returns each festa major act's town hub once, skipping the rest", () => {
    expect(
      festaMajorHubPathsFor([
        { title: "Festa Major: correfoc", city: { slug: "gracia" } },
        { title: "Festa Major de Gràcia: cercavila", city: { slug: "gracia" } },
        { title: "Concert de jazz", city: { slug: "sants" } },
        { title: "Festa Major: havaneres", city: null },
        { title: null, city: { slug: "sants" } },
        null,
      ]),
    ).toEqual(["/festa-major/gracia"]);
  });
});

describe("getFestaMajorCopy", () => {
  it("uses the promoted year in title and meta for a January-promoted town", async () => {
    const data = page(town, {
      ...years([]),
      next: acts("Festa Major: ball", "2027-01-10", 5),
    });
    const copy = await getFestaMajorCopy(data, "ca");
    expect(copy.title).toContain("2027");
    expect(copy.metaTitle).toContain("2027");
    expect(copy.metaDescription).toContain("2027");
  });

  it("keeps the current year in title and meta for a last-year fallback town", async () => {
    const data = page(
      town,
      years([], acts("Festa Major: ball", "2025-08-10", 6)),
    );
    const copy = await getFestaMajorCopy(data, "ca");
    expect(copy.title).toContain("2026");
    expect(copy.metaTitle).toContain("2026");
    expect(copy.metaDescription).toContain("2026");
  });
});
