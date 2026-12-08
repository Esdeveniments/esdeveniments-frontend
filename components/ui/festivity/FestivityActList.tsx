import { ChevronDownIcon } from "@heroicons/react/24/solid";
import { LocalizedPressableAnchor } from "@components/ui/primitives/PressableAnchor";
import Thumbnail from "@components/ui/common/image/Thumbnail";
import { formatShortDateRange } from "@utils/date-helpers";
import { buildDirectorySearchText, normalizeRegionSlug } from "@utils/festivity";
import type { FestivityActListProps, FestivityActRowProps } from "types/props";

function ActRow({ item, locale, section, muted = false }: FestivityActRowProps) {
  const isPending = section === "pending";
  return (
    <li
      data-directory-item={section}
      data-region={normalizeRegionSlug(item.regionSlug)}
      data-search={buildDirectorySearchText(item.cityName, item.title)}
      className={
        isPending
          ? "rounded-card border border-border/40 bg-background hover:border-border transition-colors"
          : "border-b border-border/30 pb-2 last:border-b-0"
      }
    >
      <LocalizedPressableAnchor
        href={`/e/${item.slug}`}
        locale={locale}
        className={
          isPending
            ? "group flex items-center gap-3 p-2.5 min-h-button"
            : "group/row flex items-center gap-3 min-h-button"
        }
        variant="inline"
        prefetch={false}
      >
        <Thumbnail image={item.imageUrl} label={item.cityName} muted={muted} />
        <span className="min-w-0">
          <span
            className={`block body-normal font-semibold truncate transition-colors ${
              isPending
                ? "text-foreground-strong group-hover:text-primary"
                : "text-muted-foreground group-hover/row:text-primary"
            }`}
          >
            {item.cityName}
          </span>
          <span className="block body-small text-muted-foreground truncate">
            {[
              item.title,
              formatShortDateRange(item.startDate, item.endDate, locale),
              item.regionName,
            ]
              .filter(Boolean)
              .join(" · ")}
          </span>
        </span>
      </LocalizedPressableAnchor>
    </li>
  );
}

/** Compact rows (town, then title, dates and region) the DirectoryFilterBar filters. */
export default function FestivityActList({
  title,
  intro,
  items,
  locale,
  section,
  defaultOpen = false,
  muted = false,
}: FestivityActListProps) {
  if (items.length === 0) return null;

  if (section === "pending") {
    return (
      <section data-directory-section="pending" className="stack gap-3 w-full">
        <h2 className="heading-2 text-foreground-strong">{title}</h2>
        {intro && <p className="body-small text-muted-foreground">{intro}</p>}
        <ul className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-element-gap-sm w-full">
          {items.map((item) => (
            <ActRow key={item.id} item={item} locale={locale} section="pending" muted={muted} />
          ))}
        </ul>
      </section>
    );
  }

  return (
    <section data-directory-section="past" className="w-full">
      <h2 className="sr-only">{title}</h2>
      <details
        open={defaultOpen}
        className="details-animated group w-full rounded-card border border-border/50 bg-background"
      >
        <summary className="flex items-center justify-between gap-2 px-card-padding-sm py-3 min-h-button cursor-pointer list-none rounded-card focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 [&::-webkit-details-marker]:hidden">
          <span className="heading-3 text-foreground-strong flex items-center gap-2 min-w-0">
            <span>{title}</span>
            <span data-past-count="" className="badge-default">
              {items.length}
            </span>
          </span>
          <ChevronDownIcon
            className="h-5 w-5 shrink-0 text-muted-foreground transition-transform duration-fast group-open:rotate-180"
            aria-hidden="true"
          />
        </summary>
        <div className="px-card-padding-sm pb-card-padding-sm pt-2 border-t border-border/40">
          <ul className="grid grid-cols-1 md:grid-cols-2 gap-x-8 gap-y-2 w-full">
            {items.map((item) => (
              <ActRow key={item.id} item={item} locale={locale} section="past" muted />
            ))}
          </ul>
        </div>
      </details>
    </section>
  );
}
