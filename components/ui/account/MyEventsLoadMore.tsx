"use client";

import { useState } from "react";
import { useLocale } from "next-intl";
import LoadMoreButton from "@components/ui/loadMoreButton";
import { safeFetch } from "@utils/safe-fetch";
import { sendGoogleEvent } from "@utils/analytics";
import type { EventSummaryResponseDTO, PagedResponseDTO } from "types/api/event";
import type { AppLocale } from "types/i18n";
import type { MyEventsLoadMoreProps } from "types/props";
import MyEventsRow from "./MyEventsRow";

export default function MyEventsLoadMore({
  username,
  status,
  pageSize,
  initialIds,
  showStats,
  labels,
  loadMoreError,
}: MyEventsLoadMoreProps) {
  const locale = useLocale() as AppLocale;
  const [events, setEvents] = useState<EventSummaryResponseDTO[]>([]);
  const [nextPage, setNextPage] = useState(1);
  const [hasMore, setHasMore] = useState(true);
  const [isLoading, setIsLoading] = useState(false);
  const [failed, setFailed] = useState(false);

  const loadMore = async () => {
    if (isLoading) return;
    setIsLoading(true);
    setFailed(false);
    sendGoogleEvent("load_more", {
      context: "account_catalog",
      status,
      page: nextPage,
    });
    const qs = new URLSearchParams({
      status,
      page: String(nextPage),
      size: String(pageSize),
    });
    const { data, error } = await safeFetch<
      PagedResponseDTO<EventSummaryResponseDTO>
    >(`/api/users/${encodeURIComponent(username)}/events?${qs}`, {
      timeout: 10000,
      context: { tags: { feature: "account_catalog" } },
    });
    if (error || !data) {
      setFailed(true);
      setIsLoading(false);
      return;
    }
    setEvents((prev) => {
      const seen = new Set([...initialIds, ...prev.map((item) => item.id)]);
      return [...prev, ...data.content.filter((item) => !seen.has(item.id))];
    });
    setNextPage((page) => page + 1);
    setHasMore(!data.last && data.content.length > 0);
    setIsLoading(false);
  };

  return (
    <>
      {events.length > 0 && (
        <div className="flex flex-col gap-3">
          {events.map((event) => (
            <MyEventsRow
              key={event.id}
              event={event}
              status={status}
              locale={locale}
              showStats={showStats}
              labels={labels}
            />
          ))}
        </div>
      )}
      {failed && (
        <p role="alert" className="body-small text-error-dark text-center mt-2">
          {loadMoreError}
        </p>
      )}
      <LoadMoreButton
        onLoadMore={loadMore}
        hasMore={hasMore}
        isLoading={isLoading}
      />
    </>
  );
}
