"use client";

import type { JSX } from "react";
import { useTranslations } from "next-intl";
import PressableLink from "@components/ui/primitives/PressableLink";
import { sendGoogleEvent } from "@utils/analytics";
import { useHero } from "./HeroContext";
import { HERO_DATE_FILTERS } from "./constants";
import { buildHeroUrl } from "./utils";

const HERO_CHIP_CLASS =
  "inline-flex items-center gap-1 min-h-[38px] sm:min-h-[40px] px-4 rounded-full text-sm font-medium border border-border/80 bg-background text-foreground hover:border-primary hover:text-primary transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2";

export default function DateQuickFilters(): JSX.Element {
  const t = useTranslations("Components.HeroFilters");
  const { place, searchTerm } = useHero();

  return (
    <div
      className="flex flex-wrap items-center justify-center gap-2 sm:gap-2.5 mt-3.5"
      data-testid="hero-date-links"
    >
      {HERO_DATE_FILTERS.map((filter) => {
        const label = t(filter.labelKey);
        const href = buildHeroUrl(place, filter.value, searchTerm);

        return (
          <PressableLink
            key={filter.value}
            href={href}
            prefetch={false}
            variant="plain"
            onClick={() => {
              sendGoogleEvent("hero_date_click", {
                category: "hero_filters",
                context: "home_hero",
                place_slug: place,
                date_slug: filter.value,
              });
            }}
            className={HERO_CHIP_CLASS}
          >
            {label}
          </PressableLink>
        );
      })}
    </div>
  );
}
