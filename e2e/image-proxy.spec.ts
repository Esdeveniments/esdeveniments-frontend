import {
  test,
  expect,
  request as playwrightRequest,
  type Page,
  type APIRequestContext,
  type APIResponse,
} from "@playwright/test";
import { gotoFirstResolvableEvent } from "./helpers/events";

/**
 * E2E tests for image proxy functionality
 * Verifies that external images are correctly proxied and optimized
 * across different page types and components
 */

const PROXY_502_RETRIES = 3;

/**
 * Source images for the direct proxy tests. The proxy only fetches public https
 * URLs, so these must be real hosts. Both serve our own hero photo (1280×720,
 * 72 KB: big enough that Sharp really resizes it) from two independent hosts:
 * GitHub pinned to a merged commit (the bytes never change) and our own site.
 * A third-party placeholder service (picsum.photos) was down on 2026-11-12 and
 * failed the required E2E check on every PR.
 */
const PROXY_TEST_UPSTREAMS = [
  "https://raw.githubusercontent.com/Esdeveniments/esdeveniments-frontend/a35c97b24a8bece57465351a946c017a8dd3fe71/public/static/images/hero-castellers-1280.webp",
  "https://www.esdeveniments.cat/static/images/hero-castellers-1280.webp",
];

/** Direct GET of an upstream image, bypassing our proxy. */
function isUpstreamLive(probe: APIRequestContext, url: string): Promise<boolean> {
  return probe.get(url, { timeout: 5000 }).then(
    (r) => r.ok(),
    () => false,
  );
}

let liveTestImage: Promise<string> | undefined;

/**
 * The first source image that answers on its own, probed once per worker, so a
 * later 502 from the proxy means the proxy is broken. Fails (never skips) when
 * neither host answers: that is a real network problem, not a pass.
 */
function getLiveTestImage(): Promise<string> {
  liveTestImage ??= (async () => {
    // A clean context: the config's extraHTTPHeaders carry the Vercel bypass
    // secret, which must never reach other hosts.
    const probe = await playwrightRequest.newContext();
    try {
      for (const url of PROXY_TEST_UPSTREAMS) {
        if (await isUpstreamLive(probe, url)) return url;
      }
    } finally {
      await probe.dispose();
    }
    throw new Error(
      `No image-proxy test source answered: ${PROXY_TEST_UPSTREAMS.join(", ")}`,
    );
  })();
  return liveTestImage;
}

/**
 * GET a proxied image, retrying on 502.
 *
 * A single 502 can be a genuinely flaky upstream. A *persistent* 502 means our
 * proxy itself is broken — e.g. the autoSelectFamily dispatcher regression that
 * 502'd every image. We retry to absorb upstream blips, but FAIL (never skip)
 * when every attempt returns 502. Skipping on 502 is exactly what let that
 * outage ship green: a total proxy failure looked identical to a flaky service.
 */
async function getProxiedImage(
  request: APIRequestContext,
  proxyUrl: string,
  init?: Parameters<APIRequestContext["get"]>[1],
): Promise<APIResponse> {
  let response: APIResponse | undefined;
  let lastError: unknown;
  for (let attempt = 0; attempt < PROXY_502_RETRIES; attempt++) {
    // Back off between attempts so a brief upstream hiccup can recover.
    if (attempt > 0) await new Promise((r) => setTimeout(r, 500));
    try {
      response = await request.get(proxyUrl, init);
      if (response.status() !== 502) break;
    } catch (err) {
      // A network-level failure (timeout, connection reset) is transient too —
      // retry it instead of failing the test on the first blip. Clear any
      // stale response so a 502 from an earlier attempt can't mask this error.
      response = undefined;
      lastError = err;
    }
  }
  if (!response) {
    throw lastError instanceof Error
      ? lastError
      : new Error(
          `image-proxy fetch failed for ${proxyUrl} after ${PROXY_502_RETRIES} attempts`,
        );
  }
  expect(
    response.status(),
    `image-proxy returned 502 on all ${PROXY_502_RETRIES} attempts for ${proxyUrl} — ` +
      "the proxy is broken, not a flaky upstream",
  ).not.toBe(502);
  return response;
}

test.describe("Image Proxy", () => {
  /**
   * Helper to check if images on page are loading correctly via proxy
   */
  async function verifyImagesLoad(
    page: Page,
    context: string,
    selector = "img",
  ) {
    const images = page.locator(selector).filter({ visible: true });
    await expect(images.first()).toBeVisible({ timeout: 10000 });

    const srcs = await Promise.all(
      (await images.all()).slice(0, 5).map((img) => img.getAttribute("src")),
    );

    // A clean context: the config's extraHTTPHeaders carry the Vercel bypass
    // secret, which must never reach third-party image hosts.
    const probe = await playwrightRequest.newContext();
    const live = await Promise.all(
      srcs.map(async (src) => {
        const upstream = src?.includes("/api/image-proxy")
          ? new URL(src, page.url()).searchParams.get("url")
          : null;
        if (!upstream) return true;
        // Same URL the proxy fetches: it strips the `v` cache key first.
        const target = new URL(upstream);
        target.searchParams.delete("v");
        return isUpstreamLive(probe, target.toString());
      }),
    );
    await probe.dispose();

    // A third-party image that is gone at its source is not a proxy failure.
    // Located by position: the src changes after hydration.
    const index = live.indexOf(true);
    if (index === -1) {
      test.skip(true, `No image with a live upstream in ${context}`);
      return;
    }

    const image = images.nth(index);
    await image.scrollIntoViewIfNeeded();
    await expect
      .poll(
        () =>
          image.evaluate(
            (img: HTMLImageElement) => img.complete && img.naturalWidth > 0,
          ),
        { message: `Image should load in ${context}`, timeout: 15000 },
      )
      .toBe(true);
  }

  /**
   * Helper to verify proxy URL structure for external images
   */
  async function verifyProxyUrls(page: Page) {
    const images = page.locator("img");
    const count = await images.count();

    for (let i = 0; i < Math.min(count, 5); i++) {
      const src = await images.nth(i).getAttribute("src");
      if (src && src.includes("/api/image-proxy")) {
        // Verify proxy URL has required parameters
        expect(src).toContain("url=");
        // May have optimization params
        if (src.includes("&w=")) {
          expect(src).toMatch(/&w=\d+/);
        }
        if (src.includes("&q=")) {
          expect(src).toMatch(/&q=\d+/);
        }
      }
    }
  }

  test.describe("Home page images", () => {
    test("event cards load images via proxy", async ({ page }) => {
      await page.goto("/", { waitUntil: "domcontentloaded", timeout: 60000 });

      // Wait for event cards to render
      await page.waitForSelector('[data-testid="event-card"], article', {
        timeout: 30000,
      });

      await verifyImagesLoad(page, "home page event cards", "main img");
      await verifyProxyUrls(page);
    });
  });

  test.describe("Event detail page images", () => {
    test("event detail image loads via proxy", async ({ page }) => {
      const slug = await gotoFirstResolvableEvent(page);
      test.skip(!slug, "No resolvable events available for testing");
      test.skip(
        (await page.locator("main img").count()) === 0,
        "The first resolvable event has no cover image",
      );
      await verifyImagesLoad(page, "event detail page", "main img");
      await verifyProxyUrls(page);
    });
  });

  test.describe("Place page images", () => {
    test("place listing loads images via proxy", async ({ page }) => {
      // Preprod occasionally has no imaged events in /barcelona (or its
      // barcelones fallback); fall back to /catalunya so real proxy failures
      // still fail instead of skipping.
      const candidates = ["/barcelona", "/catalunya"];
      let selected = candidates[candidates.length - 1];
      for (const path of candidates) {
        await page.goto(path, {
          waitUntil: "domcontentloaded",
          timeout: 60000,
        });
        await page
          .waitForSelector('[data-testid="event-card"], article', {
            timeout: 15000,
          })
          .catch(() => null);
        if ((await page.locator("main img").count()) > 0) {
          selected = path;
          break;
        }
      }

      await verifyImagesLoad(page, `${selected} place page`, "main img");
      await verifyProxyUrls(page);
    });
  });

  test.describe("Image proxy API direct", () => {
    test("returns optimized image with correct headers", async ({
      request,
    }) => {
      const testImageUrl = await getLiveTestImage();
      const proxyUrl = `/api/image-proxy?url=${encodeURIComponent(
        testImageUrl
      )}&w=200&q=50`;

      const response = await getProxiedImage(request, proxyUrl);

      // Should return 200 OK
      expect(response.status()).toBe(200);

      // Should have image content type
      const contentType = response.headers()["content-type"];
      expect(contentType).toMatch(/^image\/(jpeg|webp|avif|png|gif)$/);

      // Should have cache control header
      const cacheControl = response.headers()["cache-control"];
      expect(cacheControl).toBeTruthy();
      expect(cacheControl).toContain("public");
    });

    test("returns placeholder for invalid URLs", async ({ request }) => {
      const proxyUrl = `/api/image-proxy?url=${encodeURIComponent(
        "https://invalid-domain-that-does-not-exist-xyz.com/img.jpg"
      )}`;

      const response = await request.get(proxyUrl);

      // Should return fallback (502 with empty body to trigger onerror in browser)
      expect(response.status()).toBe(502);

      const cacheControl = response.headers()["cache-control"];
      expect(cacheControl).toContain("no-store");

      // Note: X-Image-Proxy-Fallback header is set by the API but may be
      // stripped by CloudFront on 5xx responses, so we don't assert it here.
    });

    test("blocks private and metadata upstream targets", async ({ request }) => {
      const blockedTargets = [
        "http://10.0.0.1/private.png",
        "http://169.254.169.254/latest/meta-data/",
        "http://metadata.google.internal/computeMetadata/v1/",
      ];

      for (const target of blockedTargets) {
        const response = await request.get(
          `/api/image-proxy?url=${encodeURIComponent(target)}`
        );

        expect(response.status(), `${target} should be blocked`).toBe(502);
        expect(response.headers()["cache-control"]).toContain("no-store");
      }
    });

    test("Next image optimizer rejects non-allowlisted remote targets", async ({
      request,
    }) => {
      const response = await request.get(
        `/_next/image?url=${encodeURIComponent(
          "https://metadata.google.internal/computeMetadata/v1/"
        )}&w=16&q=75`
      );

      expect(response.status()).toBe(400);
    });

    test("respects Accept header for format selection", async ({ request }) => {
      const testImageUrl = await getLiveTestImage();
      const proxyUrl = `/api/image-proxy?url=${encodeURIComponent(
        testImageUrl
      )}&w=200&q=50`;

      // Request with AVIF preference
      const avifResponse = await getProxiedImage(request, proxyUrl, {
        headers: { Accept: "image/avif,image/webp,image/*" },
      });

      if (avifResponse.status() === 200) {
        const contentType = avifResponse.headers()["content-type"];
        // Should prefer AVIF when browser supports it
        expect(contentType).toMatch(/^image\/(avif|webp|jpeg)$/);
      }

      // Request with WebP preference (no AVIF)
      const webpResponse = await request.get(proxyUrl, {
        headers: { Accept: "image/webp,image/*" },
      });

      if (webpResponse.status() === 200) {
        const contentType = webpResponse.headers()["content-type"];
        // Should use WebP when browser supports it
        expect(contentType).toMatch(/^image\/(webp|jpeg)$/);
      }
    });

    test("includes optimization headers", async ({ request }) => {
      const testImageUrl = await getLiveTestImage();
      const proxyUrl = `/api/image-proxy?url=${encodeURIComponent(
        testImageUrl
      )}&w=400&q=60`;

      const response = await getProxiedImage(request, proxyUrl, {
        headers: { Accept: "image/avif,image/webp,image/*" },
      });

      if (response.status() === 200) {
        const headers = response.headers();

        // Check for optimization indicator headers
        if (headers["x-image-proxy-optimized"]) {
          expect(headers["x-image-proxy-optimized"]).toMatch(
            /^(true|skipped-small|skipped-animated|fallback-sharp-error)$/
          );
        }

        // If optimized, should have savings info
        if (headers["x-image-proxy-optimized"] === "true") {
          expect(headers["x-image-proxy-savings"]).toBeTruthy();
          expect(headers["x-image-proxy-original-size"]).toBeTruthy();
          expect(headers["x-image-proxy-final-size"]).toBeTruthy();
        }
      }
    });

    test("Sharp module is installed and working (not fallback)", async ({
      request,
    }) => {
      // CRITICAL: This test catches the Feb 18-22 2026 incident where Sharp was
      // missing from the Lambda bundle. Without Sharp, image-proxy silently falls
      // back to serving unoptimized images (4.3 MB vs ~50 KB), wasting bandwidth.
      // See: docs/incidents/2026-02-18-sharp-architecture-mismatch.md
      //
      // Skip on Vercel preview deployments: Sharp is installed in the Docker image
      // via the Dockerfile. Vercel excludes it (serverExternalPackages) and
      // doesn't provide it at runtime. This test is meaningful only on Docker/Coolify.
      const baseUrl = process.env.PLAYWRIGHT_TEST_BASE_URL ?? "";
      if (baseUrl.includes("vercel.app")) {
        test.skip(true, "Sharp not available on Vercel previews — only on Docker/Coolify");
        return;
      }
      const testImageUrl = await getLiveTestImage();
      const proxyUrl = `/api/image-proxy?url=${encodeURIComponent(
        testImageUrl
      )}&w=400&q=50`;

      const response = await getProxiedImage(request, proxyUrl, {
        headers: { Accept: "image/webp,image/*" },
      });

      expect(response.status()).toBe(200);

      const optimized = response.headers()["x-image-proxy-optimized"];
      const error = response.headers()["x-image-proxy-error"];

      // MUST NOT be fallback-sharp-error — that means Sharp is missing/broken
      expect(
        optimized,
        `Sharp is broken! x-image-proxy-error: ${error || "none"}. ` +
          "Check Dockerfile includes Sharp and serverExternalPackages in next.config.js."
      ).not.toBe("fallback-sharp-error");

      // Should be truly optimized (or skipped for valid reasons)
      expect(optimized).toMatch(/^(true|skipped-small|skipped-animated)$/);
    });
  });

  test.describe("Related events images", () => {
    test("related events section loads images", async ({ page }) => {
      const slug = await gotoFirstResolvableEvent(page);
      test.skip(!slug, "No resolvable events available for testing");
      const heading = page.getByRole("heading", {
        name: /esdeveniments relacionats/i,
      });
      test.skip((await heading.count()) === 0, "No related events available");
      await expect(heading).toBeVisible();
      test.skip(
        (await page.locator('[data-analytics-context="related_events"] img').count()) === 0,
        "The related events have no images (cards show placeholders)",
      );
      await verifyImagesLoad(
        page,
        "related events",
        '[data-analytics-context="related_events"] img',
      );
    });
  });
});
