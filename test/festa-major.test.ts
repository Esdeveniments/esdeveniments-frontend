import { describe, expect, it } from "vitest";
import type { EventSummaryResponseDTO } from "types/api/event";
import type { FestaMajorAct } from "types/festa-major";
import { stripFestaTitlePrefix } from "@utils/festa-major-name";
import type { FestaDetailResponseDTO } from "types/api/festa";
import {
  actCoversFestaDay,
  actHasPage,
  festaDayForInstant,
  festaDayOf,
  getActDisplayState,
  getTimeSlot,
  groupEditionDays,
  isMultiDayAct,
  pickYear,
  selectEditionDayNeighbors,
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

describe("actHasPage", () => {
  it("keeps an act's page for 60 days after it ends", () => {
    const today = "2026-07-20";
    expect(actHasPage({ endDate: "2026-05-21" }, today)).toBe(true);
    expect(actHasPage({ endDate: "2026-05-20" }, today)).toBe(false);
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

describe("selectEditionDayNeighbors", () => {
  const detail = (
    acts: FestaMajorAct[],
    overrides: Partial<FestaDetailResponseDTO> = {},
  ): FestaDetailResponseDTO =>
    ({
      id: 21,
      slug: "festa-major-de-cardedeu",
      name: "Festa Major de Cardedeu",
      acts: acts.map((a) => ({ ...a }) as unknown as FestaDetailResponseDTO["acts"][number]),
      edition: {
        id: 21,
        season: 2026,
        startDate: "2026-12-10",
        endDate: "2026-12-13",
        actCount: acts.length,
        status: "PUBLISHED",
        coverageMode: "PROGRAMME",
      },
      ...overrides,
    }) as FestaDetailResponseDTO;

  it("returns the same festa day's acts, capped at 5, centered on the current", () => {
    const acts = [
      ...Array.from({ length: 8 }, (_, i) =>
        act(`Act ${i}`, "2026-08-15", { startTime: `${10 + i}:00` }),
      ),
    ];
    const current = acts[4];
    const result = selectEditionDayNeighbors(detail(acts), current)!;
    expect(result.festaDay).toBe("2026-08-15");
    expect(result.acts).toHaveLength(5);
    expect(result.acts.map((a: FestaMajorAct) => a.id)).toEqual(
      acts.slice(2, 7).map((a) => a.id),
    );
    expect(result.currentIndex).toBe(2);
    expect(result.dayAnchorId).toBe(
      "festa-festa-major-de-cardedeu-2026-08-15",
    );
    expect(result.editionLabel).toBe("Festa Major de Cardedeu");
    expect(result.editionStart).toBe("2026-12-10");
    expect(result.editionEnd).toBe("2026-12-13");
    expect(result.editionTotalActs).toBe(8);
  });

  it("returns null when the act is alone on its festa day or missing", () => {
    const acts = [act("Only", "2026-08-15"), act("Other", "2026-08-16")];
    expect(selectEditionDayNeighbors(detail(acts), acts[0])).toBeNull();
    expect(
      selectEditionDayNeighbors(
        detail(acts),
        act("Absent", "2026-08-15"),
      ),
    ).toBeNull();
  });

  it("keeps an after-midnight act with the previous night's acts", () => {
    const acts = [
      act("Concert", "2026-08-15", { startTime: "23:30" }),
      act("Afterparty", "2026-08-16", { startTime: "01:00" }),
    ];
    const result = selectEditionDayNeighbors(detail(acts), acts[1])!;
    expect(result.festaDay).toBe("2026-08-15");
    expect(result.acts.map((a: FestaMajorAct) => a.title)).toEqual([
      "Concert",
      "Afterparty",
    ]);
  });

  it("falls back to the act list length when the edition lacks actCount", () => {
    const acts = [act("A", "2026-08-15"), act("B", "2026-08-15")];
    const result = selectEditionDayNeighbors(
      detail(acts, { edition: null }),
      acts[0],
    )!;
    expect(result.editionTotalActs).toBe(2);
    expect(result.editionStart).toBeUndefined();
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
