"use client";

import { useEffect, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import Button from "@components/ui/common/button";
import { useIsClient } from "@components/hooks/useIsClient";
import { normalizeForSearch } from "@utils/sanitize-segment";
import type { DirectoryFilterBarProps } from "types/props";
import type { DirectoryFilterCounts, DirectoryWhenFilter } from "types/festivity";

const PILL_BASE =
  "inline-flex items-center justify-center shrink-0 min-h-button-sm rounded-button border px-2.5 sm:px-3 text-xs sm:text-sm whitespace-nowrap transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2";
const PILL_ACTIVE = "border-primary bg-primary/10 text-primary-dark font-semibold";
const PILL_INACTIVE =
  "border-border bg-background text-foreground font-medium hover:bg-muted hover:text-foreground-strong";

function filterSectionItems(scope: HTMLElement, section: keyof DirectoryFilterCounts,
  predicate: (el: HTMLElement) => boolean): number {
  let shown = 0;
  scope.querySelectorAll<HTMLElement>(`[data-directory-item="${section}"]`).forEach((el) => {
    const ok = predicate(el);
    el.hidden = !ok;
    if (ok) shown += 1;
  });
  return shown;
}

/** Client-side filtering for directory hubs: toggles `hidden` on SSR rows, so the page keeps one CDN cache entry. */
export default function DirectoryFilterBar({
  regions,
  totalUpcoming,
  totalPending,
  totalPast,
  showWhenFilter = false,
  children,
}: DirectoryFilterBarProps) {
  const t = useTranslations("Components.DirectoryFilterBar");
  const [when, setWhen] = useState<DirectoryWhenFilter>("all");
  const [region, setRegion] = useState("");
  const [query, setQuery] = useState("");
  const [counts, setCounts] = useState<DirectoryFilterCounts>({ upcoming: totalUpcoming, pending: totalPending, past: totalPast });
  const scopeRef = useRef<HTMLDivElement>(null);
  const isHydrated = useIsClient();
  // User toggles on <summary> relinquish our auto-open ownership, so a
  // user-opened or user-closed details is never fought by later filter runs.
  const autoOpenedPastRef = useRef(false);
  const wasPastOnlyMatchRef = useRef(false);
  const expectedPastOpenRef = useRef<boolean | null>(null);

  useEffect(() => {
    const scope = scopeRef.current;
    if (!scope) return;
    const q = normalizeForSearch(query);
    const hasAnyFilter = when === "weekend" || Boolean(region || q);
    const byRegionAndQuery = (el: HTMLElement) => (!region || el.dataset.region === region) &&
      (!q || (el.dataset.search ?? "").includes(q));
    const upcomingShown = filterSectionItems(scope, "upcoming",
      (el) => (when !== "weekend" || el.dataset.weekend === "1") && byRegionAndQuery(el));
    const pendingShown = filterSectionItems(scope, "pending", byRegionAndQuery);
    const pastShown = filterSectionItems(scope, "past", byRegionAndQuery);

    const upcomingSection = scope.querySelector<HTMLElement>('[data-directory-section="upcoming"]');
    if (upcomingSection) upcomingSection.hidden = totalUpcoming > 0 ? upcomingShown === 0 : hasAnyFilter;
    const pendingSection = scope.querySelector<HTMLElement>('[data-directory-section="pending"]');
    if (pendingSection) pendingSection.hidden = pendingShown === 0;

    setCounts((prev) =>
      prev.upcoming === upcomingShown && prev.pending === pendingShown && prev.past === pastShown
        ? prev
        : { upcoming: upcomingShown, pending: pendingShown, past: pastShown },
    );

    const pastSection = scope.querySelector<HTMLElement>('[data-directory-section="past"]');
    if (!pastSection) return;
    pastSection.hidden = pastShown === 0;
    const badge = pastSection.querySelector("[data-past-count]");
    if (badge) badge.textContent = String(pastShown);
    const pastDetails = pastSection instanceof HTMLDetailsElement
      ? pastSection
      : pastSection.querySelector<HTMLDetailsElement>("details");
    if (!pastDetails) return;

    // `expectedPastOpenRef` marks our writes (the toggle event is async);
    // any other toggle is a user click on <summary>.
    const onToggle = () => {
      const expected = expectedPastOpenRef.current;
      expectedPastOpenRef.current = null;
      if (expected === null || pastDetails.open !== expected) {
        autoOpenedPastRef.current = false;
      }
    };
    pastDetails.addEventListener("toggle", onToggle);

    const defaultOpen = totalUpcoming === 0 && totalPending === 0 && pastShown > 0;
    const autoOpenForPastMatch = upcomingShown === 0 && pendingShown === 0 && pastShown > 0 && Boolean(region || q);
    const wasPastOnly = wasPastOnlyMatchRef.current;
    wasPastOnlyMatchRef.current = autoOpenForPastMatch;
    if (autoOpenForPastMatch && !wasPastOnly && !pastDetails.open) {
      expectedPastOpenRef.current = true;
      pastDetails.open = true;
      autoOpenedPastRef.current = true;
    } else if (!autoOpenForPastMatch && autoOpenedPastRef.current) {
      if (pastDetails.open !== defaultOpen) {
        expectedPastOpenRef.current = defaultOpen;
        pastDetails.open = defaultOpen;
      }
      autoOpenedPastRef.current = false;
    }
    return () => pastDetails.removeEventListener("toggle", onToggle);
  }, [when, region, query, totalUpcoming, totalPending, totalPast, children]);

  const hasAnyFilter = when === "weekend" || Boolean(region || normalizeForSearch(query));
  const shown = totalUpcoming > 0 ? counts.upcoming : counts.pending + counts.past;
  const total = totalUpcoming > 0 ? totalUpcoming : totalPending + totalPast;

  return (
    <div ref={scopeRef} data-directory-scope="" className="stack gap-4 w-full">
      <div
        data-testid="directory-controls"
        className="contents nav:flex nav:flex-wrap lg:flex-nowrap nav:items-center nav:gap-3 nav:sticky nav:top-14 nav:z-10 nav:bg-background nav:border-b nav:border-border/50 nav:py-3">
        {(showWhenFilter || regions.length > 0) && (
          <div
            data-testid="directory-sticky-bar"
            className="sticky top-0 z-10 -mx-2 px-2 py-1.5 bg-background border-b border-border/50 flex items-center gap-1.5 flex-nowrap nav:contents">
            {showWhenFilter && (
              <div role="group" aria-label={t("whenGroupLabel")} className="flex items-center gap-1.5 shrink-0">
                {(["all", "weekend"] as const).map((value) => (
                  <button key={value} type="button" aria-pressed={when === value}
                    data-testid={`directory-when-${value}`} onClick={() => setWhen(value)} disabled={!isHydrated}
                    className={`${PILL_BASE} ${when === value ? PILL_ACTIVE : PILL_INACTIVE}`}>
                    {t(value === "all" ? "whenAll" : "whenWeekend")}
                  </button>
                ))}
              </div>
            )}
            {regions.length > 0 && (
              <select
                aria-label={t("regionLabel")}
                data-testid="directory-region-select"
                value={region}
                onChange={(e) => setRegion(e.target.value)}
                disabled={!isHydrated}
                className="flex-1 min-w-0 nav:flex-none nav:w-44 lg:w-52 min-h-button-sm rounded-button border border-input bg-background pl-3 pr-8 py-1 text-base text-foreground hover:border-foreground focus:border-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30 transition-colors"
              >
                <option value="">{t("regionAll")}</option>
                {regions.map((r) => <option key={r.slug} value={r.slug}>{`${r.name} (${r.count})`}</option>)}
              </select>
            )}
          </div>
        )}
        <div className="order-first nav:order-none w-full nav:w-48 lg:w-60 nav:shrink-0">
          <input
            type="search"
            data-testid="directory-search-input"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            disabled={!isHydrated}
            placeholder={t("searchPlaceholder")}
            aria-label={t("searchLabel")}
            className="w-full min-h-button rounded-button border border-input bg-background px-4 py-1.5 text-base text-foreground-strong placeholder:text-muted-foreground hover:border-foreground focus:border-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30 transition-colors"
          />
        </div>
        <p data-testid="directory-count" aria-live="polite" className="body-small text-muted-foreground nav:ml-auto nav:whitespace-nowrap">
          {t("showingCount", { shown, total })}
        </p>
      </div>

      {totalUpcoming > 0 && counts.upcoming === 0 && counts.pending + counts.past > 0 && (
        <p
          data-testid="directory-cross-section-note"
          role="status"
          className="rounded-card border border-border/50 bg-muted px-card-padding-sm py-3 body-small text-muted-foreground">
          {counts.pending > 0 && counts.past > 0
            ? t("noUpcomingMatchesBoth", { pending: counts.pending, past: counts.past })
            : counts.pending > 0
              ? t("noUpcomingMatchesPending", { pending: counts.pending })
              : t("noUpcomingMatchesPast", { past: counts.past })}
        </p>
      )}

      {hasAnyFilter && counts.upcoming === 0 && counts.pending === 0 && counts.past === 0 && (
        <div data-testid="directory-empty-state" className="flex-center-col gap-element-gap py-section-y text-center">
          <p className="body-normal text-muted-foreground">{t("noResults")}</p>
          <Button
            variant="neutral"
            data-testid="directory-reset-filters"
            onClick={() => { setWhen("all"); setRegion(""); setQuery(""); }}>
            {t("resetFilters")}
          </Button>
        </div>
      )}

      {children}
    </div>
  );
}
