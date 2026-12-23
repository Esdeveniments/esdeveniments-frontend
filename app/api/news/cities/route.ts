import { NextResponse } from "next/server";
import { fetchNewsCitiesStrictExternal } from "@lib/api/news-external";
import { handleApiError } from "@utils/api-error-handler";
import { getErrorStatus } from "@utils/error-status";

export async function GET(request: Request) {
  try {
    const url = new URL(request.url);
    const page = url.searchParams.get("page");
    const size = url.searchParams.get("size");

    const data = await fetchNewsCitiesStrictExternal({
      page: page ? parseInt(page, 10) : undefined,
      size: size ? parseInt(size, 10) : undefined,
    });

    return NextResponse.json(data, {
      status: 200,
      headers: {
        // Cities list changes infrequently; cache longer than news list.
        "Cache-Control": "public, s-maxage=3600, stale-while-revalidate=86400",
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
    return handleApiError(e, "/api/news/cities", {
      errorMessage: "News service unavailable",
    });
  }
}
