import { getTranslations } from "next-intl/server";
import { LocalizedPressableAnchor } from "@components/ui/primitives/PressableAnchor";
import { getLocaleSafely } from "@utils/i18n-seo";
import { formatPlacePhrases } from "@utils/string-helpers";
import type { PlaceEmbedCtaProps } from "types/embed";

export default async function PlaceEmbedCta({
  place,
  placeType,
  placeLabel,
}: PlaceEmbedCtaProps) {
  if (!place) return null;

  const locale = await getLocaleSafely();
  const t = await getTranslations({
    locale,
    namespace: "Components.PlaceEmbedCta",
  });

  const isCatalunya = place === "catalunya";
  const phrases = !isCatalunya
    ? formatPlacePhrases(placeLabel || place, placeType || "town", locale)
    : null;

  const title = phrases
    ? t("titlePlace", { placeOf: phrases.placeOf })
    : t("titleCatalunya");
  const description = phrases
    ? t("descriptionPlace", { placeIn: phrases.placeIn })
    : t("descriptionCatalunya");
  const href = `/embed?place=${encodeURIComponent(place)}`;

  return (
    <section
      aria-label={t("ariaLabel")}
      data-testid="place-embed-cta"
      className="container border-t border-border/40 py-4"
    >
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 rounded-card border border-border bg-muted/30 px-4 py-3">
        <div className="stack gap-0.5 min-w-0">
          <h2 className="body-normal font-semibold text-foreground-strong">
            {title}
          </h2>
          <p className="body-small text-muted-foreground">{description}</p>
        </div>
        <LocalizedPressableAnchor
          locale={locale}
          href={href}
          rel="nofollow"
          prefetch={false}
          variant="inline"
          className="btn-outline w-fit shrink-0 transition-interactive"
          data-analytics-event-name="embed_place_cta_click"
          data-analytics-context="place_page"
          data-analytics-place-slug={place}
          data-analytics-place-label={placeLabel || place}
        >
          {t("cta")}
        </LocalizedPressableAnchor>
      </div>
    </section>
  );
}
