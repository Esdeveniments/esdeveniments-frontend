import { z } from "zod";
import { DEFAULT_LOCALE, SUPPORTED_LOCALES, type AppLocale } from "types/i18n";
import type {
  EmbedConfig,
  EmbedDateFilter,
  EmbedFontFamily,
  EmbedLayout,
  EmbedRadius,
  EmbedThemeMode,
} from "types/embed";
import { normalizeHexColor } from "@utils/embed-colors";
import { DEFAULT_FILTER_VALUE } from "@utils/constants";
import { localizePath } from "@utils/i18n-routing";

export const EMBED_THEME_MODES: readonly EmbedThemeMode[] = [
  "auto",
  "light",
  "dark",
];

export const EMBED_LAYOUTS: readonly EmbedLayout[] = [
  "list",
  "cards",
  "compact",
];

export const EMBED_DATE_FILTERS: readonly EmbedDateFilter[] = [
  "all",
  "avui",
  "dema",
  "setmana",
  "cap-de-setmana",
];

export const EMBED_FONT_FAMILIES: readonly EmbedFontFamily[] = [
  "sans",
  "serif",
  "mono",
];

export const EMBED_RADII: readonly EmbedRadius[] = ["none", "sm", "md", "lg"];

export const EMBED_MIN_LIMIT = 1;
export const EMBED_MAX_LIMIT = 12;
export const EMBED_DEFAULT_LIMIT = 5;
export const EMBED_MAX_TITLE_LENGTH = 80;

const SLUG_RE = /^[a-z0-9](?:[a-z0-9-]{0,78}[a-z0-9])?$/;
const UTM_HOST_RE = /^[a-z0-9][a-z0-9._-]{0,79}$/;
const PARTNER_HOST_RE =
  /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,24}$/;
const IPV4_RE = /^\d{1,3}(?:\.\d{1,3}){3}$/;
const INTERNAL_HOST_SUFFIXES = [
  ".localhost",
  ".local",
  ".internal",
  ".test",
  ".invalid",
  ".example",
] as const;

export const detectSiteRequestSchema = z.object({
  url: z
    .string()
    .trim()
    .min(3, "URL is required")
    .max(512, "URL is too long"),
});

function normalizedEnum<T extends readonly [string, ...string[]]>(
  values: T,
  fallback: T[number]
) {
  return z
    .preprocess(
      (value) => (typeof value === "string" ? value.trim().toLowerCase() : value),
      z.enum(values)
    )
    .catch(fallback);
}

export const embedPingRequestSchema = z.object({
  host: z.string().trim().max(160).optional(),
  place: z.string().trim().min(1).max(80),
  layout: normalizedEnum(["list", "cards", "compact"] as const, "list"),
  theme: normalizedEnum(["auto", "light", "dark"] as const, "auto"),
  locale: normalizedEnum(["ca", "es", "en"] as const, "ca"),
  mode: normalizedEnum(["container", "script"] as const, "container"),
});

export function sanitizeEmbedPartnerHost(
  raw: string | null | undefined
): string | null {
  if (!raw) return null;
  const cleaned = raw
    .trim()
    .toLowerCase()
    .replace(/^https?:\/\//, "")
    .replace(/[/?#].*$/, "")
    .replace(/:\d+$/, "")
    .replace(/\.+$/, "")
    .replace(/^www\./, "");

  if (!cleaned || cleaned.length > 120) return null;
  if (cleaned === "localhost" || IPV4_RE.test(cleaned)) return null;
  if (
    cleaned === "esdeveniments.cat" ||
    cleaned.endsWith(".esdeveniments.cat")
  ) {
    return null;
  }
  if (INTERNAL_HOST_SUFFIXES.some((suffix) => cleaned.endsWith(suffix))) {
    return null;
  }
  if (!PARTNER_HOST_RE.test(cleaned)) return null;
  return cleaned;
}

export function parseEmbedStatsDays(raw: string | null | undefined): number {
  if (!raw) return 30;
  const parsed = Number.parseInt(raw, 10);
  if (!Number.isFinite(parsed)) return 30;
  return Math.max(1, Math.min(90, parsed));
}

export function normalizeEmbedLocale(raw: string | null | undefined): AppLocale {
  if (!raw) return DEFAULT_LOCALE;
  const candidate = raw.trim().toLowerCase().slice(0, 2);
  return (SUPPORTED_LOCALES as readonly string[]).includes(candidate)
    ? (candidate as AppLocale)
    : DEFAULT_LOCALE;
}

export function sanitizeEmbedSlug(
  raw: string | null | undefined,
  fallback: string
): string {
  if (!raw) return fallback;
  const candidate = raw.trim().toLowerCase();
  return SLUG_RE.test(candidate) ? candidate : fallback;
}

export function sanitizeUtmSource(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const cleaned = raw
    .trim()
    .toLowerCase()
    .replace(/^https?:\/\//, "")
    .replace(/^www\./, "")
    .replace(/[/?#].*$/, "")
    .replace(/[^a-z0-9._-]/g, "");
  if (!cleaned || !UTM_HOST_RE.test(cleaned)) return null;
  return cleaned;
}

function parseBoolParam(
  raw: string | null,
  defaultValue: boolean
): boolean {
  if (raw === null) return defaultValue;
  const lower = raw.trim().toLowerCase();
  if (lower === "1" || lower === "true" || lower === "yes") return true;
  if (lower === "0" || lower === "false" || lower === "no") return false;
  return defaultValue;
}

function parseEnumParam<T extends string>(
  raw: string | null,
  allowed: readonly T[],
  fallback: T
): T {
  if (!raw) return fallback;
  const candidate = raw.trim().toLowerCase();
  return (allowed as readonly string[]).includes(candidate)
    ? (candidate as T)
    : fallback;
}

function parseLimitParam(raw: string | null): number {
  if (!raw) return EMBED_DEFAULT_LIMIT;
  const parsed = Number.parseInt(raw, 10);
  if (Number.isNaN(parsed)) return EMBED_DEFAULT_LIMIT;
  return Math.max(EMBED_MIN_LIMIT, Math.min(EMBED_MAX_LIMIT, parsed));
}

function sanitizeTitleParam(raw: string | null): string | null {
  if (!raw) return null;
  const cleaned = raw.replace(/[\r\n\t]+/g, " ").trim();
  if (!cleaned) return null;
  return cleaned.slice(0, EMBED_MAX_TITLE_LENGTH);
}

export function parseEmbedSearchParams(
  searchParams: URLSearchParams,
  place: string,
  locale: AppLocale
): EmbedConfig {
  const category = sanitizeEmbedSlug(
    searchParams.get("category"),
    DEFAULT_FILTER_VALUE
  );

  return {
    place: sanitizeEmbedSlug(place, "catalunya"),
    locale: normalizeEmbedLocale(locale),
    category,
    byDate: parseEnumParam(
      searchParams.get("date"),
      EMBED_DATE_FILTERS,
      "all"
    ),
    freeOnly: parseBoolParam(searchParams.get("free"), false),
    limit: parseLimitParam(searchParams.get("limit")),
    layout: parseEnumParam(
      searchParams.get("layout"),
      EMBED_LAYOUTS,
      "list"
    ),
    theme: parseEnumParam(
      searchParams.get("theme"),
      EMBED_THEME_MODES,
      "auto"
    ),
    accent: normalizeHexColor(searchParams.get("accent")),
    bg: normalizeHexColor(searchParams.get("bg")),
    surface: normalizeHexColor(searchParams.get("surface")),
    text: normalizeHexColor(searchParams.get("text")),
    radius: parseEnumParam(
      searchParams.get("radius"),
      EMBED_RADII,
      "md"
    ),
    font: parseEnumParam(
      searchParams.get("font"),
      EMBED_FONT_FAMILIES,
      "sans"
    ),
    title: sanitizeTitleParam(searchParams.get("title")),
    showImages: parseBoolParam(searchParams.get("images"), true),
    showCategory: parseBoolParam(searchParams.get("categories"), true),
    showHeader: parseBoolParam(searchParams.get("header"), true),
    showFooter: parseBoolParam(searchParams.get("footer"), true),
    utmSource: sanitizeUtmSource(searchParams.get("host")),
  };
}

export function createDefaultEmbedConfig(
  locale: AppLocale = DEFAULT_LOCALE,
  place = "catalunya"
): EmbedConfig {
  return {
    place,
    locale,
    category: DEFAULT_FILTER_VALUE,
    byDate: "all",
    freeOnly: false,
    limit: EMBED_DEFAULT_LIMIT,
    layout: "list",
    theme: "auto",
    accent: null,
    bg: null,
    surface: null,
    text: null,
    radius: "md",
    font: "sans",
    title: null,
    showImages: true,
    showCategory: true,
    showHeader: true,
    showFooter: true,
    utmSource: null,
  };
}

export function buildEmbedWidgetUrl(origin: string, config: EmbedConfig): string {
  const normalizedOrigin = origin.replace(/\/+$/, "");
  const place = sanitizeEmbedSlug(config.place, "catalunya");
  const params = new URLSearchParams();

  if (config.category && config.category !== DEFAULT_FILTER_VALUE) {
    params.set("category", config.category);
  }
  if (config.byDate !== "all") params.set("date", config.byDate);
  if (config.freeOnly) params.set("free", "1");
  if (config.limit !== EMBED_DEFAULT_LIMIT) {
    params.set("limit", String(config.limit));
  }
  if (config.layout !== "list") params.set("layout", config.layout);
  if (config.theme !== "auto") params.set("theme", config.theme);

  const accent = normalizeHexColor(config.accent);
  const bg = normalizeHexColor(config.bg);
  const surface = normalizeHexColor(config.surface);
  const text = normalizeHexColor(config.text);
  if (accent) params.set("accent", accent);
  if (bg) params.set("bg", bg);
  if (surface) params.set("surface", surface);
  if (text) params.set("text", text);

  if (config.radius !== "md") params.set("radius", config.radius);
  if (config.font !== "sans") params.set("font", config.font);
  if (config.title?.trim()) {
    params.set("title", config.title.trim().slice(0, EMBED_MAX_TITLE_LENGTH));
  }
  if (!config.showImages) params.set("images", "0");
  if (!config.showCategory) params.set("categories", "0");
  if (!config.showHeader) params.set("header", "0");
  if (!config.showFooter) params.set("footer", "0");
  const utmSource = sanitizeUtmSource(config.utmSource);
  if (utmSource) params.set("host", utmSource);

  const query = params.toString();
  const basePath = `${normalizedOrigin}${localizePath(`/embed/${place}`, config.locale)}`;
  return query ? `${basePath}?${query}` : basePath;
}
