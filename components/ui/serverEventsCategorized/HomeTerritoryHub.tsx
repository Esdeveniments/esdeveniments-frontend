import { ChevronRightIcon } from "@heroicons/react/24/solid";
import { HOMEPAGE_TERRITORIES } from "@config/homepage-territories";
import { LocalizedPressableAnchor } from "@components/ui/primitives/PressableAnchor";
import SectionHeading from "@components/ui/common/SectionHeading";
import { extractPlaceDateCategorySlugsFromHref } from "@utils/analytics-url";
import type { HomeTerritoryHubProps } from "types/props";

export function HomeTerritoryHub({
  locale,
  withLocale,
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
      <div className="card-bordered bg-muted/50 card-body stack gap-6">
        <div className="flex flex-col gap-1" data-testid="home-territory-heading">
          <SectionHeading
            title={labels.title}
            titleClassName="heading-2 text-foreground-strong"
            headingId="home-territory-heading"
          />
          <p className="body-small text-muted-foreground">{labels.subtitle}</p>
        </div>

        <ul className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2.5 sm:gap-3">
          {HOMEPAGE_TERRITORIES.map((territory) => {
            const scopeLabel =
              territory.scopeKey === "capital"
                ? labels.capital
                : labels.comarca;
            return (
              <li key={territory.slug}>
                <LocalizedPressableAnchor
                  locale={locale}
                  href={withLocale(`/${territory.slug}`)}
                  prefetch={false}
                  variant="plain"
                  aria-label={`${territory.label}, ${scopeLabel}`}
                  data-testid={`home-territory-link-${territory.slug}`}
                  className="group flex items-center justify-between gap-2 card-bordered px-3 py-2.5 sm:px-3.5 sm:py-3 hover:border-primary/50 transition-colors focus-ring h-full"
                  data-analytics-event-name="home_chip_click"
                  data-analytics-context="home_territory_hub"
                  data-analytics-place-slug={territory.slug}
                >
                  <span className="flex flex-col min-w-0">
                    <span className="body-small font-semibold text-foreground-strong leading-snug">
                      {territory.label}
                    </span>
                    <span className="label text-muted-foreground">
                      {scopeLabel}
                    </span>
                  </span>
                  <ChevronRightIcon
                    className="h-4 w-4 text-muted-foreground shrink-0 motion-safe:transition-transform motion-safe:group-hover:translate-x-0.5"
                    aria-hidden="true"
                  />
                </LocalizedPressableAnchor>
              </li>
            );
          })}
        </ul>

        {validSections.length > 0 && (
          <div className="border-t border-border/50 pt-5 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
            {validSections.map((section) => {
              const analyticsContext = `home_seo_${section.id}`;
              return (
                <div key={section.id} className="flex flex-col gap-3">
                  <h3 className="heading-4 text-foreground-strong">
                    {section.title}
                  </h3>
                  <div className="flex flex-wrap gap-2">
                    {section.links.map((link) => {
                      const slugs = extractPlaceDateCategorySlugsFromHref(
                        link.href,
                      );
                      return (
                        <LocalizedPressableAnchor
                          locale={locale}
                          key={`${section.id}-${link.href}`}
                          href={withLocale(link.href)}
                          prefetch={false}
                          variant="plain"
                          className="body-small px-3 py-1.5 rounded-full border border-border/60 bg-background hover:border-primary/50 hover:text-foreground-strong text-foreground transition-colors"
                          data-analytics-event-name="home_chip_click"
                          data-analytics-context={analyticsContext}
                          data-analytics-place-slug={slugs.placeSlug}
                          data-analytics-date-slug={slugs.dateSlug}
                          data-analytics-category-slug={slugs.categorySlug}
                        >
                          {link.shortLabel ?? link.label}
                        </LocalizedPressableAnchor>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </section>
  );
}
