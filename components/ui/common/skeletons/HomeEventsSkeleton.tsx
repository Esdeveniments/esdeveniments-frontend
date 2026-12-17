export default function HomeEventsSkeleton() {
  return (
    <div
      className="container animate-pulse"
      aria-hidden="true"
      data-testid="home-events-skeleton"
    >
      {[0, 1].map((rowIndex) => (
        <div
          key={rowIndex}
          className="py-section-y border-b border-border/40"
        >
          <div className="flex justify-between items-center mb-element-gap">
            <div className="h-7 w-56 rounded bg-border/40" />
            <div className="h-5 w-24 rounded bg-border/40" />
          </div>
          <div className="flex gap-element-gap overflow-hidden py-element-gap">
            {[0, 1, 2, 3, 4].map((cardIndex) => (
              <div
                key={cardIndex}
                className="flex-none w-[75vw] min-w-[75vw] sm:w-64 sm:min-w-[16rem] rounded-card border border-border/50 overflow-hidden bg-background"
              >
                <div className="aspect-[16/10] w-full bg-border/40" />
                <div className="p-card-padding-sm space-y-2.5">
                  <div className="h-4 w-5/6 rounded bg-border/40" />
                  <div className="h-3.5 w-2/3 rounded bg-border/40" />
                  <div className="h-3.5 w-1/2 rounded bg-border/40" />
                </div>
              </div>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}
