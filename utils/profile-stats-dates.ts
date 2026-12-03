import { getMonthNames } from "@utils/constants";
import type { ProfileStatsDayForm as DayForm } from "types/profile-stats";
import type { AppLocale } from "types/i18n";

// getFormattedDate has no "el"/"del"/"al" forms, so the report words its own
// dates: the Catalan articles change with the day (l'1, l'11).
const CATALAN_VOWEL = /^[aeiouàèéíòóú]/i;

// Catalan reads "l'1" and "l'11" (un, onze) but "el 8" and "el 21".
const catalanApostropheDays = new Set([1, 11]);

const ARTICLES: Record<Exclude<AppLocale, "en">, Record<DayForm, [string, string]>> = {
  ca: { on: ["el ", "l’"], of: ["del ", "de l’"], to: ["al ", "a l’"] },
  es: { on: ["el ", "el "], of: ["del ", "del "], to: ["al ", "al "] },
};

const parseDay = (ymd: string) => {
  const [year, month, day] = ymd.split("-").map(Number);
  return { year, month: month - 1, day };
};

function dayLabel(day: number, locale: AppLocale, form: DayForm): string {
  if (locale === "en") return String(day);
  const [plain, apostrophe] = ARTICLES[locale][form];
  return `${locale === "ca" && catalanApostropheDays.has(day) ? apostrophe : plain}${day}`;
}

function monthLabel(month: number, locale: AppLocale): string {
  const name = getMonthNames(locale)[month];
  if (locale === "ca") return `${CATALAN_VOWEL.test(name) ? "d’" : "de "}${name}`;
  return locale === "es" ? `de ${name}` : name;
}

/** "l’1 de desembre", "el 22 de novembre", "del 18 de novembre" (form "of"), "1 December". */
export function formatStatsDay(
  ymd: string,
  locale: AppLocale,
  form: DayForm = "on",
): string {
  const { month, day } = parseDay(ymd);
  return `${dayLabel(day, locale, form)} ${monthLabel(month, locale)}`;
}

/** "del 22 al 28 de novembre", "de l’1 al 7 de desembre", "from 28 November to 4 December". */
export function formatStatsRange(
  from: string,
  to: string,
  locale: AppLocale,
): string {
  if (from === to) {
    return locale === "en"
      ? `on ${formatStatsDay(from, locale)}`
      : formatStatsDay(from, locale, "of");
  }
  const start = parseDay(from);
  const end = parseDay(to);
  const sameMonth = start.month === end.month && start.year === end.year;
  const startDay = dayLabel(start.day, locale, "of");
  const startText = sameMonth
    ? startDay
    : `${startDay} ${monthLabel(start.month, locale)}`;
  const endText = `${dayLabel(end.day, locale, "to")} ${monthLabel(end.month, locale)}`;
  return locale === "en"
    ? `from ${startText} to ${endText}`
    : `${startText} ${endText}`;
}

/**
 * "12 de desembre", "21–22 de novembre", "28 de novembre – 2 de desembre". Built
 * by hand: Intl's formatRange puts thin spaces around the dash in Node's ICU
 * and plain characters in the browser's, which fails hydration in English.
 */
export function formatStatsEventDates(
  start: string,
  end: string | null,
  locale: AppLocale,
): string {
  const first = parseDay(start);
  const startText = `${first.day} ${monthLabel(first.month, locale)}`;
  if (!end || end === start) return startText;
  const last = parseDay(end);
  const endText = `${last.day} ${monthLabel(last.month, locale)}`;
  return first.month === last.month && first.year === last.year
    ? `${first.day}–${endText}`
    : `${startText} – ${endText}`;
}
