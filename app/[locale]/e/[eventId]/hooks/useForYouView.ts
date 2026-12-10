import { useEffect } from "react";
import { readOptInToken } from "@lib/for-you/opt-in";
import type { EventClientPayload } from "types/props";

/**
 * Records the event on screen for Per a tu. The store keeps it only after the
 * visitor opted in, and separately from Google Analytics. It is loaded on
 * demand, and the flag is compared here without the helper, so a build
 * without the preview flag doesn't ship it.
 */
export function useForYouView(
  event: Pick<EventClientPayload, "id" | "categorySlug" | "placeSlug">,
): void {
  const { id, categorySlug, placeSlug } = event;
  useEffect(() => {
    if (process.env.NEXT_PUBLIC_FOR_YOU_PREVIEW !== "1") return;
    // The view belongs to the opt-in the page was opened under: one that
    // loads after the visitor turned the feature off and on again is dropped.
    const token = readOptInToken();
    if (!token) return;
    void import("@lib/for-you/history").then(({ recordForYouView }) => {
      if (readOptInToken() === token) {
        recordForYouView({ id, category: categorySlug, town: placeSlug });
      }
    });
  }, [id, categorySlug, placeSlug]);
}
