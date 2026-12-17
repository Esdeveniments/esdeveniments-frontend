import { describe, expect, it } from "vitest";
import type { EventSummaryResponseDTO } from "types/api/event";
import {
  classifyHomepageEventTier,
  hasCleanShowcaseTitle,
  isShowcaseExcludedCategory,
  selectCategoryHomepageEvents,
  selectDynamicHomepageTerritories,
  selectHomepageCuratedSections,
  selectPopularHomepageEvents,
} from "@utils/homepage-curation";

function makeEvent(
  overrides: Partial<EventSummaryResponseDTO> = {},
): EventSummaryResponseDTO {
  return {
    id: "evt-1",
    hash: "hash-1",
    slug: "sample-event",
    title: "Concert de jazz al teatre",
    isPromoted: false,
    url: "https://example.com/e",
    description: "Desc",
    imageUrl: "https://example.com/photo.jpg",
    startDate: "2099-01-01",
    startTime: "20:00",
    endDate: "2099-01-01",
    endTime: "22:00",
    location: "Girona",
    visits: 50,
    origin: "SCRAPE",
    categories: [{ id: 1, name: "Música", slug: "musica" }],
    ...overrides,
  };
}

describe("homepage-curation", () => {
  it("flags serveis-municipals as excluded from primary showcase tiers", () => {
    const mobileBank = makeEvent({
      id: "bank",
      title: "Banca Mòbil - Caixabank",
      categories: [
        { id: 9, name: "Serveis municipals", slug: "serveis-municipals" },
      ],
    });
    expect(isShowcaseExcludedCategory(mobileBank)).toBe(true);
    expect(classifyHomepageEventTier(mobileBank)).toBe(3);
  });

  it("identifies clean titles vs ALL-CAPS, generic, overly long, or scraper boilerplate", () => {
    expect(hasCleanShowcaseTitle("Fira de Nadal de Mataró")).toBe(true);
    expect(hasCleanShowcaseTitle("DJ Set al pati")).toBe(true);
    expect(hasCleanShowcaseTitle("CAGATIÓ 2026")).toBe(false);
    expect(hasCleanShowcaseTitle("Agenda")).toBe(false);
    expect(hasCleanShowcaseTitle("EXPOSICIÓ DE PINTURA CONTEMPORÀNIA")).toBe(
      false,
    );
    expect(
      hasCleanShowcaseTitle("Dades del lloc Activitats programades al centre"),
    ).toBe(false);
    expect(hasCleanShowcaseTitle("a".repeat(105))).toBe(false);
  });

  it("ranks Tier 1 photo-backed cultural events ahead of imageless and municipal services in Popular", () => {
    const bank = makeEvent({
      id: "bank",
      title: "Banca Mòbil",
      visits: 999,
      categories: [
        { id: 9, name: "Serveis municipals", slug: "serveis-municipals" },
      ],
    });
    const noImage = makeEvent({
      id: "no-img",
      title: "Xerrada sense foto",
      imageUrl: "",
      visits: 500,
    });
    const cleanPhotoLow = makeEvent({
      id: "clean-1",
      title: "Concert al claustre",
      visits: 30,
    });
    const cleanPhotoHigh = makeEvent({
      id: "clean-2",
      title: "Fira de Nadal",
      visits: 120,
    });

    const result = selectPopularHomepageEvents(
      {
        "Serveis municipals": [bank],
        Música: [noImage, cleanPhotoLow, cleanPhotoHigh],
      },
      4,
    );

    expect(result.map((e) => e.id)).toEqual([
      "clean-2",
      "clean-1",
      "no-img",
      "bank",
    ]);
  });

  it("deduplicates Popular IDs out of category rows while keeping graceful fallback", () => {
    const events = [
      makeEvent({ id: "pop-1", title: "Event popular 1" }),
      makeEvent({ id: "cat-1", title: "Concert 1" }),
      makeEvent({ id: "cat-2", title: "Concert 2", imageUrl: "" }),
      makeEvent({ id: "cat-3", title: "Concert 3" }),
      makeEvent({ id: "cat-4", title: "Concert 4" }),
    ];

    const selected = selectCategoryHomepageEvents(
      events,
      new Set(["pop-1"]),
      3,
    );

    expect(selected.map((e) => e.id)).toEqual(["cat-1", "cat-3", "cat-4"]);
  });

  it("falls back to duplicate events when fewer than 3 unique events remain", () => {
    const events = [
      makeEvent({ id: "pop-1", title: "Event popular 1" }),
      makeEvent({ id: "cat-1", title: "Concert 1" }),
    ];

    const selected = selectCategoryHomepageEvents(
      events,
      new Set(["pop-1"]),
      5,
    );

    expect(selected.map((e) => e.id)).toEqual(["cat-1", "pop-1"]);
  });

  it("builds aligned popular, category, and ordered ItemList events without duplicate IDs", () => {
    const bank = makeEvent({
      id: "bank",
      title: "Banca Mòbil",
      visits: 999,
      categories: [
        { id: 9, name: "Serveis municipals", slug: "serveis-municipals" },
      ],
    });
    const festa1 = makeEvent({
      id: "festa-1",
      title: "Festa Major d'estiu",
      visits: 80,
      categories: [{ id: 2, name: "Festes populars", slug: "festes-populars" }],
    });
    const concert1 = makeEvent({
      id: "concert-1",
      title: "Concert al claustre",
      visits: 40,
      categories: [{ id: 1, name: "Música", slug: "musica" }],
    });
    const concert2 = makeEvent({
      id: "concert-2",
      title: "Nit de jazz",
      visits: 5,
      categories: [{ id: 1, name: "Música", slug: "musica" }],
    });

    const selection = selectHomepageCuratedSections(
      {
        "Serveis municipals": [bank],
        Música: [concert1, concert2],
        "Festes populars": [festa1],
      },
      undefined,
      { popularLimit: 2, categoryLimit: 2, maxCategorySections: 2 },
    );

    expect(selection.popularEvents.map((e) => e.id)).toEqual([
      "festa-1",
      "concert-1",
    ]);
    expect(selection.categorySections.map((s) => s.categorySlug)).toEqual([
      "festes-populars",
      "musica",
    ]);
    expect(selection.orderedEvents.map((e) => e.id)).toEqual([
      "festa-1",
      "concert-1",
      "concert-2",
    ]);
  });

  it("derives dynamic territories from live event supply while anchoring capitals and falling back cleanly", () => {
    const fallback = selectDynamicHomepageTerritories({}, undefined, 10);
    expect(fallback.map((t) => t.slug).slice(0, 4)).toEqual([
      "barcelona",
      "girona",
      "tarragona",
      "lleida",
    ]);
    expect(fallback).toHaveLength(10);

    const bcnCityEvent = makeEvent({
      id: "bcn-1",
      city: {
        id: 1,
        name: "Barcelona",
        slug: "barcelona",
        latitude: 41.38,
        longitude: 2.17,
        postalCode: "08001",
        rssFeed: null,
        enabled: true,
      },
      region: { id: 10, name: "Barcelonès", slug: "barcelones" },
    });
    const ripolles1 = makeEvent({
      id: "rip-1",
      city: {
        id: 2,
        name: "Ripoll",
        slug: "ripoll",
        latitude: 42.2,
        longitude: 2.19,
        postalCode: "17500",
        rssFeed: null,
        enabled: true,
      },
      region: { id: 20, name: "Ripollès", slug: "ripolles" },
    });
    const ripolles2 = makeEvent({
      id: "rip-2",
      city: {
        id: 3,
        name: "Camprodon",
        slug: "camprodon",
        latitude: 42.31,
        longitude: 2.36,
        postalCode: "17867",
        rssFeed: null,
        enabled: true,
      },
      region: { id: 20, name: "Ripollès", slug: "ripolles" },
    });
    const emporda = makeEvent({
      id: "emp-1",
      city: {
        id: 4,
        name: "Palafrugell",
        slug: "palafrugell",
        latitude: 41.91,
        longitude: 3.16,
        postalCode: "17200",
        rssFeed: null,
        enabled: true,
      },
      region: { id: 21, name: "Baix Empordà", slug: "baix-emporda" },
    });

    const dynamic = selectDynamicHomepageTerritories(
      { Música: [bcnCityEvent, ripolles1, ripolles2, emporda] },
      undefined,
      6,
    );

    expect(dynamic.map((t) => t.slug)).toEqual([
      "barcelona",
      "girona",
      "tarragona",
      "lleida",
      "ripolles",
      "baix-emporda",
    ]);
  });
});
