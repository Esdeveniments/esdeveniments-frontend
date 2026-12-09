import { createHmac, randomBytes } from "node:crypto";
import { NextRequest } from "next/server";
import { siteUrl } from "@config/index";
import { captureException, captureMessage } from "@sentry/nextjs";
import { readNewsList } from "@lib/api/news";
import { fetchCategories } from "@lib/api/categories";
import { fetchPlaces } from "@lib/api/places";
import type { JsonRpcRequest, JsonRpcResponse, McpToolResult } from "types/mcp";
import { createRateLimiter } from "@utils/rate-limit";
import { MCP_PROTOCOL_VERSION, MCP_RATE_LIMIT_PER_MINUTE, MCP_RATE_LIMIT_TOTAL_PER_MINUTE, NO_STORE_CACHE_CONTROL } from "@utils/constants";
import { isValidEventSlug } from "@utils/event-helpers";
import { isSafePublicFetchUrl } from "@utils/public-fetch-safety";
import { madridTodayYmd } from "@lib/dates";
import { CARD_RESOURCES, readCardResource } from "@lib/mcp/cards";
import { getEventForMcp, searchEvents } from "@lib/mcp/events";
import {
  parseGetEventArgs,
  parseNewsArgs,
  parseNoArgs,
  parseSearchArgs,
} from "@lib/mcp/search-args";
import { buildInstructions, formatDetailText, formatSearchText } from "@lib/mcp/text";
import { McpToolError, toolError, toolResult } from "@lib/mcp/tool-result";
import { MCP_TOOLS as TOOLS } from "@config/mcp-tools";

/**
 * MCP (Model Context Protocol) Streamable HTTP endpoint
 * Implements JSON-RPC 2.0 over HTTP with SSE transport.
 *
 * Supports: initialize, tools/list, tools/call, resources/list, resources/read, ping
 * @see https://modelcontextprotocol.io/specification/2025-11-25/basic/transports#streamable-http
 */

const SUPPORTED_PROTOCOL_VERSIONS = ["2025-03-26", "2025-06-18", MCP_PROTOCOL_VERSION] as const;
// What the Streamable HTTP spec says to assume when a request carries no version header.
const ASSUMED_PROTOCOL_VERSION = "2025-03-26";

function isSupportedProtocolVersion(value: string): boolean {
  return SUPPORTED_PROTOCOL_VERSIONS.includes(
    value as (typeof SUPPORTED_PROTOCOL_VERSIONS)[number],
  );
}

function pickProtocolVersion(value: unknown): string {
  return typeof value === "string" && isSupportedProtocolVersion(value)
    ? value
    : MCP_PROTOCOL_VERSION;
}

function versionFor(req: JsonRpcRequest, headerVersion: string): string {
  return req.method === "initialize"
    ? pickProtocolVersion(req.params?.protocolVersion)
    : headerVersion;
}
const MAX_MCP_BODY_BYTES = 100_000;
const MAX_MCP_BATCH_SIZE = 5;
const RATE_LIMIT_REPORT_INTERVAL_MS = 60_000;
let rateLimitReportedAt = 0;
const mcpLimiter = createRateLimiter({
  maxRequests: MCP_RATE_LIMIT_PER_MINUTE,
  maxTotal: MCP_RATE_LIMIT_TOTAL_PER_MINUTE,
  windowMs: 60_000,
});
const LOGGED_BUCKET_LIMIT = 20;
const loggedBuckets = new Set<string>();
// The key never leaves memory, so the logged value cannot be turned back into an IP.
const bucketLogKey = randomBytes(32);

function logNewBucket(ip: string): void {
  if (loggedBuckets.size >= LOGGED_BUCKET_LIMIT) return;
  const key = createHmac("sha256", bucketLogKey).update(ip).digest("hex").slice(0, 12);
  if (loggedBuckets.has(key)) return;
  loggedBuckets.add(key);
  // next.config.js strips console.info in production, so this stays a warning.
  console.warn("[mcp] rate-limit bucket", key);
}
const SERVER_INFO = {
  name: "esdeveniments-cat",
  version: "1.0.0",
  description: "Cultural events discovery for Catalonia (Spain)",
};
const CAPABILITIES = {
  tools: { listChanged: false },
  resources: { subscribe: false, listChanged: false },
};

const RESOURCES = [
  {
    uri: `${siteUrl}/llms.txt`,
    name: "LLM Integration Guide",
    description: "Comprehensive guide for AI agents to integrate with Esdeveniments.cat",
    mimeType: "text/plain",
  },
  {
    uri: `${siteUrl}/openapi.json`,
    name: "OpenAPI Specification",
    description: "OpenAPI 3.1.0 spec for all public API endpoints",
    mimeType: "application/json",
  },
  ...CARD_RESOURCES,
];

function jsonRpcSuccess(id: string | number | null, result: unknown): JsonRpcResponse {
  return { jsonrpc: "2.0", id, result };
}

function jsonRpcError(
  id: string | number | null,
  code: number,
  message: string,
  data?: unknown,
): JsonRpcResponse {
  return { jsonrpc: "2.0", id, error: { code, message, ...(data !== undefined && { data }) } };
}

function jsonRpcErrorResponse(status: number, code: number, message: string): Response {
  return new Response(JSON.stringify(jsonRpcError(null, code, message)), {
    status,
    headers: mcpHeaders(),
  });
}

function isJsonRpcRequest(candidate: unknown): candidate is JsonRpcRequest {
  if (!candidate || typeof candidate !== "object") return false;
  const request = candidate as { jsonrpc?: unknown; method?: unknown };
  return request.jsonrpc === "2.0" && typeof request.method === "string";
}

async function handleToolCall(
  name: string,
  args: Record<string, unknown>,
): Promise<McpToolResult> {
  switch (name) {
    case "listEvents": {
      const parsed = parseSearchArgs(args);
      if (!parsed.ok) return toolError(parsed.message);
      const result = await searchEvents(parsed.value);
      return toolResult(formatSearchText(result), { ...result });
    }

    case "getEvent": {
      const parsed = parseGetEventArgs(args);
      if (!parsed.ok) return toolError(parsed.message);
      if (!isValidEventSlug(parsed.value.slug)) return toolError("Error: invalid slug");
      const event = await getEventForMcp(parsed.value.slug, parsed.value.locale);
      if (!event) {
        return toolError("No event with this slug. Take slugs from a listEvents result.");
      }
      return toolResult(formatDetailText(event), { ...event });
    }

    case "listNews": {
      const parsed = parseNewsArgs(args);
      if (!parsed.ok) return toolError(parsed.message);
      const news = await readNewsList(parsed.value);
      if (news.kind === "unavailable") {
        return toolError("The news service is temporarily unavailable. Try again in a moment.");
      }
      const data = news.data;
      const result = {
        news: data.content.map((n) => ({
          title: n.title,
          slug: n.slug,
          url: n.slug
            ? `${siteUrl}/noticies/${n.city?.slug || n.region?.slug || "catalunya"}/${n.slug}`
            : undefined,
          description: n.description?.slice(0, 300),
          imageUrl: n.imageUrl ?? null,
        })),
        pagination: {
          currentPage: data.currentPage,
          totalPages: data.totalPages,
          totalElements: data.totalElements,
          last: data.last,
        },
      };
      return toolResult(JSON.stringify(result), result);
    }

    case "listCategories": {
      const parsed = parseNoArgs(args);
      if (!parsed.ok) return toolError(parsed.message);
      const categories = await fetchCategories();
      if (categories.length === 0) {
        return toolError("The categories service is temporarily unavailable. Try again in a moment.");
      }
      const result = {
        categories: categories.map((c) => ({ id: c.id, name: c.name, slug: c.slug })),
      };
      return toolResult(JSON.stringify(result), result);
    }

    case "listPlaces": {
      const parsed = parseNoArgs(args);
      if (!parsed.ok) return toolError(parsed.message);
      const places = await fetchPlaces();
      if (places.length === 0) {
        return toolError("The places service is temporarily unavailable. Try again in a moment.");
      }
      const result = {
        places: places.map((p) => ({ name: p.name, slug: p.slug, type: p.type })),
      };
      return toolResult(JSON.stringify(result), result);
    }

    default:
      return toolError(`Unknown tool: ${name}`);
  }
}

// A body that carries only initialize calls still negotiates, so an unknown
// MCP-Protocol-Version header must not reject it before negotiation runs.
function isInitializeOnly(body: unknown): boolean {
  if (isJsonRpcRequest(body)) return body.method === "initialize";
  return (
    Array.isArray(body) &&
    body.length > 0 &&
    body.every((entry) => isJsonRpcRequest(entry) && entry.method === "initialize")
  );
}

async function handleRequest(req: JsonRpcRequest, version: string): Promise<JsonRpcResponse> {
  const id = req.id ?? null;

  switch (req.method) {
    case "initialize":
      return jsonRpcSuccess(id, {
        protocolVersion: version,
        capabilities: CAPABILITIES,
        serverInfo: SERVER_INFO,
        instructions: buildInstructions(madridTodayYmd()),
      });

    case "notifications/initialized":
      // Client ack — no response needed for notifications (no id)
      return jsonRpcSuccess(id, {});

    case "tools/list":
      return jsonRpcSuccess(id, { tools: TOOLS });

    case "tools/call": {
      const toolName = (req.params?.name as string) ?? "";
      if (!toolName) {
        return jsonRpcError(id, -32602, "Missing required parameter: name", {
          type: "invalid_params",
          param: "name",
        });
      }
      const knownTools = TOOLS.map((t) => t.name);
      if (!knownTools.includes(toolName)) {
        return jsonRpcError(id, -32602, `Unknown tool: ${toolName}`, {
          type: "tool_not_found",
          tool: toolName,
          availableTools: knownTools,
        });
      }
      const rawArgs = req.params?.arguments;
      if (
        rawArgs !== undefined &&
        rawArgs !== null &&
        (typeof rawArgs !== "object" || Array.isArray(rawArgs))
      ) {
        return jsonRpcError(id, -32602, "Invalid params: arguments must be an object", {
          type: "invalid_params",
          param: "arguments",
        });
      }
      const toolArgs = (rawArgs as Record<string, unknown>) ?? {};
      try {
        const result = await handleToolCall(toolName, toolArgs);
        return jsonRpcSuccess(id, result);
      } catch (error) {
        if (error instanceof McpToolError) {
          return jsonRpcSuccess(id, toolError(error.message));
        }
        captureException(error);
        return jsonRpcSuccess(id, toolError("The tool failed. Try again."));
      }
    }

    case "resources/list":
      return jsonRpcSuccess(id, { resources: RESOURCES });

    case "resources/read": {
      const uri = req.params?.uri as string;
      const resource = RESOURCES.find((r) => r.uri === uri);
      if (!resource) {
        return jsonRpcError(id, -32602, `Resource not found: ${uri}`);
      }

      // Handle ui:// resources for MCP Apps
      if (uri.startsWith("ui://")) {
        const card = readCardResource(uri);
        if (!card) {
          return jsonRpcError(id, -32602, `Unknown UI resource: ${uri}`);
        }
        return jsonRpcSuccess(id, { contents: [card] });
      }

      try {
        const resourcePath = new URL(resource.uri).pathname;
        const resourceUrl = new URL(resourcePath, siteUrl).toString();
        if (!(await isSafePublicFetchUrl(resourceUrl))) {
          return jsonRpcError(id, -32603, "Unsafe resource URL");
        }
        // eslint-disable-next-line no-restricted-globals -- MCP resources are same-origin text/HTML and are timeout-bounded here.
        const res = await fetch(resourceUrl, {
          next: { revalidate: 3600 },
          redirect: "manual",
          signal: AbortSignal.timeout(10_000),
        });
        if (!res.ok) {
          return jsonRpcError(id, -32603, `Failed to fetch resource (HTTP ${res.status})`);
        }
        const text = await res.text();
        return jsonRpcSuccess(id, {
          contents: [{ uri: resource.uri, mimeType: resource.mimeType, text }],
        });
      } catch {
        return jsonRpcError(id, -32603, `Failed to fetch resource: ${uri}`);
      }
    }

    case "ping":
      return jsonRpcSuccess(id, {});

    default:
      return jsonRpcError(id, -32601, `Method not found: ${req.method}`);
  }
}

export async function POST(request: NextRequest) {
  const { blocked, key } = mcpLimiter.checkWithKey(request);
  logNewBucket(key);
  if (blocked) {
    const now = Date.now();
    if (now - rateLimitReportedAt >= RATE_LIMIT_REPORT_INTERVAL_MS) {
      rateLimitReportedAt = now;
      captureMessage("MCP rate limit hit", "warning");
    }
    const retryAfter = blocked.headers.get("Retry-After") ?? "60";
    return new Response(
      JSON.stringify(
        jsonRpcError(null, -32000, `Too many requests. Retry after ${retryAfter} seconds.`),
      ),
      {
        status: 429,
        headers: {
          ...mcpHeaders(),
          "Retry-After": retryAfter,
          "Access-Control-Expose-Headers": "Mcp-Protocol-Version, Retry-After",
        },
      },
    );
  }

  const protocolHeader = request.headers.get("mcp-protocol-version");

  const contentType = (request.headers.get("content-type") ?? "").toLowerCase();
  const mediaType = contentType.split(";")[0]?.trim();
  if (mediaType !== "application/json") {
    return jsonRpcErrorResponse(400, -32700, "Content-Type must be application/json");
  }

  const contentLength = Number(request.headers.get("content-length") ?? "0");
  if (Number.isFinite(contentLength) && contentLength > MAX_MCP_BODY_BYTES) {
    return jsonRpcErrorResponse(413, -32700, "Request body too large");
  }

  let bodyText: string;
  try {
    bodyText = await request.text();
  } catch {
    return jsonRpcErrorResponse(400, -32700, "Parse error");
  }

  if (Buffer.byteLength(bodyText, "utf8") > MAX_MCP_BODY_BYTES) {
    return jsonRpcErrorResponse(413, -32700, "Request body too large");
  }

  let body: unknown;
  try {
    body = JSON.parse(bodyText);
  } catch {
    return jsonRpcErrorResponse(400, -32700, "Parse error");
  }

  if (
    protocolHeader !== null &&
    !isSupportedProtocolVersion(protocolHeader) &&
    !isInitializeOnly(body)
  ) {
    return jsonRpcErrorResponse(400, -32600, "Unsupported MCP-Protocol-Version");
  }

  const accept = (request.headers.get("accept") ?? "").toLowerCase();
  // A client that also accepts JSON asked for SSE only as a fallback; plain
  // JSON keeps the response free of SSE framing.
  const wantsSse = accept.includes("text/event-stream") && !accept.includes("application/json");
  const headerVersion =
    protocolHeader && isSupportedProtocolVersion(protocolHeader)
      ? protocolHeader
      : ASSUMED_PROTOCOL_VERSION;

  // Handle batch requests
  if (Array.isArray(body)) {
    if (body.length === 0) {
      return jsonRpcErrorResponse(400, -32600, "Invalid JSON-RPC request");
    }
    if (body.length > MAX_MCP_BATCH_SIZE) {
      return jsonRpcErrorResponse(413, -32600, "JSON-RPC batch too large");
    }

    if (body.filter((entry) => entry?.method === "tools/call").length > 1) {
      return jsonRpcErrorResponse(400, -32600, "A JSON-RPC batch may hold one tools/call at most");
    }

    const responses: JsonRpcResponse[] = [];
    let responseVersion = headerVersion;
    for (const req of body) {
      if (!isJsonRpcRequest(req)) {
        responses.push(jsonRpcError(null, -32600, "Invalid JSON-RPC request"));
      } else if ("id" in req) {
        const version = versionFor(req, headerVersion);
        if (req.method === "initialize") responseVersion = version;
        responses.push(await handleRequest(req, version));
      }
    }

    if (responses.length === 0) {
      return new Response(null, { status: 202, headers: mcpHeaders(responseVersion) });
    }

    if (wantsSse) {
      return sseResponse(responses, responseVersion);
    }
    return new Response(JSON.stringify(responses), {
      status: 200,
      headers: mcpHeaders(responseVersion),
    });
  }

  // Single request
  if (!isJsonRpcRequest(body)) {
    return jsonRpcErrorResponse(400, -32600, "Invalid JSON-RPC request");
  }

  const version = versionFor(body, headerVersion);

  // A request without an id is a notification: the server accepts it and answers nothing.
  if (!("id" in body)) {
    return new Response(null, { status: 202, headers: mcpHeaders(version) });
  }

  const response = await handleRequest(body, version);

  if (wantsSse) {
    return sseResponse([response], version);
  }

  return new Response(JSON.stringify(response), {
    status: 200,
    headers: mcpHeaders(version),
  });
}

export async function GET(request: NextRequest) {
  const accept = (request.headers.get("accept") ?? "").toLowerCase();
  // MCP Streamable HTTP clients probe GET with Accept: text/event-stream for
  // server-initiated events; stateless servers without one must answer 405.
  if (accept.includes("text/event-stream")) {
    return new Response(null, {
      status: 405,
      headers: {
        Allow: "POST, OPTIONS",
        "Access-Control-Allow-Origin": "*",
        "Cache-Control": NO_STORE_CACHE_CONTROL,
        Vary: "Accept",
      },
    });
  }
  // GET returns server metadata (discovery)
  return new Response(
    JSON.stringify(
      jsonRpcSuccess(null, {
        protocolVersion: MCP_PROTOCOL_VERSION,
        serverInfo: SERVER_INFO,
        capabilities: CAPABILITIES,
        instructions:
          "POST JSON-RPC 2.0 requests to this endpoint. " +
          "Methods: initialize, tools/list, tools/call, resources/list, resources/read, ping.",
      }),
    ),
    {
      status: 200,
      headers: {
        ...mcpHeaders(),
        // GET varies by Accept and Cloudflare ignores Vary: Accept, so no-store
        // keeps a shared cache from serving 200 JSON to a SSE probe.
        "Cache-Control": NO_STORE_CACHE_CONTROL,
        Vary: "Accept",
      },
    },
  );
}

export async function OPTIONS() {
  return new Response(null, {
    status: 204,
    headers: {
      Allow: "GET, POST, OPTIONS",
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type, Accept, Mcp-Protocol-Version",
      "Access-Control-Expose-Headers": "Mcp-Protocol-Version, Retry-After",
    },
  });
}

function mcpHeaders(version = MCP_PROTOCOL_VERSION): Record<string, string> {
  return {
    "Content-Type": "application/json",
    "Mcp-Protocol-Version": version,
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Expose-Headers": "Mcp-Protocol-Version",
  };
}

function sseResponse(responses: JsonRpcResponse[], version = MCP_PROTOCOL_VERSION): Response {
  const encoder = new TextEncoder();
  const stream = new ReadableStream({
    start(controller) {
      for (const resp of responses) {
        controller.enqueue(
          encoder.encode(`event: message\ndata: ${JSON.stringify(resp)}\n\n`),
        );
      }
      controller.close();
    },
  });

  return new Response(stream, {
    status: 200,
    headers: {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache",
      Connection: "keep-alive",
      "Mcp-Protocol-Version": version,
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Expose-Headers": "Mcp-Protocol-Version",
    },
  });
}
