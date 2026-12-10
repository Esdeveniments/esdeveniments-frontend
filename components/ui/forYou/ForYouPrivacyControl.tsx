"use client";

import { useSyncExternalStore } from "react";
import Button from "@components/ui/common/button";
import { disableForYou, subscribeForYou } from "@lib/for-you/history";
import { readOptInToken } from "@lib/for-you/opt-in";
import type { ForYouPrivacyControlProps } from "types/props";

const isOptedIn = () => readOptInToken() !== null;
const serverOff = () => false;

/**
 * The off switch on the privacy page, for anyone who opted in and has no
 * event page open. Renders nothing while the feature is off.
 */
export default function ForYouPrivacyControl({
  body,
  disable,
}: ForYouPrivacyControlProps) {
  const active = useSyncExternalStore(subscribeForYou, isOptedIn, serverOff);

  if (!active) return null;

  return (
    <div className="stack gap-2">
      <p className="body-normal text-foreground/80">{body}</p>
      <Button
        type="button"
        variant="outline"
        className="btn-sm w-fit"
        data-testid="for-you-privacy-disable"
        onClick={disableForYou}
      >
        {disable}
      </Button>
    </div>
  );
}
