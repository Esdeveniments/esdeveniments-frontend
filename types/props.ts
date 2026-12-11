export interface LatestNewsSectionProps {
  placeSlug: string;
  placeLabel: string;
  placeType: Exclude<PlaceType, "">;
  newsHref: string;
  /** Event page the section sits on, for click analytics */
  sourceEventId?: string;
  sourceEventSlug?: string;
}

export interface PublishDraftPanelProps {
  /** "decision": restore choice, failures and warnings. "status": save status and discard. */
  variant: "decision" | "status";
  state: import("./publish-draft").PublishDraftSessionState;
  onRestore: () => void;
  onRestoreGuest: () => Promise<void>;
  onDiscard: () => Promise<
    import("./publish-draft").PublishDraftFlushResult | undefined
  >;
  onRetry: () => void;
  warnings: import("./publish-draft").PublishDraftWarning[];
}

export interface PosterAutofillCardProps {
  /** Existing poster already attached to the form, if any. */
  currentImageFile: File | null;
  getDraftId?: () => string | undefined;
  /** Preview URL of the currently attached poster, if any. */
  currentImagePreview: string | null;
  /** Whether the user is authenticated (drives copy without extra redirects). */
  isAuthenticated: boolean;
  /** Whether auth state is still resolving. */
  isAuthLoading: boolean;
  /** Disable interactions while form submission or draft lock is active. */
  disabled?: boolean;
  /** One-time scan intent ID from Logto return (?resume=1&scan=<id>), if verified. */
  autoScanIntentId?: string | null;
  /** Called after autoScanIntentId has been consumed or dismissed. */
  onAutoScanHandled?: () => void;
  /** Save draft + poster and redirect a guest through Logto bound to a scan intent. */
  onRequestAuthForScan: (file: File) => Promise<void>;
  /** Called once a picked/dropped poster has been validated and prepared for upload. */
  onPosterPrepared: (file: File) => void;
  /** Called when AI extraction returns usable event fields; returns summary for the banner. */
  onExtractionApplied: (
    extracted: import("./api/poster").PosterExtractedEvent,
    options?: {
      allowOverwriteOwned?: boolean;
      model?: string | null;
      isStale?: () => boolean;
    }
  ) =>
    | import("./api/poster").PosterExtractionAppliedSummary
    | Promise<import("./api/poster").PosterExtractionAppliedSummary>;
  /** Whether an Undo record with at least one still-owned field is available. */
  canUndo: boolean;
  /** Fields filled asynchronously once town/category catalogs finish loading. */
  deferredFilledFields?: import("./api/poster").PosterAutofillFieldKey[];
  /** Unmatched town surfaced asynchronously after deferred catalog loading finishes. */
  deferredUnmatchedTown?: string | null;
  /** True once a town is selected in the form (clears stale unmatched-town warning). */
  hasSelectedTown?: boolean;
  /** True while the form's current event dates have already ended (clears stale past-date warning once fixed). */
  isFormDateEnded?: boolean;
  /** Surgically revert only fields still owned by the last autofill. */
  onUndo: () => void;
  /** Inform the parent while image preparation or AI extraction is running. */
  onBusyChange?: (busy: boolean) => void;
}

export interface UsePublishPosterAutofillOptions {
  form: import("./event").FormData;
  setForm: import("react").Dispatch<
    import("react").SetStateAction<import("./event").FormData>
  >;
  autoDatesRef: import("react").MutableRefObject<boolean>;
  cityOptions: Option[];
  cityToRegionOptionMap: Record<string, Option>;
  categories: import("./api/category").CategorySummaryResponseDTO[];
  isLoadingCities: boolean;
  isLoadingCategories: boolean;
  isAuthLoading: boolean;
  locale: string;
  signIn: (returnTo?: string) => void;
  prepareResume: (
    stage: import("./publish-draft").PublishResumeStage,
    action?: import("./publish-draft").PublishResumeAction,
    override?: Partial<import("./publish-draft").PublishDraftInput>
  ) => Promise<import("./publish-draft").PublishDraftFlushResult>;
  draftOwnerChanged: boolean;
  markEdited: () => void;
  trackFieldInteraction: (field: string) => void;
  setImageFile: (file: File | null) => void;
  updateImagePreview: (file: File | null) => void;
  setError: (error: string | null) => void;
  setHandingOff: (value: boolean) => void;
  handoffStartedRef: import("react").MutableRefObject<boolean>;
  handedOffRef: import("react").MutableRefObject<boolean>;
  draftHandoffFailedMessage: string;
}

/**
 * Return type for useImageRetry hook
 */
export interface UseImageRetryReturn {
  retryCount: number;
  hasError: boolean;
  imageLoaded: boolean;
  showSkeleton: boolean;
  handleError: () => void;
  handleLoad: () => void;
  reset: () => void;
  getImageKey: (baseSrc: string) => string;
}

import type {
  ActiveLinkProps,
  CardProps,
  DescriptionFold,
  EventAnalyticsSlugs,
  ImageSizeContext,
} from "types/common";

/**
 * Props for ClientImageInner component
 */
export interface ClientImageInnerProps {
  finalImageSrc: string;
  title: string;
  className: string;
  priority: boolean;
  fetchPriority?: "high" | "low" | "auto";
  alt: string;
  imageQuality: number;
  context: ImageSizeContext;
  location?: string;
  region?: string;
  date?: string;
}

import {
  ChangeEvent,
  ComponentType,
  InputHTMLAttributes,
  MouseEvent,
  ReactNode,
  RefObject,
} from "react";
import type { CardLinkProps } from "types/ui";
import type { EventMapPoint } from "types/event-map";

// Detail page section tracker
export interface DetailSectionTrackerProps {
  section: string;
  context?: string;
  children: ReactNode;
  className?: string;
}
import {
  BreadcrumbItem,
  ListProps,
  Option,
  GroupedOption,
  PageData,
  PlaceType,
  PlaceTypeAndLabel,
  PlacePhraseType,
  JsonLdScript,
  Href,
  NavigationItem,
} from "types/common";
import {
  EventSummaryResponseDTO,
  ListEvent,
  ProfileEventStatus,
  FavoritesPeriod,
} from "types/api/event";
import { CategorySummaryResponseDTO } from "types/api/category";
import { RegionsGroupedByCitiesResponseDTO } from "types/api/region";
import { PriceFilterValue, RouteSegments, URLQueryParams } from "types/url-filters";
import type { FilterKey } from "types/filters";
import type { NewsListResult, NewsSummaryResponseDTO } from "types/api/news";
import type { AppLocale, NonDefaultLocale } from "types/i18n";
import type { EventFormProps, EventPriceFormFields } from "types/event";
import type {
  FestaMajorAct,
  FestaMajorCalendar,
  FestaMajorDayRailOption,
  FestaMajorEdition,
  FestaMajorEditionSummary,
  FestaMajorFestaLink,
  FestaMajorPageData,
  FestaMajorTownSummary,
} from "types/festa-major";
import type {
  DirectoryMonthOption,
  DirectoryRegionOption,
  FestivityListItem,
  FestivitySlug,
} from "types/festivity";

// Google Scripts and WebsiteSchema no longer require nonce props (relaxed CSP)

export interface SelectComponentProps {
  id: string;
  title: string;
  value?: Option | null;
  onChange: (value: Option | null) => void;
  options?: Option[] | GroupedOption[];
  isDisabled?: boolean;
  isValidNewOption?: boolean;
  isClearable?: boolean;
  placeholder?: string;
  testId?: string;
  autoFocus?: boolean;
  menuPosition?: "fixed" | "absolute";
  error?: string;
}

export interface SelectSkeletonProps {
  label?: string;
  className?: string;
}

export interface MultiSelectProps {
  id: string;
  title: string;
  value?: Option[];
  onChange: (values: Option[]) => void;
  options?: Option[];
  isDisabled?: boolean;
  placeholder?: string;
  isLoading?: boolean;
  optionalLabel?: string;
}

export interface ReportViewProps {
  slug: string;
}

export interface CardContentProps {
  event: EventSummaryResponseDTO; // CardContent should only receive real events, not ads
  isPriority?: boolean;
  initialIsFavorite?: boolean;
  headingLevel?: CardLayoutProps["headingLevel"];
  /** GA4 event sent on card click (defaults to `select_event`). */
  analyticsEventName?: string;
  /** 1-based slot in the list/carousel for click analytics (no visible number). */
  analyticsPosition?: number;
}

/** Card text in one locale. Lists read it once (`getCardLabels`) so each card renders synchronously. */
export interface CardLabels {
  locale: AppLocale;
  tCard: CompactCardProps["tCard"];
  tCategories: (key: string) => string;
}

export interface CardServerProps extends CardProps {
  labels: CardLabels;
}

/** A grid of server event cards (`List` + `CardServer`) sharing one `CardLabels` read. */
export interface EventCardListProps {
  events: ListEvent[];
  /** Index of the card that gets the LCP `priority` image */
  priorityIndex?: number;
  headingLevel?: CardProps["headingLevel"];
  initialIsFavorite?: boolean;
  /** Optional full-width slot inserted into the grid between rows. */
  inlineSlot?: ReactNode;
  /** 0-based index after which `inlineSlot` renders (clamped to the last item). */
  inlineSlotAfterIndex?: number;
  /** Extra props (e.g. data-* filters, hidden) merged onto each card's `<li>`. */
  getItemProps?: ListProps<ListEvent>["getItemProps"];
}

/** Server card options: `row` layout (news article event lists) and the home carousel. */
export interface CardContentServerProps extends CardContentProps {
  variant?: CardLayoutProps["layout"];
  /** Number shown before the title */
  position?: number;
  /** Plain-text excerpt, shown by the side-by-side variants */
  description?: string;
  /** Smaller carousel card (`CardLayoutProps["compact"]`) */
  compact?: boolean;
  labels: CardLabels;
}

/** What one card shows. Events build it with `prepareCardContentData`, news by hand. */
export interface CardData {
  /** Event slug for analytics and the favorite button */
  slug: string;
  /** Event ID for analytics */
  eventId?: string;
  /** First category slug, for analytics ("" or absent when none) */
  categorySlug?: string;
  /** Town (else region) slug, for analytics ("" or absent when none) */
  placeSlug?: string;
  /** 1-based slot in the list/carousel for click analytics */
  analyticsPosition?: number;
  title: string;
  /** Image URL ("" when the event has none) */
  image: string;
  /** Formatted card date */
  cardDate: string;
  /** `<time dateTime>` value; single-day events only (a range can't be one `<time>`) */
  dateTime?: string;
  /** Formatted time ("" when there is no time) */
  timeDisplay: string;
  /** City/region (or venue) text */
  primaryLocation: string;
  /** Localized category label */
  categoryLabel?: string;
  /** Localized badge for events with an active paid promotion */
  promotedLabel?: string;
  /** Urgency label ("Today" / "Tomorrow") */
  urgencyLabel?: string;
  urgencyType?: "today" | "tomorrow";
  /** End of a running multi-day event ("Until 30 Nov."), shown instead of the range */
  untilLabel?: string;
  shouldShowFavoriteButton?: boolean;
  isFavorite?: boolean;
  /** Favorite button labels (required to show the favorite button) */
  favoriteLabels?: FavoriteButtonLabels;
  /** Image location/region/date for the placeholder */
  imageContext?: {
    location?: string;
    region?: string;
    date?: string;
  };
  /** Cache key for image optimization */
  imageCacheKey?: string;
}

export interface CardLayoutProps {
  card: CardData;
  /**
   * `featured` and `row` lay the card out side by side from md up and show the
   * description; `featured` gives the image half the width, `row` 40%.
   */
  layout?: "default" | "featured" | "row";
  /** Smaller text and padding for the home carousel (`default` layout only) */
  compact?: boolean;
  /** Card link; defaults to the event page (`/e/{slug}`) */
  href?: string;
  /** GA4 event sent on click; defaults to `select_event` */
  analyticsEventName?: string;
  /** Plain-text summary, shown only by the `featured` and `row` layouts */
  description?: string;
  /** Number shown before the title (numbered lists) */
  position?: number;
  /** Whether this card's image should be priority-loaded */
  isPriority: boolean;
  /** `h2` where cards sit directly under the page `<h1>`; `h3` (default) under a section `<h2>`; `h4` under a month `<h3>` */
  headingLevel?: "h2" | "h3" | "h4";
  /** Render the title link (server or client link component) */
  renderLink: (props: {
    href: string;
    className: string;
    variant: "plain";
    "data-analytics-event-name": string;
    "data-analytics-event-id": string;
    "data-analytics-event-slug": string;
    "data-analytics-event-category-slug": string;
    "data-analytics-event-place-slug": string;
    "data-analytics-position"?: string;
    children: ReactNode;
  }) => ReactNode;
}

export interface ClientCardsListProps {
  events: ListEvent[];
  /** Number of visible SSR grid slots preceding this appended list. */
  slotOffset?: number;
}

export interface CardCarouselAnalyticsProps {
  listName: string;
  placeSlug?: string;
  categorySlug?: string;
  children: ReactNode;
}

export interface ListingAnalyticsTrackerProps {
  place?: string;
  category?: string;
  date?: string;
}

export interface SearchProps {
  placeSlug?: string;
  categorySlug?: string;
}

export interface CompactCardProps {
  event: EventSummaryResponseDTO;
  locale: AppLocale;
  tCard: (key: string, values?: Record<string, string | number>) => string;
  index: number;
  analyticsEventName?: string;
}

// Side panel (desktop) / bottom sheet (mobile): the places, or the events of
// the selected one.
export interface EventsMapPanelProps {
  points: EventMapPoint[];
  selected: EventMapPoint | null;
  hoveredId: string | null;
  onSelect: (point: EventMapPoint | null) => void;
  onHover: (id: string | null) => void;
}

export interface EventsMapProps {
  onRetry: () => void;
}

export interface CompactCardViewProps extends CompactCardProps {
  LinkComponent: ComponentType<CardLinkProps>;
}

export interface FavoriteButtonLabels {
  add: string;
  remove: string;
}

export interface FavoriteButtonProps {
  eventSlug: string;
  eventId?: string;
  /** Sent with favorite_add/remove so saves group like views */
  categorySlug?: string;
  placeSlug?: string;
  initialIsFavorite: boolean;
  labels: FavoriteButtonLabels;
  className?: string;
}

export interface NativeShareButtonProps {
  title: string;
  text?: string;
  url: string;
  date: string;
  location: string;
  subLocation: string;
  categorySlug?: string;
  placeSlug?: string;
  onShareClick?: (e: MouseEvent<HTMLButtonElement>) => void;
  hideText?: boolean;
}

export interface ModalProps {
  open: boolean;
  setOpen: (open: boolean) => void;
  title: string;
  children: ReactNode;
  actionButton?: ReactNode;
  onActionButtonClick?: () => boolean | void | Promise<boolean | void>;
  actionButtonDisabled?: boolean;
  actionButtonAnalyticsAction?: string;
  testId?: string;
  /** Focused on open and scrolled to the top of the body; the close button when unset or not rendered. */
  initialFocusRef?: RefObject<HTMLElement | null>;
}

export interface ConfirmDialogProps {
  open: boolean;
  setOpen: (open: boolean) => void;
  title: string;
  description?: string;
  confirmLabel: string;
  cancelLabel: string;
  /** Return false to keep the dialog open (e.g. the action failed). */
  onConfirm: () => boolean | void | Promise<boolean | void>;
  /** Disables both buttons and blocks Escape/backdrop dismissal while the action runs. */
  busy?: boolean;
  /** Shown inside the dialog when the action failed. */
  error?: string;
  testId?: string;
}

export interface TextAreaProps {
  id: string;
  value: string;
  onChange: (e: ChangeEvent<HTMLTextAreaElement>) => void;
  error?: string;
  onBlur?: () => void;
}

export interface SocialProps {
  links: {
    whatsapp?: string;
    twitter?: string;
    instagram?: string;
    telegram?: string;
    facebook?: string;
    threads?: string;
    bluesky?: string;
    linkedin?: string;
    tiktok?: string;
    mastodon?: string;
    github?: string;
  };
}

export type CommunityStripContext =
  | "listing_inline"
  | "thin_town_inline"
  | "event_inline";

export interface CommunityStripProps {
  /** Locale passed from Server Component (safe inside "use cache"). */
  locale: AppLocale;
  /** Placement context (drives GA4 `context` and thin-town vs follow mode). */
  context: CommunityStripContext;
  /** Place slug for GA4 `place_slug`. */
  placeSlug?: string;
  /** Place display label for thin-town organizer copy (e.g. "Terrassa"). */
  placeLabel?: string;
  /** Place type for Catalan preposition contraction ("town" | "region" | ""). */
  placeType?: PlacePhraseType;
}

// Removed EventsListProps - no longer needed with server-side architecture

export interface CulturalMessageProps {
  location: string;
  locationValue: string; // URL-friendly version for analytics
  locationType?: PlacePhraseType;
}

export interface DescriptionProps {
  description?: string;
  introText?: string;
}

export interface DescriptionLayoutProps {
  title: string;
  introText?: string;
  /** Rendered next to the section title (e.g. the translate button). */
  actions?: ReactNode;
  /** The description body. */
  children: ReactNode;
}

// Event page translate button (TranslateDescription.tsx)
export interface TranslateDescriptionProps {
  slug: string;
  targetLang: NonDefaultLocale;
  /** Hash of the description; a translation only shows for the text it came from. */
  version: string;
  introText?: string;
  /** The server-rendered description body. */
  children: ReactNode;
}

export interface DescriptionTranslation {
  version: string;
  html: string | null;
  showing: boolean;
  error: string | null;
}

// NavigationItem and Href are now imported from types/common.ts

export interface DatePickerComponentProps {
  idPrefix?: string;
  startDate: string; // "YYYY-MM-DD" or ISO string
  endDate: string; // "YYYY-MM-DD" or ISO string
  onChange: (field: "startDate" | "endDate", value: string) => void;
  required?: boolean;
  className?: string;
  enableAllDayToggle?: boolean;
  isAllDay?: boolean;
  onToggleAllDay?: (isAllDayEvent: boolean) => void;
}

export interface TimeSelectorProps {
  id: string;
  value: string;
  onChange: (time: string) => void;
  minTime?: string;
  label: string;
}

export interface DateRangeCalendarProps {
  /** Range start as YYYY-MM-DD or empty string */
  fromDate: string;
  /** Range end as YYYY-MM-DD or empty string */
  toDate: string;
  /** Callback with from/to YYYY-MM-DD strings (empty to clear) */
  onChange: (from: string, to: string) => void;
  /** First selectable day as YYYY-MM-DD (default: today in Madrid) */
  minDate?: string;
  /** Optional YYYY-MM-DD target whose month should be brought into view */
  focusDate?: string;
  /** Incrementing nonce so repeated requests for the same focusDate re-focus after calendar navigation */
  focusNonce?: number;
  /** Never let the user clear the range */
  required?: boolean;
}

export interface ImageUploaderProps {
  value: string | null;
  onUpload: (file: File | null) => void;
  onPreparingChange?: (preparing: boolean) => void;
}

export interface InputProps {
  id: string;
  title: string;
  subtitle?: string;
  /** Shown after the label for optional fields, e.g. "(opcional)". */
  optionalLabel?: string;
  value: string | number;
  onChange: (e: ChangeEvent<HTMLInputElement>) => void;
  error?: string;
  onBlur?: () => void;
  inputMode?: InputHTMLAttributes<HTMLInputElement>["inputMode"];
  autoComplete?: string;
  maxLength?: number;
}

export interface EventPriceFieldProps {
  form: EventPriceFormFields;
  error?: string;
  onChange: EventFormProps["handleFormChange"];
}

export type RadioInputValue = string | number;
export interface RadioInputProps {
  id: string;
  name: string;
  value: RadioInputValue;
  checkedValue: RadioInputValue;
  onChange: (value: RadioInputValue) => void;
  label: string;
  disabled?: boolean;
}

export type RangeInputValue = string | number;
export interface RangeInputProps {
  id: string;
  min: number;
  max: number;
  value: number;
  onChange: (
    e: ChangeEvent<HTMLInputElement> | { target: { value: RangeInputValue } },
  ) => void;
  label: string;
  disabled?: boolean;
  onMouseDown?: () => void;
  onMouseUp?: () => void;
  onTouchStart?: () => void;
  onTouchEnd?: () => void;
  onClear?: () => void;
  testId?: string;
}

export interface NoEventsFoundProps {
  title?: string;
  description?: string;
  /** Shown under the description, above the publish button */
  children?: ReactNode;
}

export interface NoEventsFoundContentProps extends NoEventsFoundProps {
  ctaLabel: string;
  helperText: string;
}

export interface VideoDisplayProps {
  videoUrl: string | null | undefined;
}

export interface LoadMoreButtonProps {
  onLoadMore: () => void | Promise<void>;
  isLoading?: boolean;
  hasMore?: boolean;
  currentCount?: number;
  totalEvents?: number;
}

export interface CategorySectionLabels {
  heading: string;
  seeMore: string;
  sponsored: string;
}

export interface FilterLoadingContextValue {
  isLoading: boolean;
  setLoading: (loading: boolean) => void;
}

export interface FilterLoadingGateProps {
  children: ReactNode;
}

export interface NavbarLabels {
  logoAlt: string;
  home: string;
  agenda: string;
  favorites: string;
  publish: string;
  news: string;
  mobilePublishLabel: string;
  login: string;
  /** Visible text of the compact (mobile) login button; must fit at 360px. */
  loginShort: string;
  logout: string;
  userMenu: string;
  myProfile: string;
  /**
   * Shown inside the user dropdown when `AuthUser.profileEnrichmentFailed` is
   * set — signals to the user that they're logged in (id_token verified) but
   * the backend hasn't recognised their access_token, so the profile slug,
   * nickname, etc. can't be shown.
   */
  incompleteProfile: string;
}

export interface NavbarClientProps {
  navigation: NavigationItem[];
  labels: NavbarLabels;
}

export interface LanguageSwitcherProps {
  /** Borderless trigger for the compact (mobile) header. */
  compact?: boolean;
}

export type NavbarLoginLinkProps = Omit<ActiveLinkProps, "href">;

export interface LanguageMenuProps {
  options: { value: AppLocale; label: string }[];
  locale: string;
  onSelect: (locale: AppLocale) => void;
}

// Component props interfaces
export interface ClientInteractiveLayerProps {
  categories?: CategorySummaryResponseDTO[];
  placeTypeLabel: PlaceTypeAndLabel;
  filterLabels: FilterLabels;
}

export interface ClientInteractiveLayerContentProps extends ClientInteractiveLayerProps {
  isNavbarVisible: boolean;
  isModalOpen: boolean;
  modalSection?: FilterKey;
  handleOpenModal: (section?: FilterKey) => void;
  handleCloseModal: () => void;
}

export type FilterLabels = {
  triggerLabel: string;
  displayNameMap: Record<string, string>;
  byDates: Record<string, string>;
  prices: Record<PriceFilterValue, string>;
};

export interface FiltersClientProps {
  segments: RouteSegments;
  queryParams: URLQueryParams;
  categories?: CategorySummaryResponseDTO[];
  placeTypeLabel: PlaceTypeAndLabel;
  /** `section`: the chip's filter, so the modal opens on it. */
  onOpenModal: (section?: FilterKey) => void;
  labels: FilterLabels;
}

export interface ActiveNavLinkProps {
  href: string;
  children: ReactNode;
  className?: string;
  activeLinkClass?: string;
}

export interface FilterButtonProps {
  filterKey: FilterKey;
  text: string;
  enabled: boolean;
  removeUrl: string;
  onOpenModal: (section: FilterKey) => void;
  testId?: string;
}

export interface NavigationFiltersModalProps {
  isOpen: boolean;
  onClose: () => void;
  currentSegments: RouteSegments;
  currentQueryParams: URLQueryParams;
  userLocation?: { latitude: number; longitude: number };
  categories?: CategorySummaryResponseDTO[];
  /** Section to scroll to and focus on open; the top when unset. */
  initialSection?: FilterKey;
}

export interface FilterSectionHeadingProps {
  section: FilterKey;
  initialSection?: FilterKey;
  initialSectionRef: RefObject<HTMLParagraphElement | null>;
  className: string;
  children: ReactNode;
}

export interface ProfileHeaderProps {
  profile: import("types/api/profile").ProfileDetailResponseDTO;
}

export interface VerifiedBadgeProps {
  role?: import("types/auth").AuthRole;
  verified?: boolean;
}

// Route-based tab strip (e.g. profile/favourites Propers/Passats). Each item
// is a navigable Link, not a client-side tabpanel switch — see components/ui/common/tabs.
export interface TabItem {
  id: string;
  href: string;
  label: string;
  count?: number;
}

export interface TabsProps {
  items: TabItem[];
  active: string;
  ariaLabel: string;
}

// buildProfileTabItems (components/partials/profile-tabs.ts) is shared by
// page.tsx and passats/page.tsx, both of which call getTranslations
// server-side and pass the resolved translator straight through.
export type ProfileTranslator = Awaited<
  ReturnType<typeof import("next-intl/server").getTranslations>
>;

export interface AvatarInitialsProps {
  name: string;
  /** Size and text classes; defaults to the 80 px profile-header size. */
  className?: string;
  /** Hide from assistive tech when the name is already shown next to it. */
  decorative?: boolean;
}

/** Pixel sizes of `ProfileAvatar`: search rows, the event byline and the organizer card. */
export type ProfileAvatarSize = "xs" | "sm" | "md" | "lg";

export interface ProfileAvatarProps {
  avatarUrl?: string | null;
  /** Source of the initial shown when there is no avatar or it fails to load. */
  name: string;
  size: ProfileAvatarSize;
  /** Load right away: the avatar is above the fold (profile header, edit page). */
  eager?: boolean;
}

export interface ProfileEventsSectionProps {
  username: string;
  status: ProfileEventStatus;
}

export interface FavoritesEventsSectionProps {
  accessToken: string;
  status: ProfileEventStatus;
}

export interface HybridEventsListProps {
  initialEvents: ListEvent[];
  placeTypeLabel?: PlaceTypeAndLabel;
  pageData?: PageData;
  noEventsFound?: boolean;
  place: string;
  category?: string;
  date?: string;
  profileSlug?: string; // Filter events by profile/venue slug
  serverHasMore?: boolean; // Add server pagination info
  /**
   * Page size used for the SSR fetch. Forwarded to the client SWR hook so
   * subsequent "Load more" requests start AFTER the SSR window instead of
   * refetching events already on screen (e.g. SSR size 30 + client size 10
   * would refetch events 10–19 and append 0 new items).
   */
  ssrPageSize?: number;
  categories?: CategorySummaryResponseDTO[]; // Categories for client-side filter parsing
  // Rendered below the page heading, inside the space kept for the fixed filter bar.
  promotedSlot?: import("react").ReactNode;
  /** Put before the server subtitle only; the search heading leaves it out. */
  countLine?: string;
  // totalServerEvents removed - SWR hook manages this via API response
}

export type HybridEventsListClientProps = Omit<
  HybridEventsListProps,
  "placeTypeLabel" | "noEventsFound"
>;

export interface CountLineProps {
  text: string;
}

export interface SsrListWrapperProps {
  children: ReactNode;
  categories?: CategorySummaryResponseDTO[];
}

export interface PlacePageEventsResult {
  events: ListEvent[];
  noEventsFound: boolean;
  serverHasMore: boolean;
  /** Page size used for the initial SSR fetch (threaded to SWR initialSize) */
  ssrPageSize: number;
  structuredScripts?: JsonLdScript[];
  /** Gates date/category explore links (see lib/seo/place-expandability.ts) */
  placeIsExpandable: boolean;
  /** Upcoming events in the place itself (0 when the list is a fallback) */
  totalEvents?: number;
}

export interface TownGuideProps {
  placeLabel: string;
  regionLabel?: string;
  regionSlug?: string;
  events: ListEvent[];
  totalEvents: number;
}

export interface PlaceShellData {
  placeTypeLabel: PlaceTypeAndLabel;
  pageData: PageData;
}

export interface PlacePageShellProps {
  eventsPromise: Promise<PlacePageEventsResult>;
  shellDataPromise: Promise<PlaceShellData>;
  place: string;
  category?: string;
  date?: string;
  categories?: CategorySummaryResponseDTO[];
  /** Factory receives PlaceShellData to access placeTypeLabel (with region info) and pageData */
  webPageSchemaFactory?: (shellData: PlaceShellData) => Record<string, unknown>;
}

export interface FeaturedPlaceConfig {
  title: string;
  /** Place name for generated copy ("a Barcelona", "al Maresme"). */
  placeLabel: string;
  subtitle?: string;
  slug: string;
  filter: {
    city?: string;
    region?: string;
    place?: string;
  };
}

export interface SeoLinkItem {
  href: Href;
  label: string;
  /** Visible text for compact chips (e.g. the town name); `label` stays the full link name. */
  shortLabel?: string;
}

export interface SeoLinkSection {
  id: string;
  title: string;
  links: SeoLinkItem[];
}

export interface HomeHeroProps {
  children: ReactNode;
}

/** Static text of the home hero, so its skeleton has the same boxes. */
export interface HeroSkeletonCopy {
  titlePrefix: string;
  place: string;
  subTitle: string;
  searchPlaceholder: string;
  dateLabels: string[];
  ctaLabel: string;
  ctaHelper: string;
}

export interface HeroSectionSkeletonProps {
  copy: HeroSkeletonCopy;
}

export interface HomePageSkeletonProps {
  heroCopy: HeroSkeletonCopy;
}

export interface ServerEventsCategorizedProps {
  categorizedEventsPromise: Promise<Record<string, ListEvent[]>>;
  pageData?: PageData;
  categoriesPromise?: Promise<CategorySummaryResponseDTO[]>;
  featuredPlaces?: FeaturedPlaceConfig[];
  seoLinkSections?: SeoLinkSection[];
  localAgendasSection?: SeoLinkSection;
}

export type ServerEventsCategorizedContentProps = Pick<
  ServerEventsCategorizedProps,
  "categorizedEventsPromise" | "categoriesPromise" | "featuredPlaces"
>;

export interface SearchAwareHeadingProps {
  pageData: PageData;
  categories?: CategorySummaryResponseDTO[];
  titleClass: string;
  subtitleClass: string;
  cta?: ReactNode;
}

export interface HybridEventsHeadingLayoutProps {
  title: string;
  subtitle: ReactNode;
  titleClass: string;
  subtitleClass: string;
  cta?: ReactNode;
}

// Location Discovery Widget Props
export interface GeolocationButtonProps {
  onLocationDetected: (location: Option) => void;
  isLoading?: boolean;
  error?: string | null;
  className?: string;
}

export interface UseGeolocationReturn {
  location: GeolocationCoordinates | null;
  isLoading: boolean;
  error: string | null;
  requestLocation: (
    regions: RegionsGroupedByCitiesResponseDTO[],
  ) => Promise<Option | null>;
  clearLocation: () => void;
}

// --- News components props ---

export interface NewsShareButtonsProps {
  place: string;
  slug: string;
  label: string;
}

export interface NewsEventsSectionProps {
  title: string;
  events: import("./api/event").EventSummaryResponseDTO[];
  /** Number of the first event, so the list continues across sections */
  startPosition?: number;
}

export interface NewsCardGridProps {
  items: NewsSummaryResponseDTO[];
  /** Fallback place for items without their own city/region */
  place: string;
  placeLabel: string;
  /** `h2` when the grid sits right under the page `<h1>` (the news list) */
  headingLevel?: CardLayoutProps["headingLevel"];
}

export interface NewsCardProps {
  event: NewsSummaryResponseDTO;
  placeSlug: string;
  placeLabel?: string;
  variant?: "default" | "featured";
  priority?: boolean;
  headingLevel?: CardLayoutProps["headingLevel"];
}

export interface NewsArticleDetailProps {
  detailPromise: Promise<import("./api/news").NewsDetailResponseDTO | null>;
  placeTypePromise: Promise<PlaceTypeAndLabel>;
  place: string;
  article: string;
}

export interface NewsCitiesSectionProps {
  cities: import("./api/city").CitySummaryResponseDTO[];
  /** Slug of the city page being viewed; none on the all-news index */
  currentPlace?: string;
}

export interface NewsPaginationProps {
  /** List path without query, e.g. "/noticies/barcelona" */
  basePath: string;
  /** 1-based */
  page: number;
  totalPages: number;
}

export interface NewsListProps {
  newsPromise: Promise<NewsListResult>;
  citiesPromise: Promise<
    import("./api/event").PagedResponseDTO<
      import("./api/city").CitySummaryResponseDTO
    >
  >;
  /** Place slug; none on the all-news index */
  place?: string;
  placeLabel: string;
  placeType?: PlaceType;
  /** 1-based */
  page: number;
  basePath: string;
}

export interface NewsListPageProps {
  /** Place slug; none on the all-news index */
  place?: string;
  placeLabel: string;
  placeType?: PlaceType;
  title: string;
  subtitle: string;
  /** 1-based */
  page: number;
  /** Links next to the title */
  cta?: ReactNode;
}

// Mobile share island component props
export interface MobileShareProps {
  title: string;
  slug: string;
  eventDate: string; // ISO or human readable date string used in share payload
  location: string; // Main location label
}

// Date filter badges component props
export interface DateFilterBadgesProps {
  placeSlug: string;
  categorySlug?: string;
  categories?: CategorySummaryResponseDTO[];
  /** Category label when `categorySlug` is set, otherwise the place name. */
  contextName: string;
  placeType?: PlaceType;
  ariaLabel?: string;
  labels?: DateFilterBadgeLabels;
}

export type TranslationFn = (
  key: string,
  values?: Record<string, string | number | Date>,
) => string;

export type DateFilterBadgeLabels = {
  navAriaLabel: string;
  today: { label: string; ariaLabelText: string };
  tomorrow: { label: string; ariaLabelText: string };
  weekend: { label: string; ariaLabelText: string };
  ariaPlace: (args: {
    ariaLabelText: string;
    placeName: string;
    placeType?: PlaceType;
  }) => string;
  ariaCategory: (args: {
    ariaLabelText: string;
    contextName: string;
  }) => string;
};

export interface CategoryEventsSectionProps {
  events: EventSummaryResponseDTO[];
  categoryName: string;
  categorySlug: string;
  categoryPhrase: string;
  categories?: CategorySummaryResponseDTO[];
  shouldUsePriority?: boolean;
  labels: {
    heading: string;
    seeMore: string;
  };
  badgeLabels?: DateFilterBadgeLabels;
}

export interface BreadcrumbNavItem {
  label: string;
  href?: string;
}

export interface BreadcrumbsProps {
  items: BreadcrumbNavItem[];
  className?: string;
}

export interface EventStatusDetailsProps {
  temporalStatus: import("types/event-status").EventTemporalStatus;
  formattedStart?: string | null;
  formattedEnd?: string | null;
  nameDay?: string | null;
  timeDisplay?: string;
  className?: string;
}

// Place page explore navigation components
export interface PlacePageExploreNavProps {
  place: string;
  date?: string;
  category?: string;
  categories?: CategorySummaryResponseDTO[];
  placeLabel: string;
  placeType?: PlaceType;
  /**
   * Whether this place has enough event depth to warrant filter URLs
   * (mirrors the sitemap policy). When false, the explore nav renders
   * nothing — internal linking to /[place]/[date] and /[place]/[category]
   * stays consistent with the sitemap's omission of those URLs.
   * Defaults to true so behaviour for callers that don't pass the flag
   * is unchanged.
   */
  expandable?: boolean;
}

export interface CategoryQuicklinksProps {
  place: string;
  date?: string;
  currentCategory?: string;
  categories?: CategorySummaryResponseDTO[];
  /** Place with its preposition: "al Masnou", "en El Masnou". */
  placeIn: string;
}

// Explore nearby places navigation
export interface ExploreNearbyProps {
  place: string;
  placeType: PlaceType;
}

export interface PlaceFestesLinksProps {
  place: string;
  placeType: PlaceType;
  placeLabel: string;
}

// Profile owner actions client island props
// Owner-only actions next to the profile avatar. totalEventVisits is public on
// the DTO but reads worse than nothing to a non-owner ("12 visites" on a
// stranger's profile), so it shows here, behind the owner check.
export interface ProfileOwnerActionsProps {
  username: string;
  visits?: number;
}

export interface ProfileEventsLoadMoreProps {
  username: string;
  status: ProfileEventStatus;
  /** Page size of the server-rendered first page; the next page is 1. */
  pageSize: number;
  /** Ids already on screen, so a page that shifted since the render can't repeat them. */
  initialIds: string[];
}

// /perfil/[username] and /perfil/[username]/passats — fires profile_page_view
export interface ProfilePageTrackerProps {
  username: string;
  upcomingCount: number | undefined;
  pastCount: number | undefined;
  status: ProfileEventStatus;
}

// /preferits and /preferits/passats — fires favorites_page_view
export interface FavoritesPageTrackerProps {
  favoritesCount: number;
  activeCount: number;
  period?: FavoritesPeriod;
}

// /perfil/edita — shown to anonymous visitors, mirrors PublishAuthGate
export interface EditProfileAuthGateProps {
  redirectTo?: string;
}

// /perfil/edita — the signed-in profile-completion / edit form
export interface EditProfileFormProps {
  redirectTo?: string;
}

// /perfil/edita — avatar upload/remove section, self-contained (reads
// useAuth() directly for the current avatarUrl/name and to refetch after a
// successful mutation)
export interface EditProfileAvatarProps {
  className?: string;
}

// /publica — shown to signed-in users whose profileCompleted is false
export interface CompleteProfileGateProps {
  redirectTo: string;
}

// Mobile bottom action bar (event page): server shell + client actions
export interface EventActionBarProps {
  event: import("./api/event").EventDetailResponseDTO;
  locale: AppLocale;
  calendar: import("./common").CalendarEventData;
}

export interface EventActionBarActionsProps {
  eventId?: string;
  eventSlug: string;
  categorySlug?: string;
  placeSlug?: string;
  /** http(s) website; null makes "Add to calendar" the filled main action. */
  eventUrl: string | null;
  moreInfoLabel: string;
  calendar: import("./common").CalendarEventData;
}

// Page share button (event, profile): native share sheet on touch, small menu elsewhere
export interface ShareTarget {
  title: string;
  url: string;
  /** Message to send, without the URL (the menu appends it). */
  text: string;
}

export interface ShareButtonProps {
  target: ShareTarget;
  /** GA `share` content_type. */
  contentType: "event" | "profile";
  categorySlug?: string;
  placeSlug?: string;
}

export interface ShareMenuProps {
  id: string;
  target: ShareTarget;
  onClose: () => void;
  onShared: (method: string) => void;
}

// "Something wrong? Tell us" mailto link, hidden for the event's owner
export interface EventReportLinkProps {
  ownerId?: string;
  title: string;
  url: string;
}

export interface EventClientPayload {
  id: EventSummaryResponseDTO["id"];
  slug: EventSummaryResponseDTO["slug"];
  title: EventSummaryResponseDTO["title"];
  startDate: EventSummaryResponseDTO["startDate"];
  endDate: EventSummaryResponseDTO["endDate"];
  startTime: EventSummaryResponseDTO["startTime"];
  endTime: EventSummaryResponseDTO["endTime"];
  categorySlug?: CategorySummaryResponseDTO["slug"];
  placeSlug?: string;
  hasImage: boolean;
  origin: EventSummaryResponseDTO["origin"];
  ownerId?: string;
  share: import("./event").ShareKitEvent;
}

export interface EventClientProps {
  event: EventClientPayload;
}

export type ClientEventClientProps = EventClientProps;

// Description wrapper: clamped on mobile when long (decided on the server)
export interface CollapsibleDescriptionProps {
  fold: DescriptionFold;
  children: ReactNode;
}

export interface EventPageGateProps {
  params: Promise<{ eventId: string }>;
}

// Cached body of the event detail page; slots are request-time parts.
export interface EventPageBodyProps {
  slug: string;
  locale: AppLocale;
  mobileSponsorSlot: import("react").ReactNode;
  sidebarSponsorSlot: import("react").ReactNode;
  latestNewsSlot: import("react").ReactNode;
  /** Rendered only once the event has ended. */
  nextEditionSlot: import("react").ReactNode;
  /** Promoted events, then related events (see EventMoreEvents). */
  moreEventsSlot: import("react").ReactNode;
}

// Sticky sidebar for event detail page (desktop)
export interface EventSidebarProps {
  event: import("./api/event").EventDetailResponseDTO;
  cityName: string;
  regionName: string;
  calendar: import("./common").CalendarEventData;
  // Rendered outside the cached event body: the sponsor slot is request-time.
  sponsorSlot: import("react").ReactNode;
}

// Owner-only host tools under the event title, client island
export interface EventOwnerBarProps {
  ownerId?: string;
  slug: string;
  shareEvent: import("./event").ShareKitEvent;
}

export type EventOwnerToolsProps = Omit<EventOwnerBarProps, "ownerId">;

export interface EventDeleteDialogProps {
  slug: string;
  open: boolean;
  setOpen: (open: boolean) => void;
}

export interface EventOrganizerProps {
  owner: import("./api/user").OwnerSummaryDTO;
  /** Sidebar version: smaller heading, no icon. */
  compact?: boolean;
}

export interface PromoteUpsellModalProps {
  open: boolean;
  setOpen: (open: boolean) => void;
  slug: string;
  shareEvent: import("./event").ShareKitEvent;
}

export interface ShareKitProps {
  event: import("./event").ShareKitEvent;
  source: import("./event").ShareKitSource;
  /** Short line under the event preview. */
  description?: string;
}

export interface ShareKitModalProps extends ShareKitProps {
  open: boolean;
  setOpen: (open: boolean) => void;
}

// /e/[eventId]/promote client page
export interface PromoteEventClientProps {
  eventId: string;
  slug: string;
  options: import("types/api/promotion").PromotionResult<
    import("types/api/promotion").PromotionOptionsDTO
  >;
  pendingCheckoutUrl: string | null;
  /** Event's own town/region/province names, shown on the scope tabs. */
  placeNames: Partial<
    Record<import("types/api/promotion").PromotionPlacement, string>
  >;
}

// /e/[eventId]/promote/{success,cancel} status panel
export interface PromotionStatusPanelProps {
  slug: string;
  status: import("types/api/promotion").PromotionStatusDTO | null;
  /** Backend code of a failed status call; localized when it has copy. */
  errorCode?: string;
  variant: "success" | "cancel";
}

// /e/[eventId]/promote: shown only if the session refresh fails
export interface RefreshSessionProps {
  children?: import("react").ReactNode;
}

export interface PromotionReturnPageProps {
  params: PageProps<"/[locale]/e/[eventId]/promote/success">["params"];
  variant: PromotionStatusPanelProps["variant"];
}

export interface PromotedEventsSectionProps {
  /** Place page slug; omit (or "catalunya") for the Catalonia-wide list. */
  placeSlug?: string;
}

export interface PromotedEventsRowProps extends PromotedEventsSectionProps {
  events: import("./api/event").EventSummaryResponseDTO[];
}

export interface EventPagePromotedEventsProps {
  events: EventSummaryResponseDTO[];
  citySlug?: string;
  fallbackPlaceSlug?: string;
}

export interface EventRelatedEventsProps {
  events: EventSummaryResponseDTO[];
  sourceEventId?: string;
  sourceEventSlug: string;
  /** The viewed event's category and place, sent as the clicks' page context */
  sourceSlugs?: EventAnalyticsSlugs;
}

export interface EventMoreEventsProps {
  /** The event being viewed, left out of the promoted row. */
  eventId?: string;
  cityId?: number;
  citySlug?: string;
  regionId?: number;
  relatedEvents: EventSummaryResponseDTO[];
  sourceEventSlug: string;
  sourceSlugs?: EventAnalyticsSlugs;
  /**
   * The page's Suspense fallback row (all related events). Reused as is when
   * no related event is promoted, so the RSC payload sends that row once.
   */
  relatedRow?: ReactNode;
}

export interface PromotedEventsTrackerProps {
  /** `data-analytics-context` for clicks and the `section_view` context. */
  context: "promoted_carousel" | "promoted_event_page";
  placeSlug?: string;
  eventCount: number;
  children: ReactNode;
}

// /e/[eventId]/edita client form
export interface EditEventClientProps {
  event: import("./api/event").EventDetailResponseDTO;
  regions: import("./api/region").RegionsGroupedByCitiesResponseDTO[] | null;
}

// Social proof counter
export interface SocialProofCounterProps {
  visits: number;
  interestedLabel: string;
}

// URL filters context provider
export interface UrlFiltersProviderProps {
  children: ReactNode;
  categories?: CategorySummaryResponseDTO[];
}

export interface PwaBackButtonProps {
  fallbackHref?: string;
}

// Shared skeleton grid: same grid-cols-1 md:2 xl:3 layout as List
// (components/ui/list), so a loading state never reflows once real
// content swaps in. `count` defaults to 6 to match the pre-existing
// EventsListSkeleton/PlacePageSkeleton usage.
export interface EventsGridSkeletonProps {
  count?: number;
}

export interface CheckoutReturnTrackerProps {
  flow: import("types/analytics").CheckoutFlow;
  outcome: "success" | "cancel";
  /** Promotion order id or Stripe session id. */
  transactionId?: string | null;
  /** True only when payment is confirmed (or Stripe sent the success redirect). */
  paid: boolean;
  /** Report `purchase` only if this tab saved a matching checkout first. */
  requirePending?: boolean;
  /** Server-verified charge; overrides the saved list price and `requirePending`. */
  amount?: import("types/analytics").CheckoutAmount | null;
  /** Extra low-cardinality params for the `<flow>_checkout_return` event. */
  params?: Record<string, string>;
}

export interface DocsCodeBlockProps {
  code: string;
}

export interface DocsLinkProps {
  href: string;
  children: ReactNode;
}

export interface FestaMajorProgrammeProps {
  /** Anchor for links to the programme. */
  id?: string;
  title: string;
  editions: FestaMajorEdition[];
  locale: AppLocale;
  /** Madrid YYYY-MM-DD: acts whose page is gone (actHasPage) aren't linked. */
  today: string;
  /** Madrid calendar YYYY-MM-DD for actHasPage expiry (default: `today`, which is a festa day). */
  calendarToday?: string;
  /** Mute the days before `today`. */
  mutePast?: boolean;
  /** Heading for a festa without its own name. */
  ownFestaLabel: string;
  /** Deterministic "now" for tests; the page passes the request instant. */
  now?: Date;
  /** Day rail + time-of-day filters on the primary edition (main programme only). */
  showControls?: boolean;
}

export interface FestaMajorProgrammeControlsProps {
  days: FestaMajorDayRailOption[];
  hasSlots: boolean;
  programmeAnchorId: string;
  children: ReactNode;
}

export interface FestaMajorActBlockProps {
  citySlug: string;
  festaLabel: string;
  year: number;
  festaDay: string;
  /** The `#festa-<slug>-<day>` anchor the programme link targets. */
  dayAnchorId: string;
  editionStart?: string;
  editionEnd?: string;
  editionTotalActs?: number;
  /** Total acts on the festa day, before the 5-act slice. */
  dayTotalActs?: number;
  acts: FestaMajorAct[];
  currentActId: string;
  locale: AppLocale;
  report: EventReportLinkProps;
}

export interface FestaMajorTownGridProps {
  groups: [string, FestaMajorTownSummary[]][];
  locale: AppLocale;
  /** Madrid YYYY-MM-DD; detects wrapped next-year months and ended reference editions. */
  today: string;
  /** Heading level of the month headings. */
  headingLevel: "h2" | "h3";
  /** Gives each month section its `#mes-MM` id (once per page). */
  monthAnchors?: boolean;
  /** Adds each town's comarca; off on a comarca's own page. Default true. */
  showRegion?: boolean;
}

export interface FestaMajorDirectoryProps {
  calendar: FestaMajorCalendar;
  locale: AppLocale;
  today: string;
  showRegion?: boolean;
  calendarTitle?: string;
}

export interface FestaMajorSpotlightProps {
  title: string;
  towns: FestaMajorTownSummary[];
  locale: AppLocale;
  today: string;
  showRegion?: boolean;
  testId?: string;
}

export interface FestaMajorStatsProps {
  townCount: number;
  weekendCount: number;
  upcomingCount: number;
  locale: AppLocale;
}

export interface FestaMajorFestaListProps {
  festes: FestaMajorFestaLink[];
  townSlug: string;
  currentYear: number;
  locale: AppLocale;
  title: string;
  ownFestaLabel: string;
  /** Festas needed to render the list at all (2 for festes, 1 for barris). */
  minCount?: number;
}

export interface FestaMajorPreviousYearProps {
  title: string;
  linkLabel: string;
  editions: FestaMajorEditionSummary[];
  townSlug: string;
  year: number;
  locale: AppLocale;
  ownFestaLabel: string;
}

export interface FestaMajorPageViewProps {
  data: FestaMajorPageData;
  locale: AppLocale;
  /** Deterministic "now" for tests; the server defaults to new Date() after connection(). */
  now?: Date;
}

export interface FestaMajorActTimeProps {
  startTime?: string | null;
  endTime?: string | null;
  dimmed?: boolean;
  consultLabel: string;
  untilText: (time: string) => string;
}

export interface FestaMajorSingleEventCardProps {
  act: import("./festa-major").FestaMajorAct;
  officialUrl?: string | null;
  /** Madrid YYYY-MM-DD; the act page link only renders while the act is live. */
  today: string;
  locale: AppLocale;
}

export interface FestaMajorLinkListProps {
  title: string;
  links: { href: string; label: string }[];
}

export interface FestaMajorHubLinkProps {
  citySlug: string;
  cityName: string;
}

export interface HubLinkProps {
  href: string;
  label: string;
  analyticsEventName: string;
}

export interface NextEditionLinkProps {
  event: import("./event").NextEditionQuery;
  locale: AppLocale;
}

export type PublishFestaMode = "single" | "multi";

/** One editable act row of the multi-act festa publish form. */
export interface PublishFestaActDraft {
  /** Stable React key for the row. */
  id: string;
  title: string;
  date: string;
  startTime: string;
  endTime: string;
  location: string;
  description: string;
}

export interface PublishFestaSectionProps {
  form: import("./event").FormData;
  handleFormChange: <K extends keyof import("./event").FormData>(
    name: K,
    value: import("./event").FormData[K],
  ) => void;
  handleTownChange: (town: import("./common").Option | null) => void;
  cityOptions: import("./common").Option[];
  /** town value → its region Option, for the shared regionId. */
  cityToRegionOptionMap: Record<string, import("./common").Option>;
  categoryOptions: import("./common").Option[];
  isAuthenticated: boolean;
  isProfileIncomplete: boolean;
  disabled?: boolean;
  /** Fires whenever the single/multi toggle flips, so the form can hide itself. */
  onModeChange: (mode: PublishFestaMode) => void;
  /** Sign-in / complete-profile CTA for the multi-act auth guard. */
  onAuthCta: () => void;
  authCtaLabel: string;
}

export interface FestivityHubLinkProps {
  /** Backend event_festivity slugs: a link per collection page it belongs to. */
  festivitySlugs?: readonly string[];
}

export interface FestivityActListProps {
  title: string;
  intro?: string;
  items: FestivityListItem[];
  locale: AppLocale;
  /** Which directory section the list feeds: "pending" renders a card grid, "past" a foldable details. */
  section: "pending" | "past";
  /** Opens the past `<details>` on load (no upcoming or pending items). */
  defaultOpen?: boolean;
  /** Mutes the rows: events that are over. */
  muted?: boolean;
}

/** One compact directory row shared by the pending and past lists. */
export interface FestivityActRowProps {
  item: FestivityListItem;
  locale: AppLocale;
  section: "pending" | "past";
  muted?: boolean;
}

/** Left-aligned hub header: breadcrumb trail minus the current page, title, lead, live stats. */
export interface HubHeaderProps {
  breadcrumbs: BreadcrumbItem[];
  title: string;
  lead?: string;
  stats?: ReactNode;
}

export interface DirectoryFilterBarProps {
  regions: DirectoryRegionOption[];
  totalUpcoming: number;
  totalPending: number;
  totalPast: number;
  /** Shows the "Quan" pills; off when there are no upcoming dates to filter. */
  showWhenFilter?: boolean;
  /** Month rail options (festes majors hubs); replaces the sticky controls row. */
  months?: DirectoryMonthOption[];
  children: ReactNode;
}

export interface DirectoryMonthRailProps {
  months: DirectoryMonthOption[];
  /** Live counts per two-digit month, updated as filters run. */
  counts: Record<string, number>;
  ariaLabel: string;
}

export interface FestivityPageViewProps {
  slug: FestivitySlug;
}

export interface CardImagePreloadProps {
  events: ListEvent[];
}

export interface ImagePreloadProps {
  image: string;
  context: ImageSizeContext;
  cacheKey?: string;
}

export interface ThumbnailProps {
  image?: string;
  /** Names the row; its initial fills the tile when there's no image. */
  label: string;
  muted?: boolean;
}
