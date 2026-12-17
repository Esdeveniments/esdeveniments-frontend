import { cacheLife } from "next/cache";
import { getTranslations } from "next-intl/server";
import {
  ChevronDownIcon,
  ChevronRightIcon,
  MagnifyingGlassIcon as SearchIcon,
  MapPinIcon,
} from "@heroicons/react/24/solid";
import { getMonthNames } from "@utils/constants";
import { madridTodayYmd } from "@lib/dates";
import {
  formatPlacePrepositionParts,
  joinPlacePhrase,
} from "@utils/string-helpers";
import { HERO_DATE_FILTERS } from "./constants";
import { getDefaultPlaceLabel } from "./utils";
import type { AppLocale } from "types/i18n";
import type { HeroSectionSkeletonProps, HeroSkeletonCopy } from "types/props";

async function madridMonthIndexCached(): Promise<number> {
  "use cache";
  cacheLife("hours");
  return Number(madridTodayYmd().slice(5, 7)) - 1;
}

export async function getHeroSkeletonCopy(
  locale: AppLocale,
  subTitle?: string,
): Promise<HeroSkeletonCopy> {
  const [tSearch, tFilters, tPages, monthIndex] = await Promise.all([
    getTranslations({ locale, namespace: "Components.HeroSearch" }),
    getTranslations({ locale, namespace: "Components.HeroFilters" }),
    getTranslations({ locale, namespace: "Partials.GeneratePagesData" }),
    subTitle === undefined ? madridMonthIndexCached() : undefined,
  ]);
  const defaultPlaceLabel = getDefaultPlaceLabel(locale);
  const placeParts = formatPlacePrepositionParts(
    defaultPlaceLabel,
    "region",
    locale,
    false,
  );
  return {
    heading: `${tSearch("titlePrefix")} ${joinPlacePhrase(placeParts)}`,
    place: defaultPlaceLabel,
    subTitle:
      subTitle === undefined
        ? tPages("root.subTitle", { month: getMonthNames(locale)[monthIndex ?? 0] })
        : subTitle || tSearch("subtitleDefault"),
    searchPlaceholder: tSearch("searchExamplesPlaceholder"),
    searchLabel: tSearch("search"),
    dateLabels: HERO_DATE_FILTERS.map((filter) => tFilters(filter.labelKey)),
    allAgendaLabel: tFilters("allAgenda"),
  };
}

export default function HeroSectionSkeleton({ copy }: HeroSectionSkeletonProps) {
  return (
    <div inert aria-hidden="true" data-testid="hero-section-skeleton">
      <div className="w-full flex flex-col gap-3.5 sm:gap-4">
        <div className="flex flex-col items-center justify-center text-center gap-1.5">
          <div className="heading-1 text-white drop-shadow-lg">
            {copy.heading}
          </div>
          <p className="body-normal sm:body-large text-white/90 drop-shadow-md max-w-xl mx-auto">
            {copy.subTitle}
          </p>
        </div>

        <div className="w-full max-w-2xl mx-auto relative">
          <div className="flex items-center gap-1 p-1 bg-background border border-input rounded-full shadow-md">
            <div className="inline-flex items-center gap-1.5 min-h-[40px] sm:min-h-[44px] pl-3 pr-2 sm:pl-4 sm:pr-3 rounded-full text-sm font-semibold text-foreground-strong shrink-0 max-w-[44%] sm:max-w-[200px]">
              <MapPinIcon className="h-4 w-4 text-primary shrink-0" />
              <span className="truncate">{copy.place}</span>
              <ChevronDownIcon className="h-4 w-4 text-muted-foreground shrink-0" />
            </div>
            <span className="h-6 w-px bg-border/80 shrink-0" />
            <div className="w-full min-w-0 flex-1 pl-2 pr-1 py-2 text-base text-muted-foreground truncate">
              {copy.searchPlaceholder}
            </div>
            <div className="btn-primary min-h-0 h-10 w-10 sm:h-11 sm:w-auto sm:px-5 p-0 flex items-center justify-center gap-1.5 rounded-full shrink-0">
              <SearchIcon className="h-5 w-5 shrink-0" />
              <span className="hidden sm:inline">{copy.searchLabel}</span>
            </div>
          </div>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-center gap-2 sm:gap-2.5 mt-3.5">
        {copy.dateLabels.map((label) => (
          <span
            key={label}
            className="inline-flex items-center gap-1 min-h-[38px] sm:min-h-[40px] px-4 rounded-full text-sm font-medium border bg-black/35 text-white border-white/30 backdrop-blur-sm"
          >
            {label}
          </span>
        ))}
        <span className="inline-flex items-center gap-1 min-h-[38px] sm:min-h-[40px] px-4 rounded-full text-sm font-medium border bg-black/35 text-white border-white/30 backdrop-blur-sm">
          <span>{copy.allAgendaLabel}</span>
          <ChevronRightIcon className="h-4 w-4 shrink-0" />
        </span>
      </div>
    </div>
  );
}
