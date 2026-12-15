import { NextRequest, NextResponse } from "next/server";
import { createRateLimiter } from "@utils/rate-limit";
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
  const limited = pingLimiter.check(request);
  if (limited) {
    for (const [key, value] of Object.entries(CORS_HEADERS)) {
      limited.headers.set(key, value);
    }
    return limited;
  }

  const contentLength = Number(request.headers.get("content-length") || 0);
  if (Number.isFinite(contentLength) && contentLength > MAX_PING_BODY_BYTES) {
    return new NextResponse(null, { status: 413, headers: CORS_HEADERS });
  }

  let rawBody: string;
  try {
    rawBody = await request.text();
  } catch {
    return new NextResponse(null, { status: 400, headers: CORS_HEADERS });
  }

  const byteLen = Buffer.byteLength(rawBody, "utf8");
  if (!rawBody || byteLen > MAX_PING_BODY_BYTES) {
    return new NextResponse(null, {
      status: byteLen > MAX_PING_BODY_BYTES ? 413 : 400,
      headers: CORS_HEADERS,
    });
  }

  let json: unknown;
  try {
    json = JSON.parse(rawBody);
  } catch {
    return new NextResponse(null, { status: 400, headers: CORS_HEADERS });
  }

  const parsed = embedPingRequestSchema.safeParse(json);
  if (!parsed.success) {
    return new NextResponse(null, { status: 400, headers: CORS_HEADERS });
  }

  const place = sanitizeEmbedSlug(parsed.data.place, "");
  if (!place) {
    return new NextResponse(null, { status: 400, headers: CORS_HEADERS });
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
}
