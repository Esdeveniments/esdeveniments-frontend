import EventsAroundSection from "@components/ui/eventsAround/EventsAroundSection";
import EventPagePromotedEvents from "@components/ui/promotedEvents/EventPagePromotedEvents";
import { fetchPromotedEvents } from "@lib/api/promotions";
import { toCardEvent } from "@utils/event-helpers";
import { mergePromotedEvents } from "@utils/promoted-events";
import { getTranslations } from "next-intl/server";
import { locale as rootLocale } from "next/root-params";
import type { AppLocale } from "types/i18n";
import type { EventMoreEventsProps } from "types/props";
import EventRelatedEvents from "./EventRelatedEvents";

const MAX_PROMOTED_ON_EVENT_PAGE = 8;

/**
 * Promoted events near the event (its town's first, then the comarca's), then
 * the related events that aren't already promoted, so no event is listed twice.
 * Request-time: the page shows the plain related row as the Suspense fallback,
 * so related links are in the first HTML and the row keeps its height.
 */
export default async function EventMoreEvents({
  eventId,
  cityId,
  citySlug,
  regionId,
  relatedEvents,
  sourceEventSlug,
  sourceSlugs,
  relatedRow,
}: EventMoreEventsProps) {
  const [inTown, inRegion] = await Promise.all([
    cityId ? fetchPromotedEvents({ placement: "CITY", cityId }) : [],
    regionId ? fetchPromotedEvents({ placement: "REGION", regionId }) : [],
  ]);
  const promoted = mergePromotedEvents(
    [inTown, inRegion],
    eventId,
    MAX_PROMOTED_ON_EVENT_PAGE,
  );
  const promotedIds = new Set(promoted.map((event) => event.id));
  const unpromoted = relatedEvents.filter((event) => !promotedIds.has(event.id));
  const promotedRow = (
    <EventPagePromotedEvents
      events={promoted}
      citySlug={citySlug}
      fallbackPlaceSlug={sourceSlugs?.placeSlug}
    />
  );

  // Per a tu (local preview). The flag is read here without the helper, so a
  // build without it drops the import below and never lists the row's client
  // code in the event page's scripts.
  if (
    process.env.NEXT_PUBLIC_FOR_YOU_PREVIEW === "1" &&
    eventId &&
    citySlug &&
    unpromoted.length > 0
  ) {
    const { default: ForYouRow } = await import("./ForYouRow");
    const locale = (await rootLocale()) as AppLocale;
    const [tAround, tScroll] = await Promise.all([
      getTranslations({ locale, namespace: "Components.EventsAround" }),
      getTranslations({ locale, namespace: "Components.HorizontalScroll" }),
    ]);
    return (
      <>
        {promotedRow}
        <ForYouRow
          key={eventId}
          sourceEventId={eventId}
          sourceEventSlug={sourceEventSlug}
          citySlug={citySlug}
          categorySlug={sourceSlugs?.categorySlug ?? ""}
          relatedEvents={unpromoted.map(toCardEvent)}
          promotedIds={[...promotedIds]}
          sourceSlugs={sourceSlugs}
          labels={{
            related: tAround("relatedEvents"),
            carouselSuffix: tAround("carouselSuffix"),
            previous: tScroll("previous"),
            next: tScroll("next"),
          }}
        >
          <EventsAroundSection
            events={unpromoted}
            bleed
            hideHeading
            analyticsEventName="related_event_click"
            analyticsListName="related_events"
            analyticsContext={sourceSlugs}
          />
        </ForYouRow>
      </>
    );
  }

  return (
    <>
      {promotedRow}
      {relatedRow && unpromoted.length === relatedEvents.length ? (
        relatedRow
      ) : (
        <EventRelatedEvents
          events={unpromoted}
          sourceEventId={eventId}
          sourceEventSlug={sourceEventSlug}
          sourceSlugs={sourceSlugs}
        />
      )}
    </>
  );
}
