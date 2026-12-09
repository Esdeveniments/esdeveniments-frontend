import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  generateJsonData,
  sanitizeText,
  ensureIsoDate,
  ensureTime,
  parseDateFromIso,
} from "@utils/schema-helpers";
import type {
  EventDetailResponseDTO,
  EventSummaryResponseDTO,
} from "types/api/event";
import type { OwnerSummaryDTO } from "types/api/user";
import { siteUrl } from "@config/index";

const baseEvent: EventSummaryResponseDTO = {
  id: "event-1",
  hash: "hash",
  slug: "test-event",
  title: "Test Event",
  isPromoted: false,
  url: "https://example.com/event",
  description: "Event description",
  imageUrl: "https://example.com/image.jpg",
  startDate: "2025-01-10",
  startTime: null,
  endDate: "2025-01-10",
  endTime: null,
  location: "Museu d'Art",
  visits: 0,
  origin: "MANUAL",
  categories: [],
};

const createEvent = (
  overrides: Partial<EventSummaryResponseDTO> = {},
): EventSummaryResponseDTO => ({
  ...baseEvent,
  ...overrides,
});

describe("generateJsonData", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    vi.spyOn(console, "warn").mockImplementation(() => {});
  });

  it("fills address, description, image and endDate fallbacks when missing", () => {
    const schema = generateJsonData(
      createEvent({
        description: "",
        location: "",
        imageUrl: "",
        endDate: null as unknown as string,
      }),
    );

    expect(schema.location.address.addressLocality).toBe("Catalunya");
    expect(schema.description).toBe("Test Event a Catalunya");
    expect(schema.image).toBeUndefined();
    expect(schema.endDate).toBe(schema.startDate);
    expect(schema.offers).toBeUndefined();
  });

  it("emits EventCancelled only for cancelled events", () => {
    expect(
      generateJsonData(createEvent({ cancelled: true })).eventStatus,
    ).toBe("https://schema.org/EventCancelled");
    expect(
      generateJsonData(createEvent({ title: "CANCELLED" })).eventStatus,
    ).toBe("https://schema.org/EventCancelled");
    expect(generateJsonData(createEvent()).eventStatus).toBe(
      "https://schema.org/EventScheduled",
    );
  });

  it("drops markdown and HTML from the description", () => {
    const schema = generateJsonData(
      createEvent({
        description:
          "**Inscripcions** al [lloc web](https://example.com/a).<br>Places <b>limitades</b>.",
      }),
    );

    expect(schema.description).toBe("Inscripcions al lloc web. Places limitades.");
  });

  it("omits offers when the event has no price", () => {
    const schema = generateJsonData(
      createEvent({
        description: "Gran concert",
        location: "Palau de la Música",
      }),
    );

    // Per Google sd-policies: emitting price:0 for an unknown price is
    // misleading. offers is recommended, not required.
    expect(schema.offers).toBeUndefined();
    expect(schema.location.address.streetAddress).toBe("Palau de la Música");
  });

  it.each([
    ["Gratuït", 0],
    ["Entrada lliure.", 0],
    ["10 €", 10],
    ["12,50 euros", 12.5],
    ["€8", 8],
    // Bare amounts, as the publish and edit forms send them.
    ["0", 0],
    ["12.5", 12.5],
  ])("emits a numeric EUR offer for %j", (price, expected) => {
    const schema = generateJsonData({
      ...createEvent(),
      price,
    } as EventDetailResponseDTO);

    expect(schema.offers).toEqual({
      "@type": "Offer",
      price: expected,
      priceCurrency: "EUR",
    });
  });

  it.each([
    "10 € taquilla · 5 € online",
    "10-25 €",
    "Gratuït fins a 12 anys, 10 €",
    "1.000 €",
    "   ",
  ])("omits offers when the price text is not one clear value: %j", (price) => {
    const schema = generateJsonData({
      ...createEvent(),
      price,
    } as EventDetailResponseDTO);

    expect(schema.offers).toBeUndefined();
  });

  it("uses venue coordinates for geo only when the backend marks them VENUE", () => {
    const city = {
      id: 1,
      name: "Barcelona",
      slug: "barcelona",
      latitude: 41.3874,
      longitude: 2.1686,
      postalCode: "08001",
      enabled: true,
    };
    const venue = { latitude: 41.3875, longitude: 2.1753 };

    const exact = generateJsonData(
      createEvent({ city, ...venue, locationPrecision: "VENUE" }),
    );
    const guessed = generateJsonData(
      createEvent({ city, ...venue, locationPrecision: "CITY" }),
    );

    expect(exact.location.geo).toMatchObject({
      latitude: 41.3875,
      longitude: 2.1753,
    });
    expect(guessed.location.geo).toMatchObject({
      latitude: 41.3874,
      longitude: 2.1686,
    });
  });

  it("does not present the venue as performer or organizer", () => {
    const schema = generateJsonData(
      createEvent({ location: "Palau de la Música" }),
    );

    expect(schema).not.toHaveProperty("performer");
    expect(schema).not.toHaveProperty("organizer");
  });

  const withOwner = (owner: Partial<OwnerSummaryDTO>) =>
    ({
      ...createEvent(),
      owner: {
        id: "u1",
        displayName: "Ajuntament de Premià de Dalt",
        username: "ajuntament-premia-de-dalt",
        avatarUrl: null,
        verified: true,
        role: "ORGANIZATION",
        ...owner,
      },
    }) as EventDetailResponseDTO;

  it("uses a verified organization owner as organizer, linked to its profile", () => {
    expect(generateJsonData(withOwner({}), "es").organizer).toEqual({
      "@type": "Organization",
      name: "Ajuntament de Premià de Dalt",
      url: `${siteUrl}/es/perfil/ajuntament-premia-de-dalt`,
    });
  });

  it("adds the missing de to a council organizer name", () => {
    expect(
      generateJsonData(withOwner({ displayName: "Ajuntament El Masnou" }))
        .organizer?.name,
    ).toBe("Ajuntament del Masnou");
  });

  it.each([
    ["unverified organization", { verified: false }],
    ["verified admin", { role: "ADMIN" as const }],
    ["verified user", { role: "USER" as const }],
  ])("omits organizer for a %s owner", (_label, owner) => {
    expect(generateJsonData(withOwner(owner))).not.toHaveProperty("organizer");
  });

  it("adds the Madrid UTC offset to timed dates, DST-aware", () => {
    const winter = generateJsonData(
      createEvent({ startTime: "19:00", endTime: "21:00" }),
    );
    expect(winter.startDate).toBe("2025-01-10T19:00+01:00");
    expect(winter.endDate).toBe("2025-01-10T21:00+01:00");

    const summer = generateJsonData(
      createEvent({
        startDate: "2025-07-10",
        endDate: "2025-07-10",
        startTime: "19:00",
      }),
    );
    expect(summer.startDate).toBe("2025-07-10T19:00+02:00");
    // Unknown end time stays date-only (Google: don't invent a time).
    expect(summer.endDate).toBe("2025-07-10");
  });

  it("normalizes endDate format even when backend omits it", () => {
    const schema = generateJsonData(
      createEvent({
        endDate: "" as unknown as string,
        startTime: "10:00",
        endTime: "12:00",
      }),
    );

    expect(schema.endDate).toBe("2025-01-10T12:00+01:00");
    expect(schema.startDate).toBe("2025-01-10T10:00+01:00");
  });

  it.each([
    [
      "an overnight end moves to the next day",
      { startTime: "22:00", endTime: "02:00" },
      "2025-01-10T22:00+01:00",
      "2025-01-11T02:00+01:00",
    ],
    [
      "times with seconds keep hours and minutes",
      { startTime: "19:00:00", endTime: "21:00:00" },
      "2025-01-10T19:00+01:00",
      "2025-01-10T21:00+01:00",
    ],
    [
      "a midnight start is all day and stays date-only",
      { startTime: "00:00:00", endTime: "20:00" },
      "2025-01-10",
      "2025-01-10",
    ],
    [
      "an end date before the start is ignored",
      { endDate: "2025-01-05", startTime: "10:00" },
      "2025-01-10T10:00+01:00",
      "2025-01-10",
    ],
    [
      "a 00:00 end on a later day stays date-only",
      { endDate: "2025-01-12", startTime: "19:00", endTime: "00:00" },
      "2025-01-10T19:00+01:00",
      "2025-01-12",
    ],
    [
      "the same time on a later end day is kept",
      { endDate: "2025-01-11", startTime: "19:00", endTime: "19:00" },
      "2025-01-10T19:00+01:00",
      "2025-01-11T19:00+01:00",
    ],
    [
      "an impossible end date is ignored",
      { endDate: "2025-01-32", startTime: "10:00" },
      "2025-01-10T10:00+01:00",
      "2025-01-10",
    ],
    [
      "an invalid time is ignored",
      { startTime: "25:00" },
      "2025-01-10",
      "2025-01-10",
    ],
  ])("%s", (_label, overrides, startDate, endDate) => {
    const schema = generateJsonData(createEvent(overrides));
    expect(schema.startDate).toBe(startDate);
    expect(schema.endDate).toBe(endDate);
  });
});

describe("sanitizeText", () => {
  it("returns empty string for null", () => {
    expect(sanitizeText(null)).toBe("");
  });

  it("returns empty string for undefined", () => {
    expect(sanitizeText(undefined)).toBe("");
  });

  it("returns empty string for empty string", () => {
    expect(sanitizeText("")).toBe("");
  });

  it("returns empty string for non-string types", () => {
    expect(sanitizeText(123 as unknown as string)).toBe("");
    expect(sanitizeText({} as unknown as string)).toBe("");
    expect(sanitizeText([] as unknown as string)).toBe("");
  });

  it("trims leading and trailing whitespace", () => {
    expect(sanitizeText("  hello  ")).toBe("hello");
    expect(sanitizeText("\n\tworld\n\t")).toBe("world");
  });

  it("normalizes multiple whitespace characters to single space", () => {
    expect(sanitizeText("hello    world")).toBe("hello world");
    expect(sanitizeText("foo\t\tbar")).toBe("foo bar");
    expect(sanitizeText("a\n\n\nb")).toBe("a b");
    expect(sanitizeText("x   y   z")).toBe("x y z");
  });

  it("handles strings with only whitespace", () => {
    expect(sanitizeText("   ")).toBe("");
    expect(sanitizeText("\n\t  \n")).toBe("");
  });

  it("preserves single spaces between words", () => {
    expect(sanitizeText("hello world")).toBe("hello world");
    expect(sanitizeText("foo bar baz")).toBe("foo bar baz");
  });

  it("handles mixed whitespace types", () => {
    expect(sanitizeText("hello\t\n  world")).toBe("hello world");
    expect(sanitizeText("a\r\nb\r\nc")).toBe("a b c");
  });
});

describe("ensureIsoDate", () => {
  it("returns undefined for null", () => {
    expect(ensureIsoDate(null)).toBeUndefined();
  });

  it("returns undefined for undefined", () => {
    expect(ensureIsoDate(undefined)).toBeUndefined();
  });

  it("returns undefined for empty string", () => {
    expect(ensureIsoDate("")).toBeUndefined();
  });

  it("returns undefined for whitespace-only string", () => {
    expect(ensureIsoDate("   ")).toBeUndefined();
  });

  it("accepts valid ISO date format YYYY-MM-DD", () => {
    expect(ensureIsoDate("2025-01-10")).toBe("2025-01-10");
    expect(ensureIsoDate("2024-12-31")).toBe("2024-12-31");
    expect(ensureIsoDate("2000-01-01")).toBe("2000-01-01");
  });

  it("extracts date from ISO datetime string", () => {
    expect(ensureIsoDate("2025-01-10T10:00:00")).toBe("2025-01-10");
    expect(ensureIsoDate("2025-01-10T10:00:00Z")).toBe("2025-01-10");
    expect(ensureIsoDate("2025-01-10T23:59:59.999Z")).toBe("2025-01-10");
  });

  it("trims whitespace before validation", () => {
    expect(ensureIsoDate("  2025-01-10  ")).toBe("2025-01-10");
    expect(ensureIsoDate("\n2025-01-10\n")).toBe("2025-01-10");
  });

  it("rejects invalid date formats", () => {
    expect(ensureIsoDate("2025/01/10")).toBeUndefined();
    expect(ensureIsoDate("01-10-2025")).toBeUndefined();
    expect(ensureIsoDate("2025-1-10")).toBeUndefined();
    expect(ensureIsoDate("2025-01-1")).toBeUndefined();
    expect(ensureIsoDate("25-01-10")).toBeUndefined();
    expect(ensureIsoDate("not-a-date")).toBeUndefined();
    // Note: ensureIsoDate only validates format, not semantic validity
    // Invalid dates like 2025-13-01 will pass format check but fail actual parsing
    expect(ensureIsoDate("2025-13-01")).toBe("2025-13-01"); // Format valid, value invalid
    expect(ensureIsoDate("2025-01-32")).toBe("2025-01-32"); // Format valid, value invalid
  });

  it("rejects partial datetime strings without T", () => {
    expect(ensureIsoDate("2025-01-10 10:00:00")).toBeUndefined();
  });
});

describe("ensureTime", () => {
  it("returns undefined for null", () => {
    expect(ensureTime(null)).toBeUndefined();
  });

  it("returns undefined for undefined", () => {
    expect(ensureTime(undefined)).toBeUndefined();
  });

  it("returns undefined for empty string", () => {
    expect(ensureTime("")).toBeUndefined();
  });

  it("returns undefined for whitespace-only string", () => {
    expect(ensureTime("   ")).toBeUndefined();
  });

  it("accepts valid HH:mm format", () => {
    expect(ensureTime("10:00")).toBe("10:00");
    expect(ensureTime("00:00")).toBe("00:00");
    expect(ensureTime("23:59")).toBe("23:59");
    expect(ensureTime("09:30")).toBe("09:30");
  });

  it("accepts valid HH:mm:ss format", () => {
    expect(ensureTime("10:00:00")).toBe("10:00:00");
    expect(ensureTime("23:59:59")).toBe("23:59:59");
    expect(ensureTime("00:00:00")).toBe("00:00:00");
    expect(ensureTime("12:30:45")).toBe("12:30:45");
  });

  it("trims whitespace before validation", () => {
    expect(ensureTime("  10:00  ")).toBe("10:00");
    expect(ensureTime("\n23:59:59\n")).toBe("23:59:59");
  });

  it("rejects invalid time formats", () => {
    expect(ensureTime("10:0")).toBeUndefined(); // Missing minute digit
    expect(ensureTime("1:00")).toBeUndefined(); // Single hour digit
    expect(ensureTime("10:00:0")).toBeUndefined(); // Missing second digit
    // Note: ensureTime only validates format, not semantic validity
    // Invalid times like 24:00 will pass format check
    expect(ensureTime("24:00")).toBe("24:00"); // Format valid, value invalid
    expect(ensureTime("10:60")).toBe("10:60"); // Format valid, value invalid
    expect(ensureTime("10:00:60")).toBe("10:00:60"); // Format valid, value invalid
    expect(ensureTime("not-a-time")).toBeUndefined();
    expect(ensureTime("10.00")).toBeUndefined(); // Wrong separator
    expect(ensureTime("10-00")).toBeUndefined(); // Wrong separator
  });

  it("rejects times with extra characters", () => {
    expect(ensureTime("10:00:00Z")).toBeUndefined();
    expect(ensureTime("10:00:00.000")).toBeUndefined();
    expect(ensureTime("10:00 AM")).toBeUndefined();
  });
});

describe("parseDateFromIso", () => {
  it("returns undefined for null", () => {
    expect(parseDateFromIso(null as unknown as string)).toBeUndefined();
  });

  it("returns undefined for undefined", () => {
    expect(parseDateFromIso(undefined)).toBeUndefined();
  });

  it("returns undefined for empty string", () => {
    expect(parseDateFromIso("")).toBeUndefined();
  });

  it("parses ISO date string without time (defaults to start of day)", () => {
    const result = parseDateFromIso("2025-01-10");
    expect(result).toBeInstanceOf(Date);
    // Account for timezone conversion in toISOString() - date may shift by 1 day
    const isoString = result?.toISOString();
    expect(isoString).toMatch(/^2025-01-(09|10|11)T/);
    // Verify it's the correct date in local time
    expect(result?.getFullYear()).toBe(2025);
    expect(result?.getMonth()).toBe(0); // January (0-indexed)
    expect(result?.getDate()).toBe(10);
    expect(result?.getHours()).toBe(0);
    expect(result?.getMinutes()).toBe(0);
  });

  it("parses ISO date string without time (isEnd=true defaults to end of day)", () => {
    const result = parseDateFromIso("2025-01-10", true);
    expect(result).toBeInstanceOf(Date);
    // Account for timezone conversion in toISOString()
    const isoString = result?.toISOString();
    expect(isoString).toMatch(/^2025-01-1[0-1]T/);
    // Verify it's the correct date (may be previous day in UTC)
    expect(result?.getFullYear()).toBe(2025);
    expect(result?.getMonth()).toBe(0); // January (0-indexed)
    expect(result?.getDate()).toBe(10);
    // Verify it's end of day (23:59:59 in local time)
    expect(result?.getHours()).toBe(23);
    expect(result?.getMinutes()).toBe(59);
    expect(result?.getSeconds()).toBe(59);
  });

  it("parses ISO datetime string with time (ignores isEnd)", () => {
    const result = parseDateFromIso("2025-01-10T10:30:00", false);
    expect(result).toBeInstanceOf(Date);
    // Account for timezone conversion - check local time components
    expect(result?.getFullYear()).toBe(2025);
    expect(result?.getMonth()).toBe(0);
    expect(result?.getDate()).toBe(10);
    expect(result?.getHours()).toBe(10);
    expect(result?.getMinutes()).toBe(30);

    const result2 = parseDateFromIso("2025-01-10T15:45:30", true);
    expect(result2).toBeInstanceOf(Date);
    expect(result2?.getFullYear()).toBe(2025);
    expect(result2?.getMonth()).toBe(0);
    expect(result2?.getDate()).toBe(10);
    expect(result2?.getHours()).toBe(15);
    expect(result2?.getMinutes()).toBe(45);
    expect(result2?.getSeconds()).toBe(30);
  });

  it("parses ISO datetime string with timezone", () => {
    const result = parseDateFromIso("2025-01-10T10:00:00Z");
    expect(result).toBeInstanceOf(Date);
    // The exact timezone conversion may vary, but it should be a valid date
    expect(result?.getTime()).toBeGreaterThan(0);
  });

  it("returns undefined for invalid date strings", () => {
    expect(parseDateFromIso("invalid-date")).toBeUndefined();
    expect(parseDateFromIso("2025-13-01")).toBeUndefined(); // Invalid month
    expect(parseDateFromIso("2025-01-32")).toBeUndefined(); // Invalid day
    expect(parseDateFromIso("not-a-date")).toBeUndefined();
  });

  it("handles edge dates correctly", () => {
    const start = parseDateFromIso("2000-01-01", false);
    expect(start).toBeInstanceOf(Date);
    expect(start?.getFullYear()).toBe(2000);
    expect(start?.getMonth()).toBe(0);
    expect(start?.getDate()).toBe(1);
    expect(start?.getHours()).toBe(0);
    expect(start?.getMinutes()).toBe(0);

    const end = parseDateFromIso("2099-12-31", true);
    expect(end).toBeInstanceOf(Date);
    expect(end?.getFullYear()).toBe(2099);
    expect(end?.getMonth()).toBe(11); // December (0-indexed)
    expect(end?.getDate()).toBe(31);
    expect(end?.getHours()).toBe(23);
    expect(end?.getMinutes()).toBe(59);
    expect(end?.getSeconds()).toBe(59);
  });

  it("handles leap year dates", () => {
    const result = parseDateFromIso("2024-02-29", false);
    expect(result).toBeInstanceOf(Date);
    expect(result?.getFullYear()).toBe(2024);
    expect(result?.getMonth()).toBe(1); // February (0-indexed)
    expect(result?.getDate()).toBe(29);
    expect(result?.getHours()).toBe(0);
  });

  it("handles invalid leap year dates (JavaScript Date is lenient)", () => {
    // JavaScript Date constructor is lenient and will adjust invalid dates
    // So 2023-02-29 becomes 2023-03-01 (or similar)
    const result = parseDateFromIso("2023-02-29", false);
    expect(result).toBeInstanceOf(Date);
    // The date will be adjusted, so we just verify it's a valid Date object
    expect(result?.getTime()).toBeGreaterThan(0);
  });
});
