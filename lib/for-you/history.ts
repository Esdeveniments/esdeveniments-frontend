import { isForYouPreviewEnabled } from "@config/for-you";
import type { ForYouActivity, ForYouHistoryEntry } from "types/for-you";
import { FOR_YOU_OPT_IN_KEY, readOptInToken, storage } from "./opt-in";

// The visitor's Per a tu history lives only in this browser. The opt-in key
// holds a token; the history sits under a key made from that token, so a
// write that started under an earlier opt-in can never reach a newer history.
const HISTORY_PREFIX = "for-you:history:v1:";
const CHANGE_EVENT = "for-you:change";
const MAX_EVENTS = 30;
const MAX_AGE_MS = 30 * 24 * 60 * 60 * 1000;

function historyKey(token: string): string {
  return HISTORY_PREFIX + token;
}

function removeKey(store: Storage, key: string): void {
  try {
    store.removeItem(key);
  } catch {
    // Blocked storage: nothing was written, so nothing to erase.
  }
}

function removeHistoryKeys(store: Storage, keep?: string): void {
  const keys: string[] = [];
  for (let i = 0; i < store.length; i++) {
    const key = store.key(i);
    if (key?.startsWith(HISTORY_PREFIX) && key !== keep) keys.push(key);
  }
  keys.forEach((key) => removeKey(store, key));
}

function latest(entry: ForYouHistoryEntry): number {
  return Math.max(entry.viewedAt ?? 0, entry.savedAt ?? 0);
}

function timestamp(value: unknown, now: number): number | undefined {
  if (typeof value !== "number" || !Number.isFinite(value)) return undefined;
  return value > 0 && now - value <= MAX_AGE_MS ? value : undefined;
}

function liveEntries(parsed: unknown, now: number): ForYouHistoryEntry[] {
  if (!Array.isArray(parsed)) return [];
  const entries: ForYouHistoryEntry[] = [];
  for (const raw of parsed) {
    if (!raw || typeof raw !== "object") continue;
    const record = raw as Record<string, unknown>;
    const id = typeof record.id === "string" ? record.id : "";
    const viewedAt = timestamp(record.viewedAt, now);
    const savedAt = timestamp(record.savedAt, now);
    if (!id || (viewedAt === undefined && savedAt === undefined)) continue;
    entries.push({
      id,
      category: typeof record.category === "string" ? record.category : "",
      town: typeof record.town === "string" ? record.town : "",
      ...(viewedAt !== undefined && { viewedAt }),
      ...(savedAt !== undefined && { savedAt }),
    });
  }
  return entries.sort((a, b) => latest(b) - latest(a)).slice(0, MAX_EVENTS);
}

function writeEntries(token: string, entries: ForYouHistoryEntry[]): void {
  try {
    storage()?.setItem(
      historyKey(token),
      JSON.stringify(entries.slice(0, MAX_EVENTS)),
    );
  } catch {
    // Quota or blocked storage: the row falls back to the standard one.
  }
}

function readEntries(token: string, now: number): ForYouHistoryEntry[] {
  const store = storage();
  if (!store) return [];
  let parsed: unknown = null;
  try {
    parsed = JSON.parse(store.getItem(historyKey(token)) ?? "null");
  } catch {
    parsed = null;
  }
  const entries = liveEntries(parsed, now);
  const stored = Array.isArray(parsed) ? parsed.length : -1;
  // Expired or invalid records are dropped on the next access.
  if (stored !== entries.length) writeEntries(token, entries);
  return entries;
}

/** Earlier events with a live view or save, newest first. */
export function readForYouHistory(now = Date.now()): ForYouHistoryEntry[] {
  const token = readOptInToken();
  return token ? readEntries(token, now) : [];
}

// A mounted row reads the history through this cache. It is refreshed when
// this tab writes the history and when a row subscribes, so a write in
// another tab never reorders a row the visitor is looking at. An opt-in made
// in another tab leaves it empty until then, so a history the visitor erased
// is never read under the new token.
let visible: ForYouHistoryEntry[] = [];
let visibleToken: string | null = null;
let visibleRaw: string | null = null;
const NO_VISIBLE: ForYouHistoryEntry[] = [];

function refreshVisible(): void {
  const token = readOptInToken();
  const raw = token ? (storage()?.getItem(historyKey(token)) ?? null) : null;
  if (raw === visibleRaw && token === visibleToken) return;
  visibleRaw = raw;
  visibleToken = token;
  visible = token ? readEntries(token, Date.now()) : [];
}

/** The history as of the last refresh. The array stays the same until then. */
export function readVisibleForYouHistory(): ForYouHistoryEntry[] {
  return readOptInToken() === visibleToken ? visible : NO_VISIBLE;
}

/** Runs on this tab's writes, and refreshes the cache for each new subscriber. */
export function subscribeForYouInTab(onChange: () => void): () => void {
  if (typeof window === "undefined") return () => {};
  const onWrite = () => {
    refreshVisible();
    onChange();
  };
  refreshVisible();
  window.addEventListener(CHANGE_EVENT, onWrite);
  return () => window.removeEventListener(CHANGE_EVENT, onWrite);
}

function notify(): void {
  window.dispatchEvent(new Event(CHANGE_EVENT));
}

/** Opt in and record the event on screen as the first view. */
export function enableForYou(
  first: ForYouActivity,
  now = Date.now(),
): string | null {
  if (!isForYouPreviewEnabled() || !first.id) return null;
  const store = storage();
  if (!store) return null;
  const token =
    globalThis.crypto?.randomUUID?.() ??
    `${now.toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
  try {
    // The history goes first, so an opt-in never exists without one. Older
    // histories are cleared only once the new pair is stored.
    store.setItem(
      historyKey(token),
      JSON.stringify([
        {
          id: first.id,
          category: first.category ?? "",
          town: first.town ?? "",
          viewedAt: now,
        },
      ]),
    );
    store.setItem(FOR_YOU_OPT_IN_KEY, token);
  } catch {
    removeKey(store, historyKey(token));
    return null;
  }
  removeHistoryKeys(store, historyKey(token));
  notify();
  return token;
}

/** Turn the feature off and erase the history, in this tab and in the others. */
export function disableForYou(): void {
  if (!isForYouPreviewEnabled()) return;
  try {
    const store = storage();
    if (!store) return;
    store.removeItem(FOR_YOU_OPT_IN_KEY);
    removeHistoryKeys(store);
  } catch {
    return;
  }
  notify();
}

/** Runs on every opt-in or history change, in this tab and in the others. */
export function subscribeForYou(onChange: () => void): () => void {
  if (typeof window === "undefined") return () => {};
  const onStorage = (event: StorageEvent) => {
    if (
      event.key === null ||
      event.key === FOR_YOU_OPT_IN_KEY ||
      event.key.startsWith(HISTORY_PREFIX)
    ) {
      onChange();
    }
  };
  window.addEventListener("storage", onStorage);
  window.addEventListener(CHANGE_EVENT, onChange);
  return () => {
    window.removeEventListener("storage", onStorage);
    window.removeEventListener(CHANGE_EVENT, onChange);
  };
}

function withSignal(
  entries: ForYouHistoryEntry[],
  activity: ForYouActivity,
  signal: { viewedAt?: number; savedAt?: number },
): ForYouHistoryEntry[] {
  const existing = entries.find((entry) => entry.id === activity.id);
  const next: ForYouHistoryEntry = {
    id: activity.id,
    category: activity.category || existing?.category || "",
    town: activity.town || existing?.town || "",
    ...(existing?.viewedAt !== undefined && { viewedAt: existing.viewedAt }),
    ...(existing?.savedAt !== undefined && { savedAt: existing.savedAt }),
    ...signal,
  };
  return [next, ...entries.filter((entry) => entry.id !== activity.id)];
}

// A delayed write checks the opt-in it started under. When that opt-in is
// gone, it only erases its own history key.
function update(
  token: string | null,
  now: number,
  mutate: (entries: ForYouHistoryEntry[]) => ForYouHistoryEntry[],
): void {
  if (!isForYouPreviewEnabled() || !token) return;
  const store = storage();
  if (!store) return;
  if (readOptInToken() !== token) {
    removeKey(store, historyKey(token));
    return;
  }
  writeEntries(token, mutate(readEntries(token, now)));
  if (readOptInToken() !== token) removeKey(store, historyKey(token));
  notify();
}

/** Record a visit to an event page. A repeat visit refreshes one record. */
export function recordForYouView(
  activity: ForYouActivity,
  now = Date.now(),
): void {
  if (!activity.id) return;
  update(readOptInToken(), now, (entries) =>
    withSignal(entries, activity, { viewedAt: now }),
  );
}

/** Record a favorite the visitor just saved. `token` is the opt-in the tap started under. */
export function recordForYouSave(
  token: string | null,
  activity: ForYouActivity,
  now = Date.now(),
): void {
  if (!activity.id) return;
  update(token, now, (entries) =>
    withSignal(entries, activity, { savedAt: now }),
  );
}

/** Drop the save signal of a removed favorite, keeping a recent view. */
export function recordForYouUnsave(
  token: string | null,
  eventId: string,
  now = Date.now(),
): void {
  update(token, now, (entries) =>
    entries.flatMap((entry) => {
      if (entry.id !== eventId) return [entry];
      if (entry.viewedAt === undefined) return [];
      return [
        {
          id: entry.id,
          category: entry.category,
          town: entry.town,
          viewedAt: entry.viewedAt,
        },
      ];
    }),
  );
}
