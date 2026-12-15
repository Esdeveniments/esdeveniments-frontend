import type { ProfileStatsSkeletonProps } from "types/props";

const BLOCK = "bg-border/40 animate-pulse";
const SURFACE = "card-bordered border-border/50 overflow-hidden";
const METRIC_KEYS = ["views", "clicks", "favorites"] as const;
const ROW_KEYS = ["a", "b", "c"] as const;

function SummaryPanel() {
  return (
    <div className={SURFACE}>
      <div className="flex flex-col gap-element-gap-sm border-b border-border/40 px-card-padding-sm py-4 md:px-card-padding">
        <div className={`h-6 w-1/3 max-w-xs rounded ${BLOCK}`} />
        <div className={`h-4 w-2/3 max-w-md rounded ${BLOCK}`} />
      </div>
      <div className="grid grid-cols-1 divide-y divide-border/40 sm:grid-cols-3 sm:divide-x sm:divide-y-0">
        {METRIC_KEYS.map((key) => (
          <div
            key={key}
            className="flex flex-col gap-element-gap-sm p-card-padding-sm md:p-card-padding"
          >
            <div className={`h-4 w-24 rounded ${BLOCK}`} />
            <div className={`h-8 w-16 rounded ${BLOCK}`} />
          </div>
        ))}
      </div>
    </div>
  );
}

// The overview's h1 is real text above its boundary, so its skeleton starts
// with the bar where the link to the profile goes. The detail has no title
// until the report arrives.
export default function ProfileStatsSkeleton({
  variant,
}: ProfileStatsSkeletonProps) {
  return (
    <div
      className="flex flex-col gap-section-y-sm"
      aria-hidden="true"
      data-testid="profile-stats-skeleton"
      data-variant={variant}
    >
      <div className={`h-11 w-36 rounded ${BLOCK}`} />
      {variant === "detail" ? (
        <div
          className={`${SURFACE} flex items-center gap-element-gap p-card-padding-sm md:p-card-padding`}
        >
          <div className={`h-14 w-14 shrink-0 rounded-card ${BLOCK}`} />
          <div className="flex min-w-0 flex-1 flex-col gap-element-gap-sm">
            <div className={`h-7 md:h-9 w-2/3 max-w-sm rounded ${BLOCK}`} />
            <div className={`h-4 w-1/2 max-w-xs rounded ${BLOCK}`} />
          </div>
        </div>
      ) : null}
      <SummaryPanel />
      {variant === "overview" && (
        <div className="flex flex-col gap-element-gap">
          <div className={`h-6 w-36 rounded ${BLOCK}`} />
          <div className={SURFACE}>
            <div className="divide-y divide-border/40">
              {ROW_KEYS.map((key) => (
                <div
                  key={key}
                  className="flex items-center gap-element-gap px-card-padding-sm py-4 md:px-card-padding"
                >
                  <div className={`h-14 w-14 shrink-0 rounded-card ${BLOCK}`} />
                  <div className="flex min-w-0 flex-1 flex-col gap-element-gap-sm">
                    <div className={`h-5 w-2/3 max-w-md rounded ${BLOCK}`} />
                    <div className={`h-4 w-1/3 max-w-xs rounded ${BLOCK}`} />
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
