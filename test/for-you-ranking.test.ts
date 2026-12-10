import { describe, expect, it } from "vitest";
import { hasEnoughForYouHistory, rankForYou } from "@utils/for-you-ranking";
import type { ForYouEvent, ForYouHistoryEntry } from "types/for-you";

const NOW = new Date("2026-12-10T10:00:00Z");
const TOWN = { slug: "vic", latitude: 41.93, longitude: 2.254 };
// One degree of latitude is about 111 km, so this is a town 5 km north.
const NEAR = { slug: "near", latitude: 41.975, longitude: 2.254 };
const FAR = { slug: "far", latitude: 42.1, longitude: 2.254 };

function event(
  id: string,
  categories: string[],
  overrides: Partial<ForYouEvent> = {},
): ForYouEvent {
  return {
    id,
    title: `Event ${id}`,
    startDate: "2026-12-15",
    startTime: null,
    endDate: null,
    endTime: null,
    city: { ...TOWN },
    categories: categories.map((slug) => ({ slug })),
    ...overrides,
  };
}

const saved = (id: string, category: string): ForYouHistoryEntry => ({
  id,
  category,
  town: "other",
  savedAt: 1,
});
const viewed = (id: string, category: string): ForYouHistoryEntry => ({
  id,
  category,
  town: "other",
  viewedAt: 1,
});

function rank(overrides: Partial<Parameters<typeof rankForYou>[0]> = {}) {
  return rankForYou({
    sourceEventId: "source",
    town: TOWN,
    history: [saved("saved-music", "musica")],
    townCandidates: [],
    nearbyCandidates: [],
    relatedEvents: [],
    promotedIds: [],
    now: NOW,
    ...overrides,
  });
}

const ids = (result: ReturnType<typeof rank>) =>
  result.cards.map((card) => card.event.id);

describe("hasEnoughForYouHistory", () => {
  it("wants one saved event, or two distinct viewed events, each with a category", () => {
    expect(hasEnoughForYouHistory([saved("a", "musica")])).toBe(true);
    expect(hasEnoughForYouHistory([viewed("a", "musica"), viewed("b", "teatre")])).toBe(true);
    expect(hasEnoughForYouHistory([viewed("a", "musica")])).toBe(false);
    expect(hasEnoughForYouHistory([viewed("a", "musica"), viewed("a", "musica")])).toBe(false);
    expect(hasEnoughForYouHistory([saved("a", "")])).toBe(false);
    expect(hasEnoughForYouHistory([viewed("a", "musica"), viewed("b", "")])).toBe(false);
  });
});

describe("rankForYou", () => {
  it("keeps the current row without a usable history", () => {
    expect(rank({ history: [] })).toMatchObject({ replace: false, reason: "no-history" });
    expect(rank({ history: [viewed("a", "musica")] })).toMatchObject({ reason: "no-history" });
  });

  it("never lets the event on screen recommend itself", () => {
    const result = rank({ history: [viewed("source", "musica"), viewed("a", "musica")] });
    expect(result).toMatchObject({ replace: false, reason: "no-history" });
  });

  it("scores a primary save 4, a secondary save 2, and a view half of each", () => {
    const candidates = [
      event("primary", ["musica"]),
      event("secondary", ["teatre", "musica"]),
      event("none", ["teatre"]),
    ];
    const result = rank({ townCandidates: candidates });
    expect(result.cards.map((card) => [card.event.id, card.points])).toEqual([
      ["primary", 4],
      ["secondary", 2],
    ]);

    const twoViews = rank({
      history: [viewed("a", "musica"), viewed("b", "musica")],
      townCandidates: candidates,
    });
    expect(twoViews.cards.map((card) => [card.event.id, card.points])).toEqual([
      ["primary", 4],
      ["secondary", 2],
    ]);
  });

  it("uses the strongest signal of each earlier event", () => {
    const result = rank({
      history: [{ ...viewed("a", "musica"), savedAt: 2 }],
      townCandidates: [event("primary", ["musica"]), event("second", ["musica"])],
    });
    expect(result.cards[0]).toMatchObject({ points: 4 });
    expect(result.cards[0].drivers[0]).toMatchObject({ signal: "save", level: "primary" });
  });

  it("breaks ties by the current town, then the nearer town, then the sooner date, then the id", () => {
    const result = rank({
      townCandidates: [
        event("town-late", ["musica"], { startDate: "2026-12-20" }),
        event("town-early-b", ["musica"], { startDate: "2026-12-12" }),
        event("town-early-a", ["musica"], { startDate: "2026-12-12" }),
      ],
      nearbyCandidates: [
        event("near-far", ["musica"], { city: { ...FAR } }),
        event("near-close", ["musica"], { city: { ...NEAR } }),
      ],
    });
    expect(ids(result)).toEqual([
      "town-early-a",
      "town-early-b",
      "town-late",
      "near-close",
    ]);
    expect(result.cards[3]).toMatchObject({ km: expect.closeTo(5, 0), inTown: false });
  });

  it("adds nearby candidates only when the town has fewer than four matches", () => {
    const nearby = [event("near", ["musica"], { city: { ...NEAR } })];
    const four = ["a", "b", "c", "d"].map((id) => event(id, ["musica"]));

    const full = rank({ townCandidates: four, nearbyCandidates: nearby });
    expect(full).toMatchObject({ replace: true, localMatches: 4 });
    expect(ids(full)).toEqual(["a", "b", "c", "d"]);

    const three = rank({ townCandidates: four.slice(0, 3), nearbyCandidates: nearby });
    expect(three).toMatchObject({ localMatches: 3 });
    expect(ids(three)).toEqual(["a", "b", "c", "near"]);
  });

  it("counts distinct town events before it asks for nearby candidates", () => {
    const duplicate = (id: string) => event(id, ["musica"], { title: "Cor Jove" });
    const result = rank({
      townCandidates: ["a", "b", "c", "d"].map(duplicate),
      nearbyCandidates: [event("near", ["musica"], { city: { ...NEAR } })],
    });
    expect(result).toMatchObject({ localMatches: 1 });
    expect(ids(result)).toEqual(["a", "near"]);
  });

  it("drops candidates beyond 15 km and candidates without coordinates", () => {
    const result = rank({
      townCandidates: [event("a", ["musica"]), event("b", ["musica"])],
      nearbyCandidates: [
        event("too-far", ["musica"], { city: { slug: "far", latitude: 42.2, longitude: 2.254 } }),
        event("no-coords", ["musica"], { city: { slug: "unknown" } }),
        event("no-town", ["musica"], { city: null }),
      ],
    });
    expect(ids(result)).toEqual(["a", "b"]);
  });

  it("excludes the source event, promoted cards, seen events and ended events", () => {
    const result = rank({
      townCandidates: [
        event("source", ["musica"]),
        event("promoted", ["musica"]),
        event("saved-music", ["musica"]),
        event("ended", ["musica"], { startDate: "2026-12-09", endDate: "2026-12-09" }),
        event("a", ["musica"]),
        event("b", ["musica"]),
      ],
      promotedIds: ["promoted"],
    });
    expect(ids(result)).toEqual(["a", "b"]);
  });

  it("drops a second card with the same title, start day and town", () => {
    const result = rank({
      townCandidates: [
        event("first", ["musica"], { title: "Cor Jove" }),
        event("second", ["musica"], { title: " cor jove " }),
        event("other-day", ["musica"], { title: "Cor Jove", startDate: "2026-12-16" }),
      ],
      nearbyCandidates: [
        event("other-town", ["musica"], { title: "Cor Jove", city: { ...NEAR } }),
      ],
    });
    expect(ids(result)).toEqual(["first", "other-day", "other-town"]);
  });

  it("drops a second card whose title differs only in accents, spacing or punctuation", () => {
    const result = rank({
      townCandidates: [
        event("first", ["musica"], { title: "La Berta del Poblet" }),
        event("second", ["musica"], { title: "Laberta Delpoblet" }),
        event("accented", ["musica"], { title: "Festa de Sant Fruitós" }),
        event("plain", ["musica"], { title: "festa de sant fruitos" }),
        event("other-day", ["musica"], { title: "La Berta del Poblet", startDate: "2026-12-16" }),
      ],
    });
    expect(ids(result)).toEqual(["accented", "first", "other-day"]);
  });

  it("drops a second fill card with the same title, start day and town", () => {
    const result = rank({
      townCandidates: [event("a", ["musica"]), event("b", ["musica"])],
      relatedEvents: [
        event("r1", ["teatre"], { title: "Mercat de Nadal" }),
        event("r2", ["teatre"], { title: "mercat de nadal" }),
        event("r3", ["teatre"]),
      ],
    });
    expect(ids(result)).toEqual(["a", "b", "r1", "r3"]);
  });

  it("keeps the current row with fewer than two matches", () => {
    const result = rank({
      townCandidates: [event("only", ["musica"])],
      relatedEvents: [event("r1", ["teatre"]), event("r2", ["teatre"])],
    });
    expect(result).toMatchObject({ replace: false, reason: "fewer-than-two", cards: [] });
  });

  it("keeps the current row when the proposal does not outscore it", () => {
    const relatedEvents = ["r1", "r2", "r3", "r4"].map((id) => event(id, ["musica"]));
    const result = rank({ townCandidates: relatedEvents, relatedEvents });
    expect(result).toMatchObject({ replace: false, reason: "current-row-stronger" });
  });

  it("fills vacant slots from the current order and preserves its size", () => {
    const relatedEvents = ["r1", "r2", "r3", "r4", "r5", "r6"].map((id) =>
      event(id, ["teatre"]),
    );
    const result = rank({
      townCandidates: [event("a", ["musica"]), event("b", ["musica"])],
      relatedEvents,
    });
    expect(result.replace).toBe(true);
    expect(ids(result)).toEqual(["a", "b", "r1", "r2", "r3", "r4"]);
    expect(result.cards.map((card) => card.existing)).toEqual([
      false,
      false,
      true,
      true,
      true,
      true,
    ]);
  });

  it("lets a row of fewer than four cards grow to the proposed first four", () => {
    const result = rank({
      townCandidates: [event("a", ["musica"]), event("b", ["musica"])],
      relatedEvents: [event("r1", ["teatre"])],
    });
    expect(ids(result)).toEqual(["a", "b", "r1"]);
  });

  it("names the category and signal behind the most points", () => {
    const result = rank({
      history: [saved("s", "musica"), viewed("v1", "familia-i-infants"), viewed("v2", "familia-i-infants")],
      townCandidates: [
        event("a", ["musica"]),
        event("b", ["familia-i-infants"]),
        event("c", ["familia-i-infants"]),
      ],
    });
    expect(result).toMatchObject({ reasonCategory: "familia-i-infants", reasonSignal: "view" });
    expect(result.cards.map((card) => card.event.id)).toEqual(["a", "b", "c"]);
  });

  it("names a category of the cards on screen when no candidate qualifies", () => {
    const result = rank({
      history: [saved("seen", "musica")],
      relatedEvents: [
        event("seen", ["musica"]),
        ...["r1", "r2", "r3", "r4"].map((id) => event(id, ["musica"])),
      ],
    });
    expect(result).toMatchObject({
      replace: true,
      reasonCategory: "musica",
      reasonSignal: "save",
    });
    expect(ids(result)).toEqual(["r1", "r2", "r3", "r4"]);
  });
});
