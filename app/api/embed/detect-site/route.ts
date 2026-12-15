import { NextRequest, NextResponse } from "next/server";
import { createRateLimiter } from "@utils/rate-limit";
import { detectSiteRequestSchema } from "@lib/validation/embed";
import { fetchSiteDocumentAndCss } from "@lib/embed/fetch-site-html";
import { extractSiteBrand } from "@lib/embed/site-brand-extractor";
import { fetchPlaces } from "@lib/api/places";

const detectSiteLimiter = createRateLimiter({
  maxRequests: 12,
  maxTotal: 120,
  windowMs: 60_000,
});

const NO_STORE_HEADERS = {
  "Cache-Control": "private, no-store",
};

export async function POST(request: NextRequest): Promise<NextResponse> {
  const limited = detectSiteLimiter.check(request);
  if (limited) {
    limited.headers.set("Cache-Control", "private, no-store");
    return limited;
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { error: "Invalid JSON payload", code: "invalid_url" },
      { status: 400, headers: NO_STORE_HEADERS }
    );
  }

  const parsed = detectSiteRequestSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Please enter a valid website URL", code: "invalid_url" },
      { status: 400, headers: NO_STORE_HEADERS }
    );
  }

  const [siteResult, places] = await Promise.all([
    fetchSiteDocumentAndCss(parsed.data.url),
    fetchPlaces().catch(() => []),
  ]);

  if (!siteResult.ok) {
    const status =
      siteResult.code === "invalid_url" || siteResult.code === "blocked_host"
        ? 400
        : 502;
    const message =
      siteResult.code === "blocked_host"
        ? "This URL cannot be inspected"
        : siteResult.code === "invalid_url"
          ? "Please enter a valid public website URL"
          : "Could not reach this website right now";
    return NextResponse.json(
      { error: message, code: siteResult.code },
      { status, headers: NO_STORE_HEADERS }
    );
  }

  const brand = extractSiteBrand({
    siteUrl: siteResult.finalUrl,
    hostname: siteResult.hostname,
    html: siteResult.html,
    cssTexts: siteResult.cssTexts,
    places,
  });

  return NextResponse.json(brand, {
    status: 200,
    headers: NO_STORE_HEADERS,
  });
}
