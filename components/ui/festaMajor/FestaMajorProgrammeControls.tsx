"use client";

import { useEffect, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { useIsClient } from "@components/hooks/useIsClient";
import {
  RAIL_PILL_BASE,
  RAIL_PILL_INACTIVE,
  STICKY_RAIL_NAV_CLASS,
} from "@components/ui/directory/rail-styles";
import type { FestaMajorProgrammeControlsProps } from "types/props";

const PILL_ACTIVE =
  "border-primary bg-primary/10 text-primary-dark font-semibold";

const DAY_PILL_ACTIVE = "border-primary bg-primary text-primary-foreground";
const DAY_ROW =
  "lg:justify-between lg:rounded-input lg:border-0 lg:px-2.5 lg:py-2";
const DAY_ROW_ACTIVE = "lg:bg-primary/10 lg:text-primary-dark";
const DAY_ROW_INACTIVE = "lg:bg-transparent lg:hover:bg-muted";

const SLOTS = ["", "mati", "tarda", "vespre", "nit"] as const;
const SLOT_KEYS = ["slotAll", "slotMati", "slotTarda", "slotVespre", "slotNit"] as const;

/**
 * Sticky day rail + time-of-day pills for the town programme. The rail
 * scroll-spies the day sections; the pills just flip `data-active-slot` and
 * CSS hides the non-matching SSR rows (globals.css).
 */
export default function FestaMajorProgrammeControls({
  days,
  hasSlots,
  programmeAnchorId,
  children,
}: FestaMajorProgrammeControlsProps) {
  const t = useTranslations("Components.FestaMajorProgramme");
  const isHydrated = useIsClient();
  const scopeRef = useRef<HTMLDivElement>(null);
  const [slot, setSlot] = useState("");
  const [activeDay, setActiveDay] = useState<string | null>(null);
  const [emptySlot, setEmptySlot] = useState(false);
  const [dayCounts, setDayCounts] = useState<Record<string, number> | null>(
    null,
  );

  // Scroll-spy: the day section crossing under the rail lights its chip.
  useEffect(() => {
    const scope = scopeRef.current;
    if (!scope || !("IntersectionObserver" in window)) return;
    const sections = scope.querySelectorAll<HTMLElement>("[data-programme-day]");
    if (sections.length === 0) return;
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            setActiveDay((entry.target as HTMLElement).dataset.programmeDay ?? null);
          }
        }
      },
      { rootMargin: "-20% 0px -70% 0px" },
    );
    sections.forEach((section) => observer.observe(section));
    return () => observer.disconnect();
  }, []);

  // A #festa-… hash for a day that isn't rendered scrolls to the programme top.
  useEffect(() => {
    const fixHash = () => {
      const hash = window.location.hash;
      if (
        hash.startsWith("#festa-") &&
        !document.getElementById(hash.slice(1))
      ) {
        document.getElementById(programmeAnchorId)?.scrollIntoView();
      }
    };
    fixHash();
    window.addEventListener("hashchange", fixHash);
    return () => window.removeEventListener("hashchange", fixHash);
  }, [programmeAnchorId]);

  // Day sections with no act in the picked slot fold away; when none match at
  // all, an inline notice offers the reset. The folded <details> of past days
  // hides when nothing inside matches, and opens when only it has matches.
  const applySlot = (value: string) => {
    setSlot(value);
    const scope = scopeRef.current;
    if (!scope) return;
    const sections = scope.querySelectorAll<HTMLElement>("[data-programme-day]");
    const pastDetails = scope.querySelector<HTMLDetailsElement>(
      'details[data-testid="festa-past-days"]',
    );
    let any = false;
    let anyOutsidePast = false;
    const nextCounts: Record<string, number> = {};
    sections.forEach((section) => {
      let matches = true;
      if (value) {
        const actMatches = section.querySelectorAll(
          `li[data-slot="${value}"]`,
        ).length;
        const anyMatches =
          actMatches ||
          section.querySelectorAll(`[data-slot="${value}"]`).length;
        matches = anyMatches > 0;
        if (anyMatches > 0 && section.dataset.programmeDay) {
          nextCounts[section.dataset.programmeDay] = anyMatches;
        }
      }
      section.hidden = !matches;
      if (matches) {
        any = true;
        if (!pastDetails?.contains(section)) anyOutsidePast = true;
      }
    });
    if (pastDetails) {
      const pastMatch = [...sections].some(
        (s) => pastDetails.contains(s) && !s.hidden,
      );
      pastDetails.hidden = Boolean(value) && !pastMatch;
      pastDetails.open = Boolean(value) && any && !anyOutsidePast;
    }
    setDayCounts(value ? nextCounts : null);
    setEmptySlot(Boolean(value) && !any);
  };

  const reset = () => applySlot("");

  if (days.length <= 1 && !hasSlots) return <>{children}</>;

  const visibleRailDays = dayCounts
    ? days.filter((d) => (dayCounts[d.day] ?? 0) > 0).length
    : days.length;

  const rail = days.length > 1 && (
    <nav
      aria-label={t("daysNavLabel")}
      data-testid="festa-day-rail"
      hidden={visibleRailDays === 0}
      className={`${STICKY_RAIL_NAV_CLASS} lg:static lg:z-auto lg:flex-col lg:items-stretch lg:gap-0.5 lg:border-0 lg:bg-transparent lg:p-0 lg:overflow-visible`}
    >
      {days.map((d) => {
        const active = activeDay === d.day;
        return (
          <a
            key={d.day}
            href={`#${d.anchorId}`}
            data-testid={`festa-day-chip-${d.day}`}
            data-day={d.day}
            hidden={Boolean(dayCounts && (dayCounts[d.day] ?? 0) === 0)}
            aria-current={active ? "true" : undefined}
            className={`${RAIL_PILL_BASE} ${DAY_ROW} ${
              active
                ? `font-semibold ${DAY_PILL_ACTIVE} ${DAY_ROW_ACTIVE}`
                : `${RAIL_PILL_INACTIVE} ${DAY_ROW_INACTIVE} ${
                    d.isPast ? "lg:text-muted-foreground" : "lg:text-foreground-strong"
                  }`
            }`}
          >
            <span>{d.isToday ? t("today") : d.label}</span>
            <span
              className={`text-xs tabular-nums ${
                active
                  ? "text-primary-foreground/80 lg:text-primary-dark"
                  : "text-muted-foreground"
              }`}
            >
              {dayCounts ? (dayCounts[d.day] ?? 0) : d.count}
            </span>
          </a>
        );
      })}
    </nav>
  );

  const column = (
    <div className="min-w-0 stack gap-4 w-full">
      {hasSlots && (
        <div
          role="group"
          aria-label={t("timeFilterLabel")}
          data-testid="festa-time-filters"
          className="flex items-center gap-1.5 overflow-x-auto no-scrollbar"
        >
          {SLOTS.map((value, i) => (
            <button
              key={value || "all"}
              type="button"
              aria-pressed={slot === value}
              disabled={!isHydrated}
              onClick={() => applySlot(value)}
              className={`${RAIL_PILL_BASE} ${
                slot === value ? PILL_ACTIVE : RAIL_PILL_INACTIVE
              }`}
            >
              {t(SLOT_KEYS[i])}
            </button>
          ))}
        </div>
      )}
      {emptySlot && (
        <p
          role="status"
          data-testid="festa-slot-empty"
          className="body-small text-muted-foreground rounded-card bg-muted px-3 py-2 flex items-center gap-3"
        >
          {t("noSlotActs")}
          <button
            type="button"
            onClick={reset}
            className="font-semibold text-primary-dark hover:underline rounded-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2"
          >
            {t("showAllSlots")}
          </button>
        </p>
      )}
      {children}
    </div>
  );

  if (days.length <= 1) {
    return (
      <div
        ref={scopeRef}
        data-programme-scope=""
        data-active-slot={slot || undefined}
        className="stack gap-4 w-full"
      >
        {column}
      </div>
    );
  }

  return (
    <div
      ref={scopeRef}
      data-programme-scope=""
      data-active-slot={slot || undefined}
      className="stack gap-4 w-full lg:grid lg:grid-cols-[200px_minmax(0,1fr)] lg:gap-8 lg:items-start"
    >
      <aside className="contents lg:block lg:sticky lg:top-20">
        <p className="hidden lg:block label uppercase tracking-wider text-muted-foreground mb-2">
          {t("daysHeading")}
        </p>
        {rail}
      </aside>
      {column}
    </div>
  );
}
