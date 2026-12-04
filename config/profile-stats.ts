// The private statistics report has no backend yet. Until the private read
// passes the two-account checks, only a local build that sets this flag serves
// the route, the owner entry and the fixtures. Deploys never set it, so
// staging and production serve a 404 and never load the fixtures.
export function isProfileStatsPreviewEnabled(): boolean {
  return process.env.NEXT_PUBLIC_PROFILE_STATS_PREVIEW === "1";
}
