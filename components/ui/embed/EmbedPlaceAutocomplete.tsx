"use client";

import { useMemo, useState } from "react";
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
  const [query, setQuery] = useState("");
  const [isOpen, setIsOpen] = useState(false);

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

  return (
    <div className="relative">
      <div className="relative flex items-center">
        <MagnifyingGlassIcon
          className="h-4 w-4 text-muted-foreground absolute left-3 pointer-events-none"
          aria-hidden="true"
        />
        <input
          id={inputId}
          type="text"
          role="combobox"
          aria-expanded={isOpen}
          aria-autocomplete="list"
          aria-controls={`${inputId}-listbox`}
          value={isOpen ? query : selectedLabel}
          placeholder={t("placeSearchPlaceholder")}
          data-testid="embed-place-input"
          onFocus={() => {
            setQuery("");
            setIsOpen(true);
          }}
          onBlur={() => {
            setTimeout(() => setIsOpen(false), 150);
          }}
          onChange={(e) => {
            setQuery(e.target.value);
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
            suggestions.map((item) => {
              const isSelected = item.slug === value;
              return (
                <li key={item.slug} role="option" aria-selected={isSelected}>
                  <button
                    type="button"
                    onMouseDown={(e) => {
                      e.preventDefault();
                      onChange(item.slug);
                      setQuery("");
                      setIsOpen(false);
                    }}
                    className={`w-full text-left px-3 py-2 text-sm flex items-center justify-between gap-2 transition-interactive ${
                      isSelected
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
