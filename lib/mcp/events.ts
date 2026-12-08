import { createHmac, randomBytes } from "node:crypto";
import { siteUrl } from "@config/index";
import { createKeyedCache } from "@lib/api/cache";
import {
  fetchAllEventPagesExternal,
  fetchEventBySlug,
  fetchEventsExternalResult,
} from "@lib/api/events-external";
import { madridTodayYmd } from "@lib/dates";
import { McpToolError } from "@lib/mcp/tool-result";
import { buildOptimizedImageUrl } from "@utils/image-cache";
import { resolveEventWindow } from "@utils/event-window";
import type {
  EventDetailResponseDTO,
  EventSummaryResponseDTO,
} from "types/api/event";
import type { AllEventPages, FetchEventsParams } from "types/event";
import type {
  McpEventDetail,
  McpEventSummary,
  McpSearchArgs,
  McpSearchResult,
} from "types/mcp";

export const MCP_EVENTS_CACHE_TTL_MS = 300_000;
export const MCP_EVENTS_CACHE_MAX_ENTRIES = 20;
export const MCP_EVENTS_MAX_EVENTS = 1000;
export const MCP_EVENTS_MAX_REQUESTS = 4;
export const MCP_EVENTS_TIMEOUT_MS = 8000;

const UNAVAILABLE = "The events service is temporarily unavailable. Try again in a moment.";

const rangeCache = createKeyedCache<AllEventPages>(MCP_EVENTS_CACHE_TTL_MS, {
  maxEntries: MCP_EVENTS_CACHE_MAX_ENTRIES,
  globalKey: "mcp:events:range",
});
// The key never leaves memory, so the search text cannot be read back from a
// cache key. Next bundles each route separately, so the key lives on
// globalThis to keep one shared secret per process.
const RANGE_CACHE_KEY_SYMBOL = Symbol.for("esdeveniments.mcp.events.rangeKey");
function getRangeCacheKey(): Buffer {
  const store = globalThis as typeof globalThis & {
    [RANGE_CACHE_KEY_SYMBOL]?: Buffer;
  };
  return (store[RANGE_CACHE_KEY_SYMBOL] ??= randomBytes(32));
}

function toImage(
  imageUrl: string | null,
  cacheKey: string | undefined,
  width: number,
): string | null {
  if (!imageUrl) return null;
  const url = buildOptimizedImageUrl(imageUrl, cacheKey, { width, format: "webp" });
  if (!url || !url.startsWith("/") || url.startsWith("//")) return null;
  return `${siteUrl}${url}`;
}

function toSummary(event: EventSummaryResponseDTO, imageWidth: number): McpEventSummary {
  const eventWindow = resolveEventWindow(event);
  return {
    id: event.id,
    slug: event.slug,
    title: event.title,
    url: `${siteUrl}/e/${event.slug}`,
    startDate: eventWindow ? eventWindow.startDay : event.startDate,
    startTime: eventWindow ? eventWindow.startTime : event.startTime,
    endDate: eventWindow ? eventWindow.endDay : event.endDate,
    endTime: eventWindow ? eventWindow.endTime : event.endTime,
    place: event.location,
    city: event.city?.name ?? null,
    region: event.region?.name ?? null,
    categories: event.categories.map((category) => category.name),
    excerpt: event.description.slice(0, 160),
    image: toImage(event.imageUrl, event.hash || event.updatedAt, imageWidth),
    promoted: event.isPromoted,
  };
}

export function toMcpEventSummary(event: EventSummaryResponseDTO): McpEventSummary {
  return toSummary(event, 480);
}

export function toMcpEventDetail(event: EventDetailResponseDTO): McpEventDetail {
  return {
    ...toSummary(event, 800),
    description: event.description.slice(0, 2000),
    price: event.price ?? null,
    coordinates:
      event.locationPrecision === "VENUE" &&
      typeof event.latitude === "number" &&
      typeof event.longitude === "number"
        ? { lat: event.latitude, lon: event.longitude }
        : null,
  };
}

function byStart(a: EventSummaryResponseDTO, b: EventSummaryResponseDTO): number {
  const windowA = resolveEventWindow(a);
  const windowB = resolveEventWindow(b);
  return (
    (windowA?.startDay ?? a.startDate).localeCompare(windowB?.startDay ?? b.startDate) ||
    (windowA?.startTime ?? "99:99").localeCompare(windowB?.startTime ?? "99:99") ||
    a.title.localeCompare(b.title, "ca")
  );
}

async function readRange(query: FetchEventsParams): Promise<AllEventPages> {
  try {
    const { events, complete } = await fetchAllEventPagesExternal(query, {
      maxRequests: MCP_EVENTS_MAX_REQUESTS,
      timeout: MCP_EVENTS_TIMEOUT_MS,
      signal: AbortSignal.timeout(MCP_EVENTS_TIMEOUT_MS),
    });
    const sorted = events.sort(byStart);
    const capped = sorted.length > MCP_EVENTS_MAX_EVENTS;
    return {
      events: capped ? sorted.slice(0, MCP_EVENTS_MAX_EVENTS) : sorted,
      complete: complete && !capped,
    };
  } catch (error) {
    console.error("[mcp] searchEvents range read failed:", error);
    throw new McpToolError(UNAVAILABLE);
  }
}

export async function searchEvents(args: McpSearchArgs): Promise<McpSearchResult> {
  const { place, category, term, free, lat, lon, radiusKm, page, size, from, to } = args;
  const filters = { place, category, term, free, lat, lon, radius: radiusKm };
  const today = madridTodayYmd();

  if (from && to) {
    const query = { ...filters, from, to };
    const key = createHmac("sha256", getRangeCacheKey()).update(JSON.stringify(query)).digest("hex");
    const read = await rangeCache.cache(key, () => readRange(query));
    const total = read.events.length;
    return {
      today,
      range: { from, to },
      total,
      complete: read.complete,
      page,
      size,
      hasMore: (page + 1) * size < total,
      events: read.events
        .slice(page * size, (page + 1) * size)
        .map(toMcpEventSummary),
    };
  }

  const { data } = await fetchEventsExternalResult({ ...filters, page, size });
  if (!data) throw new McpToolError(UNAVAILABLE);
  return {
    today,
    range: null,
    total: data.totalElements,
    complete: true,
    page,
    size,
    hasMore: !data.last,
    events: data.content.map(toMcpEventSummary),
  };
}

export async function getEventForMcp(slug: string): Promise<McpEventDetail | null> {
  try {
    const event = await fetchEventBySlug(slug);
    return event ? toMcpEventDetail(event) : null;
  } catch {
    throw new McpToolError(UNAVAILABLE);
  }
}

export function clearMcpEventsCache(): void {
  rangeCache.clear();
}
