import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  disableForYou,
  enableForYou,
  readForYouHistory,
  readVisibleForYouHistory,
  recordForYouSave,
  recordForYouUnsave,
  recordForYouView,
  subscribeForYou,
  subscribeForYouInTab,
} from "@lib/for-you/history";
import { readOptInToken } from "@lib/for-you/opt-in";

const DAY = 24 * 60 * 60 * 1000;
const NOW = 1_795_000_000_000;
const historyKey = (token: string) => `for-you:history:v1:${token}`;

beforeEach(() => {
  localStorage.clear();
  vi.stubEnv("NEXT_PUBLIC_FOR_YOU_PREVIEW", "1");
  // A mounted row reads the clock, so the suite runs at its own fixed time.
  vi.spyOn(Date, "now").mockReturnValue(NOW);
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("Per a tu history", () => {
  it("writes nothing before the visitor opts in", () => {
    recordForYouView({ id: "a", category: "musica", town: "vic" }, NOW);

    expect(localStorage.length).toBe(0);
    expect(readOptInToken()).toBeNull();
    expect(readForYouHistory(NOW)).toEqual([]);
  });

  it("records the event on screen as the first view on opt-in", () => {
    const token = enableForYou({ id: "a", category: "musica", town: "vic" }, NOW);

    expect(readOptInToken()).toBe(token);
    expect(readForYouHistory(NOW)).toEqual([
      { id: "a", category: "musica", town: "vic", viewedAt: NOW },
    ]);
  });

  it("refreshes one record on a repeat view and adds a save as its own signal", () => {
    enableForYou({ id: "a", category: "musica", town: "vic" }, NOW);
    recordForYouView({ id: "a" }, NOW + 1000);
    recordForYouSave(readOptInToken(), { id: "b", category: "teatre", town: "vic" }, NOW + 2000);

    expect(readForYouHistory(NOW + 3000)).toEqual([
      { id: "b", category: "teatre", town: "vic", savedAt: NOW + 2000 },
      { id: "a", category: "musica", town: "vic", viewedAt: NOW + 1000 },
    ]);
  });

  it("keeps a recent view when a favorite is removed and drops a save-only record", () => {
    const token = enableForYou({ id: "a", category: "musica" }, NOW)!;
    recordForYouSave(token, { id: "b", category: "teatre" }, NOW);

    recordForYouUnsave(token, "a", NOW);
    recordForYouUnsave(token, "b", NOW);

    expect(readForYouHistory(NOW)).toEqual([
      { id: "a", category: "musica", town: "", viewedAt: NOW },
    ]);
  });

  it("drops signals older than 30 days on read and erases them from storage", () => {
    const token = enableForYou({ id: "old", category: "musica" }, NOW - 31 * DAY)!;
    recordForYouSave(token, { id: "fresh", category: "musica" }, NOW - 29 * DAY);

    expect(readForYouHistory(NOW).map((entry) => entry.id)).toEqual(["fresh"]);
    expect(JSON.parse(localStorage.getItem(historyKey(token))!)).toHaveLength(1);
  });

  it("keeps the newest 30 events", () => {
    enableForYou({ id: "e0", category: "musica" }, NOW);
    for (let i = 1; i <= 35; i++) {
      recordForYouView({ id: `e${i}`, category: "musica" }, NOW + i);
    }

    const entries = readForYouHistory(NOW + 40);
    expect(entries).toHaveLength(30);
    expect(entries[0].id).toBe("e35");
    expect(entries[29].id).toBe("e6");
  });

  it("erases the opt-in and every history key when turned off", () => {
    enableForYou({ id: "a", category: "musica" }, NOW);
    localStorage.setItem(historyKey("stale"), "[]");

    disableForYou();

    expect(localStorage.length).toBe(0);
    expect(readOptInToken()).toBeNull();
  });

  it("lets a stale save touch only its own expired key", () => {
    const first = enableForYou({ id: "a", category: "musica" }, NOW)!;
    disableForYou();
    recordForYouSave(first, { id: "c", category: "musica" }, NOW);
    expect(localStorage.length).toBe(0);

    const second = enableForYou({ id: "b", category: "teatre" }, NOW)!;
    recordForYouSave(first, { id: "c", category: "musica" }, NOW);

    expect(readOptInToken()).toBe(second);
    expect(readForYouHistory(NOW).map((entry) => entry.id)).toEqual(["b"]);
    expect(localStorage.getItem(historyKey(first))).toBeNull();
  });

  it("falls back to an empty history on invalid records", () => {
    const token = enableForYou({ id: "a", category: "musica" }, NOW)!;

    localStorage.setItem(historyKey(token), '{"not":"an array"}');
    expect(readForYouHistory(NOW)).toEqual([]);

    localStorage.setItem(historyKey(token), "{oops");
    expect(readForYouHistory(NOW)).toEqual([]);

    localStorage.setItem(historyKey(token), '[{"id":"a","viewedAt":"yesterday"}]');
    expect(readForYouHistory(NOW)).toEqual([]);
  });

  it("leaves the standard row when storage is unavailable", () => {
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("quota");
    });

    expect(enableForYou({ id: "a", category: "musica" }, NOW)).toBeNull();
    expect(() => recordForYouView({ id: "a" }, NOW)).not.toThrow();
  });

  it("leaves no opt-in when the history cannot be written", () => {
    vi.spyOn(Storage.prototype, "setItem").mockImplementation((key) => {
      if (key.startsWith("for-you:history:")) throw new Error("quota");
    });

    expect(enableForYou({ id: "a", category: "musica" }, NOW)).toBeNull();
    expect(readOptInToken()).toBeNull();
    expect(localStorage.length).toBe(0);
  });

  it("notifies this tab and the other tabs", () => {
    const onChange = vi.fn();
    const unsubscribe = subscribeForYou(onChange);

    enableForYou({ id: "a", category: "musica" }, NOW);
    window.dispatchEvent(new StorageEvent("storage", { key: "for-you:opt-in" }));
    window.dispatchEvent(new StorageEvent("storage", { key: "unrelated" }));
    expect(onChange).toHaveBeenCalledTimes(2);

    unsubscribe();
    disableForYou();
    expect(onChange).toHaveBeenCalledTimes(2);
  });

  it("shows a mounted row this tab's writes, and another tab's on its next subscribe", () => {
    const token = enableForYou({ id: "a", category: "musica", town: "vic" }, NOW)!;
    const onChange = vi.fn();
    const unsubscribe = subscribeForYouInTab(onChange);
    const first = readVisibleForYouHistory();
    expect(first.map((entry) => entry.id)).toEqual(["a"]);

    recordForYouView({ id: "b", category: "teatre", town: "vic" }, NOW + 1);
    const second = readVisibleForYouHistory();
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(second.map((entry) => entry.id)).toEqual(["b", "a"]);
    expect(second).not.toBe(first);

    localStorage.setItem(
      historyKey(token),
      JSON.stringify([{ id: "c", category: "musica", town: "vic", viewedAt: NOW + 2 }]),
    );
    window.dispatchEvent(new StorageEvent("storage", { key: historyKey(token) }));
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(readVisibleForYouHistory()).toBe(second);

    unsubscribe();
    const next = subscribeForYouInTab(onChange);
    expect(readVisibleForYouHistory().map((entry) => entry.id)).toEqual(["c"]);
    next();
  });

  it("shows no history after another tab turns the feature off and on again", () => {
    const token = enableForYou({ id: "a", category: "musica" }, NOW)!;
    const unsubscribe = subscribeForYouInTab(() => {});
    expect(readVisibleForYouHistory().map((entry) => entry.id)).toEqual(["a"]);

    localStorage.removeItem("for-you:opt-in");
    localStorage.removeItem(historyKey(token));
    localStorage.setItem("for-you:opt-in", "other-tab-token");
    localStorage.setItem(
      historyKey("other-tab-token"),
      JSON.stringify([{ id: "z", category: "teatre", town: "vic", viewedAt: NOW }]),
    );

    expect(readOptInToken()).toBe("other-tab-token");
    expect(readVisibleForYouHistory()).toEqual([]);

    unsubscribe();
    const next = subscribeForYouInTab(() => {});
    expect(readVisibleForYouHistory().map((entry) => entry.id)).toEqual(["z"]);
    next();
  });

  it("stays off without the preview flag", () => {
    vi.stubEnv("NEXT_PUBLIC_FOR_YOU_PREVIEW", "");

    expect(enableForYou({ id: "a", category: "musica" }, NOW)).toBeNull();
    expect(localStorage.length).toBe(0);
  });
});
