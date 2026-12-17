import type { AppLocale } from "types/i18n";

const DEFAULT_PLACE_LABELS: Record<AppLocale, string> = {
  ca: "Catalunya",
  es: "Cataluña",
  en: "Catalonia",
};

export const getDefaultPlaceLabel = (locale: AppLocale): string =>
  DEFAULT_PLACE_LABELS[locale] ?? DEFAULT_PLACE_LABELS.ca;

export const buildHeroUrl = (
  place: string,
  date: string | null,
  searchTerm: string
): string => {
  const basePath = place === "catalunya" ? "/catalunya" : `/${place}`;
  let url = basePath;

  if (date) {
    url += `/${date}`;
  }

  if (searchTerm.trim()) {
    const params = new URLSearchParams();
    params.set("search", searchTerm.trim());
    url += `?${params.toString()}`;
  }

  return url;
};
