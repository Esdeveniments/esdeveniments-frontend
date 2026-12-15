import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { NextRequest } from "next/server";

const mockEval = vi.fn();
const mockMultiExec = vi.fn();
const mockMultiGet = vi.fn();
const mockMultiHGetAll = vi.fn();
const mockGetAppRedisClient = vi.fn();

vi.mock("../lib/cache/redis-client", () => ({
  getAppRedisClient: () => mockGetAppRedisClient(),
}));

import {
  sanitizeEmbedPartnerHost,
  parseEmbedStatsDays,
} from "../lib/validation/embed";
import {
  buildDateWindowKeys,
  getEmbedTelemetryStats,
  recordEmbedImpression,
} from "../lib/embed/telemetry";
import { OPTIONS as pingOptions, POST as pingPost } from "../app/api/embed/ping/route";
import { GET as statsGet } from "../app/api/embed/stats/route";
import { isAdFreePath } from "../utils/analytics";

function createFakeRedisClient() {
  const multiChain = {
    get: (...args: unknown[]) => {
      mockMultiGet(...args);
      return multiChain;
    },
    hGetAll: (...args: unknown[]) => {
      mockMultiHGetAll(...args);
      return multiChain;
    },
    exec: () => mockMultiExec(),
  };
  return {
    eval: mockEval,
    multi: () => multiChain,
  };
}

describe("embed partner host & stats validation", () => {
  it("normalizes public partner hosts and rejects localhost, IPs, internal, and self domains", () => {
    expect(sanitizeEmbedPartnerHost("https://www.HotelMoliCardedeu.com/ca/")).toBe(
      "hotelmolicardedeu.com"
    );
    expect(sanitizeEmbedPartnerHost("blog.ajuntament.cat:8443")).toBe(
      "blog.ajuntament.cat"
    );
    expect(sanitizeEmbedPartnerHost("localhost")).toBeNull();
    expect(sanitizeEmbedPartnerHost("http://localhost:3000")).toBeNull();
    expect(sanitizeEmbedPartnerHost("127.0.0.1")).toBeNull();
    expect(sanitizeEmbedPartnerHost("https://www.esdeveniments.cat")).toBeNull();
    expect(sanitizeEmbedPartnerHost("staging.esdeveniments.cat")).toBeNull();
    expect(sanitizeEmbedPartnerHost("myhost.local")).toBeNull();
    expect(sanitizeEmbedPartnerHost("intranet")).toBeNull();
    expect(sanitizeEmbedPartnerHost("")).toBeNull();
  });

  it("clamps stats day window between 1 and 90 with default 30", () => {
    expect(parseEmbedStatsDays(null)).toBe(30);
    expect(parseEmbedStatsDays("abc")).toBe(30);
    expect(parseEmbedStatsDays("0")).toBe(1);
    expect(parseEmbedStatsDays("-5")).toBe(1);
    expect(parseEmbedStatsDays("7")).toBe(7);
    expect(parseEmbedStatsDays("365")).toBe(90);
  });

  it("marks /embed pages as ad-free across all locales", () => {
    expect(isAdFreePath("/embed")).toBe(true);
    expect(isAdFreePath("/es/embed")).toBe(true);
    expect(isAdFreePath("/en/embed")).toBe(true);
    expect(isAdFreePath("/embed/cardedeu")).toBe(true);
    expect(isAdFreePath("/cardedeu")).toBe(false);
  });
});

describe("embed Redis telemetry storage", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockGetAppRedisClient.mockResolvedValue(createFakeRedisClient());
    mockEval.mockResolvedValue(1);
  });

  it("builds chronological UTC date keys", () => {
    const keys = buildDateWindowKeys(3, new Date("2026-08-15T12:00:00Z"));
    expect(keys).toEqual(["2026-08-13", "2026-08-14", "2026-08-15"]);
  });

  it("records impressions via a single atomic Lua call with bounded TTL and cardinality limits", async () => {
    const ok = await recordEmbedImpression(
      {
        host: "hotelmolicardedeu.com",
        place: "cardedeu",
        layout: "list",
        theme: "auto",
        locale: "ca",
        mode: "container",
      },
      new Date("2026-08-15T10:00:00Z")
    );

    expect(ok).toBe(true);
    expect(mockEval).toHaveBeenCalledTimes(1);
    const [, options] = mockEval.mock.calls[0];
    expect(options.keys).toEqual([
      "embed:v1:total:2026-08-15",
      "embed:v1:hosts:2026-08-15",
      "embed:v1:places:2026-08-15",
      "embed:v1:host_places:2026-08-15",
    ]);
    expect(options.arguments[0]).toBe("hotelmolicardedeu.com");
    expect(options.arguments[1]).toBe("cardedeu");
    expect(options.arguments[2]).toBe("hotelmolicardedeu.com|cardedeu");
  });

  it("fails open when Redis is unavailable", async () => {
    mockGetAppRedisClient.mockResolvedValue(null);
    const ok = await recordEmbedImpression({
      host: "hotelmolicardedeu.com",
      place: "cardedeu",
      layout: "list",
      theme: "auto",
      locale: "ca",
      mode: "container",
    });
    expect(ok).toBe(false);

    const stats = await getEmbedTelemetryStats(
      2,
      new Date("2026-08-15T10:00:00Z")
    );
    expect(stats.redisAvailable).toBe(false);
    expect(stats.totalImpressions).toBe(0);
    expect(stats.daily).toHaveLength(2);
  });

  it("aggregates multi-day impressions, unique hosts, lastSeen, places, and excludes overflow buckets", async () => {
    mockMultiExec.mockResolvedValue([
      "12",
      { "hotelmolicardedeu.com": "10", "camping.cat": "2", _other: "3" },
      { cardedeu: "10", girona: "2", _other: "3" },
      { "hotelmolicardedeu.com|cardedeu": "10", "camping.cat|girona": "2" },
      "5",
      { "hotelmolicardedeu.com": "5" },
      { cardedeu: "3", "valles-oriental": "2" },
      {
        "hotelmolicardedeu.com|cardedeu": "3",
        "hotelmolicardedeu.com|valles-oriental": "2",
      },
    ]);

    const stats = await getEmbedTelemetryStats(
      2,
      new Date("2026-08-15T10:00:00Z")
    );

    expect(stats.redisAvailable).toBe(true);
    expect(stats.windowDays).toBe(2);
    expect(stats.totalImpressions).toBe(17);
    expect(stats.uniqueHosts).toBe(2);
    expect(stats.hosts).toEqual([
      {
        host: "hotelmolicardedeu.com",
        impressions: 15,
        places: ["cardedeu", "valles-oriental"],
        lastSeen: "2026-08-15",
      },
      {
        host: "camping.cat",
        impressions: 2,
        places: ["girona"],
        lastSeen: "2026-08-14",
      },
    ]);
    expect(stats.topPlaces).toEqual([
      { place: "cardedeu", impressions: 13 },
      { place: "girona", impressions: 2 },
      { place: "valles-oriental", impressions: 2 },
    ]);
    expect(stats.daily).toEqual([
      { date: "2026-08-14", impressions: 12, uniqueHosts: 2 },
      { date: "2026-08-15", impressions: 5, uniqueHosts: 1 },
    ]);
  });
});

describe("POST /api/embed/ping & GET /api/embed/stats", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockGetAppRedisClient.mockResolvedValue(createFakeRedisClient());
    mockEval.mockResolvedValue(1);
    vi.stubEnv("HEALTH_SECRET", "health-secret-xyz");
    vi.stubEnv("REVALIDATE_SECRET", "revalidate-secret-abc");
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("handles CORS preflight OPTIONS with wildcard origin and no-store", async () => {
    const res = await pingOptions();
    expect(res.status).toBe(204);
    expect(res.headers.get("access-control-allow-origin")).toBe("*");
    expect(res.headers.get("cache-control")).toBe("private, no-store");
  });

  it("derives authoritative host from Origin header to prevent cross-site spoofing", async () => {
    const req = new NextRequest("https://www.esdeveniments.cat/api/embed/ping", {
      method: "POST",
      headers: {
        origin: "https://www.realpartner.cat",
        "content-type": "text/plain;charset=UTF-8",
        "x-forwarded-for": "198.51.100.11",
      },
      body: JSON.stringify({
        host: "spoofed-hotel.com",
        place: "cardedeu",
        layout: "cards",
        theme: "auto",
        locale: "ca",
        mode: "container",
      }),
    });

    const res = await pingPost(req);
    expect(res.status).toBe(204);
    expect(res.headers.get("access-control-allow-origin")).toBe("*");
    expect(mockEval).toHaveBeenCalledTimes(1);
    expect(mockEval.mock.calls[0][1].arguments[0]).toBe("realpartner.cat");
  });

  it("silently ignores self/localhost previews without writing to Redis", async () => {
    const req = new NextRequest("https://www.esdeveniments.cat/api/embed/ping", {
      method: "POST",
      headers: {
        origin: "http://localhost:3000",
        "x-forwarded-for": "198.51.100.12",
      },
      body: JSON.stringify({
        host: "hotelmolicardedeu.com",
        place: "cardedeu",
      }),
    });

    const res = await pingPost(req);
    expect(res.status).toBe(204);
    expect(mockEval).not.toHaveBeenCalled();
  });

  it("normalizes mixed-case or unknown layout/theme attributes instead of dropping impressions", async () => {
    const req = new NextRequest("https://www.esdeveniments.cat/api/embed/ping", {
      method: "POST",
      headers: {
        origin: "https://hotelmolicardedeu.com",
        "x-forwarded-for": "198.51.100.19",
      },
      body: JSON.stringify({
        place: "cardedeu",
        layout: " Cards ",
        theme: "sepia",
        locale: "ES",
        mode: "SCRIPT",
      }),
    });

    const res = await pingPost(req);
    expect(res.status).toBe(204);
    expect(mockEval).toHaveBeenCalledTimes(1);
    expect(mockEval.mock.calls[0][1].arguments[0]).toBe("hotelmolicardedeu.com");
    expect(mockEval.mock.calls[0][1].arguments[1]).toBe("cardedeu");
  });

  it("returns JSON errors for malformed JSON, streamed oversized payloads, and invalid place slugs", async () => {
    const badJson = new NextRequest(
      "https://www.esdeveniments.cat/api/embed/ping",
      {
        method: "POST",
        headers: { "x-forwarded-for": "198.51.100.13" },
        body: "{not-json",
      }
    );
    const badJsonRes = await pingPost(badJson);
    expect(badJsonRes.status).toBe(400);
    expect(await badJsonRes.json()).toEqual({ error: "Malformed JSON" });

    let chunksPulled = 0;
    const chunkedStream = new ReadableStream<Uint8Array>({
      pull(controller) {
        chunksPulled += 1;
        if (chunksPulled > 10) {
          controller.close();
          return;
        }
        controller.enqueue(new TextEncoder().encode("x".repeat(600)));
      },
    });
    const tooBigStream = new NextRequest(
      "https://www.esdeveniments.cat/api/embed/ping",
      {
        method: "POST",
        headers: { "x-forwarded-for": "198.51.100.14" },
        body: chunkedStream,
      }
    );
    const tooBigRes = await pingPost(tooBigStream);
    expect(tooBigRes.status).toBe(413);
    expect(await tooBigRes.json()).toEqual({ error: "Payload too large" });
    expect(chunksPulled).toBeLessThanOrEqual(3);

    const badPlace = new NextRequest(
      "https://www.esdeveniments.cat/api/embed/ping",
      {
        method: "POST",
        headers: {
          origin: "https://hotelmolicardedeu.com",
          "x-forwarded-for": "198.51.100.15",
        },
        body: JSON.stringify({ place: "../../etc/passwd" }),
      }
    );
    const badPlaceRes = await pingPost(badPlace);
    expect(badPlaceRes.status).toBe(400);
    expect(await badPlaceRes.json()).toEqual({ error: "Invalid place slug" });
  });

  it("requires valid secret header on GET /api/embed/stats and never caches", async () => {
    const unauth = await statsGet(
      new NextRequest("https://www.esdeveniments.cat/api/embed/stats")
    );
    expect(unauth.status).toBe(401);
    expect(unauth.headers.get("cache-control")).toBe("private, no-store");

    const wrong = await statsGet(
      new NextRequest("https://www.esdeveniments.cat/api/embed/stats", {
        headers: { "x-health-secret": "wrong" },
      })
    );
    expect(wrong.status).toBe(401);

    mockMultiExec.mockResolvedValue(["3", { "hotelmolicardedeu.com": "3" }, { cardedeu: "3" }, { "hotelmolicardedeu.com|cardedeu": "3" }]);
    const ok = await statsGet(
      new NextRequest("https://www.esdeveniments.cat/api/embed/stats?days=1", {
        headers: { "x-health-secret": "health-secret-xyz" },
      })
    );
    expect(ok.status).toBe(200);
    expect(ok.headers.get("cache-control")).toBe("private, no-store");
    const json = await ok.json();
    expect(json.windowDays).toBe(1);
    expect(json.totalImpressions).toBe(3);
    expect(json.hosts[0].host).toBe("hotelmolicardedeu.com");
  });

  it("falls back to REVALIDATE_SECRET when HEALTH_SECRET is unset", async () => {
    vi.stubEnv("HEALTH_SECRET", "");
    mockMultiExec.mockResolvedValue(["0", {}, {}, {}]);

    const ok = await statsGet(
      new NextRequest("https://www.esdeveniments.cat/api/embed/stats?days=1", {
        headers: { "x-stats-secret": "revalidate-secret-abc" },
      })
    );
    expect(ok.status).toBe(200);
  });
});
