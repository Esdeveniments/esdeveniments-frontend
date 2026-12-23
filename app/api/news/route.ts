import { NextResponse } from "next/server";
import { fetchNewsStrictExternal } from "@lib/api/news-external";
import { handleApiError } from "@utils/api-error-handler";
import { getErrorStatus } from "@utils/error-status";

export async function GET(request: Request) {
  try {
    const url = new URL(request.url);
    const page = url.searchParams.get("page");
    const size = url.searchParams.get("size");
    const place = url.searchParams.get("place") || undefined;
    const data = await fetchNewsStrictExternal({
      page: page ? parseInt(page, 10) : undefined,
      size: size ? parseInt(size, 10) : undefined,
      place,
    });
    return NextResponse.json(data, {
      status: 200,
      headers: {
        // s-maxage=600: news articles are rarely updated within 10 min.
        // swr=1800: serve stale instantly for 30 min after expiry.
        "Cache-Control": "public, s-maxage=600, stale-while-revalidate=1800",
      },
    });
  } catch (e) {
    const status = getErrorStatus(e);
    if (status !== undefined) {
      return NextResponse.json(
        { error: "News service unavailable" },
        { status, headers: { "Cache-Control": "no-store" } },
      );
    }
    return handleApiError(e, "/api/news", {
      errorMessage: "News service unavailable",
    });
  }
}
