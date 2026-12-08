import { afterEach, describe, expect, it, vi } from "vitest";
import { MCP_TOOLS } from "@config/mcp-tools";
import {
  GET_EVENT_ARG_KEYS,
  NEWS_ARG_KEYS,
  SEARCH_ARG_KEYS,
  parseGetEventArgs,
  parseNewsArgs,
  parseNoArgs,
  parseSearchArgs,
} from "@lib/mcp/search-args";

afterEach(() => {
  vi.useRealTimers();
});

describe("argument key lists", () => {
  it("keeps the parser keys in sync with the tool input schemas", () => {
    const schema = (name: string) =>
      MCP_TOOLS.find((tool) => tool.name === name)!.inputSchema.properties;

    expect([...SEARCH_ARG_KEYS].sort()).toEqual(
      Object.keys(schema("listEvents")).sort(),
    );
    expect([...NEWS_ARG_KEYS].sort()).toEqual(
      Object.keys(schema("listNews")).sort(),
    );
    expect([...GET_EVENT_ARG_KEYS].sort()).toEqual(
      Object.keys(schema("getEvent")).sort(),
    );
  });
});

describe("parseSearchArgs", () => {
  it("rejects an unknown parameter", () => {
    expect(parseSearchArgs({ foo: 1 })).toEqual({
      ok: false,
      message:
        "Unknown parameter: foo. Valid parameters: place, category, term, from, to, byDate, free, lat, lon, radiusKm, page, size, locale.",
    });
  });

  it("rejects a byDate value outside the four shortcuts", () => {
    expect(parseSearchArgs({ byDate: "foo" })).toEqual({
      ok: false,
      message: "byDate must be one of: avui, dema, setmana, cap-de-setmana.",
    });
  });

  it("converts byDate to Madrid calendar days", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-07T10:00:00Z"));

    expect(parseSearchArgs({ byDate: "cap-de-setmana" })).toEqual({
      ok: true,
      value: { from: "2026-12-11", to: "2026-12-13", page: 0, size: 8 },
    });
  });

  it("treats 23:30 UTC on 31 December as the next Madrid day", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-31T23:30:00Z"));

    expect(parseSearchArgs({ byDate: "avui" })).toEqual({
      ok: true,
      value: { from: "2027-01-01", to: "2027-01-01", page: 0, size: 8 },
    });
  });

  it("keeps the site's Sunday weekend rule", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-13T10:00:00Z"));

    expect(parseSearchArgs({ byDate: "cap-de-setmana" })).toEqual({
      ok: true,
      value: { from: "2026-12-13", to: "2026-12-13", page: 0, size: 8 },
    });
  });

  it("lets explicit dates win over byDate", () => {
    expect(parseSearchArgs({ byDate: "avui", from: "2026-12-20", to: "2026-12-21" })).toEqual({
      ok: true,
      value: { from: "2026-12-20", to: "2026-12-21", page: 0, size: 8 },
    });
  });

  it("treats a lone from as a single day", () => {
    expect(parseSearchArgs({ from: "2026-12-20" })).toEqual({
      ok: true,
      value: { from: "2026-12-20", to: "2026-12-20", page: 0, size: 8 },
    });
  });

  it("rejects to without from", () => {
    expect(parseSearchArgs({ to: "2026-12-20" })).toEqual({
      ok: false,
      message: "to needs from.",
    });
  });

  it("rejects a date that is not a calendar day", () => {
    expect(parseSearchArgs({ from: "2026-02-30" })).toEqual({
      ok: false,
      message: "from must be a real date in YYYY-MM-DD.",
    });
  });

  it("rejects from after to", () => {
    expect(parseSearchArgs({ from: "2026-12-20", to: "2026-12-19" })).toEqual({
      ok: false,
      message: "from must be on or before to.",
    });
  });

  it("rejects a range longer than 31 days", () => {
    expect(parseSearchArgs({ from: "2026-12-01", to: "2027-01-15" })).toEqual({
      ok: false,
      message:
        "The range is 46 days. Narrow it to 31 days or less, for example by place or category.",
    });
  });

  it("rejects a term longer than 100 characters", () => {
    expect(parseSearchArgs({ term: "x".repeat(10000) })).toEqual({
      ok: false,
      message: "term must be 100 characters or fewer.",
    });
  });

  it("rejects lat without lon", () => {
    expect(parseSearchArgs({ lat: 41.5 })).toEqual({
      ok: false,
      message: "lat, lon and radiusKm must be given together.",
    });
  });

  it("defaults radiusKm to 25 when coordinates are given", () => {
    expect(parseSearchArgs({ lat: 41.5, lon: 2.1 })).toEqual({
      ok: true,
      value: { lat: 41.5, lon: 2.1, radiusKm: 25, page: 0, size: 8 },
    });
  });

  it("rejects out-of-range coordinates and radius", () => {
    expect(parseSearchArgs({ lat: 91, lon: 2.1 })).toEqual({
      ok: false,
      message: "lat must be between -90 and 90.",
    });
  });

  it("rejects a radius outside 1 to 200 km", () => {
    expect(parseSearchArgs({ lat: 41.5, lon: 2.1, radiusKm: 0 })).toEqual({
      ok: false,
      message: "radiusKm must be between 1 and 200.",
    });
  });

  it("rejects a non-boolean free", () => {
    expect(parseSearchArgs({ free: "yes" })).toEqual({
      ok: false,
      message: "free must be true or false.",
    });
  });

  it("rejects a size outside 1 to 50", () => {
    expect(parseSearchArgs({ size: 999 })).toEqual({
      ok: false,
      message: "size must be between 1 and 50.",
    });
  });

  it("rejects a negative page", () => {
    expect(parseSearchArgs({ page: -1 })).toEqual({
      ok: false,
      message: "page must be 0 or more.",
    });
  });

  it("trims text and drops empty strings", () => {
    expect(parseSearchArgs({ place: "  cardedeu  ", term: "" })).toEqual({
      ok: true,
      value: { place: "cardedeu", term: undefined, page: 0, size: 8 },
    });
  });

  it("treats null and empty values as not given", () => {
    expect(
      parseSearchArgs({
        place: "cardedeu",
        category: null,
        term: null,
        from: null,
        to: null,
        byDate: null,
        free: null,
        lat: null,
        lon: null,
        radiusKm: null,
        page: null,
        size: null,
        locale: null,
      }),
    ).toEqual({
      ok: true,
      value: { place: "cardedeu", page: 0, size: 8 },
    });
    expect(parseSearchArgs({ from: "", to: "", byDate: "" })).toEqual({
      ok: true,
      value: { page: 0, size: 8 },
    });
  });

  it("accepts a supported locale and rejects invalid ones", () => {
    expect(parseSearchArgs({ locale: "en" })).toEqual({
      ok: true,
      value: { locale: "en", page: 0, size: 8 },
    });
    for (const locale of ["fr", 123]) {
      expect(parseSearchArgs({ locale })).toEqual({
        ok: false,
        message: "locale must be one of: ca, es, en.",
      });
    }
  });
});

describe("parseNewsArgs", () => {
  it("defaults page and size", () => {
    expect(parseNewsArgs({})).toEqual({
      ok: true,
      value: { place: undefined, page: 0, size: 15 },
    });
  });

  it("treats null and empty values as not given", () => {
    expect(parseNewsArgs({ place: "", page: null, size: null })).toEqual(
      parseNewsArgs({}),
    );
  });

  it("rejects an unknown parameter", () => {
    expect(parseNewsArgs({ bogus: 1 })).toEqual({
      ok: false,
      message: "Unknown parameter: bogus. Valid parameters: place, page, size.",
    });
  });

  it("trims place and drops a whitespace-only value", () => {
    expect(parseNewsArgs({ place: "   " })).toEqual({
      ok: true,
      value: { place: undefined, page: 0, size: 15 },
    });
    expect(parseNewsArgs({ place: "  cardedeu " })).toEqual({
      ok: true,
      value: { place: "cardedeu", page: 0, size: 15 },
    });
  });

  it("rejects an oversized place", () => {
    expect(parseNewsArgs({ place: "x".repeat(101) })).toEqual({
      ok: false,
      message: "place must be 100 characters or fewer.",
    });
  });

  it("rejects a negative page and an oversized size", () => {
    expect(parseNewsArgs({ page: -1 })).toEqual({
      ok: false,
      message: "page must be 0 or more.",
    });
    expect(parseNewsArgs({ size: 999 })).toEqual({
      ok: false,
      message: "size must be between 1 and 50.",
    });
  });
});

describe("parseGetEventArgs", () => {
  it("returns a trimmed slug", () => {
    expect(parseGetEventArgs({ slug: "  gota " })).toEqual({
      ok: true,
      value: { slug: "gota", locale: undefined },
    });
  });

  it("requires slug", () => {
    expect(parseGetEventArgs({})).toEqual({
      ok: false,
      message: "Error: slug parameter is required",
    });
    expect(parseGetEventArgs({ slug: "   " })).toEqual({
      ok: false,
      message: "Error: slug parameter is required",
    });
    expect(parseGetEventArgs({ slug: null })).toEqual({
      ok: false,
      message: "Error: slug parameter is required",
    });
  });

  it("rejects a non-string slug and unknown parameters", () => {
    expect(parseGetEventArgs({ slug: 123 })).toEqual({
      ok: false,
      message: "Error: slug must be a string",
    });
    expect(parseGetEventArgs({ slug: "gota", extra: 1 })).toEqual({
      ok: false,
      message: "Unknown parameter: extra. Valid parameters: slug, locale.",
    });
  });

  it("accepts a supported locale and rejects invalid ones", () => {
    expect(parseGetEventArgs({ slug: "gota", locale: "es" })).toEqual({
      ok: true,
      value: { slug: "gota", locale: "es" },
    });
    expect(parseGetEventArgs({ slug: "gota", locale: "fr" })).toEqual({
      ok: false,
      message: "locale must be one of: ca, es, en.",
    });
    expect(parseGetEventArgs({ slug: "gota", locale: 123 })).toEqual({
      ok: false,
      message: "locale must be one of: ca, es, en.",
    });
    expect(parseGetEventArgs({ slug: "gota", locale: null })).toEqual({
      ok: true,
      value: { slug: "gota", locale: undefined },
    });
  });
});

describe("parseNoArgs", () => {
  it("accepts an empty or null-only call", () => {
    expect(parseNoArgs({})).toEqual({ ok: true, value: undefined });
    expect(parseNoArgs({ anything: null })).toEqual({
      ok: true,
      value: undefined,
    });
  });

  it("rejects any parameter", () => {
    expect(parseNoArgs({ extra: 1 })).toEqual({
      ok: false,
      message: "Unknown parameter: extra. This tool takes no parameters.",
    });
  });
});
