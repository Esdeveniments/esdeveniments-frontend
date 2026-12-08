import type { EventSummaryResponseDTO } from "types/api/event";
import type {
  FestaMajorAct,
  FestaMajorActState,
  FestaMajorDayGroup,
  FestaMajorDayNeighborResult,
  FestaMajorEdition,
  FestaMajorEditionSummary,
  FestaMajorName,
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
import { consolidateKeys, extractFestaName } from "./festa-major-name";
import { festaDayAnchorId } from "./festa-major-paths";
import { dropPlaceParts, normalizeForSearch } from "./string-helpers";
import { stripHtmlTags } from "./sanitize";

/** Acts more than this many days after the previous one start a new festa. */
const CLUSTER_GAP_DAYS = 14;
/**
 * Unnamed acts longer than this from the first one start a new festa: in a city
 * with festes all year ("Concert de Festa Major" every other week) they would
 * otherwise chain into one festa running for months.
 */
const MAX_UNNAMED_SPAN_DAYS = 28;
/** Longer acts (exhibitions) count only by their start day for a festa's dates. */
const MAX_COUNTED_SPAN_DAYS = 3;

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

/**
 * Drops repeats: same id, or the same title at the same start (scraped twice).
 * Of two copies it keeps the same one in any backend order, so the calendar and
 * the hub agree: the later end (more detail), then the lower id.
 */
export function dedupeActs<T extends FestaMajorAct>(acts: T[]): T[] {
  const seen = new Set<string>();
  const kept = new Set<T>();
  const preferred = acts.toSorted(
    (a, b) =>
      b.endDate.localeCompare(a.endDate) ||
      Number(a.id) - Number(b.id) ||
      a.id.localeCompare(b.id),
  );
  for (const act of preferred) {
    const keys = [
      `id:${act.id}`,
      `t:${normalizeForSearch(act.title)}|${act.startDate}|${act.startTime ?? ""}`,
    ];
    if (keys.some((key) => seen.has(key))) continue;
    keys.forEach((key) => seen.add(key));
    kept.add(act);
  }
  return acts.filter((act) => kept.has(act));
}

const countedEnd = (act: FestaMajorAct): string =>
  dayNumber(act.endDate) - dayNumber(act.startDate) <= MAX_COUNTED_SPAN_DAYS
    ? act.endDate
    : act.startDate;

function toEdition(
  name: FestaMajorName,
  acts: FestaMajorAct[],
): FestaMajorEdition {
  const sorted = acts.toSorted(compareActs);
  return {
    ...name,
    start: sorted[0].startDate,
    end: sorted.map(countedEnd).reduce((a, b) => (b > a ? b : a)),
    acts: sorted,
  };
}

const isWithin = (date: string, edition: FestaMajorEdition): boolean =>
  dayNumber(date) >= dayNumber(edition.start) - 1 &&
  dayNumber(date) <= dayNumber(edition.end) + 1;

/**
 * Splits acts into runs where each act starts at most CLUSTER_GAP_DAYS after
 * the run's latest start and at most `maxSpanDays` after its first.
 */
function clusterByTime(
  acts: FestaMajorAct[],
  maxSpanDays = Number.POSITIVE_INFINITY,
): FestaMajorAct[][] {
  const clusters: FestaMajorAct[][] = [];
  let latest = Number.NEGATIVE_INFINITY;
  let first = Number.NEGATIVE_INFINITY;
  for (const act of acts.toSorted(compareActs)) {
    const day = dayNumber(act.startDate);
    if (
      clusters.length === 0 ||
      day - latest > CLUSTER_GAP_DAYS ||
      day - first > maxSpanDays
    ) {
      clusters.push([]);
      first = day;
    }
    clusters[clusters.length - 1].push(act);
    latest = Math.max(latest, day);
  }
  return clusters;
}

/**
 * Groups one town's acts of one year into festes. Named acts ("Festa Major de
 * Sant Roc") group by name; an unnamed act ("Festa Major 2026: pregó") joins a
 * named festa only when its date falls inside exactly one of them, otherwise
 * it belongs to the town's own festa major of that time of year.
 */
export function groupEditions(
  acts: FestaMajorAct[],
  townLabel: string,
): FestaMajorEdition[] {
  const names = new Map(
    acts.map((act) => [act.id, extractFestaName(act.title, townLabel)]),
  );
  const canonical = consolidateKeys([...names.values()].map((n) => n.key));
  // Canonical keys are always raw keys, so each has its own label.
  const labels = new Map<string, string | null>();
  for (const name of names.values()) {
    if (name.key && !labels.has(name.key)) labels.set(name.key, name.label);
  }

  const editions: FestaMajorEdition[] = [];
  for (const cluster of clusterByTime(acts)) {
    const named = new Map<string, FestaMajorAct[]>();
    const unnamed: FestaMajorAct[] = [];
    for (const act of cluster) {
      const raw = names.get(act.id)?.key ?? "";
      const key = canonical.get(raw) ?? raw;
      if (!key) unnamed.push(act);
      else named.set(key, [...(named.get(key) ?? []), act]);
    }
    const namedEditions = [...named].map(([key, group]) =>
      toEdition({ key, label: labels.get(key) ?? null }, group),
    );
    const leftover: FestaMajorAct[] = [];
    for (const act of unnamed) {
      const hosts = namedEditions.filter((e) => isWithin(act.startDate, e));
      if (hosts.length === 1) hosts[0].acts.push(act);
      else leftover.push(act);
    }
    editions.push(
      ...namedEditions.map(({ key, label, acts: group }) =>
        toEdition({ key, label }, group),
      ),
      ...clusterByTime(leftover, MAX_UNNAMED_SPAN_DAYS).map((group) =>
        toEdition({ key: "", label: null }, group),
      ),
    );
  }
  return editions.sort(
    (a, b) => a.start.localeCompare(b.start) || a.key.localeCompare(b.key),
  );
}

export const summarizeEdition = ({
  acts,
  ...rest
}: FestaMajorEdition): FestaMajorEditionSummary => {
  const imageUrl = acts.find((act) => act.imageUrl)?.imageUrl;
  return { ...rest, count: acts.length, ...(imageUrl ? { imageUrl } : {}) };
};

/** The festa with most acts; ties go to the earliest. */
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

/** Groups acts by start day, in order. */
export function groupByDay<T extends FestaMajorAct>(
  acts: T[],
): [string, T[]][] {
  const days = new Map<string, T[]>();
  for (const act of acts.toSorted(compareActs)) {
    days.set(act.startDate, [...(days.get(act.startDate) ?? []), act]);
  }
  return [...days];
}

export const yearRange = (year: number): { from: string; to: string } => ({
  from: `${year}-01-01`,
  to: `${year}-12-31`,
});

/** The Madrid year of a YYYY-MM-DD date string. */
export const yearOf = (date: string): number => Number(date.slice(0, 4));

/** The API matches events that overlap the year; keep the ones that start in it. */
export const startingIn = <T extends FestaMajorAct>(
  acts: T[],
  year: number,
): T[] => acts.filter((act) => yearOf(act.startDate) === year);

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
 * The acts sharing `currentAct`'s festa day inside its own edition (never a
 * neighbouring named festa's), centered on the current act, at most 5.
 */
export function selectSameDayNeighbors(
  acts: FestaMajorAct[],
  currentAct: Pick<FestaMajorAct, "id" | "startDate" | "startTime">,
  townLabel: string,
): FestaMajorDayNeighborResult | null {
  const editions = groupEditions(dedupeActs(acts), townLabel);
  const edition = editions.find((e) =>
    e.acts.some((a) => a.id === currentAct.id),
  );
  if (!edition) return null;
  const festaDay = festaDayOf(currentAct);
  const list = edition.acts
    .filter((a) => festaDayOf(a) === festaDay)
    .sort(compareFestaDayActs);
  const idx = list.findIndex((a) => a.id === currentAct.id);
  if (idx === -1 || list.length <= 1) return null;
  const from = Math.max(0, Math.min(idx - 2, list.length - MAX_NEIGHBOR_ACTS));
  return {
    festaDay,
    editionLabel: edition.label,
    editionKey: edition.key,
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
