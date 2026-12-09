import { describe, expect, it } from "vitest";
import type { EventSummaryResponseDTO } from "types/api/event";
import type { FestaMajorAct } from "types/festa-major";
import {
  consolidateKeys,
  extractFestaName,
  isFestaMajorTitle,
  stripFestaTitlePrefix,
} from "@utils/festa-major-name";
import {
  actCoversFestaDay,
  actHasPage,
  dedupeActs,
  festaDayForInstant,
  festaDayOf,
  getActDisplayState,
  getTimeSlot,
  groupEditionDays,
  groupEditions,
  isMultiDayAct,
  mainEdition,
  pickYear,
  selectSameDayNeighbors,
  summarizeEdition,
  toFestaMajorAct,
} from "@utils/festa-major";

let nextId = 0;
const act = (
  title: string,
  startDate: string,
  extra: Partial<FestaMajorAct> = {},
): FestaMajorAct => ({
  id: String(++nextId),
  slug: `act-${nextId}`,
  title,
  startDate,
  startTime: null,
  endDate: startDate,
  endTime: null,
  location: "",
  ...extra,
});

describe("extractFestaName", () => {
  it.each([
    [
      "Festa major Sant Roc: concert",
      "Malgrat de Mar",
      "sant-roc",
      "Festa Major de Sant Roc",
    ],
    [
      "Correfoc - Festa Major del Gòtic de Barcelona",
      "Barcelona",
      "gotic",
      "Festa Major del Gòtic",
    ],
    [
      "Festa Major de la Marina",
      "Barcelona",
      "marina",
      "Festa Major de la Marina",
    ],
    ["Festa Major d’Hivern - Ball", "Begues", "hivern", "Festa Major d'Hivern"],
    ["Festa Major Petita: sardanes", "Begues", "petita", "Festa Major Petita"],
    [
      "Festa Major de Sant Esteve del Coll",
      "Llinars del Vallès",
      "sant-esteve-del-coll",
      "Festa Major de Sant Esteve del Coll",
    ],
    [
      "Festa Major de River Park 2025 - Havaneres",
      "Pont de Vilomara",
      "river-park",
      "Festa Major de River Park",
    ],
    [
      "FESTA MAJOR Sant Andreu",
      "Sant Pol",
      "sant-andreu",
      "Festa Major de Sant Andreu",
    ],
    ["Festa Major Horta", "Barcelona", "horta", "Festa Major d'Horta"],
    [
      '"Festa Major Font d\'en Fargues"',
      "Barcelona",
      "font-d-en-fargues",
      "Festa Major de Font d'en Fargues",
    ],
    [
      "Festa Major de Ca n'Olivella",
      "Olesa de Bonesvalls",
      "ca-n-olivella",
      "Festa Major de Ca n'Olivella",
    ],
    [
      "Festa Major de St. Salvador",
      "El Brull",
      "sant-salvador",
      "Festa Major de Sant Salvador",
    ],
    [
      "FESTA MAJOR DEL BARRI DE L'ESTALVI",
      "Cardedeu",
      "barri-de-l-estalvi",
      "Festa Major del Barri de l'Estalvi",
    ],
    [
      "FESTA MAJOR DE SANT MARTÍ SESCORTS 2026",
      "L'Esquirol",
      "sant-marti-sescorts",
      "Festa Major de Sant Martí Sescorts",
    ],
    [
      "FESTA MAJOR DE CAL ROSAL",
      "Olvan",
      "cal-rosal",
      "Festa Major de Cal Rosal",
    ],
    [
      "FESTA MAJOR DE SANT ROC AMB LA COBLA",
      "Begues",
      "sant-roc",
      "Festa Major de Sant Roc",
    ],
  ])("%s → %s", (title, town, key, label) => {
    expect(extractFestaName(title, town)).toEqual({ key, label });
  });

  it.each([
    ["Festa Major 2026 - Pregó", "Pont de Vilomara"],
    ["Festa Major - Concert", "Begues"],
    ["Festa Major: programa", "Begues"],
    ["Concert de Festa Major", "Barcelona"],
    ["Dates de festa major", "Barcelona"],
    ["La Mercè - Festa Major de Barcelona", "Barcelona"],
    ["Festa Major de maig de Rocafort", "Pont de Vilomara"],
    ["Festa Major del Masnou", "El Masnou"],
    ["Festa Major de l'Hospitalet", "L'Hospitalet de Llobregat"],
    ["Festa Major de Sant Quirze", "Sant Quirze del Vallès"],
    ["Festa Major Jove de Begues", "Begues"],
    ["Festa Major Infantil", "Begues"],
    ["4a Festa Major Musical de la Coral de Sant Medir 2026", "Barcelona"],
    ["Festa Majorca", "Begues"],
    ["Festa Major de Sant Joan Concert Banda Municipal Gran", "Begues"],
    ["Pregó de festa major a Sant Pol", "Sant Pol"],
    ["FESTA MAJOR Concert d'Estoparte", "Taradell"],
    ["Festa Major de Sèniors", "Caldes d'Estrac"],
    ["FESTA MAJOR DE TORDERA", "Tordera"],
    ["FESTA MAJOR D'OLVAN : Tir al Plat", "Olvan"],
    ["FESTA MAJOR AMB LA COBLA MONTGRINS", "Celrà"],
    ["SOPAR DE FESTA MAJOR DE NENS I NENES", "Santpedor"],
    ["FESTA MAJOR MERCÈ", "Vallgorguina"],
    ["FESTA MAJOR L'ENVELAT de la Plaça de les Eres", "Taradell"],
  ])("%s is the town's own festa", (title, town) => {
    expect(extractFestaName(title, town)).toEqual({ key: "", label: null });
  });

  it("ignores accents before the term", () => {
    expect(
      extractFestaName("Pregó i cercavila · Festa Major de Gràcia", "Barcelona")
        .key,
    ).toBe("gracia");
  });
});

describe("isFestaMajorTitle", () => {
  it("matches the term in any case", () => {
    expect(isFestaMajorTitle("Pregó de FESTA MAJOR")).toBe(true);
    expect(isFestaMajorTitle("Festes de tardor")).toBe(false);
  });
});

describe("consolidateKeys", () => {
  it("folds keys that extend a shorter one", () => {
    const map = consolidateKeys([
      "sant-roc",
      "sant-roc-concert",
      "sant-nicolau",
      "",
    ]);
    expect(map.get("sant-roc-concert")).toBe("sant-roc");
    expect(map.get("sant-nicolau")).toBe("sant-nicolau");
    expect(map.has("")).toBe(false);
  });
});

describe("toFestaMajorAct", () => {
  const base = {
    id: "abc",
    slug: "pregó",
    title: "Festa Major: Rock &amp; Roll",
    startDate: "2026-08-15",
    startTime: "22:00",
    endDate: "2026-08-14",
    endTime: null,
    location: "Plaça",
  } as EventSummaryResponseDTO;

  it("decodes entities and fixes an end before the start", () => {
    expect(toFestaMajorAct(base)).toMatchObject({
      title: "Festa Major: Rock & Roll",
      endDate: "2026-08-15",
    });
  });

  it("keeps only the venue, without the town and region", () => {
    const placed = {
      ...base,
      city: { name: "Cardedeu" },
      region: { name: "Vallès Oriental" },
    } as EventSummaryResponseDTO;
    expect(
      toFestaMajorAct({
        ...placed,
        location: "Plaça de la Creu, Cardedeu, Vallès Oriental",
      })?.location,
    ).toBe("Plaça de la Creu");
    expect(
      toFestaMajorAct({ ...placed, location: "Cardedeu, Cardedeu, Vallès Oriental" })
        ?.location,
    ).toBe("");
  });

  it("drops events without a date or slug", () => {
    expect(toFestaMajorAct({ ...base, startDate: "" })).toBeNull();
    expect(toFestaMajorAct({ ...base, slug: "" })).toBeNull();
  });

  it("keeps the image only when there is one", () => {
    expect(
      toFestaMajorAct({ ...base, imageUrl: "https://x/a.jpg" }),
    ).toMatchObject({
      imageUrl: "https://x/a.jpg",
    });
    expect(toFestaMajorAct({ ...base, imageUrl: "  " })).not.toHaveProperty(
      "imageUrl",
    );
  });
});

describe("summarizeEdition", () => {
  it("takes the first act's image and drops the acts", () => {
    const edition = {
      key: "",
      label: null,
      start: "2026-08-14",
      end: "2026-08-16",
      acts: [
        act("Pregó", "2026-08-14"),
        act("Concert", "2026-08-15", { imageUrl: "https://x/poster.jpg" }),
        act("Correfoc", "2026-08-16", { imageUrl: "https://x/other.jpg" }),
      ],
    };
    expect(summarizeEdition(edition)).toEqual({
      key: "",
      label: null,
      start: "2026-08-14",
      end: "2026-08-16",
      count: 3,
      imageUrl: "https://x/poster.jpg",
    });
    expect(
      summarizeEdition({ ...edition, acts: [act("Pregó", "2026-08-14")] }),
    ).not.toHaveProperty("imageUrl");
  });
});

describe("dedupeActs", () => {
  it("drops repeated ids and the same title at the same start", () => {
    const a = act("Pregó", "2026-08-14", { startTime: "20:00" });
    const sameId = { ...a, title: "Other" };
    const scrapedTwice = act("PREGÓ", "2026-08-14", { startTime: "20:00" });
    const otherDay = act("Pregó", "2026-08-15", { startTime: "20:00" });
    expect(dedupeActs([a, sameId, scrapedTwice, otherDay])).toEqual([
      a,
      otherDay,
    ]);
  });

  it("keeps the same copy in any order: the later end, then the lower id", () => {
    const withEnd = act("Festa Major de Lleida", "2026-05-08", {
      id: "2",
      endDate: "2026-05-11",
    });
    const noEnd = act("FESTA MAJOR DE LLEIDA", "2026-05-08", { id: "1" });
    expect(dedupeActs([withEnd, noEnd])).toEqual([withEnd]);
    expect(dedupeActs([noEnd, withEnd])).toEqual([withEnd]);
  });
});

describe("actHasPage", () => {
  it("keeps an act's page for 60 days after it ends", () => {
    const today = "2026-07-20";
    expect(actHasPage({ endDate: "2026-05-21" }, today)).toBe(true);
    expect(actHasPage({ endDate: "2026-05-20" }, today)).toBe(false);
  });
});

describe("groupEditions", () => {
  it("separates two named festes of one town", () => {
    const editions = groupEditions(
      [
        act("Festa major Sant Roc: pregó", "2026-08-14"),
        act("Festa major Sant Roc: concert", "2026-08-16"),
        act("Festa major Sant Nicolau: missa", "2026-12-06"),
      ],
      "Malgrat de Mar",
    );
    expect(editions.map((e) => [e.key, e.start, e.end, e.acts.length])).toEqual(
      [
        ["sant-roc", "2026-08-14", "2026-08-16", 2],
        ["sant-nicolau", "2026-12-06", "2026-12-06", 1],
      ],
    );
  });

  it("puts unnamed acts in the one named festa that covers their date", () => {
    const editions = groupEditions(
      [
        act("Festa Major de Gràcia: pregó", "2026-08-15"),
        act("Festa Major de Gràcia: castells", "2026-08-21"),
        act("Concert de Festa Major", "2026-08-18"),
      ],
      "Barcelona",
    );
    expect(editions).toHaveLength(1);
    expect(editions[0].acts).toHaveLength(3);
  });

  it("keeps unnamed acts apart when two named festes overlap", () => {
    const editions = groupEditions(
      [
        act("Festa Major de Gràcia: pregó", "2026-08-15"),
        act("Festa Major de Gràcia: castells", "2026-08-21"),
        act("Festa Major de Sants: pregó", "2026-08-20"),
        act("Festa Major de Sants: correfoc", "2026-08-26"),
        act("Dates de festa major", "2026-08-20"),
      ],
      "Barcelona",
    );
    expect(editions.map((e) => e.key).sort()).toEqual(["", "gracia", "sants"]);
  });

  it("splits unnamed acts far apart in time", () => {
    const editions = groupEditions(
      [
        act("Festa Major - Pregó", "2026-01-17"),
        act("Festa Major - Concert", "2026-07-10"),
        act("Festa Major - Ball", "2026-07-12"),
      ],
      "Begues",
    );
    expect(editions.map((e) => [e.key, e.start, e.acts.length])).toEqual([
      ["", "2026-01-17", 1],
      ["", "2026-07-10", 2],
    ]);
    expect(mainEdition(editions)?.start).toBe("2026-07-10");
  });

  it("doesn't chain a city's unnamed acts into a festa of months", () => {
    const dates = [
      "08-14",
      "08-22",
      "09-04",
      "09-16",
      "10-02",
      "10-12",
      "10-17",
    ];
    const editions = groupEditions(
      [
        ...dates.map((d) => act("Concert de Festa Major", `2026-${d}`)),
        act("Dates de festa major", "2026-10-30"),
        act("Festa Major Alternativa", "2026-11-12", { endDate: "2026-11-15" }),
      ],
      "Barcelona",
    );
    expect(editions.map((e) => [e.start, e.end])).toEqual([
      ["2026-08-14", "2026-09-04"],
      ["2026-09-16", "2026-09-16"],
      ["2026-10-02", "2026-10-30"],
      ["2026-11-12", "2026-11-15"],
    ]);
  });

  it("doesn't stretch a festa with a long exhibition", () => {
    const [edition] = groupEditions(
      [
        act("Festa Major: exposició", "2026-07-01", { endDate: "2026-09-30" }),
        act("Festa Major: pregó", "2026-07-03"),
      ],
      "Begues",
    );
    expect(edition.end).toBe("2026-07-03");
  });

  it("returns nothing for no acts", () => {
    expect(groupEditions([], "Begues")).toEqual([]);
    expect(mainEdition([])).toBeNull();
  });
});

describe("pickYear", () => {
  it.each([
    [0, 30, 2026],
    [2, 30, 2026],
    [5, 30, 2027],
    [2, 2, 2027],
    [1, 0, 2027],
    [0, 0, 2027],
  ])("%i acts this year, %i last year → %i", (current, previous, year) => {
    expect(pickYear(2027, current, previous)).toEqual({
      currentYear: 2027,
      year,
      isCurrentYear: year === 2027,
    });
  });
});

describe("festa day helpers", () => {
  it("festaDayOf rolls after-midnight acts back to the night before", () => {
    expect(festaDayOf({ startDate: "2026-08-16", startTime: "01:30" })).toBe(
      "2026-08-15",
    );
    expect(festaDayOf({ startDate: "2026-08-16", startTime: "05:59" })).toBe(
      "2026-08-15",
    );
    expect(festaDayOf({ startDate: "2026-08-16", startTime: "06:00" })).toBe(
      "2026-08-16",
    );
    expect(festaDayOf({ startDate: "2026-08-16", startTime: "23:00" })).toBe(
      "2026-08-16",
    );
    expect(festaDayOf({ startDate: "2026-08-16", startTime: null })).toBe(
      "2026-08-16",
    );
    expect(festaDayOf({ startDate: "2026-08-16", startTime: "00:00" })).toBe(
      "2026-08-16",
    );
  });

  it("festaDayForInstant rolls Madrid instants before 06:00 back a day", () => {
    // 02:00 CEST on Aug 16 = 00:00 UTC.
    expect(festaDayForInstant(new Date("2026-08-16T00:00:00Z"))).toBe(
      "2026-08-15",
    );
    // 04:30 CEST = 02:30 UTC → still the 15th's festa day.
    expect(festaDayForInstant(new Date("2026-08-16T02:30:00Z"))).toBe(
      "2026-08-15",
    );
    // 06:30 CEST = 04:30 UTC → the 16th.
    expect(festaDayForInstant(new Date("2026-08-16T04:30:00Z"))).toBe(
      "2026-08-16",
    );
    // 20:00 CET in January = 19:00 UTC → same day.
    expect(festaDayForInstant(new Date("2026-01-10T19:00:00Z"))).toBe(
      "2026-01-10",
    );
  });

  it("getTimeSlot buckets by hour; untimed is the empty slot", () => {
    expect(getTimeSlot(null)).toBe("");
    expect(getTimeSlot("00:00")).toBe("");
    expect(getTimeSlot("01:30")).toBe("nit");
    expect(getTimeSlot("10:00")).toBe("mati");
    expect(getTimeSlot("17:00")).toBe("tarda");
    expect(getTimeSlot("21:00")).toBe("vespre");
    expect(getTimeSlot("23:00")).toBe("vespre");
  });
});

describe("stripFestaTitlePrefix", () => {
  it.each([
    ["Festa Major 2026: Pregó", "Pregó"],
    ["Festa Major - Concert", "Concert"],
    ["Festa Major de Sant Roc: Correfoc", "Correfoc"],
    ["FESTA MAJOR D'HIVERN – Ball", "Ball"],
    ["Festa Major — Sopar", "Sopar"],
    ["Festa Major: cine", "Cine"],
    ["Festa Major de Puig-reig: Cercavila", "Cercavila"],
  ])("%s → %s", (title, expected) => {
    expect(stripFestaTitlePrefix(title)).toBe(expected);
  });

  it.each([
    "Festa Major de Sant Roc",
    "Festa Major de Puig-reig",
    "Festa Major 2026",
    "Festa Major - ok",
    "Concert de Festa Major",
    "Festa Major: x",
    "Festa Major: ...",
    "Sardanes",
  ])("keeps %s unchanged", (title) => {
    expect(stripFestaTitlePrefix(title)).toBe(title);
  });
});

describe("actCoversFestaDay / groupEditionDays", () => {
  const edition = {
    key: "",
    label: null,
    start: "2026-08-14",
    end: "2026-08-17",
    acts: [
      act("Expo", "2026-08-14", { endDate: "2026-08-16" }),
      act("Concert", "2026-08-15", { startTime: "22:00" }),
      act("Afterparty", "2026-08-16", {
        startTime: "01:00",
        endTime: "03:00",
        endDate: "2026-08-16",
      }),
      act("Sunday market", "2026-08-16", { endDate: "2026-08-16" }),
    ],
  };

  it("multi-day acts appear under 'also' on covered days", () => {
    const groups = groupEditionDays(edition);
    const day15 = groups.find((g) => g.day === "2026-08-15")!;
    expect(day15.also.map((a) => a.title)).toEqual(["Expo"]);
    const day16 = groups.find((g) => g.day === "2026-08-16")!;
    expect(day16.also.map((a) => a.title)).toEqual(["Expo"]);
    // Expo's last day itself: it covers the morning of the 16th.
    expect(isMultiDayAct(edition.acts[0])).toBe(true);
  });

  it("an act ending at 00:00 on its end date covers nothing that day", () => {
    const act0 = act("Parade", "2026-08-14", {
      endDate: "2026-08-16",
      endTime: "00:00",
    });
    expect(actCoversFestaDay(act0, "2026-08-16")).toBe(false);
    expect(actCoversFestaDay(act0, "2026-08-15")).toBe(true);
    expect(isMultiDayAct(act0)).toBe(true);
  });

  it("after-midnight acts stay on the previous festa day", () => {
    const groups = groupEditionDays(edition);
    const day15 = groups.find((g) => g.day === "2026-08-15")!;
    expect(day15.acts.map((a) => a.title)).toContain("Afterparty");
    const day16 = groups.find((g) => g.day === "2026-08-16")!;
    expect(day16.acts.map((a) => a.title)).not.toContain("Afterparty");
    expect(
      groups.map((g) => g.anchorId),
    ).toContain("festa-major-2026-08-15");
  });
});

describe("getActDisplayState", () => {
  const now = new Date("2026-08-15T20:00:00Z"); // 22:00 CEST

  it("live only when a real end time is known", () => {
    const concert = act("Concert", "2026-08-15", {
      startTime: "20:00",
      endTime: "23:00",
    });
    expect(getActDisplayState(concert, now)).toBe("live");
  });

  it("started when running without a usable end time", () => {
    const fair = act("Fira", "2026-08-15", {
      startTime: "18:00",
      endTime: null,
    });
    expect(getActDisplayState(fair, now)).toBe("started");
    const midnightEnd = act("Ball", "2026-08-15", {
      startTime: "18:00",
      endDate: "2026-08-16",
      endTime: "00:00",
    });
    expect(getActDisplayState(midnightEnd, now)).toBe("started");
  });

  it("untimed all-day acts are never 'live'", () => {
    const expo = act("Expo", "2026-08-15", { endDate: "2026-08-20" });
    expect(getActDisplayState(expo, now)).toBe("upcoming");
  });

  it("past and upcoming map through", () => {
    const done = act("Old", "2026-08-14", { startTime: "20:00", endTime: "21:00" });
    expect(getActDisplayState(done, now)).toBe("past");
    const next = act("Next", "2026-08-16", { startTime: "20:00" });
    expect(getActDisplayState(next, now)).toBe("upcoming");
  });
});

describe("selectSameDayNeighbors", () => {
  it("returns the same festa day's acts, capped at 5, centered on the current", () => {
    const acts = [
      ...Array.from({ length: 8 }, (_, i) =>
        act(`Act ${i}`, "2026-08-15", { startTime: `${10 + i}:00` }),
      ),
    ];
    const current = acts[4];
    const result = selectSameDayNeighbors(acts, current, "Cardedeu")!;
    expect(result.festaDay).toBe("2026-08-15");
    expect(result.acts).toHaveLength(5);
    expect(result.acts.map((a) => a.id)).toEqual(
      acts.slice(2, 7).map((a) => a.id),
    );
    expect(result.currentIndex).toBe(2);
  });

  it("returns null when the act is alone on its festa day", () => {
    const acts = [
      act("Only", "2026-08-15"),
      act("Other", "2026-08-16"),
    ];
    expect(selectSameDayNeighbors(acts, acts[0], "Cardedeu")).toBeNull();
  });

  it("does not mix acts from an overlapping named festa", () => {
    const acts = [
      act("Festa Major de Sant Roc: Pregó", "2026-08-15", {
        startTime: "19:00",
      }),
      act("Festa Major de Sant Roc: Correfoc", "2026-08-15", {
        startTime: "22:00",
      }),
      act("Festa Major del Gòtic: Concert", "2026-08-15", {
        startTime: "21:00",
      }),
      act("Festa Major del Gòtic: Ball", "2026-08-15", { startTime: "23:00" }),
    ];
    const result = selectSameDayNeighbors(acts, acts[2], "Barcelona")!;
    expect(result.editionLabel).toBe("Festa Major del Gòtic");
    expect(result.acts.map((a) => a.title)).toEqual([
      "Festa Major del Gòtic: Concert",
      "Festa Major del Gòtic: Ball",
    ]);
  });

  it("keeps an after-midnight act with the previous night's acts", () => {
    const acts = [
      act("Concert", "2026-08-15", { startTime: "23:30" }),
      act("Afterparty", "2026-08-16", { startTime: "01:00" }),
    ];
    const result = selectSameDayNeighbors(acts, acts[1], "Cardedeu")!;
    expect(result.festaDay).toBe("2026-08-15");
    expect(result.acts.map((a) => a.title)).toEqual([
      "Concert",
      "Afterparty",
    ]);
  });
});

describe("toFestaMajorAct url", () => {
  const base = {
    id: "u1",
    slug: "act",
    title: "Festa Major: Act",
    startDate: "2026-08-15",
    endDate: "2026-08-15",
  } as EventSummaryResponseDTO;

  it("keeps safe http(s) urls and drops the rest", () => {
    expect(
      toFestaMajorAct({ ...base, url: "https://ajuntament.cat/festa" } as EventSummaryResponseDTO),
    ).toMatchObject({ url: "https://ajuntament.cat/festa" });
    expect(
      toFestaMajorAct({ ...base, url: "http://x.cat" } as EventSummaryResponseDTO),
    ).toMatchObject({ url: "http://x.cat" });
    expect(
      toFestaMajorAct({ ...base, url: "javascript:alert(1)" } as EventSummaryResponseDTO),
    ).not.toHaveProperty("url");
    expect(
      toFestaMajorAct({ ...base, url: "  " } as EventSummaryResponseDTO),
    ).not.toHaveProperty("url");
  });
});
