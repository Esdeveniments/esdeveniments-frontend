"use client";

import { useTranslations } from "next-intl";
import {
  ChevronDownIcon,
  InformationCircleIcon,
} from "@heroicons/react/24/outline";

export default function ProfileStatsHowCounted() {
  const t = useTranslations("Components.ProfileStats");

  return (
    <div className="border-t border-border/40 bg-muted/40 px-card-padding-sm md:px-card-padding">
      <details className="details-animated group body-small text-muted-foreground">
        <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-element-gap-sm font-medium text-foreground focus-ring [&::-webkit-details-marker]:hidden">
          <span className="flex items-center gap-element-gap-sm">
            <InformationCircleIcon
              aria-hidden="true"
              className="h-4 w-4 shrink-0 text-muted-foreground"
            />
            {t("howCounted")}
          </span>
          <ChevronDownIcon
            aria-hidden="true"
            className="h-4 w-4 shrink-0 text-muted-foreground transition-transform duration-fast group-open:rotate-180"
          />
        </summary>
        <p className="pb-4 text-muted-foreground">{t("howCountedBody")}</p>
      </details>
    </div>
  );
}
