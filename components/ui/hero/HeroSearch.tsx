"use client";

import { useState, useCallback, useMemo, useEffect } from "react";
import { useRouter, usePathname } from "../../../i18n/routing";
import { useSearchParams } from "next/navigation";
import dynamic from "next/dynamic";
import { useLocale, useTranslations } from "next-intl";
import { useGetRegionsWithCities } from "@components/hooks/useGetRegionsWithCities";
import { useHeroSearchSubmit } from "@components/hooks/useHeroSearchSubmit";
import { useSearchCombobox } from "@components/hooks/useSearchCombobox";
import SearchSuggestions from "@components/ui/search/SearchSuggestionsLazy";
import { sendGoogleEvent, toSearchTermParam } from "@utils/analytics";
import {
  MagnifyingGlassIcon as SearchIcon,
  ChevronDownIcon,
  MapPinIcon,
  XMarkIcon as XIcon,
} from "@heroicons/react/24/solid";
import { startNavigationFeedback } from "@lib/navigation-feedback";
import { generateRegionsAndTownsOptions } from "@utils/helpers";
import {
  formatPlacePrepositionParts,
  joinPlacePhrase,
} from "@utils/string-helpers";
import type { AppLocale } from "types/i18n";
import { stripLocalePrefix } from "@utils/i18n-routing";
import { SelectSkeleton } from "@components/ui/common/skeletons";
import { Option } from "types/common";
import type { SearchBoxSuggestion } from "types/search";
import { useHero } from "./HeroContext";
import { buildHeroUrl, getDefaultPlaceLabel } from "./utils";
import Button from "@components/ui/common/button";

const Modal = dynamic(() => import("@components/ui/common/modal"), {
  loading: () => <></>,
  ssr: false,
});

const Select = dynamic(() => import("@components/ui/common/form/select"), {
  loading: () => <SelectSkeleton />,
  ssr: false,
});

export default function HeroSearch({ subTitle }: { subTitle?: string }) {
  const t = useTranslations("Components.HeroSearch");
  const locale = useLocale() as AppLocale;
  const defaultPlaceLabel = getDefaultPlaceLabel(locale);
  const router = useRouter();
  const searchParams = useSearchParams();
  const pathname = usePathname();
  const { place, label, placeType, setPlace, searchTerm, setSearchTerm, date } =
    useHero();

  const [isModalOpen, setIsModalOpen] = useState(false);
  const [localPlaceValue, setLocalPlaceValue] = useState<string>("");
  const [hasOpenedModal, setHasOpenedModal] = useState(false);

  useEffect(() => {
    void import("@components/ui/common/modal");
  }, []);

  const isPlacePage = useMemo(() => {
    const { pathnameWithoutLocale } = stripLocalePrefix(pathname || "/");
    const segment = pathnameWithoutLocale?.split("/")[1];
    return !!segment && segment !== "catalunya" && pathnameWithoutLocale !== "/";
  }, [pathname]);

  const {
    regionsWithCities,
    isLoading: loadingRegions,
    isError: regionsError,
    mutate,
  } = useGetRegionsWithCities(hasOpenedModal || isPlacePage);

  const regionsAndCitiesArray = useMemo(() => {
    if (!regionsWithCities) return [];
    return generateRegionsAndTownsOptions(regionsWithCities);
  }, [regionsWithCities]);

  const isLoadingRegions =
    loadingRegions || (!regionsWithCities && !regionsError);

  const allLocations = useMemo(
    () => regionsAndCitiesArray.flatMap((group) => group.options),
    [regionsAndCitiesArray],
  );

  useEffect(() => {
    const { pathnameWithoutLocale } = stripLocalePrefix(pathname || "/");
    const segment = pathnameWithoutLocale?.split("/")[1];
    if (segment && segment !== "catalunya") {
      const match = allLocations.find((loc) => loc.value === segment);
      if (match) {
        setPlace(match.value, match.label, match.placeType);
        return;
      }
      const fallbackLabel = segment
        .split("-")
        .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
        .join(" ");
      setPlace(segment, fallbackLabel, "");
      return;
    }
    if (pathname === "/" || pathname === "/catalunya") {
      setPlace("catalunya", defaultPlaceLabel, "region");
    }
  }, [pathname, allLocations, setPlace, defaultPlaceLabel]);

  const urlSearchTerm = searchParams?.get("search") || "";
  useEffect(() => {
    setSearchTerm(urlSearchTerm);
  }, [urlSearchTerm, setSearchTerm]);

  const openLocationModal = useCallback(() => {
    setLocalPlaceValue(place === "catalunya" ? "" : place);
    setHasOpenedModal(true);
    setIsModalOpen(true);
  }, [place]);

  const handleApplyLocation = useCallback(() => {
    setIsModalOpen(false);
    if (localPlaceValue) {
      const selectedOption = allLocations.find(
        (loc) => loc.value === localPlaceValue,
      );
      if (selectedOption) {
        setPlace(
          selectedOption.value,
          selectedOption.label,
          selectedOption.placeType,
        );
        sendGoogleEvent("location_selected", {
          context: "hero_search",
          place_slug: selectedOption.value,
        });
        startNavigationFeedback();
        router.push(buildHeroUrl(selectedOption.value, date, searchTerm));
      }
      return;
    }
    setPlace("catalunya", defaultPlaceLabel, "region");
    if (
      place !== "catalunya" ||
      (pathname && pathname !== "/" && pathname !== "/catalunya")
    ) {
      startNavigationFeedback();
      router.push(buildHeroUrl("catalunya", date, searchTerm));
    }
  }, [
    allLocations,
    date,
    defaultPlaceLabel,
    localPlaceValue,
    pathname,
    place,
    router,
    searchTerm,
    setPlace,
  ]);

  const handlePlaceChange = useCallback((option: Option | null) => {
    setLocalPlaceValue(option?.value || "");
  }, []);

  const selectedOption = useMemo<Option | null>(() => {
    if (!localPlaceValue) return null;
    for (const group of regionsAndCitiesArray) {
      const found = group.options.find(
        (option) => option.value === localPlaceValue,
      );
      if (found) return found;
    }
    return null;
  }, [localPlaceValue, regionsAndCitiesArray]);

  const placeParts = useMemo(
    () => formatPlacePrepositionParts(label, placeType, locale, false),
    [label, placeType, locale],
  );
  const placeIn = joinPlacePhrase(placeParts);

  const submitSearch = useHeroSearchSubmit("hero_search");

  const handleSearchSubmit = useCallback(
    (suggestion?: SearchBoxSuggestion) => {
      const value = searchTerm.trim();

      if (value) {
        sendGoogleEvent("search", {
          context: "hero_search",
          search_term: toSearchTermParam(value),
          place_slug: place || undefined,
        });
      }

      submitSearch(suggestion);
    },
    [searchTerm, place, submitSearch],
  );

  const submitTypedSearch = useCallback(
    () => handleSearchSubmit(),
    [handleSearchSubmit],
  );

  const { anchorRef, inputProps, popupProps } = useSearchCombobox({
    value: searchTerm,
    setValue: setSearchTerm,
    context: "hero_search",
    placeSlug: place || undefined,
    onSubmit: submitTypedSearch,
    onSelect: handleSearchSubmit,
  });

  const handleClearSearch = useCallback(() => {
    setSearchTerm("");
    const url = buildHeroUrl(place, date, "");
    startNavigationFeedback();
    router.push(url);
  }, [place, date, router, setSearchTerm]);

  return (
    <div className="w-full flex flex-col gap-3.5 sm:gap-4">
      <div className="flex flex-col items-center justify-center text-center gap-1.5">
        <h1 className="heading-1 text-balance text-foreground-strong">
          {`${t("titlePrefix")} ${placeIn}`}
        </h1>
        <p
          className="body-normal sm:body-large text-muted-foreground max-w-xl mx-auto"
          data-speakable="description"
        >
          {subTitle || t("subtitleDefault")}
        </p>
      </div>

      <div className="w-full max-w-2xl mx-auto relative">
        <div
          ref={anchorRef}
          className="flex items-center gap-1 p-1 bg-background border border-border rounded-full shadow-card hover:border-foreground/30 focus-within:border-primary focus-within:ring-2 focus-within:ring-primary/20 transition-[box-shadow,border-color]"
        >
          <button
            type="button"
            onClick={openLocationModal}
            aria-expanded={isModalOpen}
            aria-label={t("changeLocation", { place: label })}
            data-testid="hero-location-button"
            className="inline-flex items-center gap-1 sm:gap-1.5 min-h-button pl-2.5 pr-1.5 sm:pl-4 sm:pr-3 rounded-full text-sm font-semibold text-foreground-strong hover:bg-muted transition-colors shrink-0 max-w-[44%] sm:max-w-[200px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
          >
            <MapPinIcon
              className="h-4 w-4 text-primary shrink-0"
              aria-hidden="true"
            />
            <span className="truncate">{label}</span>
            <ChevronDownIcon
              className={`h-4 w-4 text-muted-foreground shrink-0 transition-transform duration-200 ${
                isModalOpen ? "rotate-180" : ""
              }`}
              aria-hidden="true"
            />
          </button>

          <span
            className="h-6 w-px bg-border/80 shrink-0"
            aria-hidden="true"
          />

          <input
            type="text"
            className="w-full min-w-0 flex-1 bg-transparent border-0 shadow-none focus:ring-0 focus:outline-none outline-none pl-1.5 sm:pl-2 pr-1 py-2 text-base text-foreground placeholder:text-muted-foreground"
            placeholder={t("searchExamplesPlaceholder")}
            value={searchTerm}
            {...inputProps}
            autoComplete="off"
            aria-label={t("search")}
            data-testid="search-input"
          />

          {searchTerm && (
            <Button
              variant="ghost"
              onClick={handleClearSearch}
              className="h-button w-button p-0 flex items-center justify-center rounded-full text-muted-foreground hover:text-foreground shrink-0"
              aria-label={t("clearSearch")}
            >
              <XIcon className="h-4 w-4" />
            </Button>
          )}

          <Button
            variant="primary"
            onClick={submitTypedSearch}
            className="h-button w-button sm:w-auto sm:px-5 p-0 flex items-center justify-center gap-1.5 rounded-full shrink-0"
            data-testid="search-button"
            aria-label={t("search")}
          >
            <SearchIcon className="h-5 w-5 shrink-0" aria-hidden="true" />
            <span className="hidden sm:inline">{t("search")}</span>
          </Button>
        </div>

        {popupProps && <SearchSuggestions {...popupProps} />}

        {hasOpenedModal && (
          <Modal
            open={isModalOpen}
            setOpen={setIsModalOpen}
            title={t("modalTitle")}
            actionButton={t("modalAction")}
            onActionButtonClick={handleApplyLocation}
            testId="location-modal"
          >
            <div className="w-full flex flex-col justify-start items-start gap-4 py-4">
              <div className="w-full flex flex-col px-0">
                {isLoadingRegions ? (
                  <SelectSkeleton />
                ) : regionsError ? (
                  <div className="flex flex-col items-center gap-2 text-center py-4">
                    <p className="text-error-dark">
                      {t("errorLoadingLocations")}
                    </p>
                    <Button
                      onClick={() => mutate()}
                      variant="outline"
                      className="text-sm"
                    >
                      {t("retry")}
                    </Button>
                  </div>
                ) : (
                  <Select
                    id="hero-location-select"
                    title=""
                    options={regionsAndCitiesArray}
                    value={selectedOption}
                    onChange={handlePlaceChange}
                    isClearable
                    placeholder={t("selectPlaceholder")}
                    testId="hero-location-select"
                    autoFocus
                    menuPosition="fixed"
                  />
                )}
              </div>
            </div>
          </Modal>
        )}
      </div>
    </div>
  );
}
