import { ChevronRightIcon } from "@heroicons/react/24/solid";
import { HOMEPAGE_TERRITORIES } from "@config/homepage-territories";
import { LocalizedPressableAnchor } from "@components/ui/primitives/PressableAnchor";
import SectionHeading from "@components/ui/common/SectionHeading";
import { extractPlaceDateCategorySlugsFromHref } from "@utils/analytics-url";
import type { HomeTerritoryHubProps } from "types/props";

export function HomeTerritoryHub({
  locale,
  withLocale,
  territories = HOMEPAGE_TERRITORIES,
  seoLinkSections,
  labels,
}: HomeTerritoryHubProps) {
  const validSections = seoLinkSections.filter(
    (section) => section.links && section.links.length > 0,
  );

  return (
    <section
      className="py-section-y container"
      aria-labelledby="home-territory-heading"
      data-testid="home-territory-hub"
    >
      <div className="card-bordered bg-muted/40 card-body stack gap-6">
        <div className="flex flex-col gap-1" data-testid="home-territory-heading">
          <SectionHeading
            title={labels.title}
            titleClassName="heading-2 text-foreground-strong"
            headingId="home-territory-heading"
          />
          <p className="body-small text-muted-foreground">{labels.subtitle}</p>
        </div>

        <ul className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2 sm:gap-2.5">
          {territories.map((territory) => (
            <li key={territory.slug}>
              <LocalizedPressableAnchor
                locale={locale}
                href={withLocale(`/${territory.slug}`)}
                prefetch={false}
                variant="plain"
                data-testid={`home-territory-link-${territory.slug}`}
                className="group flex items-center justify-between gap-2 card-bordered px-3.5 py-2.5 hover:border-primary/50 transition-colors focus-ring h-full"
                data-analytics-event-name="home_chip_click"
                data-analytics-context="home_territory_hub"
                data-analytics-place-slug={territory.slug}
              >
                <span className="body-small font-semibold text-foreground-strong truncate">
                  {territory.label}
                </span>
                <ChevronRightIcon
                  className="h-4 w-4 text-muted-foreground shrink-0 motion-safe:transition-transform motion-safe:group-hover:translate-x-0.5"
                  aria-hidden="true"
                />
              </LocalizedPressableAnchor>
            </li>
          ))}
        </ul>

        {validSections.length > 0 && (
          <div className="border-t border-border/50 pt-5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-x-6 gap-y-5">
            {validSections.map((section) => {
              const analyticsContext = `home_seo_${section.id}`;
              return (
                <div key={section.id} className="flex flex-col gap-2">
                  <h3 className="label font-semibold text-foreground-strong uppercase tracking-wider">
                    {section.title}
                  </h3>
                  <ul className="flex flex-col gap-1.5">
                    {section.links.map((link) => {
                      const slugs = extractPlaceDateCategorySlugsFromHref(
                        link.href,
                      );
                      return (
                        <li key={`${section.id}-${link.href}`}>
                          <LocalizedPressableAnchor
                            locale={locale}
                            href={withLocale(link.href)}
                            prefetch={false}
                            variant="inline"
                            className="body-small text-muted-foreground hover:text-foreground-strong hover:underline transition-colors"
                            data-analytics-event-name="home_chip_click"
                            data-analytics-context={analyticsContext}
                            data-analytics-place-slug={slugs.placeSlug}
                            data-analytics-date-slug={slugs.dateSlug}
                            data-analytics-category-slug={slugs.categorySlug}
                          >
                            {link.shortLabel ?? link.label}
                          </LocalizedPressableAnchor>
                        </li>
                      );
                    })}
                  </ul>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </section>
  );
}
