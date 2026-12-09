import { z } from "zod";
import { isValidEventUrl } from "@utils/event-url";
import type {
  RegionSummaryResponseDTO,
  EventDetailResponseDTO,
  EventSummaryResponseDTO,
  PagedResponseDTO,
} from "./api/event";
import type { CitySummaryResponseDTO } from "./api/city";
import type { CategorySummaryResponseDTO } from "./api/category";
import type { DateRange, DeleteReason, Option } from "./common";
import type { AppLocale } from "./i18n";

// Helper schemas for form validation
const OptionSchema = z.object({ value: z.string(), label: z.string() });

const RegionSummaryResponseDTOSchema = z.object({
  id: z.number(),
  name: z.string(),
  slug: z.string(),
});

const CitySummaryResponseDTOSchema = z.object({
  id: z.number(),
  name: z.string(),
  slug: z.string(),
  latitude: z.number(),
  longitude: z.number(),
  postalCode: z.string(),
  rssFeed: z.string().nullable().optional(),
  enabled: z.boolean(),
});

const CategoryFormItemSchema = z.union([
  z.object({ id: z.number(), name: z.string() }),
  OptionSchema,
  z.number(),
]);

// Form choice for the optional price, in display order.
export const EVENT_PRICE_TYPES = ["free", "paid", "unknown"] as const;
export type EventPriceType = (typeof EVENT_PRICE_TYPES)[number];

export type EventFormZodLabels = {
  titleRequired: string;
  descriptionRequired: string;
  locationRequired: string;
  invalidUrl: string;
  invalidEmail: string;
};

export interface ValidationLabels {
  genericError: string;
  imageRequired: string;
}

export const defaultEventFormZodLabels: EventFormZodLabels = {
  titleRequired: "Title is required",
  descriptionRequired: "Description is required",
  locationRequired: "Location is required",
  invalidUrl: "Invalid URL",
  invalidEmail: "Invalid email",
};

export const createEventFormSchema = (
  labels: EventFormZodLabels = defaultEventFormZodLabels,
) =>
  z.object({
    id: z.string().optional(),
    title: z.string().min(1, labels.titleRequired),
    description: z.string().min(1, labels.descriptionRequired),
    startDate: z.string(), // "YYYY-MM-DD" - consistent with API
    startTime: z.string().nullable(), // ISO time string or null - consistent with API
    endDate: z.string(), // "YYYY-MM-DD" - consistent with API
    endTime: z.string().nullable(), // ISO time string or null - consistent with API
    region: z.union([RegionSummaryResponseDTOSchema, OptionSchema]).nullable(),
    town: z.union([CitySummaryResponseDTOSchema, OptionSchema]).nullable(),
    location: z.string().min(1, labels.locationRequired),
    url: z
      .string()
      .refine((val) => !val || isValidEventUrl(val), labels.invalidUrl),
    categories: z.array(CategoryFormItemSchema),
    email: z.string().email(labels.invalidEmail).or(z.literal("")).optional(),
    isAllDay: z.boolean().optional(),
    priceType: z.enum(EVENT_PRICE_TYPES).optional(),
    priceAmount: z.string().optional(),
    originalPrice: z.string().nullable().optional(),
    festaEditionId: z.number().int().positive().nullable().optional(),
    festaName: z.string().optional(),
  });

// --- Zod schema for canonical event form data ---
export const EventFormSchema = createEventFormSchema();

export type EventFormSchemaType = z.infer<typeof EventFormSchema>;

// --- Date handling interfaces ---
export interface DateObject {
  date?: string;
  dateTime?: string;
}

export interface FormattedDateResult {
  originalFormattedStart: string;
  formattedStart: string;
  formattedEnd: string | null;
  startTime: string;
  endTime: string;
  nameDay: string;
  isMultipleDays: boolean;
  duration: string;
}

export interface EventTimeLabels {
  consult: string;
  startsAt: string;
  range: string;
  simpleRange: string;
}

// --- Centralized event form types ---
export interface FormData {
  id?: string;
  title: string;
  description: string;
  startDate: string; // "YYYY-MM-DD" - consistent with API
  startTime: string | null; // ISO time string or null - consistent with API
  endDate: string; // "YYYY-MM-DD" - consistent with API
  endTime: string | null; // ISO time string or null - consistent with API
  region: RegionSummaryResponseDTO | { value: string; label: string } | null;
  town: CitySummaryResponseDTO | { value: string; label: string } | null;
  location: string;
  url: string;
  categories: Array<
    { id: number; name: string } | { value: string; label: string } | number
  >;
  email?: string; // UI only
  // Flag to mark single-day/all-day events (end time auto-handled)
  isAllDay?: boolean;
  priceType?: EventPriceType; // missing = "unknown"
  priceAmount?: string; // user input for "paid", e.g. "10" or "12,50"
  // Stored price the form can't show as free or one amount (scraper text such
  // as "10 € taquilla · 5 € online"). Sent back unchanged while the price stays "unknown".
  originalPrice?: string | null;
  // Festa claim (/publica "Diversos actes d'una festa"): an existing edition
  // of the picked town, or a new festa by name.
  festaEditionId?: number | null;
  festaName?: string;
}

export type EventPriceFormFields = Pick<FormData, "priceType" | "priceAmount" | "originalPrice">;

/**
 * Canonical FormData for event creation/edit forms.
 * Use this interface everywhere for event forms.
 * - For UI, use Option | null for region/town, then convert to DTO for backend.
 * - Dates should be string (ISO) for storage, can be Date in UI state.
 */

// Removed unused Event* props and helper types to keep the type surface minimal

export interface FetchEventsParams {
  page?: number;
  size?: number;
  place?: string;
  category?: string;
  lat?: number;
  lon?: number;
  radius?: number;
  term?: string; // Search term (API parameter)
  byDate?: string; // Date filter
  from?: string; // Start date
  to?: string; // End date
  isToday?: boolean;
  profileSlug?: string; // Filter events by profile/venue slug
  free?: boolean; // Backend free/paid filter: true = free or unknown price, false = paid
  // Note: API expects 'term' for search queries
  festa?: string; // Festa slug filter (approved, public editions only)
}

/** fetchNextEdition: the ended event whose next edition we look for. */
export interface NextEditionQuery {
  slug: string;
  title: string;
  citySlug: string;
}

/** fetchAllEventPagesExternal: page size, request cap, per-request timeout and an optional overall abort signal. */
export interface AllEventPagesOptions {
  maxRequests: number;
  pageSize?: number;
  timeout?: number;
  signal?: AbortSignal;
}

/** Every event of a query; `complete` is false when events may be missing. */
export interface AllEventPages {
  events: EventSummaryResponseDTO[];
  complete: boolean;
}

export interface EventFallbackStageOptions {
  enabled?: boolean;
  size?: number;
  includeCategory?: boolean;
  includeDateRange?: boolean;
  dateRangeFactory?: () => DateRange | Promise<DateRange>;
  place?: string;
}

export interface FetchEventsWithFallbackOptions {
  place: string;
  initialParams: FetchEventsParams;
  regionFallback?: EventFallbackStageOptions;
  finalFallback?: EventFallbackStageOptions;
  /** Defaults to fetchEvents. */
  fetcher?: (
    params: FetchEventsParams,
  ) => Promise<PagedResponseDTO<EventSummaryResponseDTO>>;
}

export interface FetchEventsWithFallbackResult {
  eventsResponse: PagedResponseDTO<EventSummaryResponseDTO> | null;
  events: EventSummaryResponseDTO[];
  noEventsFound: boolean;
}

/**
 * Convert UI distance (from filters/URL) to API radius parameter
 * @param distance - Distance value from UI (number or string)
 * @param defaultRadius - Default radius when distance is not significant (default: 50)
 * @returns radius for API call, or undefined if distance equals default
 */
export function distanceToRadius(
  distance: number | string | undefined,
  defaultRadius: number = 50,
): number | undefined {
  if (distance === undefined) return undefined;

  const numericDistance =
    typeof distance === "string" ? parseInt(distance) : distance;

  // Only return radius if it's different from default
  return numericDistance !== defaultRadius ? numericDistance : undefined;
}

export interface EventHeaderProps {
  title: string;
  temporalStatus: import("./event-status").EventTemporalStatus;
  /** Renders the cancelled badge instead of the live-status one. */
  isCancelled?: boolean;
  /** Localized badge text shown when `isCancelled` (server-side tEvent lookup). */
  cancelledLabel?: string;
  visits: number;
  interestedLabel: string;
  owner?: import("./api/user").OwnerSummaryDTO | null;
  /** Share and favourite icon buttons, placed on the byline (or state) row. */
  actions: import("react").ReactNode;
  /** Hub and next-edition links under the byline. */
  children?: import("react").ReactNode;
}

export interface EventMediaProps {
  event: EventDetailResponseDTO;
  title: string;
}

// Everything the organiser share kit needs, built on the server.
export interface ShareKitEvent {
  slug: string;
  title: string;
  /** Absolute, localized event URL without query params. */
  url: string;
  dateText: string;
  placeText: string;
  imageUrl: string | null;
  categorySlug?: string;
  placeSlug?: string;
}

/** Where the share kit was opened; sent as utm_campaign and GA `source`. */
export type ShareKitSource = "post_publish" | "owner_actions";

/** Share channel; sent as utm_source and GA `method`. */
export type ShareKitChannel =
  | "whatsapp"
  | "facebook"
  | "copy"
  | "native"
  | "image_share"
  | "image_download";

export interface EventDescriptionProps {
  slug: string;
  description: string;
  introText?: string;
  locale?: AppLocale;
  showTranslate?: boolean;
}

export interface EventTagsProps {
  tags: string[];
}

export interface EventFactsProps {
  event: EventDetailResponseDTO;
  /** Venue and town row; the desktop header shows it, the sidebar card doesn't. */
  placeText?: string;
  /** Header use: on desktop only the place row shows (date and price are in the sidebar card). */
  placeOnlyOnDesktop?: boolean;
  className?: string;
}

export type HideNotification = (hide: boolean) => void;

export interface EventNotificationProps {
  url?: string;
  title?: string;
  type?: "warning" | "success";
  customNotification?: boolean;
  hideNotification?: HideNotification;
  hideClose?: boolean;
}

export interface EventNotificationsProps {
  newEvent?: boolean | undefined;
  title: string;
  slug: string;
  showThankYouBanner: boolean;
  setShowThankYouBanner: HideNotification;
}

export interface EventMapsProps {
  location: string;
  cityName: string;
  regionName: string;
  /** Exact venue point; wins over the text query. */
  coords?: { lat: number; lon: number } | null;
}

export interface EventWeatherProps {
  weather?: {
    temperature: string;
    description: string;
    icon: string;
  };
}

export interface EventImageProps {
  image: string | undefined;
  title: string;
  eventId: string;
  eventSlug: string;
}

export interface EventLocationProps {
  location: string;
  cityName: string;
  regionName: string;
  citySlug?: string;
  regionSlug?: string;
  profile?: import("types/api/profile").ProfileSummaryResponseDTO;
  /** Exact venue (backend `locationPrecision: "VENUE"`), used for directions. */
  venueCoords?: { lat: number; lon: number } | null;
  /** Sidebar version: smaller heading. */
  compact?: boolean;
}

export const EventFormStepSchema = z.union([z.literal(0), z.literal(1), z.literal(2)]);
export type EventFormStep = z.infer<typeof EventFormStepSchema>;

export interface EventFormProps {
  form: FormData;
  onSubmit: (e: React.FormEvent) => Promise<void> | void;
  submitLabel: string;
  loadingLabel?: string;
  analyticsContext?: string;
  isEditMode?: boolean;
  isLoading?: boolean;
  isSubmitDisabled?: boolean;
  submitAnalyticsAction?: string;
  cityOptions: Option[];
  categoryOptions: Option[];
  isLoadingCities?: boolean;
  isLoadingCategories?: boolean;
  isLocating?: boolean;
  handleFormChange: <K extends keyof FormData>(
    name: K,
    value: FormData[K],
  ) => void;
  handleImageChange: (file: File | null) => void;
  onImagePreparingChange?: (preparing: boolean) => void;
  handleTownChange: (town: Option | null) => void;
  handleCategoriesChange: (categories: Option[]) => void;
  handleUseGeolocation?: () => void;
  handleTestUrl?: (url: string) => void;
  imageToUpload: string | null;
  imageFile?: File | null;
  onPreview?: () => void;
  canPreview?: boolean;
  previewLabel?: string;
  previewTestId?: string;
  initialStep?: EventFormStep;
  onStepChange?: (step: EventFormStep) => void;
}

export type CoverImageIntent = "keep" | "replace" | "remove";

/** Result returned by the editEvent server action. */
export interface EditEventResult {
  success: boolean;
  newSlug?: string;
  error?: string;
  errorCode?: "COVER_UPDATE_FAILED";
}

/**
 * Result returned by the createEventAction server action. A discriminated
 * union (not a thrown error) for the two failures the client can actually
 * act on: Next.js redacts thrown Server Action error messages/properties in
 * production, so a caught 401/403 must be returned, not re-thrown, for
 * PublishForm to reliably tell "stale session" from "profile incomplete"
 * apart from a generic failure. Mirrors editEvent's existing
 * return-over-throw convention for actionable failures.
 */
export type CreateEventFailureReason =
  | "profile-incomplete"
  | "stale-session"
  | "duplicate"
  | "image-too-large"
  | "invalid-image"
  | "body-limit"
  | "validation";

export type PublishAlertLevel = "immediate" | "spike";

export type PublishErrorCategory =
  | "image_too_large"
  | "body_limit"
  | "form_parsing"
  | "duplicate"
  | "generic";

export type CreateEventActionResult =
  | { success: true; event: EventDetailResponseDTO }
  | { success: false; reason: CreateEventFailureReason };

/** One act of the multi-act festa publish, keyed by its form row. */
export interface CreateFestaBatchFailure {
  index: number;
  reason: string;
}

export interface CreateFestaBatchActionResult {
  success: boolean;
  created: EventSummaryResponseDTO[];
  failed: CreateFestaBatchFailure[];
}

export interface UseEventsOptions {
  place?: string;
  category?: string;
  date?: string;
  search?: string; // Client-side search term filter
  distance?: string; // Client-side distance filter
  price?: string; // Client-side price filter: "gratis" | "pagament"
  from?: string; // Calendar date filter (YYYY-MM-DD)
  to?: string; // Calendar date filter (YYYY-MM-DD)
  lat?: string; // Client-side latitude filter
  lon?: string; // Client-side longitude filter
  profileSlug?: string; // Filter events by profile/venue slug
  initialSize?: number;
  fallbackData?: EventSummaryResponseDTO[];
  serverHasMore?: boolean; // Add server pagination info
}

export interface UseEventsReturn {
  events: EventSummaryResponseDTO[];
  hasMore: boolean;
  totalEvents: number;
  /** True while fetching the first page after a filter change (no cached data yet) */
  isLoading: boolean;
  isLoadingMore: boolean;
  loadMore: () => void | Promise<void>;
  retry: () => void;
  error: Error | undefined;
}

export interface EventCategoriesProps {
  categories: CategorySummaryResponseDTO[];
  place: string;
}

export { DeleteReason };

// --- UI Event (DTO + computed view fields) ---
export type UIEvent = EventSummaryResponseDTO & {
  formattedStart: string;
  formattedEnd?: string;
  isFullDayEvent: boolean;
  duration: string;
  timeUntilEvent: string;
};

export interface PostPublishUpsellRecord {
  slug: string;
  ownerId: string;
  createdAt: number;
}
