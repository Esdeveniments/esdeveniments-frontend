import { hasEventEnded } from "@utils/event-window";
import { normalizeForSearch } from "@utils/string-helpers";
import type {
  ForYouCard,
  ForYouDriver,
  ForYouEvent,
  ForYouHistoryEntry,
  ForYouMatchLevel,
  ForYouProposal,
  ForYouRankInput,
  ForYouReason,
  ForYouSignal,
} from "types/for-you";

/** Points per match: a save counts double a view, a primary tag double a secondary one. */
export const FOR_YOU_POINTS: Record<
  ForYouSignal,
  Record<ForYouMatchLevel, number>
> = {
  save: { primary: 4, secondary: 2 },
  view: { primary: 2, secondary: 1 },
};
export const FOR_YOU_RADIUS_KM = 15;
export const FOR_YOU_PICKS = 4;

const MIN_MATCHES = 2;
const POSITION_WEIGHTS = [4, 3, 2, 1];
const EARTH_RADIUS_KM = 6371;

/** One saved event, or two distinct viewed events, each with a category. */
export function hasEnoughForYouHistory(
  history: ForYouHistoryEntry[],
): boolean {
  const usable = history.filter((entry) => entry.category);
  const viewed = new Set(
    usable
      .filter((entry) => entry.viewedAt !== undefined)
      .map((entry) => entry.id),
  );
  return (
    usable.some((entry) => entry.savedAt !== undefined) || viewed.size >= 2
  );
}

const toRadians = (degrees: number) => (degrees * Math.PI) / 180;

/** Straight-line distance between two town centres, or null without coordinates. */
export function forYouDistanceKm(
  origin: { latitude: number; longitude: number },
  point: { latitude?: number | null; longitude?: number | null } | null | undefined,
): number | null {
  if (
    !point ||
    typeof point.latitude !== "number" ||
    typeof point.longitude !== "number"
  ) {
    return null;
  }
  const lat1 = toRadians(origin.latitude);
  const lat2 = toRadians(point.latitude);
  const lon1 = toRadians(origin.longitude);
  const lon2 = toRadians(point.longitude);
  const a =
    Math.sin((lat2 - lat1) / 2) ** 2 +
    Math.cos(lat1) * Math.cos(lat2) * Math.sin((lon2 - lon1) / 2) ** 2;
  return 2 * EARTH_RADIUS_KM * Math.asin(Math.sqrt(a));
}

function matchLevel(
  event: ForYouEvent,
  category: string,
): ForYouMatchLevel | null {
  const [primary, ...secondary] = event.categories;
  if (primary?.slug === category) return "primary";
  return secondary.some((tag) => tag.slug === category) ? "secondary" : null;
}

function compareText(a: string, b: string): number {
  if (a < b) return -1;
  return a > b ? 1 : 0;
}

// One event can be listed under two ids from two sources. For a visitor it is
// one event, so the same title (accents, spacing and punctuation aside), start
// day and town is one card.
function titleKey(event: ForYouEvent): string {
  const title = normalizeForSearch(event.title).replace(/[^\p{L}\p{N}]+/gu, "");
  return `${title}|${event.startDate}|${event.city?.slug}`;
}

/**
 * Scores the candidates against the visitor's history and decides whether the
 * first four should change. The current row stays whenever the proposal has
 * fewer than two matching cards or does not outscore the current first four.
 */
export function rankForYou<T extends ForYouEvent>({
  sourceEventId,
  town,
  history,
  townCandidates,
  nearbyCandidates,
  relatedEvents,
  promotedIds,
  now = new Date(),
}: ForYouRankInput<T>): ForYouProposal<T> {
  const empty: ForYouProposal<T> = {
    replace: false,
    reason: "no-history",
    cards: [],
    localMatches: 0,
    reasonCategory: "",
    reasonSignal: "view",
  };
  // The event on screen is recorded for later pages; it never recommends itself.
  const earlier = history.filter((entry) => entry.id !== sourceEventId);
  if (!hasEnoughForYouHistory(earlier)) return empty;

  const blocked = new Set([
    sourceEventId,
    ...promotedIds,
    ...earlier.map((entry) => entry.id),
  ]);
  const driversById = new Map<string, ForYouDriver[]>();
  const drivers = (event: T): ForYouDriver[] => {
    const known = driversById.get(event.id);
    if (known) return known;
    const list: ForYouDriver[] = [];
    if (!blocked.has(event.id)) {
      for (const entry of earlier) {
        const level = entry.category && matchLevel(event, entry.category);
        if (!level) continue;
        const signal: ForYouSignal =
          entry.savedAt !== undefined ? "save" : "view";
        list.push({
          entryId: entry.id,
          category: entry.category,
          signal,
          level,
          points: FOR_YOU_POINTS[signal][level],
        });
      }
    }
    driversById.set(event.id, list);
    return list;
  };
  const points = (event: T) =>
    drivers(event).reduce((sum, driver) => sum + driver.points, 0);
  const eligible = (event: T) =>
    !blocked.has(event.id) && !hasEventEnded(event, now);
  const inTown = (event: T) => event.city?.slug === town.slug;
  const km = (event: T) =>
    inTown(event) ? 0 : forYouDistanceKm(town, event.city);

  const local = townCandidates.filter(
    (event) => inTown(event) && eligible(event) && points(event) > 0,
  );
  // Several listings of one event are one match for the visitor.
  const localMatches = new Set(local.map(titleKey)).size;
  const nearby = nearbyCandidates.filter((event) => {
    if (inTown(event) || !eligible(event) || points(event) === 0) return false;
    const distance = km(event);
    return distance !== null && distance <= FOR_YOU_RADIUS_KM;
  });
  const pool = localMatches >= FOR_YOU_PICKS ? local : [...local, ...nearby];
  const ranked = [...pool].sort(
    (a, b) =>
      points(b) - points(a) ||
      Number(inTown(b)) - Number(inTown(a)) ||
      (km(a) ?? Infinity) - (km(b) ?? Infinity) ||
      compareText(a.startDate, b.startDate) ||
      compareText(a.id, b.id),
  );

  const picks: T[] = [];
  const shown = new Set<string>();
  for (const event of ranked) {
    if (shown.has(titleKey(event))) continue;
    shown.add(titleKey(event));
    picks.push(event);
    if (picks.length === FOR_YOU_PICKS) break;
  }
  const pickedIds = new Set(picks.map((event) => event.id));
  const fill: T[] = [];
  for (const event of relatedEvents) {
    if (!eligible(event) || pickedIds.has(event.id) || shown.has(titleKey(event))) {
      continue;
    }
    shown.add(titleKey(event));
    fill.push(event);
  }
  const proposed = [...picks, ...fill].slice(0, FOR_YOU_PICKS);
  const weighted = (events: T[]) =>
    events
      .slice(0, FOR_YOU_PICKS)
      .reduce(
        (sum, event, index) => sum + POSITION_WEIGHTS[index] * points(event),
        0,
      );
  const matches = proposed.filter((event) => points(event) > 0).length;
  const replace =
    matches >= MIN_MATCHES && weighted(proposed) > weighted(relatedEvents);

  const headIds = new Set(proposed.map((event) => event.id));
  const ordered = [
    ...proposed,
    ...fill.filter((event) => !headIds.has(event.id)),
  ].slice(0, Math.max(relatedEvents.length, proposed.length));
  const cards: ForYouCard<T>[] = replace
    ? ordered.map((event) => ({
        event,
        points: points(event),
        drivers: drivers(event),
        km: km(event),
        inTown: inTown(event),
        existing: !pickedIds.has(event.id),
      }))
    : [];

  // The gate reads the proposed first four, so the reason names the strongest
  // category among them: a row with no qualifying pick still has one.
  const totals = new Map<string, { points: number; saved: boolean }>();
  for (const pick of proposed) {
    for (const driver of drivers(pick)) {
      const total = totals.get(driver.category) ?? { points: 0, saved: false };
      totals.set(driver.category, {
        points: total.points + driver.points,
        saved: total.saved || driver.signal === "save",
      });
    }
  }
  const strongest = [...totals].sort(
    (a, b) =>
      b[1].points - a[1].points || Number(b[1].saved) - Number(a[1].saved),
  )[0];

  let reason: ForYouReason = "current-row-stronger";
  if (replace) reason = "replaced";
  else if (matches < MIN_MATCHES) reason = "fewer-than-two";

  return {
    replace,
    reason,
    cards,
    localMatches,
    reasonCategory: strongest?.[0] ?? "",
    reasonSignal: strongest?.[1].saved ? "save" : "view",
  };
}
