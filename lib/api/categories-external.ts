import {
  CategoryDetailResponseDTO,
  CategorySummaryResponseDTO,
} from "types/api/category";
import { fetchWithHmac } from "lib/api/fetch-wrapper";
import { fetchBackendJsonResult } from "./detail-external";
import { getApiUrl } from "@utils/api-helpers";
import type { SafeFetchResult } from "types/fetch";
import {
  parseCategoriesStrict,
  parseCategoryDetail,
} from "lib/validation/category";

// IMPORTANT: Do NOT add `next: { revalidate }` to external fetches.
// This creates a separate cache entry for every unique URL.
// Use `cache: "no-store"` (fetchWithHmac default) to avoid unbounded cache growth.
// Internal API routes handle caching via Cache-Control headers instead.

// globalKey of the category-list cache that lib/api/categories.ts and proxy.ts
// share. Here, not in utils/constants.ts, so the proxy bundle doesn't pull in
// next-intl and the locale labels with it.
export const CATEGORIES_LIST_CACHE_KEY = "categories";

// skipConnection: for the startup warm-up (instrumentation.ts), which runs
// outside a request, where connection() throws.
export function fetchCategoriesExternalResult({
  skipConnection,
}: { skipConnection?: boolean } = {}): Promise<
  SafeFetchResult<CategorySummaryResponseDTO[]>
> {
  return fetchBackendJsonResult(
    `${getApiUrl()}/categories`,
    parseCategoriesStrict,
    "fetchCategoriesExternal",
    { skipConnection },
  );
}

export async function fetchCategoriesExternal(
  options: { skipConnection?: boolean } = {},
): Promise<CategorySummaryResponseDTO[]> {
  const { data } = await fetchCategoriesExternalResult(options);
  return data ?? [];
}

export async function fetchCategoryByIdExternal(
  id: string | number
): Promise<CategoryDetailResponseDTO | null> {
  const api = getApiUrl();
  try {
    // No `next: { revalidate }` - uses no-store to avoid cache explosion
    const res = await fetchWithHmac(
      `${api}/categories/${encodeURIComponent(String(id))}`,
    );
    if (!res.ok) {
      console.error("fetchCategoryByIdExternal:", id, "HTTP", res.status);
      return null;
    }
    const json = await res.json();
    return parseCategoryDetail(json);
  } catch (error) {
    console.error("fetchCategoryByIdExternal:", id, "failed", error);
    return null;
  }
}

