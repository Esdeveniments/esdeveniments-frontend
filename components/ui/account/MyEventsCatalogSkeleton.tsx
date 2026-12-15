const BLOCK = "bg-border/40 animate-pulse";
const ROW_KEYS = ["a", "b", "c"] as const;

export default function MyEventsCatalogSkeleton() {
  return (
    <div
      className="flex flex-col gap-section-y-sm"
      aria-hidden="true"
      data-testid="my-events-skeleton"
    >
      <div className="flex gap-6 border-b border-border pb-3">
        <div className={`h-6 w-24 rounded ${BLOCK}`} />
        <div className={`h-6 w-20 rounded ${BLOCK}`} />
      </div>
      <div className="flex flex-col gap-3">
        {ROW_KEYS.map((key) => (
          <div
            key={key}
            className="card-bordered border-border/50 bg-background p-4 flex flex-col gap-3 md:flex-row md:items-center md:justify-between"
          >
            <div className="flex items-center gap-3.5 min-w-0 flex-1">
              <div className={`h-14 w-14 shrink-0 rounded-card ${BLOCK}`} />
              <div className="flex flex-col gap-2 min-w-0 flex-1">
                <div className={`h-5 w-2/3 rounded ${BLOCK}`} />
                <div className={`h-4 w-1/3 rounded ${BLOCK}`} />
              </div>
            </div>
            <div className="flex items-center gap-2">
              <div className={`h-9 w-24 rounded-button ${BLOCK}`} />
              <div className={`h-10 w-10 rounded-input ${BLOCK}`} />
              <div className={`h-10 w-10 rounded-input ${BLOCK}`} />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
