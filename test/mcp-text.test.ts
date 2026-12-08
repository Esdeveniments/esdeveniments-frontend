import { describe, expect, it } from "vitest";
import { siteUrl } from "@config/index";
import { formatDetailText, formatSearchText } from "@lib/mcp/text";
import type { McpEventDetail, McpEventSummary, McpSearchResult } from "types/mcp";

function summary(overrides: Partial<McpEventSummary> = {}): McpEventSummary {
  return {
    id: "e1",
    slug: "gota",
    title: "Gota",
    url: `${siteUrl}/e/gota`,
    startDate: "2026-12-12",
    startTime: "17:30",
    endDate: null,
    endTime: null,
    place: "Teatre Auditori Cardedeu",
    city: "Cardedeu",
    region: "Vallès Oriental",
    categories: ["Teatre"],
    excerpt: "Una obra",
    image: null,
    promoted: false,
    ...overrides,
  };
}

function searchResult(overrides: Partial<McpSearchResult> = {}): McpSearchResult {
  return {
    today: "2026-12-07",
    locale: null,
    range: { from: "2026-12-12", to: "2026-12-13" },
    total: 2,
    complete: true,
    page: 0,
    size: 8,
    hasMore: false,
    events: [],
    ...overrides,
  };
}

function detail(overrides: Partial<McpEventDetail> = {}): McpEventDetail {
  return {
    ...summary(),
    description: "Una obra de teatre.",
    price: "10 €",
    coordinates: null,
    locale: null,
    ...overrides,
  };
}

describe("formatSearchText", () => {
  it("writes a header and one line per event", () => {
    const text = formatSearchText(
      searchResult({
        events: [
          summary({ promoted: true }),
          summary({
            slug: "cinema",
            title: "Cinema adaptat",
            url: `${siteUrl}/e/cinema`,
            startDate: "2026-12-13",
            startTime: null,
            place: "Cinema Esbarjo",
          }),
        ],
      }),
    );

    expect(text).toBe(
      [
        "2 events from 2026-12-12 to 2026-12-13. Today is 2026-12-07.",
        `2026-12-12 17:30 · Gota · Teatre Auditori Cardedeu, Cardedeu · ${siteUrl}/e/gota · promoted`,
        `2026-12-13 · Cinema adaptat · Cinema Esbarjo, Cardedeu · ${siteUrl}/e/cinema`,
      ].join("\n"),
    );
  });

  it("writes the last day of a multi-day event", () => {
    const text = formatSearchText(
      searchResult({
        events: [
          summary({ startDate: "2026-12-11", startTime: null, endDate: "2026-12-13" }),
        ],
      }),
    );

    expect(text).toContain("2026-12-11 to 2026-12-13 · Gota");
  });

  it("says when a page is partial", () => {
    const text = formatSearchText(
      searchResult({
        range: { from: "2026-12-01", to: "2026-12-31" },
        total: 300,
        complete: false,
        hasMore: true,
      }),
    );

    expect(
      text.startsWith(
        "About 300 events from 2026-12-01 to 2026-12-31, page 1 of 38. This list is partial; narrow by place, category or dates.",
      ),
    ).toBe(true);
  });

  it("says when there are more pages", () => {
    const text = formatSearchText(
      searchResult({
        range: { from: "2026-12-07", to: "2026-12-25" },
        total: 37,
        hasMore: true,
      }),
    );

    expect(text).toBe(
      "37 events from 2026-12-07 to 2026-12-25, page 1 of 5. Today is 2026-12-07.",
    );
  });

  it("says when nothing matches", () => {
    const text = formatSearchText(searchResult({ range: null, total: 0 }));

    expect(text).toBe("No events match this search. Today is 2026-12-07.");
  });

  it("does not repeat the city when the place already is it", () => {
    const text = formatSearchText(
      searchResult({
        events: [
          summary({ place: "Cardedeu", city: "Cardedeu" }),
          summary({ place: "", city: "Cardedeu" }),
          summary({ place: "Diferents espais", city: "" }),
        ],
      }),
    );

    expect(text).toContain("· Gota · Cardedeu ·");
    expect(text).not.toContain("Cardedeu, Cardedeu");
  });
});

describe("formatDetailText", () => {
  it("writes the detail as labelled lines", () => {
    const text = formatDetailText(
      detail({ place: "Teatre Auditori Cardedeu, Av. del Rei En Jaume, 118" }),
    );

    expect(text).toBe(
      [
        "Gota",
        "When: 2026-12-12 17:30",
        "Where: Teatre Auditori Cardedeu, Av. del Rei En Jaume, 118 (Cardedeu, Vallès Oriental)",
        "Price: 10 €",
        "Categories: Teatre",
        "Una obra de teatre.",
        `${siteUrl}/e/gota`,
      ].join("\n"),
    );
  });

  it("leaves out what the event does not have", () => {
    const text = formatDetailText(
      detail({
        startTime: null,
        city: null,
        region: null,
        categories: [],
        description: "",
        price: null,
      }),
    );

    expect(text).toBe(
      [
        "Gota",
        "When: 2026-12-12",
        "Where: Teatre Auditori Cardedeu",
        `${siteUrl}/e/gota`,
      ].join("\n"),
    );
  });

  it("never prints null or undefined", () => {
    const text = formatDetailText(
      detail({
        startTime: null,
        endDate: null,
        endTime: null,
        city: null,
        region: null,
        categories: [],
        image: null,
        description: "",
        price: null,
        coordinates: null,
      }),
    );

    expect(text).not.toMatch(/null|undefined/);
  });

  it("shows the city in the detail when the region is missing", () => {
    const text = formatDetailText(detail({ region: null }));

    expect(text).toContain("Where: Teatre Auditori Cardedeu (Cardedeu)");
  });

  it("does not repeat the city when the place already is it", () => {
    expect(
      formatDetailText(
        detail({ place: "Cardedeu", city: "Cardedeu", region: "Vallès Oriental" }),
      ),
    ).toContain("Where: Cardedeu (Vallès Oriental)");
    expect(
      formatDetailText(detail({ place: "", city: "Cardedeu", region: null })),
    ).toContain("\nWhere: Cardedeu\n");
    expect(
      formatDetailText(
        detail({ place: "Cardedeu", city: "Cardedeu", region: null }),
      ),
    ).toContain("\nWhere: Cardedeu\n");
    expect(
      formatDetailText(
        detail({ place: "Cardedeu", city: "Cardedeu", region: null }),
      ),
    ).not.toContain("Cardedeu, Cardedeu");
  });
});
