import { FC } from "react";
import type { EventImageProps } from "types/event";
import { getOptimalImageQuality, getResponsiveWidths } from "@utils/image-quality";
import {
  buildResponsivePictureSourceUrls,
  directImageUrl,
  normalizeExternalImageUrl,
} from "@utils/image-cache";
import { escapeXml } from "@utils/xml-escape";
import EventHeroImageClient from "./EventHeroImageClient";

/**
 * Server component for the event hero image.
 * Computes deterministic image URLs server-side, delegates only error
 * handling to a tiny client component (EventHeroImageClient).
 * This keeps the <picture> element in pure SSR HTML for faster LCP.
 */
const EventImage: FC<EventImageProps> = ({ image, title, eventId, eventSlug }) => {
  const safeTitle = escapeXml(title || "");

  const imageQuality = getOptimalImageQuality({
    isPriority: true,
    isExternal: true,
  });

  const responsiveWidths = getResponsiveWidths("hero");

  const normalizedImage = image ? normalizeExternalImageUrl(image) : "";

  const sources = image ? buildResponsivePictureSourceUrls(image, undefined, {
    quality: imageQuality,
  }, responsiveWidths) : null;

  const hasValidImage = Boolean(image && sources);

  const anchorHref = normalizedImage || image || "";

  // No usable image: no box at all (Eventbrite, RA), so the title moves up.
  if (!hasValidImage || !sources) return null;

  return (
    <div
      className="relative w-full aspect-[16/9] sm:aspect-[21/9] overflow-hidden rounded-card bg-muted"
    >
      <a
        href={anchorHref}
        target="_blank"
        rel="noopener noreferrer"
        className="block w-full h-full cursor-pointer hover:opacity-95 transition-opacity relative"
        aria-label={`Veure imatge completa de ${safeTitle}`}
        data-analytics-link-type="image_open"
        data-analytics-context="event_image"
        data-analytics-event-id={eventId}
        data-analytics-event-slug={eventSlug}
      >
        <EventHeroImageClient
          sources={sources}
          directSrc={directImageUrl(image ?? "")}
          safeTitle={safeTitle}
          title={title}
        />
      </a>
    </div>
  );
};

export default EventImage;
