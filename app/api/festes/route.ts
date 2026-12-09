import { NextResponse } from "next/server";
import { fetchFestesExternal } from "@lib/api/festes-external";
import { handleApiError } from "@utils/api-error-handler";

/** Public festa editions for the /publica festa picker (client-side read). */
export async function GET(request: Request) {
  try {
    const place =
      new URL(request.url).searchParams.get("place")?.trim() || undefined;
    const data = await fetchFestesExternal(place ? { place } : {});
    return NextResponse.json(data, {
      status: 200,
      headers: {
        "Cache-Control": "public, s-maxage=300, stale-while-revalidate=3600",
      },
    });
  } catch (e) {
    return handleApiError(e, "/api/festes", {
      fallbackData: [],
    });
  }
}
