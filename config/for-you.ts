// The Per a tu row is a local preview: it ranks public event data in the
// browser from a history the visitor opts into. Only a local build that sets
// this flag mounts the row controls and serves the candidate route. Deploys
// never set it, so staging and production keep the standard related row.
export function isForYouPreviewEnabled(): boolean {
  return process.env.NEXT_PUBLIC_FOR_YOU_PREVIEW === "1";
}

/** Categories sampled for a truncated town page and for the nearby list. */
export const FOR_YOU_CATEGORIES = [
  "musica",
  "familia-i-infants",
  "fires-i-mercats",
] as const;
