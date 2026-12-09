import { siteUrl } from "@config/index";
import { buildSitemapIndex, sitemapChunkUrls } from "@utils/sitemap";
import { fetchEventSitemapChunkCount } from "@lib/seo/sitemap-chunks";
import { buildSitemapCdnTags, getCdnHost } from "@lib/cdn/cache-tags";

// Legacy index of the event chunks; robots.txt points to /sitemap.xml, which
// lists them too. Kept because Search Console may still have it submitted.
export async function GET() {
  const chunks = await fetchEventSitemapChunkCount();
  const xml = buildSitemapIndex(sitemapChunkUrls(siteUrl, "sitemap-events", chunks));

  const sitemapTags = buildSitemapCdnTags(getCdnHost(), "events");
  return new Response(xml, {
    headers: {
      "Content-Type": "application/xml; charset=utf-8",
      // Enable caching at the edge/CDN
      "Cache-Control": "public, s-maxage=600, stale-while-revalidate=86400",
      ...(sitemapTags.length > 0 ? { "Cache-Tag": sitemapTags.join(",") } : {}),
    },
    status: 200,
  });
}
