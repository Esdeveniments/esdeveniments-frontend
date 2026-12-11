import { describe, expect, it } from "vitest";
import type { EventSummaryResponseDTO } from "types/api/event";
import type {
  FestaDetailResponseDTO,
  FestaEditionSummaryDTO,
} from "types/api/festa";
import type { FestaMajorPageData, FestaMajorPlaceInfo } from "types/festa-major";
import {
  barriFestaLinks,
  buildFestaMajorTownFromFestes,
  isTownIndexableFromEditions,
  summarizeFestesCalendar,
  BARRI_FESTA_KIND,
} from "@utils/festa-major-hub";
import { getFestaMajorCopy } from "@lib/seo/festa-major";
import {
  buildDirectoryMonthOptions,
  buildFestaMajorRegionOptions,
  countIndexableTowns,
  groupByRollingMonth,
  indexableHubPaths,
  isReferenceEdition,
  listRegions,
  MIN_INDEXABLE_REGION_TOWNS,
  splitSpotlightTowns,
  townsBetween,
} from "@utils/festa-major-calendar";
import { addDaysYmd } from "@utils/date-helpers";
import {
  festaLinkPath,
  festaMajorHubPathsFor,
} from "@utils/festa-major-paths";
import { formatPlacePhrases } from "@utils/string-helpers";

let nextId = 0;

const ed = (
  festaSlug: string,
  start: string,
  count: number,
  opts: {
    season?: number;
    endDate?: string;
    town?: string;
    townName?: string;
    region?: string | null;
    regionName?: string | null;
    festaName?: string;
    firstActSlug?: string | null;
    firstActEndDate?: string | null;
  } = {},
): FestaEditionSummaryDTO => {
  const endDate = opts.endDate ?? addDaysYmd(start, count - 1);
  const town = opts.town ?? "malgrat-de-mar";
  const region = opts.region === undefined ? "maresme" : opts.region;
  return {
    editionId: ++nextId,
    festaId: ++nextId,
    festaSlug,
    legacyKey: null,
    festaName: opts.festaName ?? "Festa Major",
    kind: "FESTA_MAJOR",
    season: opts.season ?? Number(start.slice(0, 4)),
    startDate: start,
    endDate,
    status: "PUBLISHED",
    coverageMode: "PROGRAMME",
    officialUrl: null,
    actCount: count,
    imageUrl: null,
    firstActSlug:
      opts.firstActSlug !== undefined
        ? opts.firstActSlug
        : `${festaSlug}-act`,
    firstActEndDate:
      opts.firstActEndDate !== undefined ? opts.firstActEndDate : endDate,
    city: {
      id: nextId,
      name: opts.townName ?? town,
      slug: town,
      latitude: 0,
      longitude: 0,
      postalCode: "",
      enabled: true,
    },
    region: region
      ? { id: nextId, name: opts.regionName ?? region, slug: region }
      : null,
  };
};

/** A detail row whose acts `toFestaMajorAct` accepts, keyed for `editionDetails`. */
const detail = (
  edition: FestaEditionSummaryDTO,
  acts: { slug: string; start: string; end?: string }[],
): [number, FestaDetailResponseDTO] => [
  edition.editionId,
  {
    id: edition.editionId,
    slug: edition.festaSlug,
    legacyKey: edition.legacyKey,
    name: edition.festaName,
    kind: edition.kind,
    city: edition.city,
    region: edition.region,
    edition: null,
    editions: [],
    acts: acts.map(
      (a) =>
        ({
          id: ++nextId,
          slug: a.slug,
          title: a.slug,
          startDate: a.start,
          startTime: null,
          endDate: a.end ?? a.start,
          endTime: null,
          location: "",
          city: edition.city,
          region: edition.region,
        }) as unknown as EventSummaryResponseDTO,
    ),
  },
];

const TODAY = "2026-07-20";
const YEAR = 2026;

const townPage = (
  editions: FestaEditionSummaryDTO[],
  today = TODAY,
  editionDetails: ReadonlyMap<number, FestaDetailResponseDTO> = new Map(),
) => ({
  ...buildFestaMajorTownFromFestes({
    editions,
    editionDetails,
    currentYear: YEAR,
    today,
  }),
  indexable: isTownIndexableFromEditions(editions, YEAR),
});

const regionPage = (editions: FestaEditionSummaryDTO[], today = TODAY) => {
  const region = summarizeFestesCalendar(editions, YEAR, today);
  return {
    region,
    indexable: countIndexableTowns(region) >= MIN_INDEXABLE_REGION_TOWNS,
  };
};

const place: FestaMajorPlaceInfo = {
  slug: "malgrat-de-mar",
  label: "Malgrat de Mar",
  type: "town",
  regionSlug: "maresme",
  regionLabel: "Maresme",
};

const pageData = (
  editions: FestaEditionSummaryDTO[],
  today = TODAY,
): FestaMajorPageData => {
  const { town, festes } = buildFestaMajorTownFromFestes({
    editions,
    editionDetails: new Map(),
    currentYear: YEAR,
    today,
  });
  return {
    place,
    currentYear: YEAR,
    today,
    town,
    festes,
    region: null,
    available: true,
    indexable: isTownIndexableFromEditions(editions, YEAR),
    canonicalPath: `/festa-major/${place.slug}`,
  };
};

describe("town hub", () => {
  it("indexes a town hub with enough acts this year", () => {
    const data = townPage([ed("festa-major", "2026-08-10", 5)]);
    expect(data.indexable).toBe(true);
    expect(data.town).toMatchObject({ year: 2026, isCurrentYear: true });
  });

  it("noindexes a thin town hub, and one with no editions at all", () => {
    expect(townPage([ed("festa-major", "2026-08-10", 4)]).indexable).toBe(
      false,
    );
    const empty = townPage([]);
    expect(empty.indexable).toBe(false);
    expect(empty.town.acts).toEqual([]);
  });

  it("promotes next January's programme for a town with none this or last year", () => {
    const data = townPage(
      [ed("festa-major", "2027-01-10", 5)],
      "2026-12-25",
    );
    expect(data.town).toMatchObject({ year: 2027, isCurrentYear: true });
    expect(data.indexable).toBe(true);
  });

  it("promotes next January when it beats this year's and keeps it as previous", () => {
    const data = townPage(
      [
        ed("festa-major", "2026-01-10", 5),
        ed("festa-major", "2027-01-10", 7),
      ],
      "2026-12-25",
    );
    expect(data.town).toMatchObject({ year: 2027, isCurrentYear: true });
    expect(data.town.previousEditions).toHaveLength(1);
    expect(data.town.previousEditions[0].start).toBe("2026-01-10");
  });

  it("does not promote next January while this year's December edition is live", () => {
    const data = townPage(
      [
        ed("festa-major", "2026-12-10", 6, { endDate: "2026-12-30" }),
        ed("festa-major", "2027-01-08", 8),
      ],
      "2026-12-20",
    );
    expect(data.town).toMatchObject({ year: 2026, isCurrentYear: true });
    expect(data.town.editions[0].start).toBe("2026-12-10");
  });

  it("shows last year's programme until this year's is out, listing what is announced", () => {
    const announced2026 = ed("festa-major", "2026-08-10", 2);
    const details = new Map([
      detail(announced2026, [
        { slug: "prego-2026", start: "2026-08-10" },
        { slug: "concert-2026", start: "2026-08-11" },
      ]),
    ]);
    const data = townPage(
      [announced2026, ed("festa-major", "2025-08-10", 8)],
      TODAY,
      details,
    );
    expect(data.town).toMatchObject({ year: 2025, isCurrentYear: false });
    expect(data.town.editions[0].acts).toHaveLength(0);
    expect(data.town.announced).toHaveLength(2);
    expect(data.indexable).toBe(true);
  });

  it("links each festa to its part of the hub programme", () => {
    const data = townPage([
      ed("festa-major", "2026-05-10", 3),
      ed("sant-roc", "2026-08-10", 6, { festaName: "Festa Major de Sant Roc" }),
      ed("sant-nicolau", "2026-12-10", 2),
    ]);
    expect(
      data.festes.map((festa) => festaLinkPath(place.slug, festa)),
    ).toEqual([
      "/festa-major/malgrat-de-mar#festa-festa-major",
      "/festa-major/malgrat-de-mar#festa-sant-roc",
      "/festa-major/malgrat-de-mar#festa-sant-nicolau",
    ]);
  });

  it("links a festa from another year than the programme to its first act while it has a page", () => {
    const data = townPage([
      ed("sant-roc", "2025-08-10", 6, { festaName: "Festa Major de Sant Roc" }),
      ed("sant-nicolau", "2026-12-10", 2, { firstActSlug: "nicolau-obertura" }),
    ]);
    expect(data.town.year).toBe(2025);
    expect(
      data.festes.map((festa) => festaLinkPath(place.slug, festa)),
    ).toEqual([
      "/festa-major/malgrat-de-mar#festa-sant-roc",
      "/e/nicolau-obertura",
    ]);
  });

  it("doesn't link a festa whose first act's page is gone", () => {
    const data = townPage([
      ed("sant-roc", "2026-08-10", 6),
      ed("sant-nicolau", "2025-12-10", 5, {
        firstActEndDate: "2025-12-10",
      }),
    ]);
    expect(
      data.festes.map((festa) => festaLinkPath(place.slug, festa)),
    ).toEqual(["/festa-major/malgrat-de-mar#festa-sant-roc", null]);
  });

  it("lists a last-season festa that has not announced this year yet", () => {
    const data = townPage([
      ed("festa-major", "2026-08-10", 6),
      ed("festa-major", "2025-08-10", 7),
      ed("sant-roc", "2025-12-10", 5, { firstActEndDate: "2025-12-10" }),
    ]);
    expect(data.festes.map((f) => [f.key, f.inProgramme])).toEqual([
      ["festa-major", true],
      ["sant-roc", false],
    ]);
  });
});

describe("region hub", () => {
  it("indexes a region hub with two towns of five or more acts", () => {
    const one = ed("festa-major", "2026-08-10", 5, { town: "calella" });
    const two = ed("festa-major", "2026-07-10", 5, { town: "pineda-de-mar" });
    const thin = ed("festa-major", "2026-07-10", 2, { town: "tordera" });
    expect(regionPage([one, thin]).indexable).toBe(false);
    const data = regionPage([one, two, thin]);
    expect(data.indexable).toBe(true);
    expect(data.region.towns.map((t) => t.slug)).toEqual([
      "pineda-de-mar",
      "tordera",
      "calella",
    ]);
  });
});

describe("calendar helpers", () => {
  const calendar = summarizeFestesCalendar(
    [
      ed("sant-roc", "2026-08-10", 6, { festaName: "Festa Major de Sant Roc" }),
      ed("sant-nicolau", "2026-12-10", 5),
      ed("festa-major", "2026-07-25", 5, { town: "calella" }),
      ed("festa-major", "2026-07-18", 3, { town: "tordera" }),
      ed("festa-major", "2026-07-21", 7, {
        town: "girona",
        region: "girones",
      }),
      ed("festa-major", "2025-07-22", 9, { town: "blanes", region: "selva" }),
    ],
    YEAR,
    TODAY,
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
    const janCalendar = summarizeFestesCalendar(
      [
        ed("festa-major", "2026-01-10", 5, { town: "vic", region: "osona" }),
        ed("festa-major", "2026-07-25", 5, { town: "calella" }),
        ed("festa-major", "2026-08-10", 5, {
          town: "manlleu",
          region: "osona",
        }),
        ed("festa-major", "2026-12-10", 5, { town: "tordera" }),
      ],
      YEAR,
      "2026-07-15",
    );
    const janMonths = (today: string) =>
      groupByRollingMonth(janCalendar.towns, today).map(([month]) => month);
    expect(janMonths("2026-12-08")).toEqual(["12", "01", "07", "08"]);
    expect(janMonths("2026-01-15")).toEqual(["01", "07", "08", "12"]);
    expect(janMonths("2026-08-01")).toEqual(["08", "12", "01", "07"]);
  });

  it("keeps an ongoing cross-month festa in today's month, an ended one in its start month", () => {
    const decCalendar = summarizeFestesCalendar(
      [
        ed("festa-major", "2026-11-29", 4, {
          town: "calella",
          endDate: "2026-12-10",
        }),
        ed("festa-major", "2026-11-29", 2, {
          town: "tordera",
          endDate: "2026-12-02",
        }),
      ],
      YEAR,
      "2026-12-08",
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
    expect(
      ref({ isCurrentYear: true, start: "2026-01-15", end: "2026-01-20" }),
    ).toBe(true);
    expect(
      ref({ isCurrentYear: true, start: "2026-11-29", end: "2026-12-02" }),
    ).toBe(true);
    expect(
      ref({ isCurrentYear: true, start: "2027-01-15", end: "2027-01-20" }),
    ).toBe(false);
    expect(
      ref({ isCurrentYear: true, start: "2026-12-05", end: "2026-12-06" }),
    ).toBe(false);
    expect(
      ref({ isCurrentYear: true, start: "2026-12-10", end: "2026-12-13" }),
    ).toBe(false);
  });

  it("promotes a brand-new January town in December's lookahead", () => {
    const cal = summarizeFestesCalendar(
      [ed("festa-major", "2027-01-05", 5, { town: "valls", region: "alt-camp" })],
      YEAR,
      "2026-12-25",
    );
    const town = cal.towns.find((t) => t.slug === "valls")!;
    expect(town).toMatchObject({ year: 2027, isCurrentYear: true });
    const { upcoming } = splitSpotlightTowns(cal, "2026-12-25");
    expect(upcoming.map((t) => t.slug)).toContain("valls");
  });

  it("promotes a full January edition over a thin January current year", () => {
    const cal = summarizeFestesCalendar(
      [
        ed("festa-major", "2026-01-15", 5, { town: "valls", region: "alt-camp" }),
        ed("festa-major", "2027-01-15", 7, { town: "valls", region: "alt-camp" }),
      ],
      YEAR,
      "2026-12-20",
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
    const cal = summarizeFestesCalendar(
      [
        ed("festa-major", "2026-07-10", 10, { town: "calella" }),
        ed("festa-major", "2027-01-10", 2, { town: "calella" }),
      ],
      YEAR,
      "2026-12-25",
    );
    const town = cal.towns.find((t) => t.slug === "calella")!;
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
    const cal = summarizeFestesCalendar(
      [
        ed("festa-major", "2026-12-10", 6, { town: "vic", region: "osona" }),
        ed("festa-major", "2027-01-08", 3, { town: "vic", region: "osona" }),
      ],
      YEAR,
      "2026-12-20",
    );
    const town = cal.towns.find((t) => t.slug === "vic")!;
    expect(town.main.start).toBe("2026-12-10");
    expect(town.year).toBe(2026);
    const january = townsBetween(cal, "2027-01-01", "2027-01-31");
    expect(january.map((t) => t.slug)).toEqual(["vic"]);
    expect(january[0].main.start).toBe("2027-01-08");
  });

  it("does not let a bigger January edition hijack a live December town's main", () => {
    const cal = summarizeFestesCalendar(
      [
        ed("festa-major", "2026-12-10", 6, {
          town: "vic",
          region: "osona",
          endDate: "2026-12-30",
        }),
        ed("festa-major", "2027-01-08", 8, { town: "vic", region: "osona" }),
      ],
      YEAR,
      "2026-12-20",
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
    const cal = summarizeFestesCalendar(
      [
        ed("festa-major", "2026-12-28", 5, {
          town: "vic",
          region: "osona",
          endDate: "2027-01-02",
        }),
        ed("festa-major", "2027-01-15", 8, { town: "vic", region: "osona" }),
      ],
      YEAR,
      "2026-12-20",
    );
    const town = cal.towns.find((t) => t.slug === "vic")!;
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
    const { thisWeekend, upcoming } = splitSpotlightTowns(
      calendar,
      "2026-07-20",
    );
    expect(thisWeekend.map((t) => t.slug)).toEqual(["girona", "calella"]);
    expect(upcoming.map((t) => t.slug)).toEqual(["tordera"]);
    expect(upcoming.some((t) => t.slug === "calella")).toBe(false);
  });

  it("counts a festa spanning the weekend as thisWeekend even when it started earlier", () => {
    const spanning = summarizeFestesCalendar(
      [ed("festa-major", "2026-07-22", 5, { town: "vic", region: "osona" })],
      YEAR,
      "2026-07-20",
    );
    expect(
      splitSpotlightTowns(spanning, "2026-07-20").thisWeekend.map(
        (t) => t.slug,
      ),
    ).toEqual(["vic"]);
  });

  it("keeps last-year-only towns out of the spotlights", () => {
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
    for (const slug of ["girones", "selva"]) {
      const option = options.find((o) => o.slug === slug)!;
      expect(option.href).toBeUndefined();
      expect(option.linkLabel).toBeUndefined();
    }
  });

  it("lists a comarca of only thin towns in the select but never links it", () => {
    const thinCalendar = summarizeFestesCalendar(
      [
        ed("festa-major", "2026-07-10", 3, { town: "vic", region: "osona" }),
        ed("festa-major", "2026-08-10", 4, { town: "manlleu", region: "osona" }),
      ],
      YEAR,
      TODAY,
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
        { festaSlug: "festa-major-de-gracia", city: { slug: "gracia" } },
        { festaEditionId: 42, city: { slug: "gracia" } },
        { title: "Concert de jazz", city: { slug: "sants" } },
        { festaSlug: "festa-major", city: null },
        null,
      ]),
    ).toEqual(["/festa-major/gracia"]);
  });
});

describe("getFestaMajorCopy", () => {
  it("uses the promoted year in title and meta for a January-promoted town", async () => {
    const data = pageData([ed("festa-major", "2027-01-10", 5)], "2026-12-25");
    const copy = await getFestaMajorCopy(data, "ca");
    expect(copy.title).toContain("2027");
    expect(copy.metaTitle).toContain("2027");
    expect(copy.metaDescription).toContain("2027");
  });

  it("keeps the current year in title and meta for a last-year fallback town", async () => {
    const data = pageData([ed("festa-major", "2025-08-10", 6)]);
    const copy = await getFestaMajorCopy(data, "ca");
    expect(copy.title).toContain("2026");
    expect(copy.metaTitle).toContain("2026");
    expect(copy.metaDescription).toContain("2026");
  });
});

describe("barriFestaLinks", () => {
  const barri = (
    festaSlug: string,
    start: string,
    count: number,
    opts: Parameters<typeof ed>[3] = {},
  ) => ({ ...ed(festaSlug, start, count, opts), kind: BARRI_FESTA_KIND });

  it("keeps only BARRI_FESTA editions, one link per festa at its newest season", () => {
    const links = barriFestaLinks(
      [
        ed("festa-major", "2026-08-10", 10),
        barri("festa-major-gracia", "2025-08-15", 5, {
          season: 2025,
          festaName: "Festa Major de Gràcia",
        }),
        barri("festa-major-gracia", "2026-08-15", 8, {
          season: 2026,
          festaName: "Festa Major de Gràcia",
        }),
        barri("festa-major-sants", "2026-08-22", 3, {
          festaName: "Festa Major de Sants",
        }),
      ],
      "2026-07-01",
    );
    expect(links.map((l) => l.festaSlug).sort()).toEqual([
      "festa-major-gracia",
      "festa-major-sants",
    ]);
    const gracia = links.find((l) => l.festaSlug === "festa-major-gracia")!;
    expect(gracia.year).toBe(2026);
    expect(gracia.count).toBe(8);
    expect(gracia.inProgramme).toBe(false);
    expect(gracia.firstActSlug).toBe("festa-major-gracia-act");
  });

  it("drops firstActSlug once its act page is gone", () => {
    const links = barriFestaLinks(
      [
        barri("festa-major-gracia", "2020-08-15", 8, {
          season: 2020,
          firstActEndDate: "2020-08-20",
        }),
      ],
      "2026-07-01",
    );
    expect(links[0].firstActSlug).toBeNull();
  });

  it("returns nothing for a municipal-only listing", () => {
    expect(barriFestaLinks([ed("festa-major", "2026-08-10", 10)], "2026-07-01")).toEqual([]);
  });
});
