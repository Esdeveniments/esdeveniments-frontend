import type { ProfileStatsSkeletonProps } from "types/props";

const BLOCK = "bg-border/40 animate-pulse";
const METRIC_KEYS = ["views", "clicks", "favorites"] as const;
const ROW_KEYS = ["a", "b", "c"] as const;

function SummaryPanel() {
  return (
    <div className="rounded-card border border-border p-card-padding-sm md:p-card-padding flex flex-col gap-element-gap">
      <div className={`h-7 w-1/2 max-w-xs rounded ${BLOCK}`} />
      <div className={`h-5 w-2/3 max-w-md rounded ${BLOCK}`} />
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-element-gap-sm">
        {METRIC_KEYS.map((key) => (
          <div key={key} className={`h-24 rounded-card ${BLOCK}`} />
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
      className="flex flex-col gap-section-y"
      aria-hidden="true"
      data-testid="profile-stats-skeleton"
      data-variant={variant}
    >
      {variant === "overview" && <div className={`h-11 w-36 rounded ${BLOCK}`} />}
      {variant === "detail" ? (
        <div className="flex flex-col gap-element-gap-sm">
          <div className={`h-11 w-32 rounded ${BLOCK}`} />
          <div className={`h-8 md:h-11 w-2/3 max-w-sm rounded ${BLOCK}`} />
          <div className={`h-5 w-1/2 max-w-xs rounded ${BLOCK}`} />
        </div>
      ) : null}
      <SummaryPanel />
      {variant === "overview" && (
        <div className="flex flex-col gap-element-gap-sm">
          {ROW_KEYS.map((key) => (
            <div key={key} className={`h-28 rounded-card ${BLOCK}`} />
          ))}
        </div>
      )}
    </div>
  );
}
