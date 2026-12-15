import type { NextRequest } from "next/server";
import { getCategoriesForProxy } from "@lib/api/categories-proxy";
import { resolvePlaceForProxy } from "@lib/api/places-proxy";
import { isValidDateSlug } from "@lib/dates";
import { FESTIVITY_SLUGS } from "@config/festivities";
import { FESTA_MAJOR_SEGMENT, FESTES_MAJORS_SEGMENT } from "@utils/constants";
import { NON_PLACE_FIRST_SEGMENTS } from "@utils/middleware-redirects";
import { isValidPlace } from "@utils/route-validation";
import { getRedirectUrl, parseFiltersFromUrl } from "@utils/url-filters";
import type { ProxyPlaceCheck } from "types/api/place";

/**
 * Whether a locale-less path (split into segments) is a place listing:
 * /[place], /[place]/[date|category] or /[place]/[date]/[category].
 */
export function isPlacePath(segments: readonly string[]): boolean {
  const slug = segments[0] ?? "";
  return (
    segments.length >= 1 &&
    segments.length <= 3 &&
    !NON_PLACE_FIRST_SEGMENTS.has(slug) &&
    isValidPlace(slug)
  );
}

/**
 * No page route can match: not a top-level route folder and not a place
 * listing (e.g. /a/b/c/d). Dotted first segments (icons, files) are left alone.
 */
export function isUnroutablePath(pathnameWithoutLocale: string): boolean {
  const segments = pathnameWithoutLocale.split("/").filter(Boolean);
  const slug = segments[0];
  return (
    !!slug &&
    !slug.includes(".") &&
    !NON_PLACE_FIRST_SEGMENTS.has(slug) &&
    !isPlacePath(segments)
  );
}

/**
 * One-page hubs. Anything under them (/festes-majors/x) would match
 * /[place]/[date] and render a 200 soft 404, so it gets a real 404.
 */
const ONE_PAGE_HUBS: ReadonlySet<string> = new Set([
  FESTES_MAJORS_SEGMENT,
  ...FESTIVITY_SLUGS,
]);

const FESTA_MAJOR_SEGMENTS: ReadonlySet<string> = new Set([
  FESTA_MAJOR_SEGMENT,
  FESTES_MAJORS_SEGMENT,
]);

/**
 * Unknown places get a real 404 and aliases a 301. Pages stream inside the
 * root layout's Suspense, so notFound()/redirect() there can't set a status
 * (they become 200 + noindex / a client redirect). Next's docs recommend
 * checking the slug in Proxy instead. Backend errors fail open (null).
 */
export async function checkPlace(
  request: NextRequest,
  pathnameWithoutLocale: string,
  localeFromPath: string | null,
): Promise<ProxyPlaceCheck | null> {
  if (request.method !== "GET" && request.method !== "HEAD") return null;

  const segments = pathnameWithoutLocale.split("/").filter(Boolean);
  const localePrefix = localeFromPath ? `/${localeFromPath}` : "";
  const redirectTo = (path: string[]): ProxyPlaceCheck => {
    const url = request.nextUrl.clone();
    url.pathname = `${localePrefix}/${path.join("/")}`;
    return { kind: "alias", url };
  };
  const resolveAndRedirect = async (
    slug: string,
    toPath: (resolvedSlug: string) => string[],
    options: {
      missing?: ProxyPlaceCheck | null;
      redirectOnExists?: boolean;
    } = {},
  ): Promise<ProxyPlaceCheck | null> => {
    const missing: ProxyPlaceCheck | null =
      options.missing === undefined ? { kind: "missing" } : options.missing;
    if (!isValidPlace(slug)) return missing;
    const resolution = await resolvePlaceForProxy(slug);
    if (resolution.kind === "missing") return missing;
    if (resolution.kind === "alias") return redirectTo(toPath(resolution.slug));
    if (options.redirectOnExists && resolution.kind === "exists")
      return redirectTo(toPath(slug));
    return null;
  };

  if (segments.length > 1 && ONE_PAGE_HUBS.has(segments[0]))
    return { kind: "missing" };

  // Festa major hubs: /festa-major/<place>. Deeper paths would fall through
  // to the listing route and render its 404 with a 200.
  if (segments[0] === FESTA_MAJOR_SEGMENT) {
    const slug = segments[1];
    if (!slug || slug === "catalunya")
      return redirectTo([FESTES_MAJORS_SEGMENT]);
    if (segments.length > 2) return { kind: "missing" };
    return resolveAndRedirect(slug, (resolved) => [
      FESTA_MAJOR_SEGMENT,
      resolved,
    ]);
  }

  if (segments[0] === "embed") {
    if (segments.length === 1) return null;
    if (segments.length > 2) return { kind: "missing", direct404: true };
    const placeSlug = segments[1];
    if (placeSlug === "catalunya") return null;
    return resolveAndRedirect(
      placeSlug,
      (resolved) => ["embed", resolved],
      { missing: { kind: "missing", direct404: true } },
    );
  }

  // News routes: /noticies/<place>, /noticies/<place>/rss.xml, /noticies/<place>/<article>.
  // 3-segment article paths keep missing-place pass-through so the article page can
  // permanent-redirect a wrong-place URL to the article's canonical place.
  if (segments[0] === "noticies") {
    if (segments.length === 1) return null;
    if (segments.length > 3) return { kind: "missing" };
    const placeSlug = segments[1];
    if (segments.length === 2 && placeSlug === "rss.xml") return null;
    if (placeSlug === "catalunya") return null;
    const isRss = segments.length === 3 && segments[2] === "rss.xml";
    const isArticlePath = segments.length === 3 && !isRss;
    return resolveAndRedirect(
      placeSlug,
      (resolved) => ["noticies", resolved, ...segments.slice(2)],
      { missing: isArticlePath ? null : { kind: "missing", direct404: isRss } },
    );
  }

  // Archive routes: /sitemap/<town>(/<year>(/<month>)?)
  // 3-segment /sitemap/<town>/<year> has no page of its own, so 301 verified/alias
  // towns in one hop (/sitemap for catalunya, /sitemap/<canonical> otherwise), and
  // rewrite missing 3-segment paths to /sitemap/<town> so [year]/page.tsx's redirect()
  // does not clobber the 404 status.
  if (segments[0] === "sitemap") {
    if (segments.length === 1) return null;
    if (segments.length > 4) return { kind: "missing" };
    const townSlug = segments[1];
    const isYearOnly = segments.length === 3;
    if (townSlug === "catalunya") {
      return isYearOnly ? redirectTo(["sitemap"]) : null;
    }
    return resolveAndRedirect(
      townSlug,
      (resolved) => [
        "sitemap",
        resolved,
        ...(isYearOnly ? [] : segments.slice(2)),
      ],
      isYearOnly
        ? {
            missing: { kind: "missing", rewritePath: `/sitemap/${townSlug}` },
            redirectOnExists: true,
          }
        : undefined,
    );
  }

  const slug = segments[0] ?? "";
  // /<place>/festes-majors would 301 to /<place> as an unknown category.
  // Send it to the hub, which then handles aliases and unknown towns.
  if (
    segments.length === 2 &&
    FESTA_MAJOR_SEGMENTS.has(segments[1]) &&
    isPlacePath(segments)
  ) {
    return redirectTo(
      slug === "catalunya"
        ? [FESTES_MAJORS_SEGMENT]
        : [FESTA_MAJOR_SEGMENT, slug],
    );
  }

  if (slug === "catalunya" || !isPlacePath(segments)) return null;

  return resolveAndRedirect(slug, (resolved) => [
    resolved,
    ...segments.slice(1),
  ]);
}

/**
 * Unknown category slugs (/barcelona/concerts) get a 301 to the canonical
 * listing, using the same parseFiltersFromUrl/getRedirectUrl as the page. In
 * the page that redirect streams as 200 + meta refresh, which Google can
 * index as a soft 404. The query is kept, as in checkPlace. Returns null when
 * the URL is canonical or the backend can't answer (the page then redirects).
 */
export async function checkCategory(
  request: NextRequest,
  pathnameWithoutLocale: string,
  localeFromPath: string | null,
): Promise<URL | null> {
  if (request.method !== "GET" && request.method !== "HEAD") return null;

  const segments = pathnameWithoutLocale.split("/").filter(Boolean);
  if (segments.length < 2 || !isPlacePath(segments)) return null;
  // /place/date has no category to check: skip the backend.
  if (segments.length === 2 && isValidDateSlug(segments[1])) return null;

  const categories = await getCategoriesForProxy();
  if (!categories) return null;

  const [place, date, category] = segments;
  const canonicalPath = getRedirectUrl(
    parseFiltersFromUrl(
      { place, date, category },
      new URLSearchParams(),
      categories,
    ),
  );
  if (!canonicalPath || canonicalPath === pathnameWithoutLocale) return null;

  const url = request.nextUrl.clone();
  url.pathname = `${localeFromPath ? `/${localeFromPath}` : ""}${canonicalPath}`;
  return url;
}
