import type { CSSProperties, LiHTMLAttributes } from "react";
import type { LinkProps } from "next/link";
import { CategorySummaryResponseDTO } from "types/api/category";
import { EventSummaryResponseDTO, ListEvent } from "types/api/event";
import type { CalendarUrls } from "types/calendar";
import type { AppLocale } from "types/i18n";
import type {
  CLSMetricWithAttribution,
  FCPMetricWithAttribution,
  INPMetricWithAttribution,
  LCPMetricWithAttribution,
  TTFBMetricWithAttribution,
} from "web-vitals/attribution";

export interface Option {
  label: string;
  value: string;
  placeType?: PlaceType;
  latitude?: number;
  longitude?: number;
}

export interface ByDateOption {
  value: string;
  labelKey: string;
}

/**
 * Date range shortcuts that compute from/to dates client-side.
 * Unlike ByDateOption (which maps to URL segments handled by the backend API),
 * these shortcuts generate explicit from/to query params.
 */
export interface DateRangeShortcut {
  /** i18n label key under Config.ByDates */
  labelKey: string;
  /** Computes { from, to } as YYYY-MM-DD strings */
  getRange: () => { from: string; to: string };
}

// Type guard for Option (centralized for reuse in forms)
export function isOption(obj: unknown): obj is Option {
  return !!obj && typeof obj === "object" && "value" in obj && "label" in obj;
}

export interface Location {
  lat: number;
  lng: number;
}

// Legacy category unions removed in favor of backend DTOs

export interface CalendarOption {
  name: string;
  url?: string;
  icon: string;
  download?: string;
}

export type DeleteReason =
  | "not-exist"
  | "duplicated"
  | "offensive"
  | "others"
  | null;

// Removed duplicate/unused EventProps (conflicted with types/event)

export interface NetworkInformation {
  downlink?: number;
  effectiveType?: "slow-2g" | "2g" | "3g" | "4g";
  saveData?: boolean;
}

// Google Analytics types
export type MetricWithAttribution =
  | CLSMetricWithAttribution
  | FCPMetricWithAttribution
  | INPMetricWithAttribution
  | LCPMetricWithAttribution
  | TTFBMetricWithAttribution;

export interface WindowWithGtag extends Window {
  gtag: (...args: unknown[]) => void;
  dataLayer: unknown[];
}

export interface UseOnScreenOptions extends IntersectionObserverInit {
  freezeOnceVisible?: boolean;
}

export interface PageData {
  metaTitle: string;
  metaDescription: string;
  title: string;
  subTitle: string;
  canonical: string;
  notFoundTitle: string;
  notFoundDescription: string;
}

export interface GeneratePagesDataProps {
  currentYear?: string | number;
  place?: string;
  byDate?: ByDateOptions;
  placeTypeLabel?: PlaceTypeAndLabel;
  category?: string;
  categoryName?: string;
  search?: string;
}

export interface PlaceTypeAndLabel {
  type: PlaceType;
  label: string;
  /** Parent region label (only for cities) */
  regionLabel?: string;
  /** Parent region slug (only for cities) - used for breadcrumb URLs */
  regionSlug?: string;
}

/** Where a long event description starts clamped behind "Llegeix més". */
export type DescriptionFold = "none" | "mobile" | "all";

export type ByDateOptions = "avui" | "dema" | "setmana" | "cap-de-setmana" | "";
export type PlaceType = "region" | "town" | "";

export type Href = `/${string}`;

// Unified NavigationItem interface for both UI and SEO use cases
export interface NavigationItem {
  name: string;
  href?: Href; // UI navigation (preferred for ActiveLink)
  url?: string; // SEO structured data (fallback if href not provided)
  current?: boolean; // UI navigation state
}

export interface SocialLinks {
  web: string;
  whatsapp: string;
  instagram: string;
  twitter: string;
  telegram: string;
  facebook: string;
  threads: string;
  bluesky: string;
  linkedin: string;
  tiktok?: string;
  mastodon: string;
  github: string;
  [key: string]: string | undefined;
}

/** Metadata for a social profile rendered in Footer and CommunityStrip. */
export interface SocialProfileMeta {
  platform: Exclude<keyof SocialLinks, "web" | number>;
  label: string;
  relExtra?: string;
}

/** SVG icon data for a social platform (viewBox + path). */
export interface SocialIconData {
  viewBox: string;
  path: string;
}

/** Props for the SocialIcon component. */
export interface SocialIconProps {
  platform: string;
  className?: string;
}

export interface FetchedData {
  content?: ListEvent[];
  noEventsFound?: boolean;
  allEventsLoaded?: boolean;
}

export interface RenderButtonProps {
  text: string;
  enabled: string | boolean | undefined;
  onClick: () => void;
  handleOpenModal: () => void;
  scrollToTop: () => void;
}

// Props for restaurant promotion info modal component
export interface PromotionInfoModalProps {
  open: boolean;
  setOpen: (open: boolean) => void;
}

export interface GeolocationPosition {
  coords: {
    latitude: number;
    longitude: number;
    accuracy: number;
    altitude: number | null;
    altitudeAccuracy: number | null;
    heading: number | null;
    speed: number | null;
  };
  timestamp: number;
}

export interface GroupedOption {
  label: string;
  options: Option[];
}

export interface GeolocationError {
  code: number;
  message: string;
}

export interface ImgDefaultProps {
  title: string;
  location?: string;
  region?: string;
  date?: string;
}

export interface MetaProps {
  title: string;
  description: string;
  canonical: string;
  image?: string;
  preload?: string;
}

export type AdStatus = "unfilled" | "filled";

export interface GoogleAdsenseContainerProps {
  id: string;
  style?: CSSProperties;
  layout?: "horizontal" | "vertical" | "in-article" | "in-feed";
  format?: "auto" | "rectangle" | "vertical" | "horizontal";
  responsive?: boolean;
  slot: string;
  setDisplayAd?: (display: boolean) => void;
  adClient?: string;
}

export interface AdArticleProps {
  isDisplay?: boolean;
  slot: string;
}

export interface AdContentProps {
  children: React.ReactNode;
}

export type DateString = string | Date;

export interface PastEventBannerProps {
  temporalStatus: import("./event-status").EventTemporalStatus;
  cityName?: string;
  regionName?: string;
  explorePlaceHref: string;
  exploreCategoryHref: string;
  primaryCategorySlug?: string | null;
}

export interface CalendarAnalyticsContext {
  eventId?: string;
  eventSlug?: string;
  categorySlug?: string;
  placeSlug?: string;
}

/** Event data the calendar menu needs; built by `buildCalendarEventData`. */
export interface CalendarEventData {
  title: string;
  description: string;
  location: string;
  startDate: DateString;
  endDate?: DateString | null;
  canonical: string;
  /** Event identifiers for add_to_calendar GA4 tracking. */
  analytics?: CalendarAnalyticsContext;
}

export interface AddToCalendarProps {
  /** One object, not spread props: the page's two menus share it, so the RSC payload sends the description once. */
  calendar: CalendarEventData;
  /** Button style; the page's main action uses "primary". */
  variant?: CalendarButtonVariant;
  /** 44 px icon button; the label becomes its accessible name. */
  iconOnly?: boolean;
  /** Visible "Calendari" for tight rows; the full label stays the accessible name. */
  shortLabel?: boolean;
  /** Stretch the button to its container (sidebar card). */
  fullWidth?: boolean;
  /** "above-end" opens the menu upwards, aligned to the right edge of the nearest positioned ancestor (bottom action bar). */
  placement?: CalendarListPlacement;
  /** Sent as GA `source` with add_to_calendar_view / add_to_calendar. */
  source?: string;
  onOpen?: () => void;
}

export type CalendarButtonVariant = "primary" | "outline" | "neutral";

export type CalendarListPlacement = "below" | "above-end";

export interface CalendarButtonProps {
  onClick: React.MouseEventHandler<HTMLButtonElement>;
  open?: boolean;
  label: string;
  /** Visible text when it differs from the accessible `label`. */
  visibleLabel?: string;
  variant?: CalendarButtonVariant;
  iconOnly?: boolean;
  fullWidth?: boolean;
}

export interface CalendarProviderLabels {
  google: string;
  outlook: string;
  other: string;
  ariaAdd: string;
}

export interface ArticleLabels {
  el: string;
  la: string;
  l: string;
  els: string;
  les: string;
}

export type CatalanArticle = keyof ArticleLabels;
/** Singular articles an institution name takes ("l'Ajuntament", "el Museu", "la Biblioteca"). */
export type InstitutionArticle = Exclude<CatalanArticle, "els" | "les">;
/** How a name attaches to copy: "of" (de/del/d') or "by" (per/pel). */
export type NameRelation = "of" | "by";

/** "in" → a/en/in, "of" → de/de/of, "from" → des de/desde/from. */
export type PlaceRelation = "in" | "of" | "from";

export type PlacePhraseType = PlaceType | "general";

/** What a Catalan "de" phrase names: a place, or a category ("de música"). */
export type CatalanPhraseType = PlacePhraseType | "category";

/** Message placeholders for one place: "al Masnou", "del Masnou", "des del Masnou". */
export type PlacePhrases = Record<"placeIn" | "placeOf" | "placeFrom", string>;

/** "al Masnou" → { preposition: "al", place: "Masnou" }. */
export interface PlacePhraseParts {
  preposition: string;
  place: string;
}

export interface PrepositionLabels {
  a: string;
  al: string;
  als: string;
  aLa: string;
  aLes: string;
  aL: string;
  de: string;
  del: string;
  dels: string;
  deLa: string;
  deLes: string;
  deL: string;
  per: string;
  pel: string;
  perLa: string;
}

export type CategorySeoSlug =
  keyof IntlMessages["Partials"]["GeneratePagesData"]["categories"];

export interface StringHelperLabels {
  articles: ArticleLabels;
  prepositions: PrepositionLabels;
  capitalizePrepositions: string[];
  /** Lowercased place names that never take an article ("a Osona"). */
  articlelessPlaces: string[];
  feminineExceptions: string[];
  masculineExceptions: string[];
  /** Institution head nouns and the article they take ("ajuntament" → l'). */
  institutionArticles: Record<string, InstitutionArticle>;
}

export interface EventCopySentenceLabels {
  dateRange: string;
  dateSingle: string;
  sentence: string;
  timeSuffix: string;
  timeSuffixRange: string;
  placeSuffix: string;
}

export interface EventCopyLabels {
  sentence: EventCopySentenceLabels;
}

export interface OpeningHoursLabels {
  openNow: string;
  closesAt: string;
  closedNow: string;
  opensAt: string;
  unknown: string;
  overnight: string;
  inferred: string;
  confirmed: string;
  openConfirmed: string;
  openProbable: string;
  closed: string;
  unconfirmed: string;
}

export interface CalendarListProps {
  onClick: () => void;
  getUrls: () => CalendarUrls;
  title: string;
  labels: CalendarProviderLabels;
  placement?: CalendarListPlacement;
  source?: string;
  analytics?: CalendarAnalyticsContext;
}

export interface CardProps {
  event: ListEvent;
  isLoading?: boolean;
  isPriority?: boolean;
  initialIsFavorite?: boolean;
  /** Card title level: `h2` directly under the page `<h1>`, else `h3` */
  headingLevel?: "h2" | "h3";
  /** 1-based slot in the list for click analytics (no visible number). */
  analyticsPosition?: number;
}

export interface CardShareButtonProps {
  slug: string;
  url?: string; // If provided, used as share URL. Otherwise defaults to `${siteUrl}/e/${slug}`.
  categorySlug?: string;
  placeSlug?: string;
}

export interface CustomIconProps {
  bgStyle?: CSSProperties;
  iconFillColor?: string;
  size?: number;
  round?: boolean;
  className?: string;
}

export interface EventsAroundAnalyticsContext {
  placeSlug?: string;
  categorySlug?: string;
}

export interface EventsAroundProps {
  events: EventSummaryResponseDTO[];
  title?: string;
  /** GA4 click event for cards in this row (defaults to `select_event`). */
  analyticsEventName?: string;
  /** When set, seen cards in this carousel report `view_item_list` under this list name. */
  analyticsListName?: string;
  /** Page/section place and category slugs attached to `view_item_list`. */
  analyticsContext?: EventsAroundAnalyticsContext;
}

export interface EventsAroundSectionProps extends EventsAroundProps {
  /** The parent is padded with `px-section-x`: let the row scroll through that padding so the first card lines up with the heading. */
  bleed?: boolean;
}

export interface EventsAroundServerProps extends EventsAroundProps {
  usePriority?: boolean;
  showJsonLd?: boolean;
  jsonLdId?: string;
  analyticsCategory?: string;
}

export interface BaseLayoutProps {
  children: React.ReactNode;
}

/** Any item the shared card grid can lay out; ads span the full row. */
export interface ListItem {
  id?: string;
  isAd?: boolean;
}

export interface ListItemProps
  extends Omit<LiHTMLAttributes<HTMLLIElement>, "className"> {
  className?: string;
  [key: `data-${string}`]: string | number | boolean | undefined;
}

export interface ListProps<T extends ListItem = ListEvent> {
  events: T[];
  children: (event: T, index: number) => React.ReactElement;
  /** Optional full-width slot inserted into the grid after `inlineSlotAfterIndex`. */
  inlineSlot?: React.ReactNode;
  /** 0-based index after which `inlineSlot` renders (clamped to the last item). */
  inlineSlotAfterIndex?: number;
  /** Extra props (e.g. data-* filters, hidden) merged onto each item's `<li>`. */
  getItemProps?: (event: T, index: number) => ListItemProps | undefined;
}

export interface ViewCounterProps {
  visits: number;
  hideText?: boolean;
  /** Localized label for full-text mode (e.g. "10 visites"). Required when hideText is false. */
  visitsLabel?: string;
}

// Removed unused MyErrorProps based on current app error boundaries

export interface TeamMember {
  name: string;
  role: string;
  title: string;
  image: string;
  linkedin: string;
}

export type DateRange = { from: Date; until: Date };

export interface RssEvent {
  id: string;
  title: string;
  slug: string;
  nameDay: string;
  formattedStart: string;
  location: string;
  town: string;
  region: string;
  startDate: string;
  imageUrl?: string;
}

// Generic query-string record used by route-handler pages that accept
// Next.js's `searchParams` prop. Declared here (not inline) so reviews
// don't flag it as an inline union type.
export type RouteSearchParams = Record<string, string | string[] | undefined>;

// Utility function to safely construct a PlaceTypeAndLabel from any input
export function makePlaceTypeAndLabel(
  type: string,
  label: string,
  regionLabel?: string,
): PlaceTypeAndLabel {
  const allowedTypes: PlaceType[] = ["region", "town", ""];
  return {
    type: allowedTypes.includes(type as PlaceType) ? (type as PlaceType) : "",
    label,
    regionLabel,
  };
}

export interface ImageComponentProps {
  title: string;
  image?: string;
  className?: string;
  priority?: boolean;
  fetchPriority?: "high" | "auto" | "low";
  alt?: string;
  location?: string;
  region?: string;
  date?: string;
  quality?: number;
  cacheKey?: string;
}

/** Component usage context for image sizing */
export type ImageSizeContext =
  | "card"
  | "hero"
  | "list"
  | "detail"
  | "featured"
  | "row"
  | "thumb";

/** URLs generated by buildPictureSourceUrls for <picture> element format fallback */
export interface PictureSourceUrls {
  webp: string;
  fallback: string;
}

/**
 * Responsive srcSet strings with width descriptors for <picture> element.
 * Each format contains comma-separated "url Xw" entries enabling the browser
 * to select the right width based on the `sizes` attribute.
 */
export interface ResponsivePictureSourceUrls extends PictureSourceUrls {
  /** WebP srcSet with width descriptors, e.g. "url1 500w, url2 800w, url3 1200w" */
  webpSrcSet: string;
}

/**
 * Image optimization options for the proxy
 * Use getOptimalImageQuality() and getOptimalImageWidth() for context-appropriate values
 */
export interface ImageProxyOptions {
  /** Target width in pixels */
  width?: number;
  /** Quality 1-100 (use getOptimalImageQuality() for recommended values) */
  quality?: number;
  /** Output format override (avif, webp). Bypasses Accept header detection. */
  format?: "avif" | "webp";
}

export interface ActiveLinkProps extends Omit<LinkProps, "href"> {
  children: React.ReactNode;
  activeLinkClass?: string;
  className?: string;
  href?: Href;
  rel?: string;
}

export interface ActiveLinkAnchorProps extends Omit<ActiveLinkProps, "href"> {
  href: string;
  isActive: boolean;
}

// Generic Badge component props used across UI
export interface BadgeProps {
  href?: string;
  className?: string;
  variant?: "outline" | "solid";
  onClick?: () => void;
  ariaLabel?: string;
  /** Marks the chip for the current page */
  ariaCurrent?: "page";
  children?: React.ReactNode;
  ref?: React.Ref<HTMLSpanElement>;
  [key: `data-${string}`]: string | undefined;
}

export interface ButtonProps extends React.ComponentProps<"button"> {
  variant?:
    | "neutral"
    | "primary"
    | "muted"
    | "outline"
    | "solid"
    | "category"
    | "ghost";
  hasIcon?: boolean;
}

// Hook return types
export interface UseCategoriesReturn {
  categories: CategorySummaryResponseDTO[];
  isLoading: boolean;
  error: Error | null;
  getCategoryById: (id: number) => CategorySummaryResponseDTO | null;
  getCategoryBySlug: (slug: string) => CategorySummaryResponseDTO | null;
  refetch: () => Promise<void>;
}

export interface QualityOptions {
  isPriority?: boolean;
  isExternal?: boolean;
  networkQuality?: number;
  customQuality?: number;
}

export type QualityPreset =
  | "LCP_EXTERNAL"
  | "EXTERNAL_HIGH"
  | "EXTERNAL_STANDARD"
  | "INTERNAL_HIGH"
  | "INTERNAL_STANDARD"
  | "NETWORK_SLOW"
  | "NETWORK_FAST"
  | "EMERGENCY";

export interface ImagePerformanceMetrics {
  loadTime: number;
  size: number;
  src: string;
  networkType?: string;
  quality: number;
}

export interface PreloadOptions {
  priority?: boolean;
  sizes?: string;
  quality?: number;
  fetchPriority?: "high" | "low" | "auto";
}

export interface GoogleAnalyticsEvent {
  [key: string]: unknown;
}

/** An event's first category and its town (else region) slug, "" when missing. */
export interface EventAnalyticsSlugs {
  categorySlug: string;
  placeSlug: string;
}

// Opening hours formatting options (shared between utils and UI)
export interface FormatOpeningHoursOptions {
  locale?: string;
  now?: Date; // override for deterministic tests
}

// SEO and structured data types
export interface BreadcrumbItem {
  name: string;
  url: string;
}

export interface WebPageOptions {
  title: string;
  description: string;
  url: string;
  breadcrumbs?: BreadcrumbItem[];
  isPartOf?: string;
  mainContentOfPage?: Record<string, unknown>;
  locale?: AppLocale;
  /** SEO: For city pages, the parent region (comarca) this place is contained in */
  containedInPlace?: {
    name: string;
    url: string;
  };
  /** SEO: CSS selectors identifying speakable content (Schema.org SpeakableSpecification) */
  speakableCssSelectors?: string[];
}

export interface CollectionPageOptions {
  title: string;
  description: string;
  url: string;
  breadcrumbs?: BreadcrumbItem[];
  mainEntity?: Record<string, unknown>;
  locale?: AppLocale;
}

// E2E test component props
export interface ClientTestProps {
  initialEvents: EventSummaryResponseDTO[];
  place: string;
  category?: string;
  date?: string;
}

// Sitemap component props
export interface SitemapLayoutProps {
  children: React.ReactNode;
  testId?: string;
}

export interface SitemapBreadcrumbProps {
  items: BreadcrumbItem[];
  /** Link the last item too (hubs pass the trail minus the current page). */
  linkLast?: boolean;
}

// PlacePageShell JSON-LD script type
export interface JsonLdScript {
  id: string;
  data: unknown;
}

// lib/context/external-store.ts: state a root provider shares without changing
// its context value (see that file for why).
export interface ExternalStore<T> {
  get(): T;
  getInitial(): T;
  set(next: T): void;
  subscribe(listener: () => void): () => void;
}

export type HomepageCurationTier = 1 | 2 | 3;

export interface HomepageCuratedCategorySection<TEvent = unknown> {
  key: string;
  categoryName: string;
  categorySlug: string;
  events: TEvent[];
}

export interface HomepageCuratedSelection<TEvent = unknown> {
  popularEvents: TEvent[];
  categorySections: HomepageCuratedCategorySection<TEvent>[];
  orderedEvents: TEvent[];
}

export interface HomepageTerritoryItem {
  readonly slug: string;
  readonly label: string;
  readonly type: Exclude<PlaceType, "">;
  readonly scopeKey: "capital" | "comarca";
}
