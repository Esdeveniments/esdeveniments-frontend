import useSWR from "swr";
import type { FestaEditionSummaryDTO } from "types/api/festa";

async function fetcher(url: string): Promise<FestaEditionSummaryDTO[]> {
  const res = await fetch(url);
  if (!res.ok) throw new Error("Failed to fetch town festes");
  return res.json();
}

/** The town's festa editions for the publish form's festa picker. */
export function useTownFestes(townSlug?: string | null) {
  const { data, error, isLoading } = useSWR<FestaEditionSummaryDTO[]>(
    townSlug ? `/api/festes?place=${encodeURIComponent(townSlug)}` : null,
    fetcher,
    {
      revalidateOnFocus: false,
      revalidateOnReconnect: false,
      dedupingInterval: 300_000,
    },
  );
  return { festes: data ?? [], isLoading, isError: !!error };
}
