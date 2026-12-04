import { Suspense } from "react";
import { fetchProfileStatsEvent } from "@lib/api/profile-stats";
import ProfileStatsDetail from "@components/ui/profile-stats/ProfileStatsDetail";
import ProfileStatsSkeleton from "@components/ui/profile-stats/ProfileStatsSkeleton";
import { buildStatsEventHref } from "@utils/profile-stats";
import ProfileStatsGate from "../ProfileStatsGate";

export default function ProfileStatsEventPage({
  params,
  searchParams,
}: PageProps<"/[locale]/perfil/me/estadistiques/[eventId]">) {
  return (
    <Suspense fallback={<ProfileStatsSkeleton variant="detail" />}>
      <ProfileStatsGate
        searchParams={searchParams}
        getReturnHref={async (view) => buildStatsEventHref((await params).eventId, view)}
        withHeading
        // Inside Suspense the 200 has streamed, so a missing event is a
        // not-found body with status 200; fine for a private, noindexed page.
        read={async ({ view, scenario }) =>
          fetchProfileStatsEvent((await params).eventId, view.period, scenario)
        }
      >
        {({ window, lastRefreshedAt, event }, { view }) => (
          <ProfileStatsDetail
            window={window}
            lastRefreshedAt={lastRefreshedAt}
            event={event}
            view={view}
          />
        )}
      </ProfileStatsGate>
    </Suspense>
  );
}
