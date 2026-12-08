import { getDateRangeFromByDate } from "@lib/dates";
import { toLocalDateString } from "@utils/date-helpers";
import { MS_PER_DAY } from "@utils/constants";
import {
  BY_DATE_VALUES,
  type ByDateValue,
  type McpGetEventArgs,
  type McpNewsArgs,
  type McpPageSize,
  type McpSearchArgs,
  type ParseResult,
} from "types/mcp";
import { SUPPORTED_LOCALES, type AppLocale } from "types/i18n";

export const MAX_RANGE_DAYS = 31;
export const DEFAULT_SIZE = 8;
export const MAX_SIZE = 50;
export const DEFAULT_RADIUS_KM = 25;
export const MAX_TEXT_LENGTH = 100;
export const DEFAULT_NEWS_SIZE = 15;
// Keep in sync with listEvents' inputSchema.properties (test enforces it).
export const SEARCH_ARG_KEYS: readonly string[] = [
  "place", "category", "term", "from", "to", "byDate", "free",
  "lat", "lon", "radiusKm", "page", "size", "locale",
];
export const NEWS_ARG_KEYS: readonly string[] = ["place", "page", "size"];
// Keep in sync with getEvent's inputSchema.properties (test enforces it).
export const GET_EVENT_ARG_KEYS: readonly string[] = ["slug", "locale"];

const TEXT_KEYS = ["place", "category", "term"] as const;
const CALENDAR_DAY = /^\d{4}-\d{2}-\d{2}$/;

function fail(message: string): { ok: false; message: string } {
  return { ok: false, message };
}

// A host sends null for a field the reader left unset, so null and "" count as not given.
function stripEmptyArgs(
  args: Record<string, unknown>,
): Record<string, unknown> {
  return Object.fromEntries(
    Object.entries(args).filter(([, value]) => value !== null && value !== ""),
  );
}

function checkUnknownKey(
  given: Record<string, unknown>,
  allowed: readonly string[],
): string | null {
  const unknownKey = Object.keys(given).find((key) => !allowed.includes(key));
  if (!unknownKey) return null;
  return allowed.length === 0
    ? `Unknown parameter: ${unknownKey}. This tool takes no parameters.`
    : `Unknown parameter: ${unknownKey}. Valid parameters: ${allowed.join(", ")}.`;
}

function parsePageSize(
  given: Record<string, unknown>,
  defaultSize: number,
): ParseResult<McpPageSize> {
  const page = given.page === undefined ? 0 : given.page;
  if (!Number.isInteger(page) || (page as number) < 0) {
    return fail("page must be 0 or more.");
  }
  const size = given.size === undefined ? defaultSize : given.size;
  if (!isInRange(size, 1, MAX_SIZE) || !Number.isInteger(size)) {
    return fail(`size must be between 1 and ${MAX_SIZE}.`);
  }
  return { ok: true, value: { page: page as number, size } };
}

function parseText(key: string, value: unknown): ParseResult<string | undefined> {
  if (value === undefined) return { ok: true, value: undefined };
  if (typeof value !== "string") {
    return fail(
      `${key} must be a non-empty string of ${MAX_TEXT_LENGTH} characters or fewer.`,
    );
  }
  const text = value.trim();
  if (text.length > MAX_TEXT_LENGTH) {
    return fail(`${key} must be ${MAX_TEXT_LENGTH} characters or fewer.`);
  }
  return { ok: true, value: text || undefined };
}

function parseLocale(value: unknown): ParseResult<AppLocale | undefined> {
  if (value === undefined) return { ok: true, value: undefined };
  if (
    typeof value !== "string" ||
    !SUPPORTED_LOCALES.includes(value as AppLocale)
  ) {
    return fail(`locale must be one of: ${SUPPORTED_LOCALES.join(", ")}.`);
  }
  return { ok: true, value: value as AppLocale };
}

// Date.parse rolls 2026-02-30 into March, so the day must survive a round trip.
function isCalendarDay(value: unknown): value is string {
  if (typeof value !== "string" || !CALENDAR_DAY.test(value)) return false;
  const time = Date.parse(`${value}T12:00:00Z`);
  return Number.isFinite(time) && new Date(time).toISOString().slice(0, 10) === value;
}

function parseDates(
  args: Record<string, unknown>,
): ParseResult<{ from?: string; to?: string }> {
  const { from, to, byDate } = args;

  if (byDate !== undefined && !BY_DATE_VALUES.includes(byDate as ByDateValue)) {
    return fail(`byDate must be one of: ${BY_DATE_VALUES.join(", ")}.`);
  }
  if (to !== undefined && from === undefined) return fail("to needs from.");

  if (from === undefined) {
    if (byDate === undefined) return { ok: true, value: {} };
    const range = getDateRangeFromByDate(byDate as ByDateValue)!;
    return {
      ok: true,
      value: {
        from: toLocalDateString(range.from),
        to: toLocalDateString(range.until),
      },
    };
  }

  if (!isCalendarDay(from)) return fail("from must be a real date in YYYY-MM-DD.");
  const end = to === undefined ? from : to;
  if (!isCalendarDay(end)) return fail("to must be a real date in YYYY-MM-DD.");
  const ms = Date.parse(`${end}T12:00:00Z`) - Date.parse(`${from}T12:00:00Z`);
  const days = Math.round(ms / MS_PER_DAY) + 1;
  if (days < 1) return fail("from must be on or before to.");
  if (days > MAX_RANGE_DAYS) {
    return fail(
      `The range is ${days} days. Narrow it to ${MAX_RANGE_DAYS} days or less, for example by place or category.`,
    );
  }
  return { ok: true, value: { from, to: end } };
}

function isInRange(value: unknown, min: number, max: number): value is number {
  return (
    typeof value === "number" &&
    Number.isFinite(value) &&
    value >= min &&
    value <= max
  );
}

export function parseSearchArgs(args: Record<string, unknown>): ParseResult<McpSearchArgs> {
  const given = stripEmptyArgs(args);
  const unknown = checkUnknownKey(given, SEARCH_ARG_KEYS);
  if (unknown) return fail(unknown);

  const text: Partial<Pick<McpSearchArgs, "place" | "category" | "term">> = {};
  for (const key of TEXT_KEYS) {
    const parsed = parseText(key, given[key]);
    if (!parsed.ok) return parsed;
    if (parsed.value !== undefined) text[key] = parsed.value;
  }

  const dates = parseDates(given);
  if (!dates.ok) return dates;

  const free = given.free;
  if (free !== undefined && typeof free !== "boolean") {
    return fail("free must be true or false.");
  }

  const { lat, lon, radiusKm } = given;
  let coords: Pick<McpSearchArgs, "lat" | "lon" | "radiusKm"> | undefined;
  if (lat !== undefined || lon !== undefined || radiusKm !== undefined) {
    if (lat === undefined || lon === undefined) {
      return fail("lat, lon and radiusKm must be given together.");
    }
    if (!isInRange(lat, -90, 90)) return fail("lat must be between -90 and 90.");
    if (!isInRange(lon, -180, 180)) return fail("lon must be between -180 and 180.");
    const radius = radiusKm === undefined ? DEFAULT_RADIUS_KM : radiusKm;
    if (!isInRange(radius, 1, 200)) return fail("radiusKm must be between 1 and 200.");
    coords = { lat, lon, radiusKm: radius };
  }

  const pageSize = parsePageSize(given, DEFAULT_SIZE);
  if (!pageSize.ok) return pageSize;

  const locale = parseLocale(given.locale);
  if (!locale.ok) return locale;

  return {
    ok: true,
    value: {
      place: text.place,
      category: text.category,
      term: text.term,
      from: dates.value.from,
      to: dates.value.to,
      free,
      lat: coords?.lat,
      lon: coords?.lon,
      radiusKm: coords?.radiusKm,
      locale: locale.value,
      ...pageSize.value,
    },
  };
}

export function parseNewsArgs(args: Record<string, unknown>): ParseResult<McpNewsArgs> {
  const given = stripEmptyArgs(args);
  const unknown = checkUnknownKey(given, NEWS_ARG_KEYS);
  if (unknown) return fail(unknown);

  const place = parseText("place", given.place);
  if (!place.ok) return place;

  const pageSize = parsePageSize(given, DEFAULT_NEWS_SIZE);
  if (!pageSize.ok) return pageSize;

  return { ok: true, value: { place: place.value, ...pageSize.value } };
}

export function parseGetEventArgs(
  args: Record<string, unknown>,
): ParseResult<McpGetEventArgs> {
  const given = stripEmptyArgs(args);
  const unknown = checkUnknownKey(given, GET_EVENT_ARG_KEYS);
  if (unknown) return fail(unknown);

  if (given.slug === undefined) return fail("Error: slug parameter is required");
  if (typeof given.slug !== "string") return fail("Error: slug must be a string");
  const slug = given.slug.trim();
  if (!slug) return fail("Error: slug parameter is required");

  const locale = parseLocale(given.locale);
  if (!locale.ok) return locale;

  return { ok: true, value: { slug, locale: locale.value } };
}

export function parseNoArgs(args: Record<string, unknown>): ParseResult<undefined> {
  const given = stripEmptyArgs(args);
  const unknown = checkUnknownKey(given, []);
  if (unknown) return fail(unknown);
  return { ok: true, value: undefined };
}
