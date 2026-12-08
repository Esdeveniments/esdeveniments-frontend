import { getTranslations } from "next-intl/server";
import { LocalizedPressableAnchor } from "@components/ui/primitives/PressableAnchor";
import { formatShortDateRange } from "@utils/date-helpers";
import { festaMajorPath } from "@utils/festa-major-paths";
import type { FestaMajorSpotlightProps } from "types/props";

/** Spotlight cards for towns with a festa on this weekend or in the next days. */
export default async function FestaMajorSpotlight({
  title,
  towns,
  locale,
  today,
  showRegion = true,
  testId,
}: FestaMajorSpotlightProps) {
  if (towns.length === 0) return null;
  const t = await getTranslations({ locale, namespace: "Pages.FestesMajors" });
  const tHub = await getTranslations({ locale, namespace: "Pages.FestaMajor" });

  return (
    <section className="stack gap-3 w-full" data-testid={testId}>
      <h2 className="heading-2 text-foreground-strong">{title}</h2>
      <ul className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-element-gap w-full">
        {towns.map((town) => {
          const isLive = town.main.start <= today && town.main.end >= today;
          const dates = formatShortDateRange(
            town.main.start,
            town.main.end,
            locale,
          );
          const eyebrow = [isLive ? t("liveNow") : null, dates]
            .filter(Boolean)
            .join(" · ");
          const meta = [
            town.main.label,
            tHub("actsCount", { count: town.main.count }),
            showRegion ? town.regionName : null,
          ]
            .filter(Boolean)
            .join(" · ");
          return (
            <li
              key={town.slug}
              className="rounded-card border border-border bg-background hover:border-foreground/50 transition-colors"
            >
              <LocalizedPressableAnchor
                href={festaMajorPath(town.slug)}
                locale={locale}
                variant="inline"
                prefetch={false}
                className="group flex flex-col gap-1 p-card-padding-sm min-h-button h-full"
              >
                {eyebrow && (
                  <span className="inline-flex items-center gap-1.5 body-small font-semibold text-primary-dark">
                    {isLive && (
                      <span
                        className="inline-block h-2 w-2 rounded-full bg-primary shrink-0"
                        aria-hidden="true"
                      />
                    )}
                    <span>{eyebrow}</span>
                  </span>
                )}
                <span className="body-normal font-semibold text-foreground-strong group-hover:text-primary transition-colors">
                  {town.name}
                </span>
                {meta && (
                  <span className="body-small text-muted-foreground">
                    {meta}
                  </span>
                )}
              </LocalizedPressableAnchor>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
