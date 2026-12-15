import { NextResponse, type NextRequest } from "next/server";
import { PROXY_LIST_TTL_MS } from "@lib/api/proxy-list";
import { PROFILE_EXISTS_TTL_MS } from "@lib/api/profiles-proxy";
import { NEWS_PAGE_SNAPSHOT_HEADER } from "@lib/api/news-page";
import { gateApiRequest, withApiVersion } from "@utils/api-gate";
import { stripLocalePrefix } from "@utils/i18n-routing";
import { handleCanonicalRedirects } from "@utils/middleware-redirects";
import {
  getAgentRewrite,
  getMarkdownResponse,
  getMarkdownTwinRewrite,
  wantsMarkdown,
} from "@utils/proxy-agent";
import { applyCsp, applyEmbedCsp } from "@utils/proxy-csp";
import {
  getLocaleFromCookie,
  getLocaleRedirect,
  persistLocaleCookie,
} from "@utils/proxy-locale";
import { getLoginEntryRedirect } from "@utils/proxy-login";
import {
  getNewsPaginationRedirect,
  prepareNewsDocument,
} from "@utils/proxy-news";
import { applyPageHeaders } from "@utils/proxy-page-headers";
import {
  getProfileCaseRedirect,
  isMissingProfilePath,
} from "@utils/proxy-profile";
import {
  checkCategory,
  checkPlace,
  isUnroutablePath,
} from "@utils/proxy-place";
import { checkExpiredFestaAct, isEventOutageRequest } from "@utils/proxy-event";
import { EVENT_OUTAGE_WINDOW_MS } from "@lib/api/event-outage";
import { NEWS_RETRY_AFTER_SECONDS } from "@utils/constants";
import { DEFAULT_LOCALE } from "types/i18n";

// Static headers, trust-page redirects and the /openapi.json and
// /.well-known/mcp rewrites live in next.config.js. This file only holds
// per-request logic.
export default async function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;

  const loginRedirect = getLoginEntryRedirect(request);
  if (loginRedirect) return loginRedirect;

  // Multipart allowlist, public-route classification, Origin/CSRF check and
  // backend-key/HMAC verification. See utils/api-gate.ts.
  if (pathname.startsWith("/api/")) {
    return withApiVersion(request, await gateApiRequest(request));
  }

  if (pathname === "/sw.js") {
    const response = NextResponse.next();
    // no-cache (not no-store) so the SW request doesn't block the bfcache.
    response.headers.set(
      "Cache-Control",
      "no-cache, max-age=0, must-revalidate",
    );
    response.headers.set("Service-Worker-Allowed", "/");
    return response;
  }

  const agentRewrite = getAgentRewrite(request);
  if (agentRewrite) return agentRewrite;

  const markdownTwin = getMarkdownTwinRewrite(request);
  if (markdownTwin) return markdownTwin;

  const { locale: localeFromPath, pathnameWithoutLocale } =
    stripLocalePrefix(pathname);
  const pathSegments = pathnameWithoutLocale.split("/").filter(Boolean);
  if (pathSegments[0] === "embed" && pathSegments.length >= 2) {
    const embedLocale = localeFromPath ?? DEFAULT_LOCALE;
    const embedPlaceCheck = await checkPlace(
      request,
      pathnameWithoutLocale,
      localeFromPath,
    );
    if (embedPlaceCheck?.kind === "alias") {
      const response = NextResponse.redirect(embedPlaceCheck.url, 301);
      response.headers.set(
        "Cache-Control",
        `public, max-age=${PROXY_LIST_TTL_MS / 1000}`,
      );
      return response;
    }
    if (embedPlaceCheck?.kind === "missing") {
      return new NextResponse("Not Found", {
        status: 404,
        headers: {
          "Content-Type": "text/plain; charset=utf-8",
          "X-Robots-Tag": "noindex, nofollow",
        },
      });
    }
    const widgetUrl = request.nextUrl.clone();
    widgetUrl.pathname = `/widget/${embedLocale}/${pathSegments[1]}`;
    const embedResponse = NextResponse.rewrite(widgetUrl);
    applyEmbedCsp(embedResponse);
    return embedResponse;
  }

  const localeFromCookie = getLocaleFromCookie(request);

  const localeRedirect = getLocaleRedirect(
    request,
    localeFromPath,
    pathnameWithoutLocale,
    localeFromCookie,
  );
  if (localeRedirect) return localeRedirect;

  // A prefixed path that differs from the cookie updates the cookie.
  const pathLocaleToPersist =
    localeFromPath !== localeFromCookie ? localeFromPath : null;

  const canonicalRedirect =
    handleCanonicalRedirects(request) ??
    getNewsPaginationRedirect(request, pathnameWithoutLocale) ??
    getProfileCaseRedirect(request, pathnameWithoutLocale);
  if (canonicalRedirect) {
    if (pathLocaleToPersist) {
      persistLocaleCookie(canonicalRedirect, pathLocaleToPersist);
    }
    return canonicalRedirect;
  }

  // Both lists are cached for an hour, so this rarely waits on the backend.
  // Profile lookups are cached for a few minutes per username; the festa act
  // check reaches the backend only for old festa major slugs.
  const [placeCheck, categoryRedirectUrl, isMissingProfile, festaActRedirectUrl] =
    await Promise.all([
      checkPlace(request, pathnameWithoutLocale, localeFromPath),
      checkCategory(request, pathnameWithoutLocale, localeFromPath),
      isMissingProfilePath(request, pathnameWithoutLocale),
      checkExpiredFestaAct(request, pathnameWithoutLocale, localeFromPath),
    ]);
  const redirectUrl =
    placeCheck?.kind === "alias"
      ? placeCheck.url
      : placeCheck?.kind === "missing"
        ? null
        : (categoryRedirectUrl ?? festaActRedirectUrl);
  if (redirectUrl) {
    const response = NextResponse.redirect(redirectUrl, 301);
    if (
      redirectUrl === categoryRedirectUrl ||
      placeCheck?.kind === "alias"
    ) {
      // Categories and place slugs derive from Proxy's 1h cached lists (and
      // place aliases can flip across a backend rename migration); cap the
      // browser TTL so a 301 is never cached forever. `private` because it
      // may set the NEXT_LOCALE cookie.
      response.headers.set(
        "Cache-Control",
        `private, max-age=${PROXY_LIST_TTL_MS / 1000}`,
      );
    }
    if (pathLocaleToPersist) {
      persistLocaleCookie(response, pathLocaleToPersist);
    }
    return response;
  }

  if (placeCheck?.kind === "missing" && placeCheck.direct404) {
    return new NextResponse("Not Found", {
      status: 404,
      headers: { "Content-Type": "text/plain; charset=utf-8" },
    });
  }

  // After the redirects and existence checks, so an agent asking for
  // markdown gets the canonical URL and a real 404 for a missing page.
  if (wantsMarkdown(request)) {
    return getMarkdownResponse(
      request,
      pathnameWithoutLocale,
      placeCheck?.kind === "missing" ||
        isMissingProfile ||
        isUnroutablePath(pathnameWithoutLocale),
    );
  }

  const locale = localeFromPath ?? DEFAULT_LOCALE;
  const requestHeaders = new Headers(request.headers);
  requestHeaders.delete(NEWS_PAGE_SNAPSHOT_HEADER);
  requestHeaders.set("x-pathname", pathname);
  requestHeaders.set("x-next-intl-locale", locale);
  const news =
    placeCheck?.kind === "missing"
      ? null
      : await prepareNewsDocument(request, pathnameWithoutLocale, requestHeaders);
  const init = { request: { headers: requestHeaders } };

  // Pages live under app/[locale]/. Prefixed paths (/es/foo) already match;
  // unprefixed ones (/foo) are rewritten to /ca/foo. Unknown places and
  // profiles render the same page with a 404 status (NextResponse.next()
  // can't set one).
  const url = request.nextUrl.clone();
  if (placeCheck?.kind === "missing" && placeCheck.rewritePath) {
    url.pathname = `/${locale}${placeCheck.rewritePath}`;
  } else if (!localeFromPath) {
    url.pathname = `/${DEFAULT_LOCALE}${pathname === "/" ? "" : pathname}`;
  }
  const retryAfter = isEventOutageRequest(request, pathnameWithoutLocale)
    ? EVENT_OUTAGE_WINDOW_MS / 1000
    : news?.unavailable
      ? NEWS_RETRY_AFTER_SECONDS
      : null;
  const response =
    placeCheck?.kind === "missing" || isMissingProfile
      ? NextResponse.rewrite(url, { ...init, status: 404 })
      : retryAfter !== null
        ? NextResponse.rewrite(url, { ...init, status: 503 })
        : localeFromPath
          ? NextResponse.next(init)
          : NextResponse.rewrite(url, init);

  if (pathLocaleToPersist) {
    persistLocaleCookie(response, pathLocaleToPersist);
  } else if (
    !localeFromPath &&
    localeFromCookie &&
    localeFromCookie !== DEFAULT_LOCALE
  ) {
    // An unprefixed visit means the default locale: clear a stale cookie so
    // the next visit to / doesn't redirect.
    persistLocaleCookie(response, DEFAULT_LOCALE);
  }

  applyCsp(response);
  applyPageHeaders(
    request,
    response,
    pathnameWithoutLocale,
    locale,
    retryAfter !== null || news?.cacheable === false,
  );
  // A username can be claimed at any time and nothing purges its 404, so the
  // CDN keeps it no longer than Proxy's own lookup cache.
  if (
    isMissingProfile &&
    response.headers.get("Cache-Control")?.startsWith("public")
  ) {
    response.headers.set(
      "Cache-Control",
      `public, max-age=0, s-maxage=${PROFILE_EXISTS_TTL_MS / 1000}`,
    );
  }
  if (retryAfter !== null) {
    response.headers.set("Retry-After", String(retryAfter));
  }
  return response;
}

// Proxy skips Next internals, static files, machine-readable routes (they need
// no locale or CSP), the next.config rewrites (/openapi.json, /.well-known/mcp)
// and Sentry's tunnelRoute (/monitoring, a next.config rewrite that runs after
// Proxy; rewriting it to /ca/monitoring dropped every browser error report).
// Every entry is anchored ($ or a trailing /) and names a real route or folder,
// so only those skip Proxy. A bare prefix (`sitemap.*\.xml`, `static`) also
// skipped /sitemap_index.xml and /staticfoo. Nothing routes those, so Next
// matched app/[locale] with that text as the locale: requireLocale 404s it, but
// Next then stores that 404 in the page cache for a year, one entry per URL.
// Let Proxy answer them. Add a new machine-readable route here, anchored.
// The IndexNow key is spelled out because a matcher can't import INDEXNOW_KEY;
// test/proxy-matcher.test.ts checks it, and every app/server-*.xml folder,
// against the matcher.
export const config = {
  matcher: [
    "/((?!_next/|favicon\\.ico$|robots\\.txt$|sitemap\\.xml$|sitemap-(?:events|places)/|server-(?:festa-major-|google-news-|news-|place-|profile-|static-)?sitemap\\.xml$|rss\\.xml$|llms\\.txt$|agent\\.txt$|pricing\\.md$|ads\\.txt$|f47260be292a3281b5da5b89815e6ed4\\.txt$|static/|\\.well-known/|manifest\\.webmanifest$|mcp$|agent-view$|monitoring$|ask$|openapi(?:\\.json)?$|index\\.md$|content\\.md$|docs/llms\\.txt$|webmcp\\.js$|embed\\.js$).*)",
  ],
};
