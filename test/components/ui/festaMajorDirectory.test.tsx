import { describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";

// Nested async Server Components suspend under renderToStaticMarkup, so the
// ones not under test are mocked; the real ones come from vi.importActual.
const { gridProps, spotlightProps, directoryProps } = vi.hoisted(() => ({
  gridProps: [] as { testId?: string }[],
  spotlightProps: [] as { testId?: string; towns: unknown[] }[],
  directoryProps: [] as { showRegion?: boolean; calendar?: unknown }[],
}));

vi.mock("@components/ui/primitives/PressableAnchor", () => {
  const AnchorMock = ({
    href,
    className,
    children,
  }: {
    href: string;
    className?: string;
    children: React.ReactNode;
  }) => (
    <a href={href} className={className}>
      {children}
    </a>
  );
  return { default: AnchorMock, LocalizedPressableAnchor: AnchorMock };
});

vi.mock("@components/ui/common/image/Thumbnail", () => ({
  default: () => <span aria-hidden="true" />,
}));

vi.mock("@components/ui/sponsor/SponsorBannerSlot", () => ({
  default: () => null,
}));

vi.mock("@components/ui/festaMajor/FestaMajorTownGrid", () => ({
  default: (props: { testId?: string }) => {
    gridProps.push(props);
    return <div data-testid="festa-major-town-grid" />;
  },
}));

vi.mock("@components/ui/festaMajor/FestaMajorSpotlight", () => ({
  default: (props: { testId?: string; towns: unknown[] }) => {
    spotlightProps.push(props);
    return props.towns.length > 0 ? <section data-testid={props.testId} /> : null;
  },
}));

vi.mock("@components/ui/festaMajor/FestaMajorDirectory", () => ({
  default: (props: { showRegion?: boolean; calendar?: unknown }) => {
    directoryProps.push(props);
    return <div data-testid="festa-major-directory" />;
  },
  FestaMajorStats: () => <span data-testid="festa-major-stats" />,
}));

vi.mock("@components/ui/festaMajor/FestaMajorFestaList", () => ({
  default: () => null,
}));

vi.mock("@components/ui/festaMajor/FestaMajorSingleEventCard", () => ({
  default: () => <div data-testid="festa-single-event-card" />,
}));

const programmeProps: { title?: string; editions?: { key: string }[] }[] = [];

vi.mock("@components/ui/festaMajor/FestaMajorProgramme", () => ({
  default: (props: { title: string; editions: { key: string }[] }) => {
    programmeProps.push(props);
    return <div data-testid="festa-major-programme">{props.title}</div>;
  },
}));

const { default: TownGrid } = await vi.importActual<
  typeof import("@components/ui/festaMajor/FestaMajorTownGrid")
>("@components/ui/festaMajor/FestaMajorTownGrid");
const { default: Spotlight } = await vi.importActual<
  typeof import("@components/ui/festaMajor/FestaMajorSpotlight")
>("@components/ui/festaMajor/FestaMajorSpotlight");
const { default: Directory } = await vi.importActual<
  typeof import("@components/ui/festaMajor/FestaMajorDirectory")
>("@components/ui/festaMajor/FestaMajorDirectory");

import FestaMajorPageView from "@components/ui/festaMajor/FestaMajorPageView";
import {
  groupByRollingMonth,
  townsBetween,
} from "@utils/festa-major-calendar";
import {
  buildFestaMajorTownFromFestes,
  isTownIndexableFromEditions,
  summarizeFestesCalendar,
} from "@utils/festa-major-hub";
import { addDaysYmd } from "@utils/date-helpers";
import type { EventSummaryResponseDTO } from "types/api/event";
import type {
  FestaCoverageMode,
  FestaDetailResponseDTO,
  FestaEditionSummaryDTO,
} from "types/api/festa";
import type {
  FestaMajorPageData,
  FestaMajorPlaceInfo,
} from "types/festa-major";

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
    festaName?: string;
    coverageMode?: FestaCoverageMode;
    officialUrl?: string | null;
    imageUrl?: string | null;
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
    coverageMode: opts.coverageMode ?? "PROGRAMME",
    officialUrl: opts.officialUrl ?? null,
    actCount: count,
    imageUrl: opts.imageUrl ?? null,
    firstActSlug: `${festaSlug}-act`,
    firstActEndDate: endDate,
    city: {
      id: nextId,
      name: opts.townName ?? town,
      slug: town,
      latitude: 0,
      longitude: 0,
      postalCode: "",
      enabled: true,
    },
    region: region ? { id: nextId, name: region, slug: region } : null,
  };
};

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

const YEAR = 2026;

const townData = (
  place: FestaMajorPlaceInfo,
  editions: FestaEditionSummaryDTO[],
  today: string,
  editionDetails: ReadonlyMap<number, FestaDetailResponseDTO> = new Map(),
): FestaMajorPageData => {
  const { town, festes } = buildFestaMajorTownFromFestes({
    editions,
    editionDetails,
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

const regionData = (
  place: FestaMajorPlaceInfo,
  editions: FestaEditionSummaryDTO[],
  today: string,
): FestaMajorPageData => ({
  place,
  currentYear: YEAR,
  today,
  town: null,
  festes: [],
  region: summarizeFestesCalendar(editions, YEAR, today),
  available: true,
  indexable: true,
  canonicalPath: `/festa-major/${place.slug}`,
});

const calendar = summarizeFestesCalendar(
  [
    ed("festa-major", "2026-07-25", 5, { town: "calella" }),
    ed("festa-major", "2026-07-18", 3, { town: "tordera" }),
    ed("festa-major", "2026-07-21", 7, { town: "girona", region: "girones" }),
    ed("festa-major", "2026-08-10", 6),
    ed("festa-major", "2025-07-22", 9, { town: "blanes", region: "selva" }),
  ],
  YEAR,
  "2026-07-20",
);

describe("FestaMajorTownGrid", () => {
  const groups = groupByRollingMonth(calendar.towns, "2026-07-20");

  it("renders a responsive grid with month anchors and filter hooks", async () => {
    const html = renderToStaticMarkup(
      await TownGrid({
        groups,
        locale: "ca",
        today: "2026-07-20",
        headingLevel: "h2",
        monthAnchors: true,
      }),
    );
    expect(html).toContain('data-testid="festa-major-town-grid"');
    expect(html).toContain("grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3");
    expect(html).toContain('id="mes-07"');
    expect(html).toContain("scroll-mt-16 nav:scroll-mt-sticky-offset");
    expect(html).toContain('data-directory-month="07"');
    expect(html).toContain('data-directory-item="upcoming"');
    expect(html).toContain('data-month="07"');
    expect(html).toContain('data-region="maresme"');
    expect(html).toContain("data-search=");
    expect(html).toContain("5 actes");
    expect(html).toContain('href="/festa-major/calella"');
  });

  it("shows last-year dates only for towns without this year's edition", async () => {
    const html = renderToStaticMarkup(
      await TownGrid({
        groups,
        locale: "ca",
        today: "2026-07-20",
        headingLevel: "h2",
      }),
    );
    expect(html.match(/dates del 2025/g)).toHaveLength(1);
  });

  it("omits the comarca when showRegion is false", async () => {
    const html = renderToStaticMarkup(
      await TownGrid({
        groups,
        locale: "ca",
        today: "2026-07-20",
        headingLevel: "h3",
        showRegion: false,
      }),
    );
    expect(html).not.toContain("maresme ·");
    expect(html).toContain("<h3");
  });

  it("suffixes wrapped months with next year and dates ended editions", async () => {
    const december = summarizeFestesCalendar(
      [
        ed("festa-major", "2026-12-12", 6, { town: "vic", region: "osona" }),
        ed("festa-major", "2026-07-25", 5, { town: "calella" }),
        ed("festa-major", "2027-01-10", 6, { town: "valls", region: "alt-camp" }),
      ],
      YEAR,
      "2026-12-08",
    );
    const rolled = groupByRollingMonth(december.towns, "2026-12-08");
    const html = renderToStaticMarkup(
      await TownGrid({
        groups: rolled,
        locale: "ca",
        today: "2026-12-08",
        headingLevel: "h2",
      }),
    );
    expect(rolled.map(([month]) => month)).toEqual(["12", "01", "07"]);
    expect(html).toContain(">Desembre<");
    expect(html).not.toContain("Desembre 2027");
    expect(html).toContain(">Gener 2027<");
    expect(html).toContain(">Juliol 2027<");
    // calella's ended July edition is next year's guess: dated. valls's
    // confirmed January 2027 edition is real: not dated.
    expect(html.match(/dates del 2026/g)).toHaveLength(1);
    const vallsCard = html.match(/valls[\s\S]*?<\/li>/)?.[0] ?? "";
    expect(vallsCard).not.toBe("");
    expect(vallsCard).not.toContain("dates del");
  });
});

describe("FestaMajorSpotlight", () => {
  const towns = calendar.towns.filter((t) => t.slug === "calella");

  it("marks a festa live when today falls inside its dates", async () => {
    const html = renderToStaticMarkup(
      await Spotlight({
        title: "Aquest cap de setmana",
        towns,
        locale: "ca",
        today: "2026-07-26",
      }),
    );
    expect(html).toContain("En curs");
    expect(html).toContain("5 actes");
    expect(html).toContain("maresme");
  });

  it("omits the live marker for a future festa", async () => {
    const html = renderToStaticMarkup(
      await Spotlight({
        title: "Aquests dies",
        towns,
        locale: "ca",
        today: "2026-07-20",
      }),
    );
    expect(html).not.toContain("En curs");
  });

  it("counts the acts of the shown edition, not the town total", async () => {
    const multi = summarizeFestesCalendar(
      [
        ed("festa-major", "2026-08-10", 6, { town: "vic", region: "osona" }),
        ed("sant-nicolau", "2026-12-05", 5, { town: "vic", region: "osona" }),
      ],
      YEAR,
      "2026-12-05",
    );
    const towns = townsBetween(multi, "2026-12-01", "2026-12-31");
    expect(towns).toHaveLength(1);
    expect(towns[0].count).toBe(11);
    const html = renderToStaticMarkup(
      await Spotlight({
        title: "Aquests dies",
        towns,
        locale: "ca",
        today: "2026-12-05",
      }),
    );
    expect(html).toContain("5 actes");
    expect(html).not.toContain("11 actes");
  });

  it("renders nothing with no towns", async () => {
    expect(
      await Spotlight({
        title: "Aquests dies",
        towns: [],
        locale: "ca",
        today: "2026-07-20",
      }),
    ).toBeNull();
  });
});

describe("FestaMajorDirectory", () => {
  it("Catalunya scope renders spotlights, rail, comarca select, grid and the region link grid", async () => {
    const html = renderToStaticMarkup(
      await Directory({
        calendar,
        locale: "ca",
        today: "2026-07-20",
        showRegion: true,
        calendarTitle: "Calendari 2026",
      }),
    );
    expect(html).toContain('data-testid="festa-major-spotlight-weekend"');
    expect(html).toContain('data-testid="festa-major-spotlight-upcoming"');
    expect(html).toContain('data-testid="directory-month-rail"');
    expect(html).toContain('data-testid="directory-region-select"');
    expect(html).toContain('data-testid="festa-major-town-grid"');
    expect(html).toContain('data-testid="festa-major-regions-grid"');
    const regionsGrid = html.match(
      /data-testid="festa-major-regions-grid"[\s\S]*?<\/nav>/,
    )?.[0] ?? "";
    expect(regionsGrid).toContain('href="/festa-major/maresme"');
    expect(regionsGrid).toContain("rounded-badge border border-border");
    // 1-town and thin-only comarques are noindex: never linked.
    expect(regionsGrid).not.toContain("/festa-major/girones");
    expect(regionsGrid).not.toContain("/festa-major/selva");
  });

  it("rolls the month rail from today's month in December", async () => {
    const december = summarizeFestesCalendar(
      [
        ed("festa-major", "2026-12-12", 6, { town: "vic", region: "osona" }),
        ed("festa-major", "2026-07-25", 5, { town: "calella" }),
        ed("festa-major", "2027-01-10", 6, { town: "valls", region: "alt-camp" }),
      ],
      YEAR,
      "2026-12-08",
    );
    const html = renderToStaticMarkup(
      await Directory({
        calendar: december,
        locale: "ca",
        today: "2026-12-08",
        showRegion: true,
        calendarTitle: "Calendari",
      }),
    );
    const rail =
      html.match(/directory-month-rail[\s\S]*?<\/nav>/)?.[0] ?? "";
    const des = rail.indexOf("Des.");
    const gen = rail.indexOf("Gen.");
    const jul = rail.indexOf("Jul.");
    expect(des).toBeGreaterThanOrEqual(0);
    expect(des).toBeLessThan(gen);
    expect(gen).toBeLessThan(jul);
  });

  it("region scope omits the comarca select and the region grid", async () => {
    const html = renderToStaticMarkup(
      await Directory({
        calendar,
        locale: "ca",
        today: "2026-07-20",
        showRegion: false,
      }),
    );
    expect(html).not.toContain("directory-region-select");
    expect(html).not.toContain("festa-major-regions-grid");
    expect(html).toContain('data-testid="festa-major-town-grid"');
  });
});

const regionPlace: FestaMajorPlaceInfo = {
  slug: "maresme",
  label: "Maresme",
  type: "region",
  regionSlug: null,
  regionLabel: null,
};

const townPlace: FestaMajorPlaceInfo = {
  slug: "malgrat-de-mar",
  label: "Malgrat de Mar",
  type: "town",
  regionSlug: "maresme",
  regionLabel: "Maresme",
};

describe("FestaMajorPageView", () => {
  it("region place renders the directory hub without comarca select or region grid", async () => {
    const data = regionData(regionPlace, [
      ed("festa-major", "2026-07-25", 5, { town: "calella" }),
      ed("festa-major", "2026-08-10", 6),
    ], "2026-07-20");
    const html = renderToStaticMarkup(
      await FestaMajorPageView({ data, locale: "ca" }),
    );
    expect(html).toContain('data-testid="festa-major-region-page"');
    expect(html).toContain('data-testid="festa-major-directory"');
    expect(directoryProps.at(-1)).toMatchObject({ showRegion: false });
    // Visual breadcrumbs end at the parent; the JSON-LD keeps the full trail.
    expect(html).toContain('href="/festes-majors"');
    expect(html).not.toContain('href="/festa-major/maresme"');
    const jsonLd = html.match(
      /<script id="festa-major-collection"[^>]*>([\s\S]*?)<\/script>/,
    )?.[1];
    expect(jsonLd).toContain("/festa-major/maresme");
    expect(jsonLd).toContain("/festes-majors");
  });

  it("town place keeps the programme timetable without directory chrome", async () => {
    const data = townData(
      townPlace,
      [ed("festa-major", "2026-08-10", 5)],
      "2026-07-20",
    );
    const html = renderToStaticMarkup(
      await FestaMajorPageView({
        data,
        locale: "ca",
        now: new Date("2026-07-20T12:00:00Z"),
      }),
    );
    expect(html).not.toContain("directory-month-rail");
    expect(html).not.toContain("festa-major-town-grid");
    expect(html).not.toContain("data-directory-scope");
    expect(html).not.toContain('data-testid="festa-major-directory"');
    expect(html).toContain('data-testid="festa-major-programme"');
  });

  it("town place renders the hub header without a cover; past editions link the source", async () => {
    const past = ed("festa-major", "2025-08-10", 6, {
      endDate: "2025-08-15",
      officialUrl: "https://malgrat.cat/festa-major",
      imageUrl: "https://x/p.jpg",
    });
    const data = townData(
      townPlace,
      [past],
      "2026-01-20",
      new Map([
        detail(past, [
          { slug: "fm-1", start: "2025-08-10" },
          { slug: "fm-2", start: "2025-08-15" },
        ]),
      ]),
    );
    const html = renderToStaticMarkup(
      await FestaMajorPageView({
        data,
        locale: "ca",
        now: new Date("2026-01-20T12:00:00Z"),
      }),
    );
    // HubHeader: parent-only visual breadcrumbs, no 3:2 cover, no preload.
    expect(html).toContain('href="/festes-majors"');
    expect(html).not.toContain("aspect-[3/2]");
    expect(html).not.toContain('rel="preload"');
    // Past-edition notice + official source link.
    expect(html).toContain("Programa del 2025.");
    expect(html).toContain('href="https://malgrat.cat/festa-major"');
    expect(html).toContain("Font oficial");
  });

  it("empty current-year town hub shows no past-edition notice", async () => {
    const data = townData(townPlace, [], "2026-07-20");
    const html = renderToStaticMarkup(
      await FestaMajorPageView({
        data,
        locale: "ca",
        now: new Date("2026-07-20T12:00:00Z"),
      }),
    );
    expect(html).not.toContain("Programa del");
  });

  it("counts unique festa days, not editions, in the stats line", async () => {
    const santRoc = ed("sant-roc", "2026-08-10", 3);
    const santNicolau = ed("sant-nicolau", "2026-08-10", 3);
    const details = new Map([
      detail(santRoc, [
        { slug: "roc-1", start: "2026-08-10" },
        { slug: "roc-2", start: "2026-08-10" },
        { slug: "roc-3", start: "2026-08-10" },
      ]),
      detail(santNicolau, [
        { slug: "nic-1", start: "2026-08-10" },
        { slug: "nic-2", start: "2026-08-10" },
        { slug: "nic-3", start: "2026-08-10" },
      ]),
    ]);
    const data = townData(
      townPlace,
      [santRoc, santNicolau],
      "2026-07-20",
      details,
    );
    const html = renderToStaticMarkup(
      await FestaMajorPageView({
        data,
        locale: "ca",
        now: new Date("2026-07-20T12:00:00Z"),
      }),
    );
    expect(html).toContain("1 dia");
    expect(html).not.toContain("2 dies");
  });

  it("SINGLE_EVENT coverage replaces the programme with the single-act card", async () => {
    const tio = ed("festa-major", "2026-12-24", 1, {
      coverageMode: "SINGLE_EVENT",
    });
    const data = townData(
      townPlace,
      [tio],
      "2026-12-01",
      new Map([detail(tio, [{ slug: "cagar-el-tio", start: "2026-12-24" }])]),
    );
    const html = renderToStaticMarkup(
      await FestaMajorPageView({
        data,
        locale: "ca",
        now: new Date("2026-12-01T12:00:00Z"),
      }),
    );
    expect(html).toContain('data-testid="festa-single-event-card"');
    expect(html).not.toContain('data-testid="festa-major-programme"');
  });

  it("INCOMPLETE_AGENDA coverage shows the notice above the programme", async () => {
    const built = townData(
      townPlace,
      [ed("festa-major", "2026-09-23", 6)],
      "2026-09-01",
    );
    const data = {
      ...built,
      town: {
        ...built.town!,
        coverageMode: "INCOMPLETE_AGENDA" as const,
        officialUrl: "https://malgrat.cat/programa",
      },
    };
    const html = renderToStaticMarkup(
      await FestaMajorPageView({
        data,
        locale: "ca",
        now: new Date("2026-09-01T12:00:00Z"),
      }),
    );
    expect(html).toContain('data-testid="festa-incomplete-notice"');
    expect(html).toContain('href="https://malgrat.cat/programa"');
    expect(html).toContain("Obre el programa oficial a malgrat.cat");
    // The acts still render below the notice.
    expect(html).toContain('data-testid="festa-major-programme"');
    expect(html).not.toContain('data-testid="festa-single-event-card"');
  });

  it("puts the active edition first in the programme and the header stats", async () => {
    const hivern = ed("festa-hivern", "2026-02-10", 2, {
      endDate: "2026-02-12",
    });
    const estiu = ed("festa-major", "2026-08-10", 7, {
      endDate: "2026-08-13",
    });
    const data = townData(
      townPlace,
      [hivern, estiu],
      "2026-07-20",
      new Map([
        detail(hivern, [
          { slug: "hiv-1", start: "2026-02-10" },
          { slug: "hiv-2", start: "2026-02-11" },
        ]),
        detail(estiu, [
          { slug: "est-1", start: "2026-08-10" },
          { slug: "est-2", start: "2026-08-11" },
          { slug: "est-3", start: "2026-08-12" },
          { slug: "est-4", start: "2026-08-13" },
        ]),
      ]),
    );
    const html = renderToStaticMarkup(
      await FestaMajorPageView({
        data,
        locale: "ca",
        now: new Date("2026-07-20T12:00:00Z"),
      }),
    );
    const programme = programmeProps.find(
      (p) => p.title === "Programa",
    )!;
    expect(programme.editions![0].key).toBe("festa-major");
    // Header stats describe the primary (August) edition: 4 acts, 4 days.
    expect(html).toContain("4 actes");
    expect(html).toContain("4 dies");
    expect(html).not.toContain("6 actes");
  });
});
