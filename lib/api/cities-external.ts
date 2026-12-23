import { fetchWithHmac } from "./fetch-wrapper";
import { fetchBackendJsonResult } from "./detail-external";
import { getApiUrl } from "@utils/api-helpers";
import type { CitySummaryResponseDTO } from "types/api/city";
import type { SafeFetchResult } from "types/fetch";
import { parseCitiesStrict, parseCity } from "lib/validation/city";

// IMPORTANT: Do NOT add `next: { revalidate }` to external fetches.
// This creates a separate cache entry for every unique URL.
// Use `cache: "no-store"` (fetchWithHmac default) to avoid unbounded cache growth.
// Internal API routes handle caching via Cache-Control headers instead.

export function fetchCitiesExternalResult(): Promise<
  SafeFetchResult<CitySummaryResponseDTO[]>
> {
  return fetchBackendJsonResult(
    `${getApiUrl()}/places/cities`,
    parseCitiesStrict,
    "fetchCitiesExternal",
  );
}

export async function fetchCitiesExternal(): Promise<CitySummaryResponseDTO[]> {
  const { data } = await fetchCitiesExternalResult();
  return data ?? [];
}

export async function fetchCityByIdExternal(
  id: string | number
): Promise<CitySummaryResponseDTO | null> {
  const api = getApiUrl();
  try {
    // No `next: { revalidate }` - uses no-store to avoid cache explosion
    const res = await fetchWithHmac(
      `${api}/places/cities/${encodeURIComponent(String(id))}`,
    );
    if (!res.ok) {
      console.error("fetchCityByIdExternal:", id, "HTTP", res.status);
      return null;
    }
    const json = await res.json();
    return parseCity(json);
  } catch (error) {
    console.error("fetchCityByIdExternal:", id, "failed", error);
    return null;
  }
}

