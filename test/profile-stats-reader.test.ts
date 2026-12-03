import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("next/server", () => ({ connection: async () => undefined }));

import { fetchProfileStats } from "@lib/api/profile-stats";
import { buildProfileStatsFixture } from "@lib/api/profile-stats-fixtures";
import { isProfileStatsPreviewEnabled } from "@config/profile-stats";
import { applyPageHeaders } from "@utils/proxy-page-headers";

beforeEach(() => {
  vi.stubEnv("NEXT_PUBLIC_PROFILE_STATS_PREVIEW", "");
});

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("profile stats gate", () => {
  it("is closed unless the local preview flag is exactly 1", () => {
    expect(isProfileStatsPreviewEnabled()).toBe(false);
    for (const value of ["", "0", "true"]) {
      vi.stubEnv("NEXT_PUBLIC_PROFILE_STATS_PREVIEW", value);
      expect(isProfileStatsPreviewEnabled()).toBe(false);
    }
    vi.stubEnv("NEXT_PUBLIC_PROFILE_STATS_PREVIEW", "1");
    expect(isProfileStatsPreviewEnabled()).toBe(true);
  });

  it("refuses to read a report without the flag", async () => {
    await expect(fetchProfileStats("7d", "default")).rejects.toThrow(
      "not connected",
    );
  });

  it("serves fixtures with the flag, and fails the error scenario", async () => {
    vi.stubEnv("NEXT_PUBLIC_PROFILE_STATS_PREVIEW", "1");
    const report = await fetchProfileStats("7d", "default");
    expect(report.events.length).toBeGreaterThan(0);
    await expect(fetchProfileStats("7d", "error")).rejects.toThrow();
  });
});

describe("profile stats fixtures", () => {
  it("cover the window, every metric state and a later coverage start", () => {
    const report = buildProfileStatsFixture("2026-12-03");
    expect(report.window).toEqual({ from: "2026-11-24", to: "2026-11-30" });
    const statuses = new Set(
      report.events.flatMap((e) => [e.views.status, e.websiteClicks.status]),
    );
    expect(statuses).toEqual(
      new Set(["complete", "partial", "pending", "unavailable"]),
    );
    expect(
      report.events.some(
        (e) => e.websiteClicks.status === "complete" && e.websiteClicks.count === 0,
      ),
    ).toBe(true);
    expect(report.events.some((e) => e.coverageStart)).toBe(true);
  });

  it("has no events in the empty scenario", () => {
    expect(buildProfileStatsFixture("2026-12-03", "empty").events).toEqual([]);
  });
});

describe("private report headers", () => {
  const privateHeaders = (path: string) => {
    const response = { headers: new Headers() };
    applyPageHeaders(
      {
        headers: new Headers({ host: "www.esdeveniments.cat" }),
        nextUrl: new URL(`https://www.esdeveniments.cat${path}`),
      } as never,
      response as never,
      path,
      "ca",
    );
    return response.headers;
  };

  it.each(["/perfil/me/estadistiques", "/perfil/me/estadistiques/abc"])(
    "keeps %s out of every cache",
    (path) => {
      const headers = privateHeaders(path);
      expect(headers.get("Cache-Control")).toBe("private, no-store");
      expect(headers.get("Cache-Tag")).toBeNull();
    },
  );

  it("still caches a public profile", () => {
    expect(privateHeaders("/perfil/sala-apolo").get("Cache-Control")).toContain(
      "s-maxage",
    );
  });
});
