import { beforeEach, describe, expect, it, vi } from "vitest";
import type { EventSummaryResponseDTO } from "types/api/event";
import type { FestivityListItem } from "types/festivity";
import { fetchWithHmac } from "@lib/api/fetch-wrapper";
import { fetchAllEventPagesExternal } from "@lib/api/events-external";
import { easterSundayYmd } from "@utils/date-helpers";
import {
  buildDirectoryRegionOptions,
  buildDirectorySearchText,
  buildFestivityPageData,
  collectFestivityRegions,
  isThisWeekend,
  festivitiesForTitle,
  festivityPathsFor,
  getFestivityType,
  indexableFestivityPaths,
  isInFestivitySeason,
  normalizeRegionSlug,
  seasonYearOf,
  selectSeasonEvents,
} from "@utils/festivity";

vi.mock("@lib/api/fetch-wrapper", () => ({ fetchWithHmac: vi.fn() }));

const slugsFor = (title: string) =>
  festivitiesForTitle(title).map((type) => type.slug);

describe("festivity matching (real titles)", () => {
  it.each([
    "Fira de Nadal 2025",
    "Nadal Alella -Fira de Nadal i activitats nadalenques",
    "3r Mercat artesà de Nadal del Club Esportiu Can Rafel",
    "Festes nadalenques 2025 - Mercat de Santa Llúcia per la Marató de TV3",
    "Fira de pessebres i ornaments",
    "FIRA DE SANTA LLUCIA",
    "Mercat nadalenc",
    "Fira de l’Avet d’Espinelves",
    "Fira de l'Avet",
    "Fira d'Avets",
    "Fira d’Avets",
    "Fira Tió",
    "Fira del Tió",
  ])("%s is a fira de Nadal", (title) => {
    expect(slugsFor(title)).toEqual(["fires-de-nadal"]);
  });

  it.each([
    "54è Pessebre Vivent d’Osona",
    "PESSEBRE VIVENT Sant Pere",
    "Festes nadalenques 2025 - Pessebre vivent a Rocafort",
    "Pessebres vivents de Catalunya",
  ])("%s is a pessebre vivent", (title) => {
    expect(slugsFor(title)).toEqual(["pessebres-vivents"]);
  });

  it.each([
    "Cavalcada de Reis",
    "Cavalcada de SS.MM. els Reis Mags",
    "Arribada dels Reis d'Orient i cavalcada",
    "Cavalcada de Ses Majestats els Reis d'Orient acompanyats pels emissaris i els patges",
  ])("%s is a cavalcada de Reis", (title) => {
    expect(slugsFor(title)).toEqual(["cavalcades-de-reis"]);
  });

  it.each([
    "Rua de Carnaval conjunta de Vilassar de Mar i Cabrera de Mar",
    "Entrada de la Reina Carnestoltes XLIII, el seu Concubí XXX i els Sèquits",
    "RUA DE CARNESTOLTES  2026",
    "Rua Mortuòria",
    "Vermut Carnavaler 2026",
    "Cavalcada de Carnaval",
  ])("%s is carnaval", (title) => {
    expect(slugsFor(title)).toEqual(["carnaval"]);
  });

  it.each([
    "Nadal al mercat setmanal",
    "Concert de Nadal",
    "Rafa Nadal, l'exposició",
    "Inscripcions Fira Santa Llúcia 2025",
    "RECOLLIDA DELS REGALS QUE SERAN LLIURATS EL DIA DE LA CAVALCADA DE REIS",
    "Carta als Reis",
    "Arribada del Patge Reial",
    "Concurs de pessebres",
    "Fira de Sant Ponç",
    "Hora del conte: 'No riguis del meu avet'",
    "Anem a buscar el Tió",
    "Taller de Carnaval",
    "Inscripcions a la rua de Carnaval",
    '"El Carnaval dels animals", contacontes',
    "Presoners de l'amor, Basel Abbas i Ruanne Abou-Rahme",
  ])("%s is none", (title) => {
    expect(slugsFor(title)).toEqual([]);
  });

  it("gives every matching page for IndexNow, once", () => {
    expect(
      festivityPathsFor([
        { title: "Fira de Nadal i pessebre vivent" },
        { title: "Fira de Nadal" },
        { title: "Concert" },
        null,
      ]),
    ).toEqual(["/fires-de-nadal", "/pessebres-vivents"]);
  });
});

const nadal = getFestivityType("fires-de-nadal");
const carnaval = getFestivityType("carnaval");

describe("easterSundayYmd", () => {
  it.each([
    [2026, "2026-04-05"],
    [2027, "2027-03-28"],
    [2028, "2028-04-16"],
  ])("%i → %s", (year, date) => {
    expect(easterSundayYmd(year)).toBe(date);
  });
});

describe("seasonYearOf", () => {
  it.each([
    ["2026-11-08", 2026],
    ["2026-12-31", 2026],
    ["2027-01-06", 2026],
    ["2027-01-10", 2026],
    ["2027-01-11", 2027],
    ["2027-06-15", 2027],
    ["2027-10-31", 2027],
  ])("%s belongs to the season starting in %i", (date, year) => {
    expect(seasonYearOf(nadal, date)).toBe(year);
  });

  it.each([
    ["2026-03-03", 2026],
    ["2026-03-04", 2027],
    ["2026-12-31", 2027],
    ["2027-02-23", 2027],
  ])("carnaval: %s belongs to %i", (date, year) => {
    expect(seasonYearOf(carnaval, date)).toBe(year);
  });
});

describe("isInFestivitySeason", () => {
  it.each([
    ["2026-10-31", false],
    ["2026-11-01", true],
    ["2026-12-25", true],
    ["2027-01-10", true],
    ["2027-01-11", false],
    ["2027-07-15", false],
  ])("%s → %s", (date, inSeason) => {
    expect(isInFestivitySeason(nadal, date)).toBe(inSeason);
  });

  // Ash Wednesday 2027 is 10 Feb: season 27 Jan–23 Feb, linked from 21 days before.
  it.each([
    ["2027-01-05", false],
    ["2027-01-06", true],
    ["2027-02-23", true],
    ["2027-02-24", false],
  ])("carnaval: %s → %s", (date, inSeason) => {
    expect(isInFestivitySeason(carnaval, date)).toBe(inSeason);
  });
});

let nextId = 0;
const event = (
  title: string,
  startDate: string,
  town = "cardedeu",
  endDate = startDate,
): EventSummaryResponseDTO =>
  ({
    id: ++nextId,
    slug: `event-${nextId}`,
    title,
    startDate,
    endDate,
    startTime: null,
    endTime: null,
    location: "",
    city: { slug: town, name: town },
    region: { slug: "valles-oriental", name: "Vallès Oriental" },
  }) as unknown as EventSummaryResponseDTO;

const fires = getFestivityType("fires-de-nadal");

describe("selectSeasonEvents", () => {
  it("keeps this type's events that start in the window, by start", () => {
    const selected = selectSeasonEvents(
      fires,
      [
        event("Fira de Nadal", "2026-12-13"),
        event("Mercat de Nadal", "2026-11-28", "vic"),
        // Starts before the window, though it runs into it.
        event("Fira de Nadal", "2026-10-30", "olot", "2026-12-24"),
        event("Fira de Nadal", "2027-01-11", "reus"),
        event("Concert de Nadal", "2026-12-20"),
      ],
      2026,
    );
    expect(selected.map(({ act }) => act.citySlug)).toEqual([
      "vic",
      "cardedeu",
    ]);
  });

  it("drops repeats in one town but keeps the same title in two towns", () => {
    const a = event("Fira de Nadal", "2026-12-13", "altafulla");
    const selected = selectSeasonEvents(
      fires,
      [
        a,
        a,
        event("Fira de Nadal", "2026-12-13", "altafulla", "2026-12-14"),
        event("Fira de Nadal", "2026-12-13", "cervello"),
        event("Fira de Nadal", "2026-12-14", "altafulla"),
      ],
      2026,
    );
    expect(
      selected.map(({ act }) => `${act.citySlug} ${act.startDate}`),
    ).toEqual([
      "altafulla 2026-12-13",
      "cervello 2026-12-13",
      "altafulla 2026-12-14",
    ]);
  });
});

const item = (town: string, startDate: string): FestivityListItem => ({
  id: `${town}-${startDate}`,
  slug: `${town}-${startDate}`,
  title: "Fira de Nadal",
  startDate,
  startTime: null,
  endDate: startDate,
  endTime: null,
  location: "",
  citySlug: town,
  cityName: town,
  regionSlug: null,
  regionName: null,
});

describe("buildFestivityPageData", () => {
  const towns = ["a", "b", "c", "d", "e"];

  it("splits this season into upcoming and past, and lists last season's towns with no date yet", () => {
    const data = buildFestivityPageData({
      slug: "fires-de-nadal",
      seasonYear: 2026,
      today: "2026-12-10",
      seasons: {
        current: [
          event("Fira de Nadal", "2026-11-28", "a"),
          event("Fira de Nadal", "2026-12-08", "b", "2026-12-10"),
          event("Fira de Nadal", "2026-12-20", "c"),
        ],
        previous: [
          item("d", "2025-12-14"),
          item("a", "2025-11-29"),
          item("e", "2025-12-06"),
        ],
      },
    });
    expect(data.upcoming.map((e) => e.city?.slug)).toEqual(["b", "c"]);
    expect(data.past.map((e) => e.citySlug)).toEqual(["a"]);
    expect(data.pending.map((e) => e.citySlug)).toEqual(["e", "d"]);
    expect(data.towns).toBe(3);
    expect(data.year).toBe(2026);
    // 3 towns now, 3 last season: not enough.
    expect(data.indexable).toBe(false);
  });

  it("is indexable from last season's towns before this season's are out", () => {
    const data = buildFestivityPageData({
      slug: "cavalcades-de-reis",
      seasonYear: 2026,
      today: "2026-11-08",
      seasons: {
        current: [],
        previous: towns.map((t) => item(t, "2026-01-05")),
      },
    });
    expect(data.year).toBe(2027);
    expect(data.upcoming).toEqual([]);
    expect(data.pending).toHaveLength(5);
    expect(data.indexable).toBe(true);
    expect(indexableFestivityPaths([data, null])).toEqual([
      "/cavalcades-de-reis",
    ]);
  });

  it("is not indexable after a backend failure", () => {
    const failed = buildFestivityPageData({
      slug: "fires-de-nadal",
      seasonYear: 2026,
      today: "2026-11-08",
      seasons: null,
    });
    expect(failed).toMatchObject({ available: false, indexable: false });
  });
});

describe("fetchAllEventPagesExternal", () => {
  const summary = (id: number, startDate: string) => ({
    id: `e${id}`,
    hash: `h${id}`,
    slug: `e${id}`,
    title: "Fira de Nadal",
    isPromoted: false,
    url: "https://example.com",
    description: "",
    imageUrl: "",
    startDate,
    startTime: null,
    endDate: startDate,
    endTime: null,
    location: "Cardedeu",
    visits: 0,
    origin: "MANUAL",
    categories: [],
  });
  // 6 events a day for 30 days: 180, over two pages of 100.
  const days = Array.from(
    { length: 30 },
    (_, i) => `2026-12-${String(i + 1).padStart(2, "0")}`,
  );
  const dataset = days.flatMap((day, d) =>
    Array.from({ length: 6 }, (_, i) => summary(d * 6 + i, day)),
  );
  // Like the backend with from/to (Esdeveniments/esdeveniments-backend#63):
  // every response comes back in a new random order.
  const shuffledBackend = (events: ReturnType<typeof summary>[]) =>
    vi.mocked(fetchWithHmac).mockImplementation(async (url) => {
      const q = new URL(String(url)).searchParams;
      const [from, to] = [q.get("from"), q.get("to")];
      const page = Number(q.get("page"));
      const size = Number(q.get("size"));
      const rows = events
        .filter((e) => !from || !to || (e.startDate >= from && e.startDate <= to))
        .map((e) => ({ e, r: Math.random() }))
        .sort((a, b) => a.r - b.r)
        .map(({ e }) => e);
      return Response.json({
        content: rows.slice(page * size, (page + 1) * size),
        currentPage: page,
        pageSize: size,
        totalElements: rows.length,
        totalPages: Math.ceil(rows.length / size),
        last: (page + 1) * size >= rows.length,
      });
    });

  beforeEach(() => {
    vi.mocked(fetchWithHmac).mockReset();
  });

  it("gets every event of a date range despite the random order", async () => {
    shuffledBackend(dataset);
    const result = await fetchAllEventPagesExternal(
      { term: "fira", from: "2026-12-01", to: "2026-12-30" },
      { maxRequests: 30 },
    );
    expect(result.complete).toBe(true);
    expect(result.events).toHaveLength(180);
    expect(new Set(result.events.map((e) => e.id)).size).toBe(180);
    expect(vi.mocked(fetchWithHmac).mock.calls[0][1]).toMatchObject({
      skipConnection: true,
    });
  });

  it("makes one request when the range fits in a page", async () => {
    shuffledBackend(dataset);
    const result = await fetchAllEventPagesExternal(
      { term: "fira", from: "2026-12-01", to: "2026-12-05" },
      { maxRequests: 30 },
    );
    expect(result).toMatchObject({ complete: true });
    expect(result.events).toHaveLength(30);
    expect(fetchWithHmac).toHaveBeenCalledTimes(1);
  });

  it("pages a single day that overflows and says when events are missing", async () => {
    const busyDay = Array.from({ length: 120 }, (_, i) =>
      summary(i, "2026-12-08"),
    );
    shuffledBackend(busyDay);
    const result = await fetchAllEventPagesExternal(
      { term: "fira", from: "2026-12-08", to: "2026-12-08" },
      { maxRequests: 30 },
    );
    expect(fetchWithHmac).toHaveBeenCalledTimes(2);
    expect(result.complete).toBe(result.events.length === 120);
  });

  it("stops at the request cap and says the result is incomplete", async () => {
    shuffledBackend(dataset);
    const result = await fetchAllEventPagesExternal(
      { term: "fira", from: "2026-12-01", to: "2026-12-30" },
      { maxRequests: 2 },
    );
    expect(result.complete).toBe(false);
    expect(fetchWithHmac).toHaveBeenCalledTimes(2);
  });

  it("throws on a failed request instead of returning a partial list", async () => {
    shuffledBackend(dataset);
    const backend = vi.mocked(fetchWithHmac).getMockImplementation()!;
    vi.mocked(fetchWithHmac).mockImplementation(async (url, init) =>
      new URL(String(url)).searchParams.get("from") === "2026-12-01" &&
      new URL(String(url)).searchParams.get("to") !== "2026-12-30"
        ? new Response("", { status: 503 })
        : backend(url, init),
    );
    await expect(
      fetchAllEventPagesExternal(
        { term: "fira", from: "2026-12-01", to: "2026-12-30" },
        { maxRequests: 30 },
      ),
    ).rejects.toThrow("HTTP 503");
  });
});

const ev = (
  startDate: string,
  endDate: string | null,
): Pick<EventSummaryResponseDTO, "startDate" | "endDate"> => ({
  startDate,
  endDate,
});

describe("isThisWeekend", () => {
  // 2026-12-10 is a Thursday; that weekend runs Friday 11 to Sunday 13.
  const thursday = "2026-12-10";
  const saturday = "2026-12-12";

  it.each([
    ["2026-12-11", true],
    ["2026-12-12", true],
    ["2026-12-13", true],
    ["2026-12-10", false],
    ["2026-12-14", false],
  ])("single-day event on %s (endDate null) is %s", (start, expected) => {
    expect(isThisWeekend(ev(start, null), thursday)).toBe(expected);
  });

  it("treats endDate equal to startDate like a single day", () => {
    expect(isThisWeekend(ev("2026-12-12", "2026-12-12"), thursday)).toBe(true);
    expect(isThisWeekend(ev("2026-12-15", "2026-12-15"), thursday)).toBe(false);
  });

  it("falls back to startDate on corrupt endDate < startDate", () => {
    expect(isThisWeekend(ev("2026-12-12", "2026-12-01"), thursday)).toBe(true);
    expect(isThisWeekend(ev("2026-12-15", "2026-12-01"), thursday)).toBe(false);
  });

  it("matches a multi-day event spanning the weekend", () => {
    expect(isThisWeekend(ev("2026-12-13", "2027-01-10"), thursday)).toBe(true);
    expect(isThisWeekend(ev("2026-12-08", "2026-12-12"), thursday)).toBe(true);
  });

  it("misses a multi-day event ending Thursday", () => {
    expect(isThisWeekend(ev("2026-12-08", "2026-12-10"), thursday)).toBe(false);
  });

  it("misses a multi-day event starting the Monday after", () => {
    expect(isThisWeekend(ev("2026-12-14", "2026-12-20"), thursday)).toBe(false);
  });

  it("on Saturday drops a Friday-only event and keeps a Fri-Sun one", () => {
    expect(isThisWeekend(ev("2026-12-11", null), saturday)).toBe(false);
    expect(isThisWeekend(ev("2026-12-11", "2026-12-13"), saturday)).toBe(true);
    expect(isThisWeekend(ev("2026-12-12", null), saturday)).toBe(true);
  });

  it("reads ISO timestamps with an offset in Madrid time", () => {
    // Friday 00:30 in Madrid.
    expect(isThisWeekend(ev("2026-12-10T23:30:00Z", null), thursday)).toBe(true);
    // Monday 00:30 in Madrid.
    expect(isThisWeekend(ev("2026-12-13T23:30:00Z", null), thursday)).toBe(false);
  });
});

describe("directory region options", () => {
  const tagged = (
    regionSlug: string | null,
    regionName: string | null,
  ): FestivityListItem => ({
    ...item("town", "2026-12-12"),
    regionSlug,
    regionName,
  });

  it("unions regions across upcoming, pending and past", () => {
    const upcoming = [
      { region: { slug: "maresme", name: "Maresme" } },
      { region: { slug: "valles", name: "Vallès" } },
      { region: { slug: "maresme", name: "Maresme" } },
    ] as unknown as EventSummaryResponseDTO[];
    const data = {
      upcoming,
      pending: [tagged("selva", "Selva")],
      past: [tagged("maresme", "Maresme"), tagged("osona", "Osona")],
    };
    expect(collectFestivityRegions(data)).toEqual([
      { slug: "maresme", name: "Maresme", count: 3 },
      { slug: "osona", name: "Osona", count: 1 },
      { slug: "selva", name: "Selva", count: 1 },
      { slug: "valles", name: "Vallès", count: 1 },
    ]);
  });

  it("skips regionless items so no blank option is produced", () => {
    const options = buildDirectoryRegionOptions([
      tagged(null, null),
      tagged("  ", "Maresme"),
      tagged("maresme", " "),
      tagged("maresme", "Maresme"),
    ]);
    expect(options).toEqual([
      { slug: "maresme", name: "Maresme", count: 1 },
    ]);
  });
});

describe("buildDirectorySearchText", () => {
  it("normalizes accents, trims and joins parts", () => {
    expect(buildDirectorySearchText("  Mataró ", null, "Premià de Dalt")).toBe(
      "mataro premia de dalt",
    );
    expect(buildDirectorySearchText("Mataró", "Fira de Santa Llúcia")).toBe(
      "mataro fira de santa llucia",
    );
    expect(buildDirectorySearchText(null, undefined)).toBe("");
  });

  it("strips HTML tags and decodes entities", () => {
    expect(buildDirectorySearchText("<b>Fira</b> d&#39;Avet &amp; Tió")).toBe(
      "fira d'avet & tio",
    );
  });
});

describe("normalizeRegionSlug", () => {
  it("trims and turns nullish into an empty string", () => {
    expect(normalizeRegionSlug("  maresme ")).toBe("maresme");
    expect(normalizeRegionSlug(null)).toBe("");
    expect(normalizeRegionSlug(undefined)).toBe("");
    expect(normalizeRegionSlug("")).toBe("");
  });
});
