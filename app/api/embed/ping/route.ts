import { NextRequest, NextResponse } from "next/server";
import { createRateLimiter } from "@utils/rate-limit";
import { handleApiError } from "@utils/api-error-handler";
import {
  embedPingRequestSchema,
  sanitizeEmbedPartnerHost,
  sanitizeEmbedSlug,
} from "@lib/validation/embed";
import { recordEmbedImpression } from "@lib/embed/telemetry";

const MAX_PING_BODY_BYTES = 1024;

const pingLimiter = createRateLimiter({
  maxRequests: 60,
  maxTotal: 2000,
  windowMs: 60_000,
});

const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type",
  "Access-Control-Max-Age": "86400",
  "Cache-Control": "private, no-store",
};

function withCorsHeaders(response: NextResponse): NextResponse {
  for (const [key, value] of Object.entries(CORS_HEADERS)) {
    response.headers.set(key, value);
  }
  return response;
}

function jsonError(error: string, status: number): NextResponse {
  return NextResponse.json({ error }, { status, headers: CORS_HEADERS });
}

async function readLimitedBody(
  request: NextRequest,
  maxBytes: number
): Promise<{ status: "ok"; body: string } | { status: "too_large" | "empty" | "read_error" }> {
  if (!request.body) {
    try {
      const text = await request.text();
      if (!text) return { status: "empty" };
      if (Buffer.byteLength(text, "utf8") > maxBytes) {
        return { status: "too_large" };
      }
      return { status: "ok", body: text };
    } catch {
      return { status: "read_error" };
    }
  }

  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let totalBytes = 0;

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!value || value.byteLength === 0) continue;
      totalBytes += value.byteLength;
      if (totalBytes > maxBytes) {
        await reader.cancel().catch(() => {});
        return { status: "too_large" };
      }
      chunks.push(value);
    }
  } catch {
    await reader.cancel().catch(() => {});
    return { status: "read_error" };
  }

  if (totalBytes === 0) return { status: "empty" };
  return { status: "ok", body: Buffer.concat(chunks, totalBytes).toString("utf8") };
}

function extractHeaderHost(request: NextRequest): {
  hasHeader: boolean;
  host: string | null;
} {
  const origin = request.headers.get("origin");
  if (origin && origin !== "null") {
    return { hasHeader: true, host: sanitizeEmbedPartnerHost(origin) };
  }
  const referer = request.headers.get("referer");
  if (referer) {
    return { hasHeader: true, host: sanitizeEmbedPartnerHost(referer) };
  }
  return { hasHeader: false, host: null };
}

export async function OPTIONS(): Promise<NextResponse> {
  return new NextResponse(null, {
    status: 204,
    headers: CORS_HEADERS,
  });
}

export async function POST(request: NextRequest): Promise<NextResponse> {
  try {
    const limited = pingLimiter.check(request);
    if (limited) {
      return withCorsHeaders(limited);
    }

    const contentLength = Number(request.headers.get("content-length") || 0);
    if (Number.isFinite(contentLength) && contentLength > MAX_PING_BODY_BYTES) {
      return jsonError("Payload too large", 413);
    }

    const bodyResult = await readLimitedBody(request, MAX_PING_BODY_BYTES);
    if (bodyResult.status === "too_large") {
      return jsonError("Payload too large", 413);
    }
    if (bodyResult.status !== "ok") {
      return jsonError("Invalid request body", 400);
    }

    let json: unknown;
    try {
      json = JSON.parse(bodyResult.body);
    } catch {
      return jsonError("Malformed JSON", 400);
    }

    const parsed = embedPingRequestSchema.safeParse(json);
    if (!parsed.success) {
      return jsonError("Invalid ping payload", 400);
    }

    const place = sanitizeEmbedSlug(parsed.data.place, "");
    if (!place) {
      return jsonError("Invalid place slug", 400);
    }

    const headerInfo = extractHeaderHost(request);
    const resolvedHost = headerInfo.hasHeader
      ? headerInfo.host
      : sanitizeEmbedPartnerHost(parsed.data.host);

    if (!resolvedHost) {
      return new NextResponse(null, { status: 204, headers: CORS_HEADERS });
    }

    await recordEmbedImpression({
      host: resolvedHost,
      place,
      layout: parsed.data.layout,
      theme: parsed.data.theme,
      locale: parsed.data.locale,
      mode: parsed.data.mode,
    });

    return new NextResponse(null, {
      status: 204,
      headers: CORS_HEADERS,
    });
  } catch (error) {
    return withCorsHeaders(
      handleApiError(error, "/api/embed/ping", {
        errorMessage: "Failed to record telemetry ping",
      })
    );
  }
}
