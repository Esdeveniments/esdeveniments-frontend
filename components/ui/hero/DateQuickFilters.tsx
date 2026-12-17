"use client";

import type { JSX } from "react";
import { ChevronRightIcon } from "@heroicons/react/24/solid";
import { useTranslations } from "next-intl";
import { Link } from "@i18n/routing";
import { startNavigationFeedback } from "@lib/navigation-feedback";
import { sendGoogleEvent } from "@utils/analytics";
import { useHero } from "./HeroContext";
import { HERO_DATE_FILTERS } from "./constants";
import { buildHeroUrl } from "./utils";

const HERO_CHIP_CLASS =
  "inline-flex items-center gap-1 min-h-[38px] sm:min-h-[40px] px-4 rounded-full text-sm font-medium border bg-black/35 text-white border-white/30 hover:border-white/60 hover:bg-black/50 backdrop-blur-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white focus-visible:ring-offset-2 focus-visible:ring-offset-black/60";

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
          <Link
            key={filter.value}
            href={href}
            prefetch={false}
            onClick={() => {
              startNavigationFeedback();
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
          </Link>
        );
      })}
      <Link
        href={buildHeroUrl(place, null, searchTerm)}
        prefetch={false}
        onClick={() => {
          startNavigationFeedback();
          sendGoogleEvent("hero_date_click", {
            category: "hero_filters",
            context: "home_hero",
            place_slug: place,
            date_slug: "tots",
          });
        }}
        className={HERO_CHIP_CLASS}
      >
        <span>{t("allAgenda")}</span>
        <ChevronRightIcon className="h-4 w-4 shrink-0" aria-hidden="true" />
      </Link>
    </div>
  );
}
