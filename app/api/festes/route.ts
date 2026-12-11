import { NextResponse } from "next/server";
import { fetchFestesExternal } from "@lib/api/festes-external";
import { handleApiError } from "@utils/api-error-handler";
import { BARRI_FESTA_KIND, FESTA_MAJOR_KIND } from "@utils/festa-major-hub";

const FESTA_KINDS = new Set([
  FESTA_MAJOR_KIND,
  BARRI_FESTA_KIND,
  "FIRA",
  "FESTIVAL",
]);

/** Public festa editions for the /publica festa picker (client-side read). */
export async function GET(request: Request) {
  try {
    const params = new URL(request.url).searchParams;
    const place = params.get("place")?.trim() || undefined;
    // Municipal festes only by default: the picker is a Festa Major picker.
    const kinds = (params.get("kind") ?? "")
      .split(",")
      .map((token) => token.trim())
      .filter((token) => FESTA_KINDS.has(token));
    const kind = kinds.length > 0 ? kinds.join(",") : FESTA_MAJOR_KIND;
    const data = await fetchFestesExternal({ ...(place ? { place } : {}), kind });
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
