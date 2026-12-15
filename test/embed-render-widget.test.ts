import { describe, it, expect } from "vitest";
import { renderEmbedWidgetHtml } from "../lib/embed/render-widget";
import { createDefaultEmbedConfig } from "../lib/validation/embed";
import type { EventSummaryResponseDTO } from "../types/api/event";
import type { EmbedWidgetCopy } from "../types/embed";

const SAMPLE_EVENT: EventSummaryResponseDTO = {
  id: "evt-1",
  hash: "abc123",
  slug: "concert-de-jazz-cardedeu-123",
  title: `Concert de Jazz <script>alert("xss")</script>`,
  isPromoted: false,
  url: null,
  description: "Nit de jazz al jardí",
  imageUrl: "https://cdn.example.com/jazz.jpg",
  startDate: "2026-06-15",
  startTime: "20:00",
  endDate: null,
  endTime: null,
  location: "Teatre Auditori",
  visits: 42,
  origin: "MANUAL",
  city: {
    id: 1,
    name: "Cardedeu",
    slug: "cardedeu",
    latitude: 41.64,
    longitude: 2.36,
    postalCode: "08440",
    rssFeed: null,
    enabled: true,
  },
  categories: [{ id: 1, name: "Música", slug: "musica" }],
};

const COPY: EmbedWidgetCopy = {
  defaultTitle: "Què fer a Cardedeu",
  subtitleCount: "1 activitat pròxima a Cardedeu",
  fallbackSubtitle: "Activitats recomanades a prop",
  viewAllLabel: "Tota l'agenda",
  emptyTitle: "Sense activitats",
  emptySubtitle: "Torna aviat",
  poweredByPrefix: "Agenda per",
};

describe("renderEmbedWidgetHtml", () => {
  it("renders escaped HTML, proxied WebP image, sage palette, UTM attribution, and auto dark media query", () => {
    const config = {
      ...createDefaultEmbedConfig("ca", "cardedeu"),
      accent: "99A797",
      utmSource: "hotelmolicardedeu.com",
    };

    const html = renderEmbedWidgetHtml({
      config,
      events: [SAMPLE_EVENT],
      siteOrigin: "https://www.esdeveniments.cat",
      placeUrlPath: "/cardedeu",
      copy: COPY,
      resolveCategoryLabel: () => "Música",
      usedFallback: false,
    });

    expect(html).toContain('lang="ca"');
    expect(html).toContain('<meta name="robots" content="noindex,follow" />');
    expect(html).toContain(
      '<link rel="canonical" href="https://www.esdeveniments.cat/cardedeu" />'
    );
    expect(html).toContain("--esd-accent:#99A797");
    expect(html).toContain("@media (prefers-color-scheme:dark)");
    expect(html).toContain("@media (prefers-reduced-motion:reduce)");
    expect(html).not.toContain('<script>alert("xss")</script>');
    expect(html).toContain("&lt;script&gt;alert(&quot;xss&quot;)&lt;/script&gt;");
    expect(html).toContain("/api/image-proxy?url=");
    expect(html).toContain('width="68" height="68"');
    expect(html).toContain(
      "https://www.esdeveniments.cat/e/concert-de-jazz-cardedeu-123?utm_source=widget&amp;utm_medium=embed&amp;utm_campaign=hotelmolicardedeu.com"
    );
    expect(html).toContain("esdeveniments.cat</a>");
    expect(html).toContain("esdeveniments:resize");
    expect(html).toContain("if(ev.origin!==window.location.origin)return;");
  });

  it("supports cards, compact, and empty states cleanly", () => {
    const cardsHtml = renderEmbedWidgetHtml({
      config: {
        ...createDefaultEmbedConfig("en", "cardedeu"),
        layout: "cards",
        theme: "dark",
      },
      events: [{ ...SAMPLE_EVENT, imageUrl: null }],
      siteOrigin: "https://www.esdeveniments.cat",
      placeUrlPath: "/cardedeu",
      copy: COPY,
      resolveCategoryLabel: () => "Music",
      usedFallback: true,
    });

    expect(cardsHtml).toContain("esd-layout-cards");
    expect(cardsHtml).toContain("esd-media-fallback");
    expect(cardsHtml).toContain(COPY.fallbackSubtitle);
    expect(cardsHtml).toContain(
      '<link rel="canonical" href="https://www.esdeveniments.cat/en/cardedeu" />'
    );
    expect(cardsHtml).toContain("https://www.esdeveniments.cat/en/cardedeu?");

    const emptyHtml = renderEmbedWidgetHtml({
      config: { ...createDefaultEmbedConfig("es", "cardedeu"), layout: "compact" },
      events: [],
      siteOrigin: "https://www.esdeveniments.cat",
      placeUrlPath: "/cardedeu",
      copy: COPY,
      resolveCategoryLabel: () => null,
      usedFallback: false,
    });
    expect(emptyHtml).toContain("esd-empty");
    expect(emptyHtml).toContain(COPY.emptyTitle);
  });

  it("respects showFooter, showHeader, showImages, showCategory, font, radius, and multi-day date ranges", () => {
    const minimalHtml = renderEmbedWidgetHtml({
      config: {
        ...createDefaultEmbedConfig("ca", "cardedeu"),
        theme: "light",
        layout: "cards",
        font: "serif",
        radius: "lg",
        showFooter: false,
        showHeader: false,
        showImages: false,
        showCategory: false,
      },
      events: [{ ...SAMPLE_EVENT, endDate: "2026-06-17" }],
      siteOrigin: "https://www.esdeveniments.cat",
      placeUrlPath: "/cardedeu",
      copy: COPY,
      resolveCategoryLabel: () => "Música",
      usedFallback: false,
    });

    expect(minimalHtml).not.toContain('<footer class="esd-footer">');
    expect(minimalHtml).not.toContain('<header class="esd-header">');
    expect(minimalHtml).not.toContain('class="esd-media"');
    expect(minimalHtml).not.toContain('class="esd-chip"');
    expect(minimalHtml).not.toContain("@media (prefers-color-scheme:dark)");
    expect(minimalHtml).toContain("Georgia");
    expect(minimalHtml).toContain("--esd-radius:18px");
    expect(minimalHtml).toContain("–");

    const cardsWithImageHtml = renderEmbedWidgetHtml({
      config: { ...createDefaultEmbedConfig("ca", "cardedeu"), layout: "cards" },
      events: [SAMPLE_EVENT],
      siteOrigin: "https://www.esdeveniments.cat",
      placeUrlPath: "/cardedeu",
      copy: COPY,
      resolveCategoryLabel: () => "Música",
      usedFallback: false,
    });
    expect(cardsWithImageHtml).toContain('width="480" height="300"');
  });
});
