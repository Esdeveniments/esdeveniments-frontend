import { NextRequest, NextResponse } from "next/server";
import * as Sentry from "@sentry/nextjs";
import { getTranslations } from "next-intl/server";
import { getSiteUrl } from "@config/index";
import { fetchPlaceBySlug } from "@lib/api/places";
import { fetchEventsCachedStrict } from "@lib/api/events";
import {
  fetchEventsWithFallback,
  twoWeeksDefaultCached,
} from "@lib/helpers/event-fallback";
import { getDateRangeFromByDate } from "@lib/dates";
import { toLocalDateString } from "@utils/helpers";
import { formatPlacePhrases } from "@utils/string-helpers";
import { getCategoryLabel } from "@utils/category-helpers";
import { DEFAULT_FILTER_VALUE } from "@utils/constants";
import { localizePath } from "@utils/i18n-routing";
import {
  normalizeEmbedLocale,
  parseEmbedSearchParams,
} from "@lib/validation/embed";
import { renderEmbedWidgetHtml } from "@lib/embed/render-widget";
import { applyEmbedCsp } from "@utils/proxy-csp";
import { cdnTag, getCdnHost } from "@lib/cdn/cache-tags";
import type { FetchEventsParams } from "types/event";
import type { PlacePhraseType } from "types/common";

function buildServiceUnavailableResponse(): NextResponse {
  const unavailable = new NextResponse("Service temporarily unavailable", {
    status: 503,
    headers: {
      "Content-Type": "text/plain; charset=utf-8",
      "X-Robots-Tag": "noindex, nofollow",
      "Cache-Control": "no-store",
    },
  });
  applyEmbedCsp(unavailable);
  return unavailable;
}

const WIDGET_OUTAGE_REPORT_INTERVAL_MS = 30_000;
const lastOutageReportAt = new Map<string, number>();

function reportWidgetOutage(
  error: unknown,
  failure: "place_lookup" | "events_fetch",
  place: string,
  locale: string
): void {
  if (process.env.NODE_ENV !== "production") return;
  const now = Date.now();
  const last = lastOutageReportAt.get(failure) ?? 0;
  if (now - last < WIDGET_OUTAGE_REPORT_INTERVAL_MS) return;
  lastOutageReportAt.set(failure, now);

  const errObj =
    error instanceof Error ? error : new Error(String(error ?? failure));
  Sentry.captureException(errObj, {
    tags: {
      route: "/widget/[locale]/[place]",
      failure,
      locale,
    },
    extra: {
      place,
    },
  });
}

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ locale: string; place: string }> }
): Promise<NextResponse> {
  const { locale: rawLocale, place: rawPlace } = await context.params;
  const locale = normalizeEmbedLocale(rawLocale);
  const config = parseEmbedSearchParams(
    request.nextUrl.searchParams,
    rawPlace,
    locale
  );

  const isCatalunya = config.place === "catalunya";
  let placeLookupError: unknown = null;
  let placeLookupFailed = false;
  const [placeDto, tWidget, tCategories] = await Promise.all([
    isCatalunya
      ? Promise.resolve(null)
      : fetchPlaceBySlug(config.place).catch((error) => {
          placeLookupFailed = true;
          placeLookupError = error;
          return null;
        }),
    getTranslations({ locale, namespace: "Components.EmbedWidget" }),
    getTranslations({ locale, namespace: "Config.Categories" }),
  ]);

  if (placeLookupFailed) {
    reportWidgetOutage(placeLookupError, "place_lookup", config.place, locale);
    return buildServiceUnavailableResponse();
  }

  if (!isCatalunya && !placeDto) {
    const notFoundResponse = new NextResponse("Place not found", {
      status: 404,
      headers: {
        "Content-Type": "text/plain; charset=utf-8",
        "X-Robots-Tag": "noindex, nofollow",
        "Cache-Control": "public, max-age=60, s-maxage=300",
      },
    });
    applyEmbedCsp(notFoundResponse);
    return notFoundResponse;
  }

  const placeName = placeDto?.name ?? tWidget("cataloniaName");
  const placeType: PlacePhraseType =
    placeDto?.type === "CITY" ? "town" : "region";
  const { placeIn } = formatPlacePhrases(placeName, placeType, locale);

  const initialParams: FetchEventsParams = {
    page: 0,
    size: config.limit,
    place: isCatalunya ? undefined : config.place,
    category:
      config.category !== DEFAULT_FILTER_VALUE ? config.category : undefined,
    free: config.freeOnly ? true : undefined,
  };

  if (config.byDate !== "all") {
    const dateRange = getDateRangeFromByDate(config.byDate);
    if (dateRange) {
      initialParams.from = toLocalDateString(dateRange.from);
      initialParams.to = toLocalDateString(dateRange.until);
    }
  }

  let result;
  try {
    result = await fetchEventsWithFallback({
      initialParams,
      place: config.place,
      fetcher: fetchEventsCachedStrict,
      regionFallback: {
        enabled: !isCatalunya,
        size: config.limit,
        includeCategory: config.category !== DEFAULT_FILTER_VALUE,
        includeDateRange: false,
      },
      finalFallback: {
        enabled: true,
        place: undefined,
        size: config.limit,
        includeCategory: false,
        includeDateRange: true,
        dateRangeFactory: twoWeeksDefaultCached,
      },
    });
  } catch (error) {
    reportWidgetOutage(error, "events_fetch", config.place, locale);
    return buildServiceUnavailableResponse();
  }

  const siteOrigin = getSiteUrl().replace(/\/+$/, "");
  const events = result.events.slice(0, config.limit);
  const placeUrlPath = isCatalunya ? "/catalunya" : `/${config.place}`;
  const canonicalPlaceUrl = `${siteOrigin}${localizePath(placeUrlPath, config.locale)}`;

  const html = renderEmbedWidgetHtml({
    config,
    events,
    siteOrigin,
    placeUrlPath,
    usedFallback: result.noEventsFound && events.length > 0,
    resolveCategoryLabel: (event) => {
      const primary = event.categories?.[0];
      if (!primary) return null;
      return getCategoryLabel(primary.slug, primary.name, (key) =>
        tCategories(key)
      );
    },
    copy: {
      defaultTitle: tWidget("defaultTitle", { placeIn }),
      subtitleCount:
        events.length > 0
          ? tWidget("subtitleUpcoming", { count: events.length, placeIn })
          : "",
      fallbackSubtitle: tWidget("fallbackSubtitle", { placeIn }),
      viewAllLabel: tWidget("viewAll"),
      emptyTitle: tWidget("emptyTitle", { placeIn }),
      emptySubtitle: tWidget("emptySubtitle"),
      poweredByPrefix: tWidget("poweredBy"),
    },
  });

  const response = new NextResponse(html, {
    status: 200,
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "X-Robots-Tag": "noindex, follow",
      Link: `<${canonicalPlaceUrl}>; rel="canonical"`,
      "Cache-Control":
        "public, max-age=300, s-maxage=1800, stale-while-revalidate=3600",
    },
  });

  const cdnHost = getCdnHost();
  if (cdnHost) {
    response.headers.set(
      "Cache-Tag",
      [cdnTag(cdnHost, "html"), cdnTag(cdnHost, "place", config.place)].join(
        ","
      )
    );
  }

  applyEmbedCsp(response);
  return response;
}
