import { CategorySummaryResponseDTO } from "./category";
import type { CitySummaryResponseDTO } from "./city";
import type { OwnerSummaryDTO } from "./user";
import type { ProfileSummaryResponseDTO } from "./profile";

export type EventOrigin = "SCRAPE" | "RSS" | "MANUAL" | "MIGRATION";

// Domain-level split for a user's own events (ProfileEventsSection,
// FavoritesEventsSection, profile/favorites page trackers). Distinct from
// `FavoritesPeriod` below — do not conflate them. See LESSONS.md: "The
// profile events endpoint takes period=active|past, not status=upcoming|past".
export type ProfileEventStatus = "upcoming" | "past";

// Wire-level query param for /api/users/{username}/events and
// /api/users/me/favorites/events. `getUserEventsExternal` translates
// `ProfileEventStatus` to this at the API-layer boundary (`PERIOD_BY_STATUS`)
// rather than renaming the domain-level `status` everywhere it's threaded
// through — see LESSONS.md for why.
export type FavoritesPeriod = "active" | "past";

// Use the canonical CitySummaryResponseDTO from types/api/city
export interface RegionSummaryResponseDTO {
  id: number;
  name: string;
  slug: string;
}

export interface ProvinceSummaryResponseDTO {
  id: number;
  name: string;
  slug: string;
}

// How precise an event's own coordinates are. VENUE: the real venue. CITY:
// only the town is known (the map shows a town bubble, not a pin).
export type EventLocationPrecision = "VENUE" | "CITY" | "UNKNOWN";

export interface EventSummaryResponseDTO {
  id: string; // UUID
  hash: string;
  slug: string;
  title: string;
  isPromoted: boolean;
  url: string | null;
  description: string;
  imageUrl: string | null;
  startDate: string; // ISO date
  startTime: string | null; // ISO time or null
  endDate: string | null; // ISO date; null for single-day events
  endTime: string | null; // ISO time or null
  location: string;
  // Venue coordinates; null/absent until the backend geocodes the venue.
  latitude?: number | null;
  longitude?: number | null;
  locationPrecision?: EventLocationPrecision | null;
  visits: number;
  origin: EventOrigin;
  city?: CitySummaryResponseDTO;
  region?: RegionSummaryResponseDTO;
  province?: ProvinceSummaryResponseDTO;
  categories: CategorySummaryResponseDTO[];
  profile?: ProfileSummaryResponseDTO;
  updatedAt?: string; // ISO date string for last update
  // Phase 2: a cancelled event stays on its detail page but leaves every list.
  cancelled?: boolean;
  // The event's festa edition, only when its claim is approved and public.
  festaSlug?: string | null;
  festaEditionId?: number | null;
  festaName?: string | null;
  festaStartDate?: string | null;
  festaEndDate?: string | null;
  weather?: {
    temperature: string;
    description: string;
    icon: string;
  };
  isAd?: boolean;
  // Preformatted, locale-specific view fields (optional, computed server-side)
  formattedStart?: string;
  formattedEnd?: string | null;
  nameDay?: string;
}

export interface AdEvent {
  isAd: true;
  id: string;
  images?: string[];
  location?: string;
  slug?: string;
  [key: string]: unknown;
}

export type ListEvent = EventSummaryResponseDTO | AdEvent;

export interface PagedResponseDTO<T> {
  content: T[];
  currentPage: number;
  pageSize: number;
  totalElements: number;
  totalPages: number;
  last: boolean;
}

/**
 * @deprecated Use `OwnerSummaryDTO` from `types/api/user`. The backend
 * dropped `email` + `name` from the creator payload (privacy / anti-spam);
 * any code that still reads those fields is reading a contract the backend
 * no longer honours. This type remains as an alias for the new shape so
 * existing imports compile during the migration.
 */
export type EventCreatorResponseDTO = OwnerSummaryDTO;

// Detail endpoint always includes location fields
export interface EventDetailResponseDTO extends EventSummaryResponseDTO {
  city: CitySummaryResponseDTO;
  region: RegionSummaryResponseDTO;
  province: ProvinceSummaryResponseDTO;
  duration?: string;
  videoUrl?: string;
  tags?: string[];
  relatedEvents?: EventSummaryResponseDTO[]; // Related events from list endpoint (no location fields)
  metaTitle?: string | null;
  metaDescription?: string | null;
  /** Short free text from the backend ("Gratuït", "10 € taquilla · 5 € online"); null when unknown. */
  price?: string | null;
  /**
   * Public owner summary embedded in event detail. No email — the backend's
   * latest auth handoff drops email from the creator payload, the UI must
   * never read an email field here. The organizer badge is renderer-driven
   * (only when verified === true). Null on legacy/imported events.
   */
  owner?: OwnerSummaryDTO | null;
  /** Seasonal collections (nadal, fires-de-nadal, …) the backend tagged it with. */
  festivitySlugs?: string[];
}

export type CategorizedEvents = {
  [category: string]: EventSummaryResponseDTO[];
};

// --- Backend time object ---
export interface EventTimeDTO {
  hour: number;
  minute: number;
  second?: number;
  nano?: number;
}

// --- Shared event write request DTO (create `event` part and update PUT body) ---
// The backend rejects unknown fields, so never add `type` or `imageUrl` here:
// the cover image travels as the `imageFile` multipart part on create and via
// PUT/DELETE /events/{uuid}/image afterwards.
export interface EventBaseRequestDTO {
  title: string;
  url: string | null;
  description: string;
  regionId: number;
  cityId: number;
  startDate: string; // YYYY-MM-DD
  startTime: string;
  endDate: string;
  endTime: string;
  location: string;
  categories: number[];
  // "0" = free, "10" = 10 €, null = not given. Update replaces it, so edits must
  // always send the current value or the backend clears it.
  price: string | null;
  // Optional festa claim on create/update: an existing edition, or a new festa
  // by name in the event's town (backend resolves/creates it).
  festaEditionId?: number | null;
  festaName?: string | null;
}

// `indexed` is required by the backend's UpdateEventRequestDTO (PUT /events/{uuid}).
// The create endpoint (POST /events) does not declare it, so we keep it separate
// to avoid sending an unknown field.
export interface EventUpdateRequestDTO extends EventBaseRequestDTO {
  indexed: boolean;
}

export type EventCreateRequestDTO = EventBaseRequestDTO;

// --- E2E Testing Types ---
export type E2EEventExtras = {
  region?: EventDetailResponseDTO["region"];
  city?: EventDetailResponseDTO["city"];
  province?: EventDetailResponseDTO["province"];
  categories?: EventDetailResponseDTO["categories"];
  owner?: EventDetailResponseDTO["owner"];
};

export type GlobalWithE2EStore = typeof globalThis & {
  __E2E_EVENTS__?: Map<string, EventDetailResponseDTO>;
};
