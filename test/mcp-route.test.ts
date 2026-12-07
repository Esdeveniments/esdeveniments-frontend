import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { POST } from "../app/mcp/route";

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

describe("MCP route", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    vi.restoreAllMocks();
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
    expect(response.headers.get("Mcp-Protocol-Version")).toBe("2025-06-18");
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

  it("answers initialize with 2025-06-18 when the client asks for a newer version", async () => {
    const response = await POST(
      buildMcpBodyRequest(
        { jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2025-11-25" } },
        "203.0.113.51",
      ),
    );
    const body = await response.json();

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

  it("includes MCP headers on a malformed JSON body", async () => {
    const request = new NextRequest("http://localhost:3000/mcp", {
      method: "POST",
      headers: { "content-type": "application/json", "x-real-ip": "203.0.113.54" },
      body: "{",
    });

    const response = await POST(request);

    expect(response.status).toBe(400);
    expect(response.headers.get("Mcp-Protocol-Version")).toBe("2025-06-18");
    expect(response.headers.get("Access-Control-Allow-Origin")).toBe("*");
  });

  it("answers a rate-limited request with a JSON-RPC error", async () => {
    const clientIp = "203.0.113.55";

    for (let requestCount = 0; requestCount < 60; requestCount += 1) {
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

    for (let requestCount = 0; requestCount < 60; requestCount += 1) {
      const response = await POST(buildMcpRequest("application/json", clientIp));
      expect(response.status).toBe(200);
    }

    const blocked = await POST(buildMcpRequest("application/json", clientIp));

    expect(blocked.status).toBe(429);
    expect(blocked.headers.get("Mcp-Protocol-Version")).toBe("2025-06-18");
    expect(blocked.headers.get("Access-Control-Allow-Origin")).toBe("*");
    expect(blocked.headers.get("Access-Control-Expose-Headers")).toBe(
      "Mcp-Protocol-Version, Retry-After",
    );
    expect(blocked.headers.get("Retry-After")).toBeTruthy();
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
    },
  );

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
});
