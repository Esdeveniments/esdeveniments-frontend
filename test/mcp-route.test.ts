import { createHash } from "node:crypto";
import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { siteUrl } from "@config/index";
import { fetchCategories } from "@lib/api/categories";
import { fetchWithHmac } from "@lib/api/fetch-wrapper";
import { readNewsList } from "@lib/api/news";
import { fetchPlaces } from "@lib/api/places";
import { captureException, captureMessage } from "@sentry/nextjs";
import { formatSearchText } from "@lib/mcp/text";
import { MCP_RATE_LIMIT_PER_MINUTE } from "@utils/constants";
import { GET, POST } from "../app/mcp/route";

vi.mock("@lib/api/fetch-wrapper", () => ({ fetchWithHmac: vi.fn() }));
vi.mock("@lib/api/categories", () => ({ fetchCategories: vi.fn() }));
vi.mock("@lib/api/news", () => ({ readNewsList: vi.fn() }));
vi.mock("@lib/api/places", () => ({ fetchPlaces: vi.fn() }));
vi.mock("@sentry/nextjs", () => ({
  captureException: vi.fn(),
  captureMessage: vi.fn(),
}));
vi.mock("@lib/mcp/text", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@lib/mcp/text")>();
  return { ...actual, formatSearchText: vi.fn(actual.formatSearchText) };
});

const eventSummary = {
  id: "e1",
  hash: "h1",
  slug: "gota",
  title: "Gota",
  isPromoted: false,
  url: "https://example.com",
  description: "Una obra",
  imageUrl: null,
  startDate: "2026-12-12",
  startTime: "17:30",
  endDate: null,
  endTime: null,
  location: "Teatre Auditori Cardedeu",
  visits: 0,
  origin: "MANUAL",
  categories: [],
};
const eventsPage = {
  content: [eventSummary],
  currentPage: 0,
  pageSize: 8,
  totalElements: 1,
  totalPages: 1,
  last: true,
};
const city = {
  id: 1,
  name: "Cardedeu",
  slug: "cardedeu",
  latitude: 41.6,
  longitude: 2.4,
  postalCode: "08440",
  enabled: true,
};
const region = { id: 2, name: "Vallès Oriental", slug: "valles-oriental" };
const province = { id: 3, name: "Barcelona", slug: "barcelona" };
const SUMMARY_KEYS = [
  "categories",
  "city",
  "endDate",
  "endTime",
  "excerpt",
  "id",
  "image",
  "place",
  "region",
  "slug",
  "startDate",
  "startTime",
  "title",
  "url",
];

const originalEnv = { ...process.env };

function buildMcpRequest(contentType: string, clientIp = "203.0.113.10"): NextRequest {
  return new NextRequest("http://localhost:3000/mcp", {
    method: "POST",
    headers: { "content-type": contentType, "x-real-ip": clientIp },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "ping" }),
  });
}

function buildMcpBodyRequest(body: object, clientIp: string): NextRequest {
  return new NextRequest("http://localhost:3000/mcp", {
    method: "POST",
    headers: { "content-type": "application/json", "x-real-ip": clientIp },
    body: JSON.stringify(body),
  });
}

async function callTool(name: string, args: object, clientIp: string) {
  const response = await POST(
    buildMcpBodyRequest(
      { jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } },
      clientIp,
    ),
  );
  return response.json();
}

interface OutputSchema {
  type?: string | string[];
  enum?: string[];
  properties?: Record<string, OutputSchema>;
  items?: OutputSchema;
  required?: string[];
}

function schemaErrors(value: unknown, schema: OutputSchema, path = ""): string[] {
  const types = schema.type === undefined ? [] : [schema.type].flat();
  const actual =
    value === null
      ? "null"
      : Array.isArray(value)
        ? "array"
        : Number.isInteger(value)
          ? "integer"
          : typeof value;
  const typeOk =
    types.length === 0 || types.some((type) => type === actual || (type === "number" && actual === "integer"));
  if (!typeOk) return [`${path}: expected ${types.join(" or ")}, got ${actual}`];
  if (schema.enum && !schema.enum.includes(value as string)) return [`${path}: ${value} is not in the enum`];
  const { properties, items } = schema;
  if (actual === "object" && properties) {
    const record = value as Record<string, unknown>;
    const missing = (schema.required ?? [])
      .filter((key) => !(key in record))
      .map((key) => `${path}.${key}: missing required property`);
    return [
      ...missing,
      ...Object.entries(properties).flatMap(([key, sub]) =>
        key in record ? schemaErrors(record[key], sub, `${path}.${key}`) : [],
      ),
    ];
  }
  if (actual === "array" && items) {
    return (value as unknown[]).flatMap((item, index) => schemaErrors(item, items, `${path}[${index}]`));
  }
  return [];
}

describe("schemaErrors", () => {
  it("reports a missing required property", () => {
    const errors = schemaErrors(
      { a: 1 },
      { type: "object", required: ["a", "b"], properties: { a: { type: "number" } } },
    );

    expect(errors).toEqual([".b: missing required property"]);
  });
});

describe("MCP route", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(fetchWithHmac).mockReset();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.useRealTimers();
    process.env = { ...originalEnv };
  });

  it("accepts JSON content type with parameters case-insensitively", async () => {
    const response = await POST(buildMcpRequest("Application/JSON; charset=utf-8"));
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body).toEqual({ jsonrpc: "2.0", id: 1, result: {} });
  });

  it("rejects JSON-looking non-JSON content types", async () => {
    const response = await POST(buildMcpRequest("application/jsonp"));
    const body = await response.json();

    expect(response.status).toBe(400);
    expect(response.headers.get("Mcp-Protocol-Version")).toBe("2025-11-25");
    expect(response.headers.get("Access-Control-Allow-Origin")).toBe("*");
    expect(body.error.message).toBe("Content-Type must be application/json");
  });

  it("answers initialize with the client's protocol version when it is supported", async () => {
    const response = await POST(
      buildMcpBodyRequest(
        { jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2025-03-26" } },
        "203.0.113.50",
      ),
    );
    const body = await response.json();

    expect(body.result.protocolVersion).toBe("2025-03-26");
    expect(response.headers.get("Mcp-Protocol-Version")).toBe("2025-03-26");
  });

  it("answers initialize with 2025-11-25 when the client asks for it", async () => {
    const response = await POST(
      buildMcpBodyRequest(
        { jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2025-11-25" } },
        "203.0.113.51",
      ),
    );
    const body = await response.json();

    expect(body.result.protocolVersion).toBe("2025-11-25");
    expect(response.headers.get("Mcp-Protocol-Version")).toBe("2025-11-25");
  });

  it("answers initialize with 2025-11-25 when the client asks for a newer version", async () => {
    const response = await POST(
      buildMcpBodyRequest(
        { jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2026-07-28" } },
        "203.0.113.51",
      ),
    );
    const body = await response.json();

    expect(body.result.protocolVersion).toBe("2025-11-25");
    expect(response.headers.get("Mcp-Protocol-Version")).toBe("2025-11-25");
  });

  it("answers a batched initialize with the client's protocol version", async () => {
    const response = await POST(
      buildMcpBodyRequest(
        [{ jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2025-06-18" } }],
        "203.0.113.54",
      ),
    );
    const [body] = await response.json();

    expect(body.result.protocolVersion).toBe("2025-06-18");
    expect(response.headers.get("Mcp-Protocol-Version")).toBe("2025-06-18");
  });

  it("does not advertise the non-standard ext-apps capability", async () => {
    const response = await POST(
      buildMcpBodyRequest(
        { jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2025-06-18" } },
        "203.0.113.52",
      ),
    );
    const body = await response.json();

    expect(body.result.capabilities.experimental).toBeUndefined();
  });

  it("answers the initialized notification with no body", async () => {
    const response = await POST(
      buildMcpBodyRequest(
        { jsonrpc: "2.0", method: "notifications/initialized" },
        "203.0.113.53",
      ),
    );

    expect(response.status).toBe(202);
    expect(await response.text()).toBe("");
  });

  it("answers any notification with no body", async () => {
    const response = await POST(
      buildMcpBodyRequest({ jsonrpc: "2.0", method: "notifications/cancelled" }, "203.0.113.58"),
    );

    expect(response.status).toBe(202);
    expect(await response.text()).toBe("");
  });

  it("answers a batch that holds only notifications with no body", async () => {
    const response = await POST(
      buildMcpBodyRequest(
        [
          { jsonrpc: "2.0", method: "notifications/initialized" },
          { jsonrpc: "2.0", method: "notifications/cancelled" },
        ],
        "203.0.113.59",
      ),
    );

    expect(response.status).toBe(202);
    expect(await response.text()).toBe("");
  });

  it("rejects an empty batch", async () => {
    const response = await POST(buildMcpBodyRequest([], "203.0.113.61"));
    const body = await response.json();

    expect(response.status).toBe(400);
    expect(body.error.code).toBe(-32600);
  });

  it("leaves notifications out of a mixed batch", async () => {
    const response = await POST(
      buildMcpBodyRequest(
        [
          { jsonrpc: "2.0", method: "notifications/cancelled" },
          { jsonrpc: "2.0", id: 2, method: "ping" },
        ],
        "203.0.113.60",
      ),
    );

    expect(await response.json()).toEqual([{ jsonrpc: "2.0", id: 2, result: {} }]);
  });

  it("rejects an unsupported MCP-Protocol-Version header", async () => {
    const request = new NextRequest("http://localhost:3000/mcp", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-real-ip": "203.0.113.56",
        "mcp-protocol-version": "2024-11-05",
      },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "ping" }),
    });

    const response = await POST(request);
    const body = await response.json();

    expect(response.status).toBe(400);
    expect(body.error.code).toBe(-32600);
  });

  it("lets initialize negotiate down when the header carries a newer version", async () => {
    for (const version of ["2025-11-25", "2026-07-28"]) {
      const response = await POST(
        new NextRequest("http://localhost:3000/mcp", {
          method: "POST",
          headers: {
            "content-type": "application/json",
            "x-real-ip": "203.0.113.56",
            "mcp-protocol-version": version,
          },
          body: JSON.stringify({
            jsonrpc: "2.0",
            id: 1,
            method: "initialize",
            params: { protocolVersion: version },
          }),
        }),
      );
      const body = await response.json();

      expect(response.status).toBe(200);
      expect(body.result.protocolVersion).toBe("2025-11-25");
      expect(response.headers.get("Mcp-Protocol-Version")).toBe("2025-11-25");
    }
  });

  it("rejects an unsupported MCP-Protocol-Version header on a non-initialize call", async () => {
    const response = await POST(
      new NextRequest("http://localhost:3000/mcp", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-real-ip": "203.0.113.56",
          "mcp-protocol-version": "2026-07-28",
        },
        body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "ping" }),
      }),
    );
    const body = await response.json();

    expect(response.status).toBe(400);
    expect(body.error.code).toBe(-32600);
  });

  it("answers JSON when the client accepts both JSON and SSE", async () => {
    const response = await POST(
      new NextRequest("http://localhost:3000/mcp", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          accept: "application/json, text/event-stream",
          "x-real-ip": "203.0.113.57",
        },
        body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "ping" }),
      }),
    );

    expect(response.headers.get("content-type")).toContain("application/json");
    expect(await response.json()).toEqual({ jsonrpc: "2.0", id: 1, result: {} });
  });

  it("answers SSE when the client accepts only text/event-stream", async () => {
    const response = await POST(
      new NextRequest("http://localhost:3000/mcp", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          accept: "text/event-stream",
          "x-real-ip": "203.0.113.57",
        },
        body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "ping" }),
      }),
    );
    const text = await response.text();

    expect(response.headers.get("content-type")).toContain("text/event-stream");
    expect(text).toContain("event: message");
    expect(text).toContain('"result":{}');
  });

  it.each([["bad"], [[1]]])(
    "rejects non-object tools/call arguments %j",
    async (toolArguments) => {
      const response = await POST(
        buildMcpBodyRequest(
          {
            jsonrpc: "2.0",
            id: 1,
            method: "tools/call",
            params: { name: "listEvents", arguments: toolArguments },
          },
          "203.0.113.58",
        ),
      );
      const body = await response.json();

      expect(body.error.code).toBe(-32602);
      expect(body.error.message).toBe("Invalid params: arguments must be an object");
    },
  );

  it("assumes 2025-03-26 when the protocol header is absent", async () => {
    const response = await POST(buildMcpRequest("application/json", "203.0.113.57"));

    expect(response.status).toBe(200);
    expect(response.headers.get("Mcp-Protocol-Version")).toBe("2025-03-26");
  });

  it("includes MCP headers on a malformed JSON body", async () => {
    const request = new NextRequest("http://localhost:3000/mcp", {
      method: "POST",
      headers: { "content-type": "application/json", "x-real-ip": "203.0.113.54" },
      body: "{",
    });

    const response = await POST(request);

    expect(response.status).toBe(400);
    expect(response.headers.get("Mcp-Protocol-Version")).toBe("2025-11-25");
    expect(response.headers.get("Access-Control-Allow-Origin")).toBe("*");
  });

  it("answers a rate-limited request with a JSON-RPC error", async () => {
    const clientIp = "203.0.113.55";

    for (let requestCount = 0; requestCount < MCP_RATE_LIMIT_PER_MINUTE; requestCount += 1) {
      const response = await POST(buildMcpRequest("application/json", clientIp));
      expect(response.status).toBe(200);
    }

    const blocked = await POST(buildMcpRequest("application/json", clientIp));
    const body = await blocked.json();

    expect(blocked.status).toBe(429);
    expect(body.jsonrpc).toBe("2.0");
    expect(body.id).toBeNull();
    expect(body.error.code).toBe(-32000);
  });

  it("includes MCP headers and exposes Retry-After on rate-limited responses", async () => {
    const clientIp = "203.0.113.20";

    for (let requestCount = 0; requestCount < MCP_RATE_LIMIT_PER_MINUTE; requestCount += 1) {
      const response = await POST(buildMcpRequest("application/json", clientIp));
      expect(response.status).toBe(200);
    }

    const blocked = await POST(buildMcpRequest("application/json", clientIp));

    expect(blocked.status).toBe(429);
    expect(blocked.headers.get("Mcp-Protocol-Version")).toBe("2025-11-25");
    expect(blocked.headers.get("Access-Control-Allow-Origin")).toBe("*");
    expect(blocked.headers.get("Access-Control-Expose-Headers")).toBe(
      "Mcp-Protocol-Version, Retry-After",
    );
    expect(blocked.headers.get("Retry-After")).toBeTruthy();
  });

  it("reports a rate-limit hit to Sentry at most once a minute", async () => {
    const clientIp = "203.0.113.90";
    vi.useFakeTimers();
    vi.setSystemTime(Date.now() + 3_600_000);

    for (let requestCount = 0; requestCount < MCP_RATE_LIMIT_PER_MINUTE; requestCount += 1) {
      await POST(buildMcpRequest("application/json", clientIp));
    }
    const first = await POST(buildMcpRequest("application/json", clientIp));
    const second = await POST(buildMcpRequest("application/json", clientIp));

    expect(first.status).toBe(429);
    expect(second.status).toBe(429);
    expect(captureMessage).toHaveBeenCalledTimes(1);
    expect(captureMessage).toHaveBeenCalledWith("MCP rate limit hit", "warning");

    vi.setSystemTime(Date.now() + 60_000);
    for (let requestCount = 0; requestCount < MCP_RATE_LIMIT_PER_MINUTE; requestCount += 1) {
      await POST(buildMcpRequest("application/json", clientIp));
    }
    const later = await POST(buildMcpRequest("application/json", clientIp));

    expect(later.status).toBe(429);
    expect(captureMessage).toHaveBeenCalledTimes(2);
  });

  it("logs each new rate-limit bucket once, with a key that does not reveal the IP", async () => {
    vi.resetModules();
    const { POST: freshPost } = await import("../app/mcp/route");
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});

    await freshPost(buildMcpRequest("application/json", "198.51.100.1"));
    await freshPost(buildMcpRequest("application/json", "198.51.100.1"));
    await freshPost(buildMcpRequest("application/json", "198.51.100.2"));

    expect(warn).toHaveBeenCalledTimes(2);
    const logged = warn.mock.calls.map((call) => call[1]);
    expect(logged[0]).toMatch(/^[0-9a-f]{12}$/);
    expect(logged[1]).toMatch(/^[0-9a-f]{12}$/);
    expect(logged[0]).not.toBe(logged[1]);
    for (const ip of ["198.51.100.1", "198.51.100.2"]) {
      expect(logged).not.toContain(createHash("sha256").update(ip).digest("hex").slice(0, 12));
    }
  });

  it("stops logging new buckets after twenty", async () => {
    vi.resetModules();
    const { POST: freshPost } = await import("../app/mcp/route");
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});

    for (let index = 0; index < 25; index += 1) {
      await freshPost(buildMcpRequest("application/json", `198.51.100.${index + 1}`));
    }

    expect(warn).toHaveBeenCalledTimes(20);
  });

  it.each(["../../internal/x?draft=true", "%2e%2e/%2e%2e/internal/y", "a/b", "a b"])(
    "rejects the getEvent slug %s without calling the backend",
    async (slug) => {
      const fetchMock = vi
        .spyOn(global, "fetch")
        .mockResolvedValue(new Response(null, { status: 404 }));

      const response = await POST(
        buildMcpBodyRequest(
          {
            jsonrpc: "2.0",
            id: 1,
            method: "tools/call",
            params: { name: "getEvent", arguments: { slug } },
          },
          "203.0.113.40",
        ),
      );
      const body = await response.json();

      expect(body.result.isError).toBe(true);
      expect(fetchMock).not.toHaveBeenCalled();
      expect(fetchWithHmac).not.toHaveBeenCalled();
    },
  );

  it("lists a title and the three safety hints for every tool", async () => {
    const response = await POST(
      buildMcpBodyRequest({ jsonrpc: "2.0", id: 1, method: "tools/list" }, "203.0.113.60"),
    );
    const body = await response.json();

    expect(body.result.tools).toHaveLength(5);
    for (const tool of body.result.tools) {
      expect(tool.title).toBeTruthy();
      expect(tool.annotations.readOnlyHint).toBe(true);
      expect(tool.annotations.destructiveHint).toBe(false);
      expect(typeof tool.annotations.openWorldHint).toBe("boolean");
    }
  });

  it("returns structured news with its pagination from the cached reader", async () => {
    vi.mocked(readNewsList).mockResolvedValue({
      kind: "fresh",
      data: {
        content: [
          {
            id: "n1",
            slug: "festa-major",
            title: "Festa major",
            description: "El programa complet",
            startDate: "2026-12-01",
            endDate: "2026-12-02",
            imageUrl: "https://example.com/n1.jpg",
            readingTime: 3,
            visits: 0,
          },
        ],
        currentPage: 0,
        pageSize: 15,
        totalElements: 42,
        totalPages: 3,
        last: false,
      },
    });

    const body = await callTool("listNews", {}, "203.0.113.61");

    expect(readNewsList).toHaveBeenCalledWith({ place: undefined, page: 0, size: 15 });
    expect(body.result.structuredContent.news[0].title).toBe("Festa major");
    expect(body.result.structuredContent.pagination.totalElements).toBe(42);
    expect(body.result.content[0].text).toBe(JSON.stringify(body.result.structuredContent));
  });

  it("treats null listNews arguments as not given", async () => {
    vi.mocked(readNewsList).mockResolvedValue({
      kind: "fresh",
      data: {
        content: [],
        currentPage: 0,
        pageSize: 15,
        totalElements: 0,
        totalPages: 0,
        last: true,
      },
    });

    await callTool("listNews", { place: "", page: null, size: null }, "203.0.113.65");

    expect(readNewsList).toHaveBeenCalledWith({ place: undefined, page: 0, size: 15 });
  });

  it("returns a tool error when the news service is unavailable", async () => {
    vi.mocked(readNewsList).mockResolvedValue({ kind: "unavailable" });

    const body = await callTool("listNews", {}, "203.0.113.67");

    expect(body.result.isError).toBe(true);
    expect(body.result.structuredContent).toBeUndefined();
  });

  it("links each news item to its article page under its place", async () => {
    const article = {
      description: "",
      startDate: "2026-12-01",
      endDate: "2026-12-02",
      imageUrl: "https://example.com/n.jpg",
      readingTime: 3,
      visits: 0,
    };
    vi.mocked(readNewsList).mockResolvedValue({
      kind: "fresh",
      data: {
        content: [
          {
            ...article,
            id: "n1",
            slug: "festa-major",
            title: "Festa major",
            city,
            region,
          },
          {
            ...article,
            id: "n2",
            slug: "sense-ciutat",
            title: "Sense ciutat",
            region,
          },
          { ...article, id: "n3", slug: "general", title: "General" },
        ],
        currentPage: 0,
        pageSize: 15,
        totalElements: 3,
        totalPages: 1,
        last: true,
      },
    });

    const body = await callTool("listNews", {}, "203.0.113.66");

    expect(body.result.structuredContent.news.map((item: { url: string }) => item.url)).toEqual([
      "http://localhost:3000/noticies/cardedeu/festa-major",
      "http://localhost:3000/noticies/valles-oriental/sense-ciutat",
      "http://localhost:3000/noticies/catalunya/general",
    ]);
  });

  it("returns structured categories from the cached reader", async () => {
    vi.mocked(fetchCategories).mockResolvedValue([{ id: 1, name: "Música", slug: "musica" }]);

    const body = await callTool("listCategories", {}, "203.0.113.62");

    expect(fetchCategories).toHaveBeenCalledTimes(1);
    expect(body.result.structuredContent.categories).toEqual([
      { id: 1, name: "Música", slug: "musica" },
    ]);
  });

  it("returns structured places from the cached reader", async () => {
    vi.mocked(fetchPlaces).mockResolvedValue([
      { id: 1, name: "Maresme", slug: "maresme", type: "REGION" },
      { id: 2, name: "Barcelona", slug: "barcelona", type: "CITY" },
    ]);

    const body = await callTool("listPlaces", {}, "203.0.113.63");

    expect(fetchPlaces).toHaveBeenCalledTimes(1);
    expect(body.result.structuredContent.places).toEqual([
      { name: "Maresme", slug: "maresme", type: "REGION" },
      { name: "Barcelona", slug: "barcelona", type: "CITY" },
    ]);
  });

  it("returns a tool error when the cached places read comes back empty", async () => {
    vi.mocked(fetchPlaces).mockResolvedValue([]);

    const body = await callTool("listPlaces", {}, "203.0.113.64");

    expect(body.result.isError).toBe(true);
    expect(body.result.content[0].text).toBe(
      "The places service is temporarily unavailable. Try again in a moment.",
    );
    expect(fetchWithHmac).not.toHaveBeenCalled();
  });

  it("returns a tool error when the cached categories read comes back empty", async () => {
    vi.mocked(fetchCategories).mockResolvedValue([]);

    const body = await callTool("listCategories", {}, "203.0.113.64");

    expect(body.result.isError).toBe(true);
    expect(body.result.content[0].text).toBe(
      "The categories service is temporarily unavailable. Try again in a moment.",
    );
    expect(fetchWithHmac).not.toHaveBeenCalled();
  });

  it("rejects a batch with more than one tools/call", async () => {
    const response = await POST(
      buildMcpBodyRequest(
        [
          {
            jsonrpc: "2.0",
            id: 1,
            method: "tools/call",
            params: { name: "listCategories", arguments: {} },
          },
          {
            jsonrpc: "2.0",
            id: 2,
            method: "tools/call",
            params: { name: "listPlaces", arguments: {} },
          },
        ],
        "203.0.113.91",
      ),
    );
    const body = await response.json();

    expect(response.status).toBe(400);
    expect(body.error.code).toBe(-32600);
    expect(fetchCategories).not.toHaveBeenCalled();
    expect(fetchPlaces).not.toHaveBeenCalled();
  });

  it("returns structured events and a text summary for listEvents", async () => {
    vi.mocked(fetchWithHmac).mockResolvedValue(Response.json(eventsPage));

    const body = await callTool("listEvents", { place: "cardedeu" }, "203.0.113.70");

    expect(Object.keys(body.result.structuredContent.events[0]).sort()).toEqual(SUMMARY_KEYS);
    expect(body.result.content[0].text.startsWith("1 event")).toBe(true);
  });

  it("returns a tool error for an invalid byDate", async () => {
    const body = await callTool("listEvents", { byDate: "foo" }, "203.0.113.71");

    expect(body.result.isError).toBe(true);
    expect(body.result.content[0].text).toContain("byDate must be one of");
  });

  it("rejects an oversized term without calling the backend", async () => {
    const body = await callTool("listEvents", { term: "x".repeat(10000) }, "203.0.113.72");

    expect(body.result.isError).toBe(true);
    expect(fetchWithHmac).not.toHaveBeenCalled();
  });

  it("returns a tool error when the events service fails", async () => {
    vi.mocked(fetchWithHmac).mockResolvedValue(new Response("boom", { status: 500 }));

    const body = await callTool(
      "listEvents",
      { place: "girona", from: "2026-12-11", to: "2026-12-12" },
      "203.0.113.73",
    );

    expect(body.result.isError).toBe(true);
    expect(body.result.content[0].text).toBe(
      "The events service is temporarily unavailable. Try again in a moment.",
    );
  });

  it("reports an unexpected tool failure to Sentry", async () => {
    vi.mocked(fetchWithHmac).mockResolvedValue(Response.json(eventsPage));
    vi.mocked(formatSearchText).mockImplementationOnce(() => {
      throw new Error("boom");
    });

    const body = await callTool("listEvents", { place: "vic" }, "203.0.113.79");

    expect(body.result.isError).toBe(true);
    expect(body.result.content[0].text).toBe("The tool failed. Try again.");
    expect(captureException).toHaveBeenCalledWith(expect.any(Error));
  });

  it("returns the detail with its price for getEvent", async () => {
    vi.mocked(fetchWithHmac).mockResolvedValue(
      Response.json({ ...eventSummary, price: "10 €", city, region, province }),
    );

    const body = await callTool("getEvent", { slug: "gota" }, "203.0.113.74");

    expect(body.result.structuredContent.price).toBe("10 €");
  });

  it("returns a tool error for an unknown slug", async () => {
    vi.mocked(fetchWithHmac).mockResolvedValue(new Response(null, { status: 404 }));

    const body = await callTool("getEvent", { slug: "no-such-event" }, "203.0.113.75");

    expect(body.result.content[0].text).toBe(
      "No event with this slug. Take slugs from a listEvents result.",
    );
  });

  it("localizes getEvent urls and echoes the locale", async () => {
    vi.mocked(fetchWithHmac).mockResolvedValue(
      Response.json({ ...eventSummary, slug: "gota", city, region, province }),
    );

    const body = await callTool(
      "getEvent",
      { slug: "gota", locale: "es" },
      "203.0.113.76",
    );

    expect(body.result.structuredContent.url).toBe(`${siteUrl}/es/e/gota`);
    expect(body.result.structuredContent.locale).toBe("es");
  });

  it("rejects an unsupported getEvent locale without calling the backend", async () => {
    const body = await callTool(
      "getEvent",
      { slug: "gota", locale: "fr" },
      "203.0.113.77",
    );

    expect(body.result.isError).toBe(true);
    expect(body.result.content[0].text).toBe("locale must be one of: ca, es, en.");
    expect(fetchWithHmac).not.toHaveBeenCalled();
  });

  it("declares the new listEvents parameters", async () => {
    const response = await POST(
      buildMcpBodyRequest({ jsonrpc: "2.0", id: 1, method: "tools/list" }, "203.0.113.76"),
    );
    const body = await response.json();
    const { inputSchema } = body.result.tools.find(
      (tool: { name: string }) => tool.name === "listEvents",
    );

    for (const key of ["from", "to", "free", "lat", "lon", "radiusKm"]) {
      expect(inputSchema.properties).toHaveProperty(key);
    }
    expect(inputSchema.properties.byDate.enum).toEqual([
      "avui",
      "dema",
      "setmana",
      "cap-de-setmana",
    ]);
    expect(inputSchema.additionalProperties).toBe(false);
  });

  it("declares an output schema for every tool", async () => {
    const response = await POST(
      buildMcpBodyRequest({ jsonrpc: "2.0", id: 1, method: "tools/list" }, "203.0.113.77"),
    );
    const body = await response.json();

    for (const tool of body.result.tools) {
      expect(tool.outputSchema.type).toBe("object");
    }
  });

  it("returns structured content that matches the tool's output schema", async () => {
    const response = await POST(
      buildMcpBodyRequest({ jsonrpc: "2.0", id: 1, method: "tools/list" }, "203.0.113.78"),
    );
    const listBody = await response.json();
    const { outputSchema } = listBody.result.tools.find(
      (tool: { name: string }) => tool.name === "listEvents",
    );
    vi.mocked(fetchWithHmac).mockResolvedValue(Response.json(eventsPage));

    const body = await callTool("listEvents", { place: "vic" }, "203.0.113.80");
    const structured = body.result.structuredContent;

    expect(Object.keys(structured).sort()).toEqual(Object.keys(outputSchema.properties).sort());
    for (const key of outputSchema.required) {
      expect(structured).toHaveProperty(key);
    }
  });

  it("returns null fields that each tool's output schema allows", async () => {
    const response = await POST(
      buildMcpBodyRequest({ jsonrpc: "2.0", id: 1, method: "tools/list" }, "203.0.113.76"),
    );
    const listBody = await response.json();
    const newsItem = {
      id: "n1",
      slug: "festa-major",
      title: "Festa major",
      description: "El programa complet",
      startDate: "2026-12-01",
      endDate: "2026-12-02",
      imageUrl: null as unknown as string,
      readingTime: 3,
      visits: 0,
    };
    const calls: [string, object, () => void][] = [
      [
        "listEvents",
        { place: "vic" },
        () =>
          vi.mocked(fetchWithHmac).mockResolvedValue(
            Response.json({
              content: [{ ...eventSummary, startTime: null }],
              currentPage: 0,
              pageSize: 8,
              totalElements: 1,
              totalPages: 1,
              last: true,
            }),
          ),
      ],
      [
        "getEvent",
        { slug: "gota" },
        () =>
          vi.mocked(fetchWithHmac).mockResolvedValue(
            Response.json({ ...eventSummary, city, region, province }),
          ),
      ],
      [
        "listNews",
        {},
        () =>
          vi.mocked(readNewsList).mockResolvedValue({
            kind: "fresh",
            data: {
              content: [newsItem],
              currentPage: 0,
              pageSize: 15,
              totalElements: 1,
              totalPages: 1,
              last: true,
            },
          }),
      ],
      [
        "listCategories",
        {},
        () => vi.mocked(fetchCategories).mockResolvedValue([{ id: 1, name: "Música", slug: "musica" }]),
      ],
      [
        "listPlaces",
        {},
        () =>
          vi.mocked(fetchPlaces).mockResolvedValue([
            { id: 1, name: "Maresme", slug: "maresme", type: "REGION" },
          ]),
      ],
    ];

    for (const [name, args, mock] of calls) {
      mock();
      const body = await callTool(name, args, "203.0.113.81");
      const { outputSchema } = listBody.result.tools.find(
        (tool: { name: string }) => tool.name === name,
      ) as { outputSchema: OutputSchema };

      expect(schemaErrors(body.result.structuredContent, outputSchema), name).toEqual([]);
    }
  });

  it("serializes a missing news imageUrl as null", async () => {
    vi.mocked(readNewsList).mockResolvedValue({
      kind: "fresh",
      data: {
        content: [
          {
            id: "n1",
            slug: "festa-major",
            title: "Festa major",
            description: "El programa complet",
            startDate: "2026-12-01",
            endDate: "2026-12-02",
            imageUrl: undefined as unknown as string,
            readingTime: 3,
            visits: 0,
          },
        ],
        currentPage: 0,
        pageSize: 15,
        totalElements: 1,
        totalPages: 1,
        last: true,
      },
    });
    const response = await POST(
      buildMcpBodyRequest({ jsonrpc: "2.0", id: 1, method: "tools/list" }, "203.0.113.76"),
    );
    const listBody = await response.json();
    const { outputSchema } = listBody.result.tools.find(
      (tool: { name: string }) => tool.name === "listNews",
    ) as { outputSchema: OutputSchema };

    const body = await callTool("listNews", {}, "203.0.113.87");

    expect(body.result.structuredContent.news[0].imageUrl).toBeNull();
    expect(schemaErrors(body.result.structuredContent, outputSchema)).toEqual([]);
  });

  it("names today's Madrid date in the instructions", async () => {
    vi.setSystemTime(new Date("2026-12-31T23:30:00Z"));

    const response = await POST(
      buildMcpBodyRequest(
        { jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2025-06-18" } },
        "203.0.113.64",
      ),
    );
    const body = await response.json();

    expect(body.result.instructions).toContain("2027-01-01");
    expect(body.result.instructions.length).toBeLessThanOrEqual(512);
  });

  it("bounds resource fetches with an abort signal", async () => {
    (process.env as { NODE_ENV?: string }).NODE_ENV = "development";

    const fetchMock = vi.spyOn(global, "fetch").mockResolvedValue(
      new Response("guide", { status: 200, headers: { "content-type": "text/plain" } }),
    );

    const response = await POST(
      buildMcpBodyRequest(
        {
          jsonrpc: "2.0",
          id: 1,
          method: "resources/read",
          params: { uri: "http://localhost:3000/llms.txt" },
        },
        "203.0.113.30",
      ),
    );
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body.result.contents[0].text).toBe("guide");
    expect(fetchMock).toHaveBeenCalledWith(
      "http://localhost:3000/llms.txt",
      expect.objectContaining({
        redirect: "manual",
        signal: expect.any(AbortSignal),
      }),
    );
  });

  it("rejects a non-string getEvent slug without calling the backend", async () => {
    const body = await callTool("getEvent", { slug: 123 }, "203.0.113.82");

    expect(body.result.isError).toBe(true);
    expect(body.result.content[0].text).toBe("Error: slug must be a string");
    expect(fetchWithHmac).not.toHaveBeenCalled();
  });

  it("rejects unknown getEvent arguments without calling the backend", async () => {
    const body = await callTool("getEvent", { slug: "gota", extra: 1 }, "203.0.113.83");

    expect(body.result.isError).toBe(true);
    expect(body.result.content[0].text).toContain("Unknown parameter: extra");
    expect(fetchWithHmac).not.toHaveBeenCalled();
  });

  it.each([
    [{ size: 999 }, "size must be between 1 and 50."],
    [{ page: -1 }, "page must be 0 or more."],
    [{ place: "x".repeat(101) }, "place must be 100 characters or fewer."],
    [{ bogus: 1 }, "Unknown parameter: bogus. Valid parameters: place, page, size."],
  ])("rejects invalid listNews arguments %j", async (args, message) => {
    const body = await callTool("listNews", args as Record<string, unknown>, "203.0.113.84");

    expect(body.result.isError).toBe(true);
    expect(body.result.content[0].text).toBe(message);
    expect(readNewsList).not.toHaveBeenCalled();
  });

  it("trims a whitespace-only listNews place to not given", async () => {
    vi.mocked(readNewsList).mockResolvedValue({
      kind: "fresh",
      data: {
        content: [],
        currentPage: 0,
        pageSize: 15,
        totalElements: 0,
        totalPages: 0,
        last: true,
      },
    });

    await callTool("listNews", { place: "   " }, "203.0.113.85");

    expect(readNewsList).toHaveBeenCalledWith({ place: undefined, page: 0, size: 15 });
  });

  it.each(["listCategories", "listPlaces"])(
    "rejects unknown arguments on %s",
    async (name) => {
      const body = await callTool(name, { extra: 1 }, "203.0.113.86");

      expect(body.result.isError).toBe(true);
      expect(body.result.content[0].text).toBe(
        "Unknown parameter: extra. This tool takes no parameters.",
      );
    },
  );
});

describe("GET /mcp", () => {
  it.each(["text/event-stream", "application/json, text/event-stream"])(
    "answers 405 to an SSE probe accepting %s",
    async (accept) => {
      const response = await GET(
        new NextRequest("http://localhost:3000/mcp", { headers: { accept } }),
      );

      expect(response.status).toBe(405);
      expect(response.headers.get("Allow")).toBe("POST, OPTIONS");
      expect(response.headers.get("Access-Control-Allow-Origin")).toBe("*");
      expect(response.headers.get("Cache-Control")).toBe("private, no-store");
      expect(response.headers.get("Vary")).toBe("Accept");
      expect(await response.text()).toBe("");
    },
  );

  it("returns server metadata for JSON or default clients", async () => {
    for (const accept of ["application/json", "*/*"]) {
      const response = await GET(
        new NextRequest("http://localhost:3000/mcp", { headers: { accept } }),
      );
      const body = await response.json();

      expect(response.status).toBe(200);
      expect(response.headers.get("Cache-Control")).toBe("private, no-store");
      expect(response.headers.get("Vary")).toBe("Accept");
      expect(body.result.protocolVersion).toBe("2025-11-25");
      expect(body.result.serverInfo.description).toBe(
        "Cultural events discovery for Catalonia (Spain)",
      );
    }
  });
});

describe("no promoted or sponsored fields", () => {
  const forbidden = /promoted|promocionat|promocionado|sponsored/i;

  it("keeps promotions out of initialize, tools/list and tool responses", async () => {
    const init = await POST(
      buildMcpBodyRequest(
        {
          jsonrpc: "2.0",
          id: 1,
          method: "initialize",
          params: { protocolVersion: "2025-11-25" },
        },
        "203.0.113.92",
      ),
    );
    expect(init.status).toBe(200);
    expect(JSON.stringify(await init.json())).not.toMatch(forbidden);

    const list = await POST(
      buildMcpBodyRequest({ jsonrpc: "2.0", id: 2, method: "tools/list" }, "203.0.113.93"),
    );
    expect(list.status).toBe(200);
    expect(JSON.stringify(await list.json())).not.toMatch(forbidden);

    vi.mocked(fetchWithHmac).mockResolvedValue(
      Response.json({ ...eventsPage, content: [{ ...eventSummary, isPromoted: true }] }),
    );
    const search = await callTool("listEvents", { place: "vic" }, "203.0.113.94");
    expect(search.result.isError).toBeUndefined();
    expect(search.result.structuredContent.events).toHaveLength(1);
    expect(JSON.stringify(search)).not.toMatch(forbidden);

    vi.mocked(fetchWithHmac).mockImplementation(async () =>
      Response.json({ ...eventSummary, isPromoted: true, city, region, province }),
    );
    const detail = await callTool("getEvent", { slug: "gota" }, "203.0.113.95");
    expect(detail.result.isError).toBeUndefined();
    expect(detail.result.structuredContent.slug).toBe(eventSummary.slug);
    expect(JSON.stringify(detail)).not.toMatch(forbidden);
  });

  it("keeps promotions out of the card HTML resources", async () => {
    for (const uri of [
      "ui://esdeveniments-cat/events-search/v1",
      "ui://esdeveniments-cat/event-detail/v1",
    ]) {
      const response = await POST(
        buildMcpBodyRequest(
          { jsonrpc: "2.0", id: 1, method: "resources/read", params: { uri } },
          "203.0.113.96",
        ),
      );
      const body = await response.json();
      expect(response.status).toBe(200);
      expect(body.result.contents[0].text).toMatch(/<!doctype html>/i);
      expect(JSON.stringify(body)).not.toMatch(forbidden);
    }
  });
});
