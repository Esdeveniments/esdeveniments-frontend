import type { DirectoryMonthRailProps } from "types/props";

/**
 * Counts the visible `[data-directory-item]` rows inside each
 * `[data-directory-month]` section, hides 0-match sections, and returns the
 * new per-month counts. The rail module owns this DOM contract: filter code
 * only calls `syncMonthSections` after rows are (un)hidden.
 */
export function syncMonthSections(scope: HTMLElement): Record<string, number> {
  const counts: Record<string, number> = {};
  scope
    .querySelectorAll<HTMLElement>("[data-directory-month]")
    .forEach((monthSection) => {
      const monthKey = monthSection.dataset.directoryMonth;
      if (!monthKey) return;
      let visible = 0;
      monthSection
        .querySelectorAll<HTMLElement>("[data-directory-item]")
        .forEach((el) => {
          if (!el.hidden) visible += 1;
        });
      monthSection.hidden = visible === 0;
      counts[monthKey] = visible;
    });
  return counts;
}

export function sameMonthCounts(
  prev: Record<string, number>,
  next: Record<string, number>,
): boolean {
  return (
    Object.keys(next).length === Object.keys(prev).length &&
    Object.entries(next).every(([key, value]) => prev[key] === value)
  );
}

const PILL_BASE =
  "inline-flex items-center gap-1.5 shrink-0 min-h-button-sm rounded-button border px-3 text-xs sm:text-sm whitespace-nowrap transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2";
const PILL_CURRENT =
  "border-primary bg-primary text-primary-foreground font-semibold";
const PILL_INACTIVE =
  "border-border bg-background text-foreground font-medium hover:bg-muted hover:text-foreground-strong";

/** Sticky month-jump rail; counts and visibility update live as filters run. */
export default function DirectoryMonthRail({
  months,
  counts,
  ariaLabel,
}: DirectoryMonthRailProps) {
  const visibleCount = months.filter(
    (m) => (counts[m.month] ?? m.count) > 0,
  ).length;
  return (
    <nav
      aria-label={ariaLabel}
      data-testid="directory-month-rail"
      hidden={visibleCount === 0}
      className="sticky top-0 nav:top-14 z-10 -mx-2 px-2 nav:mx-0 nav:px-0 py-1.5 nav:py-2 bg-background border-b border-border/50 flex items-center gap-1.5 overflow-x-auto no-scrollbar"
    >
      {months.map((m) => {
        const count = counts[m.month] ?? m.count;
        return (
          <a
            key={m.month}
            href={`#${m.anchorId}`}
            data-testid={`directory-month-${m.month}`}
            data-month={m.month}
            hidden={count === 0}
            aria-current={m.isCurrent ? "true" : undefined}
            aria-label={`${m.fullLabel} (${count})`}
            className={`${PILL_BASE} ${m.isCurrent ? PILL_CURRENT : PILL_INACTIVE}`}
          >
            <span>{m.label}</span>
            <span
              data-month-count=""
              className={
                m.isCurrent
                  ? "text-primary-foreground text-xs"
                  : "text-muted-foreground text-xs"
              }
            >
              {count}
            </span>
          </a>
        );
      })}
    </nav>
  );
}
