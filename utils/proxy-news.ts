import { NextResponse, type NextRequest } from "next/server";
import {
  NEWS_PAGE_SNAPSHOT_HEADER,
  prepareNewsPage,
} from "@lib/api/news-page";
import { getCanonicalNewsSearch, parseNewsPage } from "@utils/news-helpers";

// /noticies and /noticies/<place>, not files like /noticies/rss.xml.
const NEWS_LIST_PATH_RE = /^\/noticies(?:\/([^/.]+))?$/;
export const NEWS_RETRY_AFTER_SECONDS = 30;

export async function prepareNewsDocument(
  request: NextRequest,
  pathnameWithoutLocale: string,
  requestHeaders: Headers,
) {
  const match = NEWS_LIST_PATH_RE.exec(pathnameWithoutLocale);
  if (!match) return null;

  // Next removes the Flight headers before Proxy. Browser navigations and
  // programmatic requests for HTML can opt into the pre-stream status check.
  const mode = request.headers.get("sec-fetch-mode");
  const accept = request.headers.get("accept");
  const isDocument =
    request.method === "HEAD" ||
    mode === "navigate" ||
    accept?.includes("text/html");
  if ((request.method !== "GET" && request.method !== "HEAD") || !isDocument) {
    return { cacheable: false, unavailable: false };
  }

  let place: string | undefined;
  try {
    place = match[1] && decodeURIComponent(match[1]);
  } catch {
    return { cacheable: false, unavailable: false };
  }
  const page = parseNewsPage({
    page: request.nextUrl.searchParams.get("page") ?? undefined,
  });
  const result = await prepareNewsPage(page, place);
  if (result.snapshot) {
    requestHeaders.set(NEWS_PAGE_SNAPSHOT_HEADER, result.snapshot);
  }
  return { cacheable: result.cacheable, unavailable: result.status === 503 };
}

/** 301 old news pagination URLs (0-based `?page`, `size`, `cities`) to `?page=N`. */
export function getNewsPaginationRedirect(
  request: NextRequest,
  pathnameWithoutLocale: string,
): NextResponse | null {
  if (!NEWS_LIST_PATH_RE.test(pathnameWithoutLocale)) return null;
  const search = getCanonicalNewsSearch(request.nextUrl.searchParams);
  if (search === null) return null;
  const url = request.nextUrl.clone();
  url.search = search;
  return NextResponse.redirect(url, 301);
}
