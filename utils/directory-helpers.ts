import type { DirectoryRegionOption, RegionTaggedItem } from "types/festivity";
import type { AppLocale } from "types/i18n";
import { stripHtmlTags } from "./sanitize";
import { normalizeForSearch } from "./sanitize-segment";

/** Trims a region slug to a data-attribute-safe value ("" when absent). */
export const normalizeRegionSlug = (
  slug: string | null | undefined,
): string => slug?.trim() ?? "";

/**
 * Comarca options for the directory `<select>`: counts per region across the
 * given items, sorted by name. Regionless items produce no blank option.
 */
export function buildDirectoryRegionOptions(
  items: readonly RegionTaggedItem[],
  locale: AppLocale = "ca",
): DirectoryRegionOption[] {
  const bySlug = new Map<string, DirectoryRegionOption>();
  for (const item of items) {
    const slug = normalizeRegionSlug(item.regionSlug);
    const name = item.regionName?.trim();
    if (!slug || !name) continue;
    const entry = bySlug.get(slug);
    if (entry) entry.count += 1;
    else bySlug.set(slug, { slug, name, count: 1 });
  }
  return [...bySlug.values()].sort((a, b) =>
    a.name.localeCompare(b.name, locale),
  );
}

/** Accent-insensitive haystack stored on each row's data-search. */
export const buildDirectorySearchText = (
  ...parts: (string | null | undefined)[]
): string =>
  parts
    .map((part) => normalizeForSearch(stripHtmlTags(part ?? "")))
    .filter(Boolean)
    .join(" ");
