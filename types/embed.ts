import type { AppLocale } from "./i18n";
import type { PlaceResponseDTO } from "./api/place";
import type { CategorySummaryResponseDTO } from "./api/category";

export type EmbedThemeMode = "auto" | "light" | "dark";
export type EmbedLayout = "list" | "cards" | "compact";
export type EmbedDateFilter =
  | "all"
  | "avui"
  | "dema"
  | "setmana"
  | "cap-de-setmana";
export type EmbedFontFamily = "sans" | "serif" | "mono";
export type EmbedRadius = "none" | "sm" | "md" | "lg";

export interface EmbedConfig {
  place: string;
  locale: AppLocale;
  category: string;
  byDate: EmbedDateFilter;
  freeOnly: boolean;
  limit: number;
  layout: EmbedLayout;
  theme: EmbedThemeMode;
  accent: string | null;
  bg: string | null;
  surface: string | null;
  text: string | null;
  radius: EmbedRadius;
  font: EmbedFontFamily;
  title: string | null;
  showImages: boolean;
  showCategory: boolean;
  showHeader: boolean;
  showFooter: boolean;
  utmSource: string | null;
}

export interface ResolvedEmbedPalette {
  mode: "light" | "dark";
  accent: string;
  accentFg: string;
  accentText: string;
  accentSoft: string;
  bg: string;
  surface: string;
  surfaceHover: string;
  text: string;
  muted: string;
  border: string;
  borderSubtle: string;
}

export interface DetectedSitePlace {
  slug: string;
  name: string;
}

export interface DetectedSiteBrand {
  siteUrl: string;
  hostname: string;
  siteTitle: string | null;
  locale: AppLocale | null;
  theme: "light" | "dark";
  accent: string | null;
  accentCandidates: string[];
  bg: string | null;
  text: string | null;
  radius: EmbedRadius;
  font: EmbedFontFamily;
  detectedPlace: DetectedSitePlace | null;
}

export interface DetectSiteErrorResponse {
  error: string;
  code?: "invalid_url" | "blocked_host" | "fetch_failed" | "rate_limited";
}

export interface EmbedSnippetResult {
  widgetUrl: string;
  canonicalPlaceUrl: string;
  scriptSnippet: string;
  iframeSnippet: string;
  recommendedHeight: number;
}

export interface EmbedBuilderProps {
  places: PlaceResponseDTO[];
  categories: CategorySummaryResponseDTO[];
  siteOrigin: string;
  initialLocale: AppLocale;
}

export interface EmbedWidgetCopy {
  defaultTitle: string;
  subtitleCount: string;
  fallbackSubtitle: string;
  viewAllLabel: string;
  emptyTitle: string;
  emptySubtitle: string;
  poweredByPrefix: string;
}

export interface SiteBrandExtractionInput {
  siteUrl: string;
  hostname: string;
  html: string;
  cssTexts: string[];
  places: PlaceResponseDTO[];
}

export interface ParsedHtmlSignals {
  locale: AppLocale | null;
  title: string | null;
  metas: Map<string, string>;
  stylesheets: string[];
  inlineCss: string;
  inlineStyleAttrs: string[];
  headings: string;
  bodyText: string;
}

export interface ScannedCssRule {
  selector: string;
  body: string;
}

export interface EmbedRgb {
  r: number;
  g: number;
  b: number;
}

export type EmbedDetectErrorCode =
  | "invalid_url"
  | "blocked_host"
  | "fetch_failed"
  | "rate_limited";

export interface DetectSiteOptions {
  isExample?: boolean;
}

export interface UseDetectSiteBrandResult {
  detectSite: (
    url: string,
    options?: DetectSiteOptions
  ) => Promise<DetectedSiteBrand | null>;
  isDetecting: boolean;
  detectedBrand: DetectedSiteBrand | null;
  errorCode: EmbedDetectErrorCode | null;
  resetDetection: () => void;
}

export interface EmbedSiteDetectorProps {
  isDetecting: boolean;
  detectedBrand: DetectedSiteBrand | null;
  errorCode: EmbedDetectErrorCode | null;
  selectedAccent: string | null;
  onDetect: (url: string, options?: DetectSiteOptions) => Promise<void>;
  onSelectSwatch: (hex: string) => void;
  onReset: () => void;
}

export interface EmbedPlaceAutocompleteProps {
  places: PlaceResponseDTO[];
  value: string;
  onChange: (slug: string) => void;
  inputId: string;
}

export interface EmbedPreviewPanelProps {
  config: EmbedConfig;
  siteOrigin: string;
  iframeTitle: string;
  detectedHostname: string | null;
}

export type EmbedMountMode = "container" | "script";

export interface EmbedPingPayload {
  host: string;
  place: string;
  layout: EmbedLayout;
  theme: EmbedThemeMode;
  locale: AppLocale;
  mode: EmbedMountMode;
}

export interface EmbedHostUsage {
  host: string;
  impressions: number;
  places: string[];
  lastSeen: string;
}

export interface EmbedPlaceUsage {
  place: string;
  impressions: number;
}

export interface EmbedDailyUsage {
  date: string;
  impressions: number;
  uniqueHosts: number;
}

export interface EmbedStatsResponse {
  windowDays: number;
  totalImpressions: number;
  uniqueHosts: number;
  hosts: EmbedHostUsage[];
  topPlaces: EmbedPlaceUsage[];
  daily: EmbedDailyUsage[];
  redisAvailable: boolean;
}

export interface PlaceEmbedCtaProps {
  place: string;
  placeType: "region" | "town" | "";
  placeLabel: string;
}
