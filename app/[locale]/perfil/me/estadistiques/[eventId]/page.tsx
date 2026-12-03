import { Suspense } from "react";
import { notFound } from "next/navigation";
import ProfileStatsDetail from "@components/ui/profile-stats/ProfileStatsDetail";
import ProfileStatsSkeleton from "@components/ui/profile-stats/ProfileStatsSkeleton";
import ProfileStatsGate from "../ProfileStatsGate";

export default function ProfileStatsEventPage({
  params,
  searchParams,
}: PageProps<"/[locale]/perfil/me/estadistiques/[eventId]">) {
  return (
    <Suspense fallback={<ProfileStatsSkeleton variant="detail" />}>
      <ProfileStatsGate searchParams={searchParams} withHeading>
        {async ({ window, lastRefreshedAt, events }) => {
          const { eventId } = await params;
          const event = events.find(({ id }) => id === eventId);
          // Inside Suspense the 200 has streamed, so this is a not-found body
          // with status 200; fine for a private, noindexed page.
          if (!event) notFound();
          return (
            <ProfileStatsDetail
              window={window}
              lastRefreshedAt={lastRefreshedAt}
              event={event}
            />
          );
        }}
      </ProfileStatsGate>
    </Suspense>
  );
}
