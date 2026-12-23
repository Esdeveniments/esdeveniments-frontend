import { NextResponse } from "next/server";
import { fetchCategoriesExternalResult } from "@lib/api/categories-external";
import { handleApiError } from "@utils/api-error-handler";

export async function GET() {
  try {
    const result = await fetchCategoriesExternalResult();
    if (!result.data) {
      return NextResponse.json(
        { error: "Categories service unavailable" },
        {
          status: result.status ?? 502,
          headers: { "Cache-Control": "no-store" },
        },
      );
    }
    return NextResponse.json(result.data, {
      status: 200,
      headers: {
        "Cache-Control": "public, s-maxage=86400, stale-while-revalidate=86400",
      },
    });
  } catch (e) {
    return handleApiError(e, "/api/categories", {
      errorMessage: "Failed to load categories",
    });
  }
}
