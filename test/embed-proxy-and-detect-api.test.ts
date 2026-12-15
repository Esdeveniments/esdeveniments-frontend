import { describe, it, expect, vi, beforeEach } from "vitest";
import { NextRequest } from "next/server";

vi.mock("../lib/api/places-proxy", () => ({
  resolvePlaceForProxy: vi.fn(),
}));
vi.mock("../lib/api/categories-proxy", () => ({
  getCategoriesForProxy: vi.fn().mockResolvedValue([]),
}));
vi.mock("../lib/api/profiles-proxy", () => ({
  isProfileMissingForProxy: vi.fn().mockResolvedValue(false),
  PROFILE_EXISTS_TTL_MS: 300_000,
}));
vi.mock("../lib/api/events-proxy", () => ({
  getExpiredFestaActTown: vi.fn().mockResolvedValue(null),
}));
vi.mock("../lib/api/event-outage", () => ({
  EVENT_OUTAGE_WINDOW_MS: 60_000,
  isEventReadFailing: vi.fn(() => false),
}));
vi.mock("../lib/api/news", () => ({ readNewsList: vi.fn() }));
vi.mock("../lib/api/places", () => ({
  fetchPlaces: vi.fn().mockResolvedValue([
    { id: 1, type: "CITY", name: "Cardedeu", slug: "cardedeu" },
  ]),
}));

import proxy from "../proxy";
import { resolvePlaceForProxy } from "../lib/api/places-proxy";
import { fetchPlaces } from "../lib/api/places";
import { POST as detectSitePost } from "../app/api/embed/detect-site/route";
import { normalizeSiteUrlInput } from "../lib/embed/fetch-site-html";

describe("embed proxy routing & CSP", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("rewrites /embed/cardedeu to /widget/ca/cardedeu with frame-ancestors * and no locale cookie", async () => {
    vi.mocked(resolvePlaceForProxy).mockResolvedValue({ kind: "exists" });
    const req = new NextRequest("https://www.esdeveniments.cat/embed/cardedeu?accent=99A797", {
      headers: { cookie: "NEXT_LOCALE=es" },
    });

    const res = await proxy(req);
    expect(res.status).toBe(200);
    expect(res.headers.get("content-security-policy")).toContain(
      "frame-ancestors *"
    );
    expect(res.headers.get("set-cookie")).toBeNull();
    expect(res.headers.get("x-middleware-rewrite")).toContain(
      "/widget/ca/cardedeu?accent=99A797"
    );
  });

  it("rewrites /en/embed/catalunya to /widget/en/catalunya without resolving a town", async () => {
    const req = new NextRequest("https://www.esdeveniments.cat/en/embed/catalunya");
    const res = await proxy(req);

    expect(res.status).toBe(200);
    expect(resolvePlaceForProxy).not.toHaveBeenCalled();
    expect(res.headers.get("x-middleware-rewrite")).toContain(
      "/widget/en/catalunya"
    );
    expect(res.headers.get("content-security-policy")).toContain(
      "frame-ancestors *"
    );
  });

  it("301 redirects place aliases on /embed/<alias> and preserves query params", async () => {
    vi.mocked(resolvePlaceForProxy).mockResolvedValue({
      kind: "alias",
      slug: "cardedeu",
    });
    const req = new NextRequest(
      "https://www.esdeveniments.cat/es/embed/cardedeu-old?accent=99A797"
    );
    const res = await proxy(req);

    expect(res.status).toBe(301);
    expect(res.headers.get("location")).toBe(
      "https://www.esdeveniments.cat/es/embed/cardedeu?accent=99A797"
    );
  });

  it("returns 404 with noindex on unknown place or deep path under /embed/", async () => {
    vi.mocked(resolvePlaceForProxy).mockResolvedValue({ kind: "missing" });
    const req = new NextRequest("https://www.esdeveniments.cat/embed/fake-town-xyz");
    const res = await proxy(req);

    expect(res.status).toBe(404);
    expect(res.headers.get("x-robots-tag")).toBe("noindex, nofollow");

    const deepReq = new NextRequest(
      "https://www.esdeveniments.cat/embed/cardedeu/extra"
    );
    const deepRes = await proxy(deepReq);
    expect(deepRes.status).toBe(404);
    expect(deepRes.headers.get("x-robots-tag")).toBe("noindex, nofollow");
  });

  it("keeps frame-ancestors 'self' on /embed builder page", async () => {
    const req = new NextRequest("https://www.esdeveniments.cat/embed");
    const res = await proxy(req);

    expect(res.headers.get("content-security-policy")).toContain(
      "frame-ancestors 'self'"
    );
  });
});

describe("POST /api/embed/detect-site SSRF & input validation", () => {
  it("normalizes missing scheme and rejects non-HTTP schemes", () => {
    expect(normalizeSiteUrlInput("hotelmolicardedeu.com")?.toString()).toBe(
      "https://hotelmolicardedeu.com/"
    );
    expect(normalizeSiteUrlInput("javascript:alert(1)")).toBeNull();
    expect(normalizeSiteUrlInput("file:///etc/passwd")).toBeNull();
    expect(normalizeSiteUrlInput("localhost")).toBeNull();
  });

  it("blocks private/loopback/metadata IP SSRF attempts with 400", async () => {
    const targets = [
      "http://127.0.0.1/",
      "http://169.254.169.254/latest/meta-data/",
      "http://10.0.0.1/admin",
      "http://192.168.1.1/",
    ];

    for (let i = 0; i < targets.length; i += 1) {
      const req = new NextRequest("http://localhost:3000/api/embed/detect-site", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-real-ip": `198.51.100.${i + 1}`,
        },
        body: JSON.stringify({ url: targets[i] }),
      });
      const res = await detectSitePost(req);
      expect(res.status).toBe(400);
      expect(res.headers.get("cache-control")).toContain("no-store");
      const json = await res.json();
      expect(json.code).toBe("blocked_host");
    }
  });

  it("rejects malformed JSON and invalid URL payloads with 400 invalid_url", async () => {
    const badJsonReq = new NextRequest("http://localhost:3000/api/embed/detect-site", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-real-ip": "198.51.100.50",
      },
      body: "{not-json",
    });
    const badJsonRes = await detectSitePost(badJsonReq);
    expect(badJsonRes.status).toBe(400);
    expect((await badJsonRes.json()).code).toBe("invalid_url");

    const emptyUrlReq = new NextRequest("http://localhost:3000/api/embed/detect-site", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-real-ip": "198.51.100.51",
      },
      body: JSON.stringify({ url: "   " }),
    });
    const emptyUrlRes = await detectSitePost(emptyUrlReq);
    expect(emptyUrlRes.status).toBe(400);
    expect((await emptyUrlRes.json()).code).toBe("invalid_url");
  });

  it("returns site validation errors immediately without waiting for a stalled places lookup", async () => {
    vi.mocked(fetchPlaces).mockImplementationOnce(
      () => new Promise(() => {})
    );
    const start = performance.now();
    const req = new NextRequest("http://localhost:3000/api/embed/detect-site", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-real-ip": "198.51.100.52",
      },
      body: JSON.stringify({ url: "localhost" }),
    });
    const res = await detectSitePost(req);
    expect(res.status).toBe(400);
    expect((await res.json()).code).toBe("invalid_url");
    expect(performance.now() - start).toBeLessThan(200);
  });
});
