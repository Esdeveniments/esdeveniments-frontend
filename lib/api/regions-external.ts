import { fetchWithHmac } from "./fetch-wrapper";
import { fetchBackendJsonResult } from "./detail-external";
import { getApiUrl } from "@utils/api-helpers";
import { RegionSummaryResponseDTO } from "types/api/event";
import { RegionsGroupedByCitiesResponseDTO } from "types/api/region";
import type { SafeFetchResult } from "types/fetch";
import {
  parseRegionsGroupedStrict,
  parseRegionsStrict,
} from "@lib/validation/region";

// IMPORTANT: Do NOT add `next: { revalidate }` to external fetches.
// This creates a separate cache entry for every unique URL.
// Use `cache: "no-store"` (fetchWithHmac default) to avoid unbounded cache growth.
// Internal API routes handle caching via Cache-Control headers instead.

export function fetchRegionsExternalResult(): Promise<
  SafeFetchResult<RegionSummaryResponseDTO[]>
> {
  return fetchBackendJsonResult(
    `${getApiUrl()}/places/regions`,
    parseRegionsStrict,
    "fetchRegionsExternal",
  );
}

export async function fetchRegionsExternal(): Promise<
  RegionSummaryResponseDTO[]
> {
  const { data } = await fetchRegionsExternalResult();
  return data ?? [];
}

// skipConnection: for the startup warm-up (instrumentation.ts), which runs
// outside a request, where connection() throws.
export function fetchRegionsOptionsExternalResult({
  skipConnection,
}: { skipConnection?: boolean } = {}): Promise<
  SafeFetchResult<RegionsGroupedByCitiesResponseDTO[]>
> {
  return fetchBackendJsonResult(
    `${getApiUrl()}/places/regions/options`,
    parseRegionsGroupedStrict,
    "fetchRegionsOptionsExternal",
    { skipConnection },
  );
}

export async function fetchRegionsOptionsExternal(
  options: { skipConnection?: boolean } = {},
): Promise<RegionsGroupedByCitiesResponseDTO[]> {
  const { data } = await fetchRegionsOptionsExternalResult(options);
  return data ?? [];
}

export async function fetchRegionByIdExternal(
  id: string | number
): Promise<RegionSummaryResponseDTO | null> {
  const api = getApiUrl();
  try {
    // No `next: { revalidate }` - uses no-store to avoid cache explosion
    const res = await fetchWithHmac(
      `${api}/places/regions/${encodeURIComponent(String(id))}`,
    );
    if (!res.ok) return null;
    return res.json();
  } catch (error) {
    console.error("fetchRegionByIdExternal:", id, "failed", error);
    return null;
  }
}
