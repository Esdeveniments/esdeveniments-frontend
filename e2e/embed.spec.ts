import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { test, expect } from "@playwright/test";

test.describe("Embeddable Agenda Widget", () => {
  test("builder page renders, updates snippets, and loads live preview iframe", async ({
    page,
  }) => {
    const res = await page.goto("/embed", { waitUntil: "load" });
    expect(res?.status()).toBe(200);

    const headers = await res!.allHeaders();
    expect(headers["x-frame-options"]?.toUpperCase()).toBe("SAMEORIGIN");
    expect(headers["content-security-policy"]).toContain(
      "frame-ancestors 'self'"
    );

    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();

    const iframe = page.getByTestId("embed-preview-iframe");
    await expect(iframe).toBeVisible();
    await expect(iframe).toHaveAttribute("src", /^\/embed\/catalunya/);
    const previewFrame = page.frameLocator('[data-testid="embed-preview-iframe"]');
    await expect(previewFrame.locator("#esd-widget")).toBeVisible({
      timeout: 15000,
    });

    const cardsBtn = page.getByTestId("embed-layout-cards");
    await cardsBtn.click();
    await expect(cardsBtn).toHaveAttribute("aria-pressed", "true");
    await page.getByTestId("embed-accent-input").fill("#99A797");

    const placeInput = page.getByTestId("embed-place-input");
    await placeInput.focus();
    await placeInput.fill("Cardedeu");
    await page.getByRole("option", { name: /Cardedeu/i }).first().locator("button").click();

    const codeOut = page.getByTestId("embed-code-output");
    await expect(codeOut).toContainText("embed.js");
    await expect(codeOut).toContainText('class="esdeveniments-widget"');
    await expect(codeOut).toContainText('data-place="cardedeu"');
    await expect(codeOut).toContainText('data-layout="cards"');
    await expect(codeOut).toContainText('data-accent="#99A797"');
    await expect(codeOut).not.toContainText("data-radius=");
    await expect(codeOut).not.toContainText("data-font=");
    await expect(codeOut).toContainText('rel="noopener"');

    await page.getByTestId("embed-tab-iframe").click();
    await expect(codeOut).toContainText("<iframe");
    await expect(codeOut).toContainText("layout=cards");
    await expect(codeOut).toContainText("accent=99A797");
    await expect(codeOut).toContainText("footer=0");
    await expect(codeOut).toContainText("<a href=");
  });

  test("widget route sets frame-ancestors *, omits X-Frame-Options, sends canonical Link header, and localizes ca/es/en", async ({
    request,
  }) => {
    const homeRes = await request.get("/");
    expect(homeRes.headers()["x-frame-options"]?.toUpperCase()).toBe(
      "SAMEORIGIN"
    );

    for (const { path, lang, canonicalPath } of [
      {
        path: "/embed/catalunya?accent=99A797&limit=3",
        lang: "ca",
        canonicalPath: "/catalunya",
      },
      {
        path: "/es/embed/catalunya?layout=compact&limit=3",
        lang: "es",
        canonicalPath: "/es/catalunya",
      },
      {
        path: "/en/embed/catalunya?theme=dark&limit=3",
        lang: "en",
        canonicalPath: "/en/catalunya",
      },
    ]) {
      const res = await request.get(path);
      expect(res.status()).toBe(200);
      expect(res.headers()["x-frame-options"]).toBeUndefined();
      expect(res.headers()["content-security-policy"]).toContain(
        "frame-ancestors *"
      );
      expect(res.headers()["x-robots-tag"]).toBe("noindex, follow");
      expect(res.headers()["link"]).toContain(`${canonicalPath}>; rel="canonical"`);
      expect(res.headers()["set-cookie"]).toBeUndefined();
      const body = await res.text();
      expect(body).toContain(`lang="${lang}"`);
      expect(body).toContain('rel="canonical"');
      expect(body).toContain("esdeveniments.cat");
    }
  });

  test("embed.js renders cross-origin, preserves host-DOM canonical SEO link, auto-adapts colors, and auto-resizes", async ({
    page,
    baseURL,
  }) => {
    const origin = (baseURL || "http://localhost:3000").replace(/\/$/, "");
    const hostHtml = `<!DOCTYPE html>
      <html lang="ca">
        <head>
          <meta charset="utf-8" />
          <style>
            :root { --primary: #99A797; }
            body { background-color: #ffffff; color: #111111; font-family: system-ui, -apple-system, sans-serif; }
            .btn-primary { background-color: #99A797; border-radius: 12px; }
          </style>
        </head>
        <body>
          <h1>Hotel Molí Cardedeu</h1>
          <a class="btn-primary">Reserva</a>
          <div class="esdeveniments-widget" data-place="catalunya" data-limit="3"><a href="${origin}/catalunya" target="_blank" rel="noopener">Agenda cultural de Catalunya a Esdeveniments.cat</a></div>
          <script src="${origin}/embed.js" async></script>
          <script src="https://www.instagram.com/embed.js" type="application/x-dummy"></script>
        </body>
      </html>`;

    const hostServer = createServer((_req, res) => {
      res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
      res.end(hostHtml);
    });
    await new Promise<void>((resolve) =>
      hostServer.listen(0, "127.0.0.1", () => resolve())
    );
    const { port } = hostServer.address() as AddressInfo;

    try {
      await page.goto(`http://127.0.0.1:${port}/`, {
        waitUntil: "domcontentloaded",
      });

      const iframe = page.locator('iframe[src*="/embed/catalunya"]');
      await expect(iframe).toBeVisible({ timeout: 15000 });
      const src = await iframe.getAttribute("src");
      expect(src?.startsWith(`${origin}/embed/catalunya`)).toBe(true);
      expect(src).toContain("accent=99A797");
      expect(src).toContain("bg=FFFFFF");
      expect(src).toContain("font=sans");
      expect(src).toContain("radius=md");
      expect(src).toContain("footer=0");

      const hostBacklink = page.locator(".esdeveniments-widget > a");
      await expect(hostBacklink).toBeVisible();
      await expect(hostBacklink).toHaveAttribute("href", `${origin}/catalunya`);
      await expect(hostBacklink).toHaveAttribute("rel", "noopener");

      const frame = page.frameLocator('iframe[src*="/embed/catalunya"]');
      await expect(frame.locator("#esd-widget")).toBeVisible({
        timeout: 15000,
      });
      await expect(frame.locator(".esd-footer")).toHaveCount(0);
    } finally {
      await new Promise<void>((resolve) => hostServer.close(() => resolve()));
    }
  });

  test("place page CTA links to /embed?place=cardedeu, builder renders FAQ + FAQPage JSON-LD, and AI/telemetry routes work", async ({
    page,
    request,
  }) => {
    await page.goto("/cardedeu", { waitUntil: "load" });
    const ctaSection = page.getByTestId("place-embed-cta");
    await expect(ctaSection).toBeVisible({ timeout: 15000 });
    const ctaLink = ctaSection.locator("a").first();
    await expect(ctaLink).toHaveAttribute("href", /\/embed\?place=cardedeu$/);
    await expect(ctaLink).toHaveAttribute(
      "data-analytics-event-name",
      "embed_place_cta_click"
    );

    await ctaLink.click();
    await page.waitForURL(/\/embed\?place=cardedeu/);
    await expect(page.getByTestId("embed-code-output")).toContainText(
      'data-place="cardedeu"',
      { timeout: 15000 }
    );
    await expect(page.getByTestId("embed-preview-iframe")).toHaveAttribute(
      "src",
      /^\/embed\/cardedeu/
    );

    const faqSection = page.getByTestId("embed-faq-section");
    await expect(faqSection).toBeVisible();
    const faqItems = faqSection.locator("details");
    await expect(faqItems).toHaveCount(4);
    await faqItems.first().locator("summary").click();
    await expect(faqItems.first()).toHaveAttribute("open", "");

    const faqJsonLd = await page
      .locator('script#embed-faq-schema[type="application/ld+json"]')
      .textContent();
    expect(faqJsonLd).toContain('"@type":"FAQPage"');

    const [embedMdRes, llmsRes, indexMdRes] = await Promise.all([
      request.get("/embed.md"),
      request.get("/llms.txt"),
      request.get("/index.md"),
    ]);
    expect(embedMdRes.status()).toBe(200);
    expect(await embedMdRes.text()).toContain("Free Cultural Agenda Widget");
    expect(llmsRes.status()).toBe(200);
    expect(await llmsRes.text()).toContain("/embed.md");
    expect(indexMdRes.status()).toBe(200);
    expect(await indexMdRes.text()).toContain("/embed");

    const preflightRes = await request.fetch("/api/embed/ping", {
      method: "OPTIONS",
    });
    expect(preflightRes.status()).toBe(204);
    expect(preflightRes.headers()["access-control-allow-origin"]).toBe("*");

    const pingRes = await request.post("/api/embed/ping", {
      headers: {
        origin: "https://hotelmolicardedeu.com",
        "content-type": "text/plain;charset=UTF-8",
      },
      data: JSON.stringify({
        place: "cardedeu",
        layout: "list",
        theme: "auto",
        locale: "ca",
        mode: "container",
      }),
    });
    expect(pingRes.status()).toBe(204);
    expect(pingRes.headers()["access-control-allow-origin"]).toBe("*");

    const unauthStatsRes = await request.get("/api/embed/stats");
    expect(unauthStatsRes.status()).toBe(401);
  });
});
