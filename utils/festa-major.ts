import type { EventSummaryResponseDTO } from "types/api/event";
import type { FestaDetailResponseDTO } from "types/api/festa";
import type {
  FestaMajorAct,
  FestaMajorActState,
  FestaMajorDayGroup,
  FestaMajorDayNeighborResult,
  FestaMajorEdition,
  FestaMajorEditionSummary,
  FestaMajorTimeSlot,
  FestaMajorYearChoice,
} from "types/festa-major";
import {
  EXPIRED_EVENT_NOINDEX_DAYS,
  FESTA_MAJOR_MIN_INDEXABLE_ACTS,
  MS_PER_DAY,
} from "./constants";
import { addDaysYmd } from "./date-helpers";
import { madridWallClockMs, wallClockDay, wallClockMs } from "./event-window";
import { computeTemporalStatus } from "./event-status";
import { festaDayAnchorId } from "./festa-major-paths";
import { dropPlaceParts } from "./string-helpers";
import { stripHtmlTags } from "./sanitize";

const ymd = (value: string | null | undefined): string =>
  /^\d{4}-\d{2}-\d{2}/.test(value ?? "") ? (value as string).slice(0, 10) : "";

export const dayNumber = (date: string): number =>
  Math.round(Date.parse(`${date}T00:00:00Z`) / MS_PER_DAY);

/**
 * Whether an act's page is still served on `today` (Madrid YYYY-MM-DD). Once
 * it is expired (isExpiredEvent), the proxy 301s it to its town hub, so a hub
 * linking it would loop back to itself.
 */
export const actHasPage = (
  act: Pick<FestaMajorAct, "endDate">,
  today: string,
): boolean => dayNumber(today) - dayNumber(act.endDate) <= EXPIRED_EVENT_NOINDEX_DAYS;

const sortKey = (act: FestaMajorAct): string =>
  `${act.startDate}T${act.startTime ?? "99:99"}`;

export const compareActs = (a: FestaMajorAct, b: FestaMajorAct): number =>
  sortKey(a).localeCompare(sortKey(b)) || a.title.localeCompare(b.title);

/** The lean act the hubs cache, or null when the event has no usable start date. */
export function toFestaMajorAct(
  event: EventSummaryResponseDTO,
): FestaMajorAct | null {
  const startDate = ymd(event.startDate);
  const title = stripHtmlTags(event.title ?? "");
  if (!startDate || !event.slug || !title) return null;
  const endDate = ymd(event.endDate);
  const url = event.url?.trim();
  return {
    id: String(event.id),
    slug: event.slug,
    title,
    startDate,
    startTime: event.startTime || null,
    endDate: endDate && endDate >= startDate ? endDate : startDate,
    endTime: event.endTime || null,
    // The hub already names the town: "Plaça de la Creu, Cardedeu, Vallès Oriental" → "Plaça de la Creu".
    location: dropPlaceParts(
      stripHtmlTags(event.location ?? ""),
      event.city?.name,
      event.region?.name,
    ),
    ...(event.imageUrl?.trim() ? { imageUrl: event.imageUrl } : {}),
    ...(url && /^https?:\/\//i.test(url) ? { url } : {}),
  };
}

export function mainEdition<
  T extends FestaMajorEditionSummary | FestaMajorEdition,
>(editions: T[]): T | null {
  const size = (e: T) => ("count" in e ? e.count : e.acts.length);
  return editions.reduce<T | null>(
    (best, e) => (!best || size(e) > size(best) ? e : best),
    null,
  );
}

/**
 * This year once its programme is out (enough acts, or as many as last year);
 * until then last year's, so a hub isn't thin or empty in spring.
 */
export function pickYear(
  currentYear: number,
  currentCount: number,
  previousCount: number,
): FestaMajorYearChoice {
  const isCurrentYear =
    currentCount >= Math.min(previousCount, FESTA_MAJOR_MIN_INDEXABLE_ACTS);
  return {
    currentYear,
    year: isCurrentYear ? currentYear : currentYear - 1,
    isCurrentYear,
  };
}

const capitalize = (value: string): string =>
  value.charAt(0).toLocaleUpperCase() + value.slice(1);

/** "Dissabte, 15 d’agost" for a YYYY-MM-DD date, in any server time zone. */
export const formatDayHeading = (date: string, locale: string): string =>
  capitalize(
    new Intl.DateTimeFormat(locale, {
      weekday: "long",
      day: "numeric",
      month: "long",
      timeZone: "UTC",
    }).format(new Date(`${date}T12:00:00Z`)),
  );

/** "Agost" for a YYYY-MM-DD date. */
export const formatMonthHeading = (date: string, locale: string): string =>
  capitalize(
    new Intl.DateTimeFormat(locale, { month: "long", timeZone: "UTC" }).format(
      new Date(`${date}T12:00:00Z`),
    ),
  );

/**
 * Acts sent without a real hour arrive as "00:00": the backend's "no time".
 */
export const isUntimedAct = (startTime?: string | null): boolean =>
  !startTime || startTime.slice(0, 5) === "00:00";

/** Timed acts before 06:00 belong to the previous evening's festa day. */
export const isAfterMidnightAct = (startTime?: string | null): boolean =>
  !isUntimedAct(startTime) && Number(startTime!.slice(0, 2)) < 6;

/** The festa day an act belongs to: after-midnight acts count as the night before. */
export const festaDayOf = (
  act: Pick<FestaMajorAct, "startDate" | "startTime">,
): string =>
  isAfterMidnightAct(act.startTime)
    ? addDaysYmd(act.startDate, -1)
    : act.startDate;

/** The festa day a wall-clock instant falls in (before 06:00 Madrid, the night before). */
export const festaDayForInstant = (instant: Date): string => {
  const ms = madridWallClockMs(instant);
  const day = wallClockDay(ms);
  return new Date(ms).getUTCHours() < 6 ? addDaysYmd(day, -1) : day;
};

/** Minutes into the festa day (06:00–06:00); untimed acts sort near the end. */
export const minutesSinceFestaDayStart = (
  startTime?: string | null,
): number => {
  if (isUntimedAct(startTime)) return 2000;
  const hour = Number(startTime!.slice(0, 2));
  const min = Number(startTime!.slice(3, 5));
  return hour < 6 ? (hour + 18) * 60 + min : (hour - 6) * 60 + min;
};

/** The time-of-day filter slot an act falls in; "" for untimed acts. */
export const getTimeSlot = (
  startTime?: string | null,
): FestaMajorTimeSlot | "" => {
  if (isUntimedAct(startTime)) return "";
  const hour = Number(startTime!.slice(0, 2));
  if (hour < 6) return "nit";
  if (hour < 13) return "mati";
  if (hour < 20) return "tarda";
  return "vespre";
};

export const compareFestaDayActs = (
  a: FestaMajorAct,
  b: FestaMajorAct,
): number =>
  festaDayOf(a).localeCompare(festaDayOf(b)) ||
  minutesSinceFestaDayStart(a.startTime) -
    minutesSinceFestaDayStart(b.startTime) ||
  a.title.localeCompare(b.title);

/** The Madrid wall-clock ms when an act stops covering the programme. */
export const actEndWallClockMs = (
  act: Pick<
    FestaMajorAct,
    "startDate" | "startTime" | "endDate" | "endTime"
  >,
): number => {
  const endTime = act.endTime?.slice(0, 5);
  if (endTime && endTime !== "00:00") {
    let endMs = wallClockMs(act.endDate, endTime);
    if (
      !isUntimedAct(act.startTime) &&
      act.endDate === act.startDate &&
      endMs <= wallClockMs(act.startDate, act.startTime!.slice(0, 5))
    ) {
      endMs += MS_PER_DAY; // ends past midnight on the "same" date
    }
    return endMs;
  }
  // An explicit midnight end means it stops at 00:00, covering nothing that day.
  if (endTime === "00:00" && act.endDate > act.startDate) {
    return wallClockMs(act.endDate, "00:00");
  }
  return wallClockMs(addDaysYmd(act.endDate, 1), "00:00");
};

/** Whether a multi-day act still runs during `day` (which starts at 06:00). */
export const actCoversFestaDay = (
  act: FestaMajorAct,
  day: string,
): boolean =>
  day > festaDayOf(act) && actEndWallClockMs(act) > wallClockMs(day, "06:00");

export const isMultiDayAct = (act: FestaMajorAct): boolean =>
  actCoversFestaDay(act, addDaysYmd(festaDayOf(act), 1));

/** An edition's acts grouped into festa days, with carried-over "also" acts. */
export function groupEditionDays(
  edition: FestaMajorEdition,
): FestaMajorDayGroup[] {
  const byDay = new Map<string, FestaMajorAct[]>();
  for (const act of edition.acts) {
    const day = festaDayOf(act);
    byDay.set(day, [...(byDay.get(day) ?? []), act]);
  }
  return [...byDay.keys()].sort().map((day) => ({
    day,
    anchorId: festaDayAnchorId(edition.key, day),
    acts: (byDay.get(day) ?? []).sort(compareFestaDayActs),
    also: edition.acts
      .filter((act) => actCoversFestaDay(act, day))
      .sort(compareFestaDayActs),
  }));
}

/** How an act shows against `now` on the programme. */
export const getActDisplayState = (
  act: FestaMajorAct,
  now: Date,
): FestaMajorActState => {
  const status = computeTemporalStatus(
    act.startDate,
    act.endDate,
    now,
    act.startTime,
    act.endTime,
  );
  if (status.state === "past") return "past";
  if (status.state === "upcoming") return "upcoming";
  if (isUntimedAct(act.startTime)) return "upcoming";
  return act.endTime && act.endTime.slice(0, 5) !== "00:00"
    ? "live"
    : "started";
};

const MAX_NEIGHBOR_ACTS = 5;

/**
 * The acts sharing `currentAct`'s festa day inside its backend edition
 * (GET /festes/{slug} acts), centered on the current act, at most 5. The
 * `dayAnchorId` targets the programme's `#festa-<festaSlug>-<day>` section.
 */
export function selectEditionDayNeighbors(
  detail: FestaDetailResponseDTO,
  currentAct: Pick<FestaMajorAct, "id" | "startDate" | "startTime">,
): FestaMajorDayNeighborResult | null {
  const festaDay = festaDayOf(currentAct);
  const list = detail.acts
    .map(toFestaMajorAct)
    .filter((act): act is FestaMajorAct => act !== null)
    .filter((act) => festaDayOf(act) === festaDay)
    .sort(compareFestaDayActs);
  const idx = list.findIndex((act) => act.id === currentAct.id);
  if (idx === -1 || list.length <= 1) return null;
  const from = Math.max(0, Math.min(idx - 2, list.length - MAX_NEIGHBOR_ACTS));
  return {
    festaDay,
    editionLabel: detail.name,
    editionKey: detail.slug,
    dayAnchorId: festaDayAnchorId(detail.slug, festaDay),
    editionStart: detail.edition?.startDate,
    editionEnd: detail.edition?.endDate,
    editionTotalActs: detail.edition?.actCount ?? detail.acts.length,
    dayTotalActs: list.length,
    acts: list.slice(from, from + MAX_NEIGHBOR_ACTS),
    currentIndex: idx - from,
  };
}

/** "Dv 4" / "Fri 4" for a day chip on the programme rail. */
export const formatShortDayChip = (date: string, locale: string): string =>
  capitalize(
    new Intl.DateTimeFormat(locale, {
      weekday: "short",
      day: "numeric",
      timeZone: "UTC",
    }).format(new Date(`${date}T12:00:00Z`)),
  );
