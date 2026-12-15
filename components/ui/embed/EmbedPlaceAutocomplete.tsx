"use client";

import { useMemo, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { MagnifyingGlassIcon, MapPinIcon } from "@heroicons/react/24/outline";
import { foldForSearch } from "@utils/string-helpers";
import type { EmbedPlaceAutocompleteProps } from "types/embed";

const MAX_SUGGESTIONS = 8;

export default function EmbedPlaceAutocomplete({
  places,
  value,
  onChange,
  inputId,
}: EmbedPlaceAutocompleteProps) {
  const t = useTranslations("Components.EmbedBuilder");
  const containerRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState("");
  const [isOpen, setIsOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(-1);

  const selectedLabel = useMemo(() => {
    if (value === "catalunya") return t("allCatalonia");
    const match = places.find((p) => p.slug === value);
    return match?.name ?? value;
  }, [places, value, t]);

  const suggestions = useMemo(() => {
    const foldedQuery = foldForSearch(query);
    const items = [
      { slug: "catalunya", name: t("allCatalonia"), type: "REGION" as const },
      ...places,
    ];

    if (!foldedQuery) {
      return items.slice(0, MAX_SUGGESTIONS);
    }

    const startsWith: typeof items = [];
    const includes: typeof items = [];
    for (const item of items) {
      const foldedName = foldForSearch(item.name);
      if (foldedName.startsWith(foldedQuery)) {
        startsWith.push(item);
      } else if (foldedName.includes(foldedQuery)) {
        includes.push(item);
      }
      if (startsWith.length + includes.length >= MAX_SUGGESTIONS * 2) break;
    }

    return [...startsWith, ...includes].slice(0, MAX_SUGGESTIONS);
  }, [places, query, t]);

  const selectPlace = (slug: string) => {
    onChange(slug);
    setQuery("");
    setActiveIndex(-1);
    setIsOpen(false);
  };

  const handleContainerBlur = (e: React.FocusEvent<HTMLDivElement>) => {
    const nextTarget = e.relatedTarget as Node | null;
    if (!containerRef.current?.contains(nextTarget)) {
      setIsOpen(false);
      setActiveIndex(-1);
    }
  };

  const handleInputKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      if (!isOpen) {
        setIsOpen(true);
        setActiveIndex(suggestions.length > 0 ? 0 : -1);
      } else if (suggestions.length > 0) {
        setActiveIndex((prev) => (prev + 1) % suggestions.length);
      }
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      if (isOpen && suggestions.length > 0) {
        setActiveIndex((prev) =>
          prev <= 0 ? suggestions.length - 1 : prev - 1
        );
      }
    } else if (e.key === "Enter" && isOpen && suggestions.length > 0) {
      const idx = activeIndex >= 0 ? activeIndex : 0;
      const target = suggestions[idx];
      if (target) {
        e.preventDefault();
        selectPlace(target.slug);
      }
    } else if (e.key === "Escape" && isOpen) {
      e.preventDefault();
      setIsOpen(false);
      setActiveIndex(-1);
    }
  };

  const activeOptionId =
    isOpen && activeIndex >= 0 && activeIndex < suggestions.length
      ? `${inputId}-option-${suggestions[activeIndex].slug}`
      : undefined;

  return (
    <div
      ref={containerRef}
      onBlur={handleContainerBlur}
      className="relative"
    >
      <div className="relative flex items-center">
        <MagnifyingGlassIcon
          className="h-4 w-4 text-muted-foreground absolute left-3 pointer-events-none"
          aria-hidden="true"
        />
        <input
          ref={inputRef}
          id={inputId}
          type="text"
          role="combobox"
          aria-expanded={isOpen}
          aria-autocomplete="list"
          aria-controls={`${inputId}-listbox`}
          aria-activedescendant={activeOptionId}
          value={isOpen ? query : selectedLabel}
          placeholder={t("placeSearchPlaceholder")}
          data-testid="embed-place-input"
          onFocus={() => {
            if (!isOpen) {
              setQuery("");
              setActiveIndex(-1);
              setIsOpen(true);
            }
          }}
          onKeyDown={handleInputKeyDown}
          onChange={(e) => {
            setQuery(e.target.value);
            setActiveIndex(0);
            setIsOpen(true);
          }}
          className="w-full rounded-input border border-input bg-background pl-9 pr-3 py-2 text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary/30 focus:border-primary"
        />
      </div>

      {isOpen && (
        <ul
          id={`${inputId}-listbox`}
          role="listbox"
          className="absolute z-20 mt-1 w-full max-h-60 overflow-y-auto rounded-input border border-border bg-background shadow-md py-1"
        >
          {suggestions.length === 0 ? (
            <li className="px-3 py-2 text-sm text-muted-foreground">
              {t("placeNoResults")}
            </li>
          ) : (
            suggestions.map((item, idx) => {
              const isSelected = item.slug === value;
              const isActive = idx === activeIndex;
              return (
                <li
                  key={item.slug}
                  id={`${inputId}-option-${item.slug}`}
                  role="option"
                  aria-selected={isSelected}
                >
                  <button
                    type="button"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => {
                      selectPlace(item.slug);
                      inputRef.current?.focus();
                    }}
                    onMouseEnter={() => setActiveIndex(idx)}
                    className={`w-full text-left px-3 py-2 text-sm flex items-center justify-between gap-2 transition-interactive focus:outline-none focus:bg-muted ${
                      isActive || isSelected
                        ? "bg-muted font-semibold text-foreground-strong"
                        : "text-foreground hover:bg-muted"
                    }`}
                  >
                    <span className="flex items-center gap-2 min-w-0 truncate">
                      <MapPinIcon
                        className="h-3.5 w-3.5 text-muted-foreground shrink-0"
                        aria-hidden="true"
                      />
                      <span className="truncate">{item.name}</span>
                    </span>
                    <span className="text-xs text-muted-foreground shrink-0">
                      {item.slug === "catalunya"
                        ? t("placeTypeAll")
                        : item.type === "REGION"
                          ? t("placeTypeRegion")
                          : t("placeTypeTown")}
                    </span>
                  </button>
                </li>
              );
            })
          )}
        </ul>
      )}
    </div>
  );
}
