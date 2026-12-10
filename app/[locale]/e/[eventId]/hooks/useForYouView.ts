import { useEffect } from "react";
import { isForYouPreviewEnabled } from "@config/for-you";
import type { EventClientPayload } from "types/props";

/**
 * Records the event on screen for Per a tu. The store keeps it only after the
 * visitor opted in, and separately from Google Analytics. It is loaded on
 * demand, so a build without the preview flag doesn't ship it.
 */
export function useForYouView(
  event: Pick<EventClientPayload, "id" | "categorySlug" | "placeSlug">,
): void {
  const { id, categorySlug, placeSlug } = event;
  useEffect(() => {
    if (!isForYouPreviewEnabled()) return;
    void import("@lib/for-you/history").then(({ recordForYouView }) => {
      recordForYouView({ id, category: categorySlug, town: placeSlug });
    });
  }, [id, categorySlug, placeSlug]);
}
