"use client";

import { useEffect, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { useIsClient } from "@components/hooks/useIsClient";
import type { FestaMajorProgrammeControlsProps } from "types/props";

const PILL_BASE =
  "inline-flex items-center justify-center gap-1.5 shrink-0 min-h-button-sm rounded-button border px-2.5 sm:px-3 text-xs sm:text-sm whitespace-nowrap transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2";
const PILL_ACTIVE =
  "border-primary bg-primary/10 text-primary-dark font-semibold";
const PILL_INACTIVE =
  "border-border bg-background text-foreground font-medium hover:bg-muted hover:text-foreground-strong";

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
    const visibleDays = new Set<string>();
    sections.forEach((section) => {
      const matches =
        !value || section.querySelector(`[data-slot="${value}"]`);
      section.hidden = !matches;
      if (matches) {
        any = true;
        if (section.dataset.programmeDay) {
          visibleDays.add(section.dataset.programmeDay);
        }
        if (!pastDetails?.contains(section)) anyOutsidePast = true;
      }
    });
    const rail = scope.querySelector<HTMLElement>(
      '[data-testid="festa-day-rail"]',
    );
    const chips = scope.querySelectorAll<HTMLElement>(
      '[data-testid="festa-day-rail"] [data-day]',
    );
    let visibleChipCount = 0;
    chips.forEach((chip) => {
      chip.hidden = Boolean(value) && !visibleDays.has(chip.dataset.day ?? "");
      if (!chip.hidden) visibleChipCount++;
    });
    if (rail) rail.hidden = Boolean(value) && visibleChipCount === 0;
    if (pastDetails) {
      const pastMatch = [...sections].some(
        (s) => pastDetails.contains(s) && !s.hidden,
      );
      pastDetails.hidden = Boolean(value) && !pastMatch;
      pastDetails.open = Boolean(value) && any && !anyOutsidePast;
    }
    setEmptySlot(Boolean(value) && !any);
  };

  const reset = () => applySlot("");

  if (days.length <= 1 && !hasSlots) return <>{children}</>;

  return (
    <div
      ref={scopeRef}
      data-programme-scope=""
      data-active-slot={slot || undefined}
      className="stack gap-4 w-full"
    >
      {days.length > 1 && (
      <nav
        aria-label={t("daysNavLabel")}
        data-testid="festa-day-rail"
        className="sticky top-0 nav:top-14 z-10 -mx-2 px-2 nav:mx-0 nav:px-0 py-1.5 nav:py-2 bg-background border-b border-border/50 flex items-center gap-1.5 overflow-x-auto no-scrollbar"
      >
        {days.map((d) => (
          <a
            key={d.day}
            href={`#${d.anchorId}`}
            data-testid={`festa-day-chip-${d.day}`}
            data-day={d.day}
            aria-current={activeDay === d.day ? "true" : undefined}
            className={`${PILL_BASE} ${
              activeDay === d.day ? PILL_ACTIVE : PILL_INACTIVE
            }`}
          >
            <span>{d.isToday ? t("today") : d.label}</span>
            <span className="text-muted-foreground text-xs">{d.count}</span>
          </a>
        ))}
      </nav>
      )}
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
              className={`${PILL_BASE} ${
                slot === value ? PILL_ACTIVE : PILL_INACTIVE
              }`}
            >
              {t(SLOT_KEYS[i])}
            </button>
          ))}
        </div>
      )}
      {emptySlot && (
        <p
          data-testid="festa-slot-empty"
          className="body-small text-muted-foreground rounded-card bg-muted px-3 py-2 flex items-center gap-3"
        >
          {t("noSlotActs")}
          <button
            type="button"
            onClick={reset}
            className="font-semibold text-primary-dark hover:underline"
          >
            {t("showAllSlots")}
          </button>
        </p>
      )}
      {children}
    </div>
  );
}
