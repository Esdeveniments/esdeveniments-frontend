import useSWR from "swr";
import { madridTodayYmd } from "@lib/dates";
import type {
  ForYouCandidatesResponseDTO,
  ForYouScope,
} from "types/api/for-you";

// The standard row stays on screen while this runs, so a cold pool (one town
// page plus up to three category samples) is given time to arrive.
const REQUEST_TIMEOUT_MS = 3000;

// One request per town, scope and Madrid day in a browsing session. It
// carries no visitor data and no credentials.
async function fetchCandidates([url]: [string, string]): Promise<ForYouCandidatesResponseDTO> {
  const response = await fetch(url, {
    credentials: "omit",
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  });
  if (!response.ok) {
    throw new Error(`for-you candidates: HTTP ${response.status}`);
  }
  // A cached answer of another shape must read as a failed request, not crash
  // the row while it ranks.
  const body = (await response.json()) as ForYouCandidatesResponseDTO | null;
  if (!body || !Array.isArray(body.events)) {
    throw new Error("for-you candidates: invalid payload");
  }
  return body;
}

/** The shared candidate pool of a town. `scope: null` waits for the caller. */
export function useForYouCandidates(
  place: string,
  scope: ForYouScope | null,
) {
  const search = new URLSearchParams({ place });
  if (scope === "nearby") search.set("scope", scope);
  return useSWR<ForYouCandidatesResponseDTO>(
    scope ? [`/api/events/for-you/candidates?${search}`, madridTodayYmd()] : null,
    fetchCandidates,
    {
      revalidateOnFocus: false,
      revalidateOnReconnect: false,
      revalidateIfStale: false,
      shouldRetryOnError: false,
    },
  );
}
