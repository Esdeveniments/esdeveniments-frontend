"use client";

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { useTranslations } from "next-intl";
import CardCarouselAnalytics from "@components/analytics/CardCarouselAnalytics";
import { useForYouCandidates } from "@components/hooks/useForYouCandidates";
import Button from "@components/ui/common/button";
import CardContentClient from "@components/ui/common/cardContent/CardContentClient";
import HorizontalScroll from "@components/ui/common/HorizontalScroll";
import {
  disableForYou,
  enableForYou,
  readVisibleForYouHistory,
  subscribeForYou,
  subscribeForYouInTab,
} from "@lib/for-you/history";
import { readOptInToken } from "@lib/for-you/opt-in";
import { getCategoryLabel } from "@utils/category-helpers";
import {
  FOR_YOU_PICKS,
  hasEnoughForYouHistory,
  rankForYou,
} from "@utils/for-you-ranking";
import DetailSectionTracker from "./DetailSectionTracker";
import type {
  ForYouCandidateDTO,
  ForYouCandidatesResponseDTO,
} from "types/api/for-you";
import type { ForYouHistoryEntry, ForYouProposal } from "types/for-you";
import type { CardEvent, ForYouRowProps } from "types/props";

const NO_HISTORY: ForYouHistoryEntry[] = [];
const noopSubscribe = () => () => {};
const serverNoToken = () => null;
const serverNoHistory = () => NO_HISTORY;
const clientOnly = () => true;
const serverOnly = () => false;

/**
 * Per a tu: the related row with an opt-in control and, once the candidates
 * settle and beat the current first four, a personalized order. Until then the
 * server-rendered row stays, so its links work during the wait and on failure.
 */
export default function ForYouRow({
  sourceEventId,
  sourceEventSlug,
  citySlug,
  categorySlug,
  relatedEvents,
  promotedIds,
  sourceSlugs,
  labels,
  children,
}: ForYouRowProps) {
  const t = useTranslations("Components.ForYou");
  const tCategories = useTranslations("Config.Categories");
  const sectionRef = useRef<HTMLDivElement>(null);
  const rowRef = useRef<HTMLDivElement>(null);
  // null on the server and until hydration: the opt-in lives in this browser.
  const token = useSyncExternalStore(
    subscribeForYou,
    readOptInToken,
    serverNoToken,
  );
  const hydrated = useSyncExternalStore(noopSubscribe, clientOnly, serverOnly);
  // This tab's history, refreshed on its writes and when the row subscribes.
  const visible = useSyncExternalStore(
    subscribeForYouInTab,
    readVisibleForYouHistory,
    serverNoHistory,
  );
  const [near, setNear] = useState(false);
  const [rowFocused, setRowFocused] = useState(false);
  // The proposal on screen when focus entered the row, with the opt-in and the
  // views it was made from. It holds while those are the same, so links under
  // a keyboard or a click don't move. A view recorded on another page, or the
  // feature turned off, releases it.
  const [held, setHeld] = useState<{
    proposal: ForYouProposal<CardEvent> | null;
    viewed: string;
    token: string | null;
  } | null>(null);

  const history = token ? visible : NO_HISTORY;
  const earlier = useMemo(
    () => history.filter((entry) => entry.id !== sourceEventId),
    [history, sourceEventId],
  );
  const viewed = earlier
    .filter((entry) => entry.viewedAt !== undefined)
    .map((entry) => entry.id)
    .sort()
    .join();
  const usable = hasEnoughForYouHistory(earlier);
  const rank = useCallback(
    (
      town: ForYouCandidatesResponseDTO,
      nearbyCandidates: ForYouCandidateDTO[],
    ) =>
      rankForYou<CardEvent>({
        sourceEventId,
        town: { slug: citySlug, ...town.origin },
        history: earlier,
        townCandidates: town.events,
        nearbyCandidates,
        relatedEvents,
        promotedIds,
      }),
    [sourceEventId, citySlug, earlier, relatedEvents, promotedIds],
  );

  const town = useForYouCandidates(citySlug, token && near && usable ? "town" : null);
  const townRank = useMemo(
    () => (town.data ? rank(town.data, []) : null),
    [town.data, rank],
  );
  const needsNearby = townRank !== null && townRank.localMatches < FOR_YOU_PICKS;
  const nearby = useForYouCandidates(citySlug, needsNearby ? "nearby" : null);
  const proposal = useMemo<ForYouProposal<CardEvent> | null>(() => {
    if (!townRank || !town.data) return null;
    if (!needsNearby) return townRank;
    if (nearby.data) return rank(town.data, nearby.data.events);
    // Nearby failed: the town picks still stand when they pass the gate.
    return nearby.error ? townRank : null;
  }, [townRank, town.data, needsNearby, nearby.data, nearby.error, rank]);
  const active =
    token && rowFocused && held?.token === token && held.viewed === viewed
      ? held.proposal
      : proposal;
  const swapped = active?.replace === true;

  useEffect(() => {
    const section = sectionRef.current;
    if (!section || near) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (!entries.some((entry) => entry.isIntersecting)) return;
        observer.disconnect();
        setNear(true);
      },
      { rootMargin: "200px" },
    );
    observer.observe(section);
    return () => observer.disconnect();
  }, [near]);

  const title = swapped ? t("title") : labels.related;
  let line = t("explanation");
  if (swapped && active) {
    // A category the config doesn't know yet is named from the card itself.
    const cardName = active.cards
      .flatMap((card) => card.event.categories)
      .find((category) => category.slug === active.reasonCategory)?.name;
    line = t(active.reasonSignal === "save" ? "reasonSaved" : "reasonViewed", {
      category: getCategoryLabel(active.reasonCategory, cardName, tCategories),
    });
  } else if (token) {
    line = t("active");
  }

  return (
    <DetailSectionTracker section="related_events">
      <div
        ref={sectionRef}
        data-analytics-container="true"
        data-analytics-context="related_events"
        data-analytics-source-event-id={sourceEventId}
        data-analytics-source-event-slug={sourceEventSlug}
        data-analytics-category-slug={sourceSlugs?.categorySlug}
        data-analytics-place-slug={sourceSlugs?.placeSlug}
      >
        <div className="w-full mb-element-gap">
          {/* The action keeps its own line on small screens, so the shorter
              swapped heading doesn't pull the row up. The line under it holds
              two rows of text for the same reason. */}
          <div className="flex-start gap-element-gap flex-col sm:flex-row">
            <h2 className="heading-2">{title}</h2>
            <Button
              type="button"
              variant="ghost"
              className="btn-sm"
              disabled={!hydrated}
              data-testid="for-you-action"
              onClick={() => {
                if (token) disableForYou();
                else {
                  enableForYou({
                    id: sourceEventId,
                    category: categorySlug,
                    town: citySlug,
                  });
                }
              }}
            >
              {token ? t("disable") : t("activate")}
            </Button>
          </div>
          <p className="body-small text-muted-foreground mt-1 min-h-[2lh] sm:min-h-0">
            {line}
          </p>
        </div>
        <div
          ref={rowRef}
          onFocusCapture={() => {
            if (!rowFocused) setHeld({ proposal, viewed, token });
            setRowFocused(true);
          }}
          onBlurCapture={(event) => {
            const next = event.relatedTarget;
            if (!(next instanceof Node) || !rowRef.current?.contains(next)) {
              setRowFocused(false);
            }
          }}
        >
          {swapped && active ? (
            <div className="w-full min-w-0" data-testid="for-you-row">
              <div className="overflow-hidden min-w-0 -mx-section-x">
                <CardCarouselAnalytics
                  listName="related_events"
                  placeSlug={sourceSlugs?.placeSlug}
                  categorySlug={sourceSlugs?.categorySlug}
                >
                  <HorizontalScroll
                    className="py-element-gap px-section-x"
                    ariaLabel={`${title} - ${labels.carouselSuffix}`}
                    nudgeOnFirstLoad
                    showDesktopArrows
                    hintStorageKey={`carousel-${title}`}
                    labels={{
                      previous: labels.previous,
                      next: labels.next,
                    }}
                    listClassName="flex gap-element-gap"
                  >
                    {active.cards.map((card, index) => (
                      <li
                        key={card.event.id}
                        className="snap-start flex-none w-[75vw] min-w-[75vw] sm:w-64 sm:min-w-[16rem]"
                      >
                        <CardContentClient
                          event={card.event}
                          compact
                          analyticsEventName="related_event_click"
                          analyticsPosition={index + 1}
                        />
                      </li>
                    ))}
                  </HorizontalScroll>
                </CardCarouselAnalytics>
              </div>
            </div>
          ) : (
            children
          )}
        </div>
      </div>
    </DetailSectionTracker>
  );
}
