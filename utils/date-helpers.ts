import {
  getDayNames,
  getMonthNames,
  getShortDayNames,
  getShortMonthNames,
  MS_PER_DAY,
  TIMEZONE_MADRID,
} from "./constants";
import type {
  DateObject,
  FormattedDateResult,
  EventTimeLabels,
} from "types/event";
import type { EventTimeDTO } from "types/api/event";
import localeLabels from "../i18n/locale-labels.generated.json";
import { DEFAULT_LOCALE, type AppLocale } from "types/i18n";

export type { EventTimeLabels };

export const convertTZ = (date: Date | string, tzString: string): Date =>
  new Date(
    (typeof date === "string" ? new Date(date) : date).toLocaleString("en-US", {
      timeZone: tzString,
    }),
  );

function calculateDetailedDurationISO8601(start: Date, end: Date): string {
  const differenceInMs = end.getTime() - start.getTime();

  const days = Math.floor(differenceInMs / (1000 * 60 * 60 * 24));
  const hours = Math.floor(
    (differenceInMs % (1000 * 60 * 60 * 24)) / (1000 * 60 * 60),
  );
  const minutes = Math.floor((differenceInMs % (1000 * 60 * 60)) / (1000 * 60));
  const seconds = Math.floor((differenceInMs % (1000 * 60)) / 1000);

  let duration = "P";
  if (days > 0) duration += `${days}D`;

  if (hours > 0 || minutes > 0 || seconds > 0) {
    duration += "T";
    if (hours > 0) duration += `${hours}H`;
    if (minutes > 0) duration += `${minutes}M`;
    if (seconds > 0) duration += `${seconds}S`;
  }

  return duration === "P" ? "PT1H" : duration;
}

// Ranges longer than this (exhibitions, seasons) get no date label.
const MAX_DATE_LABEL_RANGE_DAYS = 31;

/**
 * Short localized day/month label for titles, without the year:
 * "7 d’octubre", "7–9 de novembre", "October 30 – November 2".
 * Returns "" for invalid dates or ranges over a month.
 */
export function formatShortDateRange(
  start: string | Date,
  end: string | Date | null | undefined,
  locale: AppLocale,
): string {
  const startDate = new Date(start);
  const endDate = end ? new Date(end) : startDate;
  if (Number.isNaN(startDate.getTime()) || Number.isNaN(endDate.getTime())) {
    return "";
  }
  const spanDays = (endDate.getTime() - startDate.getTime()) / 86_400_000;
  if (spanDays > MAX_DATE_LABEL_RANGE_DAYS) return "";
  const formatter = new Intl.DateTimeFormat(locale, {
    day: "numeric",
    month: "long",
    timeZone: TIMEZONE_MADRID,
  });
  return spanDays > 0
    ? formatter.formatRange(startDate, endDate)
    : formatter.format(startDate);
}

const formatDateForLocale = (
  locale: AppLocale,
  day: number,
  monthName: string,
  year: number,
  includeYear: boolean,
): string => {
  switch (locale) {
    case "es":
      return includeYear
        ? `${day} de ${monthName} de ${year}`
        : `${day} de ${monthName}`;
    case "en":
      return includeYear
        ? `${monthName} ${day}, ${year}`
        : `${monthName} ${day}`;
    case "ca":
    default: {
      // Catalan elides "de" before a vowel: "d’abril", "d’agost", "d’octubre".
      const de = /^[aeiouàèéíòóú]/i.test(monthName) ? "d’" : "de ";
      return includeYear
        ? `${day} ${de}${monthName} del ${year}`
        : `${day} ${de}${monthName}`;
    }
  }
};

/** One-line event date: `formatRange(start, end)` for a range, else "dijous, 8 d'octubre del 2026". */
export const formatEventDateLabel = (
  startDate: string,
  endDate: string | null | undefined,
  locale: AppLocale,
  formatRange: (start: string, end: string) => string,
): string => {
  const { formattedStart, formattedEnd, nameDay } = getFormattedDate(
    startDate,
    endDate,
    locale,
  );
  return formattedEnd
    ? formatRange(formattedStart, formattedEnd)
    : `${nameDay}, ${formattedStart}`;
};

export const getFormattedDate = (
  start: string | DateObject,
  end?: string | DateObject | null,
  locale: AppLocale = DEFAULT_LOCALE,
): FormattedDateResult => {
  const localeToUse = locale ?? DEFAULT_LOCALE;
  const days = getDayNames(localeToUse);
  const months = getMonthNames(localeToUse);

  const startDate = new Date(
    typeof start === "object" ? start.date || start.dateTime || "" : start,
  );
  const endDate = end
    ? new Date(typeof end === "object" ? end.date || end.dateTime || "" : end)
    : startDate;

  const startDateConverted = convertTZ(startDate, "Europe/Madrid");
  const endDateConverted = convertTZ(endDate, "Europe/Madrid");
  const duration = calculateDetailedDurationISO8601(startDate, endDate);

  const startDay = startDateConverted.getDate();
  const endDay = endDateConverted.getDate();
  const isSameMonth =
    startDateConverted.getMonth() === endDateConverted.getMonth();
  const isSameYear =
    startDateConverted.getFullYear() === endDateConverted.getFullYear();
  const isMultipleDays = !(isSameYear && isSameMonth && startDay === endDay);

  const weekDay = startDateConverted.getDay();
  const month = startDateConverted.getMonth();
  const year = startDateConverted.getFullYear();
  const nameDay = days[weekDay];
  const nameMonth = months[month];

  const originalFormattedStart = formatDateForLocale(
    localeToUse,
    startDay,
    nameMonth,
    year,
    true,
  );

  const shouldShortenStartForSameMonthRange =
    localeToUse !== "en" && isMultipleDays && isSameMonth && isSameYear;
  const formattedStart = shouldShortenStartForSameMonthRange
    ? `${startDay}`
    : formatDateForLocale(
        localeToUse,
        startDay,
        nameMonth,
        year,
        !(isMultipleDays && isSameYear),
      );

  const formattedEndFull = formatDateForLocale(
    localeToUse,
    endDay,
    months[endDateConverted.getMonth()],
    endDateConverted.getFullYear(),
    true,
  );

  // English: collapse repeated month for same-month ranges.
  // Example: "December 19 – 23, 2025" instead of "December 19 – December 23, 2025".
  const formattedEnd =
    localeToUse === "en" && isMultipleDays && isSameMonth && isSameYear
      ? `${endDay}, ${endDateConverted.getFullYear()}`
      : formattedEndFull;

  const startTime = `${startDateConverted.getHours()}:${String(
    startDateConverted.getMinutes(),
  ).padStart(2, "0")}`;
  const endTime = `${endDateConverted.getHours()}:${String(
    endDateConverted.getMinutes(),
  ).padStart(2, "0")}`;

  return {
    originalFormattedStart,
    formattedStart,
    formattedEnd: isMultipleDays ? formattedEnd : null,
    startTime,
    endTime,
    nameDay,
    isMultipleDays,
    duration,
  };
};

/**
 * Converts ISO time string or Date to EventTimeDTO shape for backend requests.
 * Provides a default fallback for invalid or empty input.
 * Accepts:
 *   - "14:30:00" or "14:30" (ISO time format)
 *   - Date object
 *   - null/undefined returns default { hour: 0, minute: 0, second: 0, nano: 0 }
 */
export function parseTimeToEventTimeDTO(
  dateOrString: Date | string | null | undefined,
): EventTimeDTO {
  if (
    !dateOrString ||
    (typeof dateOrString === "string" && dateOrString.trim() === "")
  ) {
    return { hour: 0, minute: 0, second: 0, nano: 0 };
  }
  let date: Date | null = null;

  if (typeof dateOrString === "string") {
    const parts = dateOrString.split(":");
    if (parts.length < 2 || parts.length > 3) {
      return { hour: 0, minute: 0, second: 0, nano: 0 };
    }
    const [h, m, s] = parts.map(Number);
    // Validate numbers and ranges
    if (
      isNaN(h) ||
      isNaN(m) ||
      (parts.length === 3 && isNaN(s)) ||
      h < 0 ||
      h > 23 ||
      m < 0 ||
      m > 59 ||
      (typeof s === "number" && (s < 0 || s > 59))
    ) {
      return { hour: 0, minute: 0, second: 0, nano: 0 };
    }
    date = new Date(1970, 0, 1, h, m, s || 0);
  } else if (dateOrString instanceof Date && !isNaN(dateOrString.getTime())) {
    date = dateOrString;
  }
  if (!date) {
    return { hour: 0, minute: 0, second: 0, nano: 0 };
  }

  return {
    hour: date.getHours(),
    minute: date.getMinutes(),
    second: date.getSeconds(),
    nano: 0,
  };
}

/**
 * Convert Date object to LocalDate format (YYYY-MM-DD) for API compatibility.
 * Despite the name this is the UTC date (toISOString). For the browser-local
 * date and time the event form shows, use toLocalDateTimeString.
 * @param date - Date object to convert
 * @returns string in YYYY-MM-DD format
 */
export const toLocalDateString = (date: Date): string => {
  return date.toISOString().slice(0, 10);
};

/** Shifts a "YYYY-MM-DD" date by whole days (noon UTC, so DST can't move it). */
export const addDaysYmd = (date: string, days: number): string =>
  new Date(Date.parse(`${date}T12:00:00Z`) + days * MS_PER_DAY)
    .toISOString()
    .slice(0, 10);

/**
 * YYYY-MM-DD `months` later, clamping to the target month's last day
 * ("2026-10-31" + 4 → "2027-02-28"). Pure UTC math, string in/out.
 */
export const addMonthsYmd = (ymd: string, months: number): string => {
  const [year, month, day] = ymd.split("-").map(Number);
  const firstOfTarget = new Date(Date.UTC(year, month - 1 + months, 1));
  const lastDay = new Date(
    Date.UTC(firstOfTarget.getUTCFullYear(), firstOfTarget.getUTCMonth() + 1, 0),
  ).getUTCDate();
  const clamped = Math.min(day, lastDay);
  const mm = String(firstOfTarget.getUTCMonth() + 1).padStart(2, "0");
  const dd = String(clamped).padStart(2, "0");
  return `${firstOfTarget.getUTCFullYear()}-${mm}-${dd}`;
};

/** Whether `startDate` is at most `months` after `today` (hub year-switch window). */
export const isWithinSwitchWindow = (
  startDate: string,
  today: string,
  months = 4,
): boolean => startDate <= addMonthsYmd(today, months);

/** Easter Sunday of a year as "YYYY-MM-DD" (anonymous Gregorian algorithm). */
export function easterSundayYmd(year: number): string {
  const a = year % 19;
  const b = Math.floor(year / 100);
  const c = year % 100;
  const d = Math.floor(b / 4);
  const e = b % 4;
  const f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4);
  const k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31);
  const day = ((h + l - 7 * m + 114) % 31) + 1;
  return `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

/** Whole days from `from` to `to`, both "YYYY-MM-DD". */
export const daysBetweenYmd = (from: string, to: string): number =>
  Math.round((Date.parse(to) - Date.parse(from)) / MS_PER_DAY);

/**
 * Parses a form date value in local time. Edit forms prefill date-only
 * "YYYY-MM-DD" values, which `new Date()` would read as UTC midnight.
 */
export function parseLocalDateTime(value: string): Date {
  return new Date(/^\d{4}-\d{2}-\d{2}$/.test(value) ? `${value}T00:00` : value);
}

/**
 * "YYYY-MM-DDTHH:mm" in the browser's local time: the value the event form
 * shows and publishes. Never use toISOString() here, it shifts to UTC.
 */
export function toLocalDateTimeString(date: Date): string {
  // Fail like toISOString() did, instead of sending "NaN-NaN-NaN".
  if (Number.isNaN(date.getTime())) throw new RangeError("Invalid time value");
  const y = date.getFullYear();
  const mo = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  const h = String(date.getHours()).padStart(2, "0");
  const mi = String(date.getMinutes()).padStart(2, "0");
  return `${y}-${mo}-${d}T${h}:${mi}`;
}

const LOCAL_DATE_TIME =
  /^(\d{4}-(?:0[1-9]|1[0-2])-(?:0[1-9]|[12]\d|3[01]))(?:T((?:[01]\d|2[0-3]):[0-5]\d))?$/;

// Split by string, not through Date: a local time inside a DST gap would shift.
export function splitLocalDateTime(value: string): { date: string; time: string } {
  const match = LOCAL_DATE_TIME.exec(value);
  const [year, month, day] = (match?.[1] ?? "").split("-").map(Number);
  // UTC round trip: rejects a day the month does not have, such as 02-31.
  if (!match || new Date(Date.UTC(year, month - 1, day)).getUTCDate() !== day) {
    throw new RangeError("Invalid time value");
  }
  return { date: match[1], time: match[2] ?? "00:00" };
}

/**
 * Format time string for API compatibility (HH:mm format)
 * @param timeString - Time string in various formats
 * @returns string in HH:mm format or empty string if invalid
 */
export const formatTimeForAPI = (timeString: string): string => {
  if (!timeString || !timeString.includes(":")) return "";
  const [hour, minute] = timeString.split(":");
  return `${hour}:${minute}`;
};

const defaultEventTimeLabels: EventTimeLabels = localeLabels.utils
  .EventTime as EventTimeLabels;

const fillTemplate = (
  template: string,
  replacements: Record<string, string>,
): string =>
  Object.entries(replacements).reduce(
    (acc, [key, value]) => acc.replace(`{${key}}`, value),
    template,
  );

/**
 * Format time from API response (EventTimeDTO) to string format
 * @param timeObj - EventTimeDTO object from API
 * @returns string in HH:mm format
 */
export const formatTimeFromAPI = (timeObj: EventTimeDTO): string => {
  const hour = String(timeObj.hour).padStart(2, "0");
  const minute = String(timeObj.minute).padStart(2, "0");
  return `${hour}:${minute}`;
};

/**
 * Normalize an end time so identical start/end times are treated as "no end time".
 */
export const normalizeEndTime = (
  startTime?: string | null,
  endTime?: string | null,
): string | null => {
  if (!endTime) return null;
  return startTime && startTime === endTime ? null : endTime;
};

export const buildEventTimeLabels = (
  t: (key: string, values?: Record<string, string>) => string,
): EventTimeLabels => ({
  consult: t("consult"),
  startsAt: t("startsAt", { time: "{time}" }),
  range: t("range", { start: "{start}", end: "{end}" }),
  simpleRange: t("simpleRange", { start: "{start}", end: "{end}" }),
});

/**
 * Format event time for display in UI
 * Returns "Consultar horaris" if no start time or start time is "00:00" (all-day event)
 * Returns just the start time if no end time is provided
 * Returns time range "HH:mm - HH:mm" if both times are available
 * @param startTime - Start time in HH:mm format or null/undefined
 * @param endTime - End time in HH:mm format or null/undefined
 * @returns Formatted time string for display
 */
export const formatEventTimeDisplay = (
  startTime?: string | null,
  endTime?: string | null,
  labels: EventTimeLabels = defaultEventTimeLabels,
): string => {
  // Ensure we only work with HH:mm
  const cleanStart = startTime ? formatTimeForAPI(startTime) : null;
  const cleanEnd = endTime ? formatTimeForAPI(endTime) : null;

  const normalizedEndTime = normalizeEndTime(cleanStart, cleanEnd);
  const hasStartTime = !!cleanStart && cleanStart !== "00:00";
  const hasEndTime = !!normalizedEndTime && normalizedEndTime !== "00:00";

  // No start time or all-day event (00:00) -> show "Consultar horaris"
  if (!hasStartTime) {
    return labels.consult;
  }

  // Has start time but no end time -> show just start time
  if (!hasEndTime) {
    return cleanStart;
  }

  // Both times available -> show range
  return fillTemplate(labels.simpleRange, {
    start: cleanStart,
    end: normalizedEndTime,
  });
};

/**
 * Format event time for display in event detail page with natural Catalan phrases
 * Returns "Consultar horaris" if no start time or start time is "00:00" (all-day event)
 * Returns "Comença a les HH:mm" if only start time is provided
 * Returns "De HH:mm a HH:mm" if both times are available
 * @param startTime - Start time in HH:mm format or null/undefined
 * @param endTime - End time in HH:mm format or null/undefined
 * @returns Formatted time string for display in detail page
 */
export const formatEventTimeDisplayDetail = (
  startTime?: string | null,
  endTime?: string | null,
  labels: EventTimeLabels = defaultEventTimeLabels,
): string => {
  // Ensure we only work with HH:mm
  const cleanStart = startTime ? formatTimeForAPI(startTime) : null;
  const cleanEnd = endTime ? formatTimeForAPI(endTime) : null;

  const normalizedEndTime = normalizeEndTime(cleanStart, cleanEnd);
  const hasStartTime = !!cleanStart && cleanStart !== "00:00";
  const hasEndTime = !!normalizedEndTime && normalizedEndTime !== "00:00";

  // No start time or all-day event (00:00) -> show "Consultar horaris"
  if (!hasStartTime) {
    return labels.consult;
  }

  // Has start time but no end time -> show "Comença a les HH:mm"
  if (!hasEndTime) {
    return fillTemplate(labels.startsAt, { time: cleanStart });
  }

  // Both times available -> show "De HH:mm a HH:mm"
  return fillTemplate(labels.range, {
    start: cleanStart,
    end: normalizedEndTime,
  });
};

/**
 * Format a date for card display: abbreviated weekday + day + abbreviated month.
 * Omits year when the event is in the current year.
 * Multi-day events also return the end date alone (`endLabel`, `endDay`) for
 * "Until …" labels.
 * Examples:
 *   ca: "Ds. 28 feb." | "Ds. 28 feb. 2027"
 *   en: "Sat, Feb 28" | "Sat, Feb 28, 2027"
 *   es: "Sáb. 28 feb." | "Sáb. 28 feb. 2027"
 */
export const formatCardDate = (
  start: string,
  end?: string | null,
  locale: AppLocale = DEFAULT_LOCALE,
): { cardDate: string; isMultiDay: boolean; endLabel?: string; endDay?: number } => {
  const shortDays = getShortDayNames(locale);
  const shortMonths = getShortMonthNames(locale);

  const startDate = convertTZ(new Date(start), "Europe/Madrid");
  const endDate = end ? convertTZ(new Date(end), "Europe/Madrid") : startDate;

  const startDay = startDate.getDate();
  const endDay = endDate.getDate();
  const isMultiDay =
    startDay !== endDay ||
    startDate.getMonth() !== endDate.getMonth() ||
    startDate.getFullYear() !== endDate.getFullYear();

  const currentYear = convertTZ(new Date(), "Europe/Madrid").getFullYear();
  const startYear = startDate.getFullYear();
  const endYear = endDate.getFullYear();
  const showStartYear = startYear !== currentYear;
  const showEndYear = endYear !== currentYear;

  const weekDay = shortDays[startDate.getDay()];
  const monthName = shortMonths[startDate.getMonth()];

  const formatSingleDate = (
    day: number,
    month: string,
    year: number,
    showYear: boolean,
    dayName?: string,
  ): string => {
    const yearSuffix = showYear
      ? locale === "en"
        ? `, ${year}`
        : ` ${year}`
      : "";
    if (locale === "en") {
      const prefix = dayName ? `${dayName}, ` : "";
      return `${prefix}${month} ${day}${yearSuffix}`;
    }
    const prefix = dayName ? `${dayName} ` : "";
    return `${prefix}${day} ${month}${yearSuffix}`;
  };

  if (!isMultiDay) {
    return {
      cardDate: formatSingleDate(
        startDay,
        monthName,
        startYear,
        showStartYear,
        weekDay,
      ),
      isMultiDay: false,
    };
  }

  const endMonthName = shortMonths[endDate.getMonth()];

  const startPart = formatSingleDate(
    startDay,
    monthName,
    startYear,
    showStartYear,
  );
  const endPart = formatSingleDate(endDay, endMonthName, endYear, showEndYear);

  return {
    cardDate: `${startPart} – ${endPart}`,
    isMultiDay: true,
    endLabel: endPart,
    endDay,
  };
};

/**
 * Parses a date string from the backend as UTC milliseconds.
 * Backend omits timezone suffix (e.g. "2026-04-28T18:17:23") — we append "Z"
 * unless the string already has a timezone offset or "Z" suffix.
 * Returns null if the string is empty, undefined, or unparseable.
 */
export function parseBackendDateAsUtcMs(
  date: string | undefined | null,
): number | null {
  if (!date) return null;
  const hasTimezone = /Z|[+-]\d{2}:\d{2}$/.test(date);
  const utcString = hasTimezone ? date : `${date}Z`;
  const ms = new Date(utcString).getTime();
  return isNaN(ms) ? null : ms;
}
