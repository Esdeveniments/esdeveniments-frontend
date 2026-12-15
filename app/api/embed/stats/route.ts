import { NextRequest, NextResponse } from "next/server";
import { safeEqual } from "@utils/safe-equal";
import { parseEmbedStatsDays } from "@lib/validation/embed";
import { getEmbedTelemetryStats } from "@lib/embed/telemetry";

const NO_STORE_HEADERS = {
  "Cache-Control": "private, no-store",
};

function isAuthorized(request: NextRequest): boolean {
  const expected = process.env.HEALTH_SECRET || process.env.REVALIDATE_SECRET;
  const provided =
    request.headers.get("x-health-secret") ||
    request.headers.get("x-stats-secret");
  if (!expected || !provided) return false;
  return safeEqual(provided, expected);
}

export async function GET(request: NextRequest): Promise<NextResponse> {
  if (!isAuthorized(request)) {
    return NextResponse.json(
      { error: "Unauthorized" },
      { status: 401, headers: NO_STORE_HEADERS }
    );
  }

  const days = parseEmbedStatsDays(request.nextUrl.searchParams.get("days"));
  const stats = await getEmbedTelemetryStats(days);

  return NextResponse.json(stats, {
    status: 200,
    headers: NO_STORE_HEADERS,
  });
}
