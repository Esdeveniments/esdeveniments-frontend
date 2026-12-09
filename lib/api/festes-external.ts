import { fetchWithHmac } from "./fetch-wrapper";
import { getApiUrl, isApiUrlConfigured } from "@utils/api-helpers";
import {
  parseFestaDetail,
  parseFestaEditionSummaries,
  parseFestivityCollection,
} from "lib/validation/festa";
import type {
  FestaDetailResponseDTO,
  FestaEditionSummaryDTO,
  FestivityCollectionResponseDTO,
  FetchFestesParams,
  FestaExternalOptions,
} from "types/api/festa";
import type { FestivitySlug } from "types/festivity";

// IMPORTANT: no `next: { revalidate }` here (see events-external.ts): the
// "use cache" readers in lib/api/festes.ts own the caching.

const TIMEOUT_MS = 8000;

/** Public festa edition summaries of GET /api/festes. Throws on errors. */
export async function fetchFestesExternal(
  params: FetchFestesParams = {},
  options: FestaExternalOptions = {},
): Promise<FestaEditionSummaryDTO[]> {
  if (!isApiUrlConfigured()) return [];
  const qs = new URLSearchParams();
  if (params.place) qs.set("place", params.place);
  if (params.from) qs.set("from", params.from);
  if (params.to) qs.set("to", params.to);
  if (params.season !== undefined) qs.set("season", String(params.season));
  if (params.kind) qs.set("kind", params.kind);
  const query = qs.toString();
  const res = await fetchWithHmac(
    `${getApiUrl()}/festes${query ? `?${query}` : ""}`,
    {
      skipConnection: true,
      timeout: options.timeout ?? TIMEOUT_MS,
      signal: options.signal,
    },
  );
  if (!res.ok) throw new Error(`fetchFestesExternal: HTTP ${res.status}`);
  const data = parseFestaEditionSummaries(await res.json());
  if (!data) throw new Error("fetchFestesExternal: invalid payload");
  return data;
}

/** GET /api/festes/{slug}. null on 404/400 or when the API isn't configured. */
export async function fetchFestaBySlugExternal(
  slug: string,
  options: FestaExternalOptions & { editionId?: number } = {},
): Promise<FestaDetailResponseDTO | null> {
  if (!isApiUrlConfigured()) return null;
  const query = options.editionId ? `?edition=${options.editionId}` : "";
  const res = await fetchWithHmac(
    `${getApiUrl()}/festes/${encodeURIComponent(slug)}${query}`,
    {
      skipConnection: true,
      timeout: options.timeout ?? TIMEOUT_MS,
      signal: options.signal,
    },
  );
  if (res.status === 404 || res.status === 400) return null;
  if (!res.ok) throw new Error(`fetchFestaBySlugExternal: HTTP ${res.status}`);
  const data = parseFestaDetail(await res.json());
  if (!data) throw new Error("fetchFestaBySlugExternal: invalid payload");
  return data;
}

/** GET /api/festivities?slug=&season=. Throws on errors. */
export async function fetchFestivityCollectionExternal(
  slug: FestivitySlug,
  seasonYear: number,
  options: FestaExternalOptions = {},
): Promise<FestivityCollectionResponseDTO> {
  if (!isApiUrlConfigured()) {
    return { slug, seasonYear, current: [], previous: [] };
  }
  const res = await fetchWithHmac(
    `${getApiUrl()}/festivities?slug=${encodeURIComponent(slug)}&season=${seasonYear}`,
    {
      skipConnection: true,
      timeout: options.timeout ?? TIMEOUT_MS,
      signal: options.signal,
    },
  );
  if (!res.ok) {
    throw new Error(`fetchFestivityCollectionExternal: HTTP ${res.status}`);
  }
  const data = parseFestivityCollection(await res.json());
  if (!data) {
    throw new Error("fetchFestivityCollectionExternal: invalid payload");
  }
  return data;
}
