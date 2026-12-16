import { describe, it, expect } from "vitest";
import {
  buildEmbedWidgetUrl,
  createDefaultEmbedConfig,
  parseEmbedSearchParams,
  sanitizeUtmSource,
} from "../lib/validation/embed";
import { buildEmbedSnippets } from "../utils/embed-snippet";

describe("embed validation & snippets", () => {
  it("clamps and sanitizes untrusted search params safely", () => {
    const params = new URLSearchParams({
      category: "musica",
      date: "cap-de-setmana",
      free: "1",
      limit: "999",
      layout: "cards",
      theme: "dark",
      accent: "#99a797",
      bg: "not-hex",
      radius: "lg",
      font: "serif",
      title: "  Agenda\nMolí  ",
      images: "0",
      categories: "false",
      header: "1",
      footer: "0",
      host: "https://www.hotelmolicardedeu.com/es/contact",
    });

    const config = parseEmbedSearchParams(params, "Cardedeu", "ca");
    expect(config).toEqual({
      place: "cardedeu",
      locale: "ca",
      category: "musica",
      byDate: "cap-de-setmana",
      freeOnly: true,
      limit: 12,
      layout: "cards",
      theme: "dark",
      accent: "99A797",
      bg: null,
      surface: null,
      text: null,
      radius: "lg",
      font: "serif",
      title: "Agenda Molí",
      showImages: false,
      showCategory: false,
      showHeader: true,
      showFooter: false,
      utmSource: "hotelmolicardedeu.com",
    });
  });

  it("drops invalid slugs, enums, and hostnames", () => {
    const params = new URLSearchParams({
      category: "../etc/passwd",
      layout: "evil",
      theme: "neon",
      limit: "-4",
      host: "javascript:alert(1)",
    });

    const config = parseEmbedSearchParams(params, "../../bad", "ca");
    expect(config.place).toBe("catalunya");
    expect(config.category).toBe("tots");
    expect(config.layout).toBe("list");
    expect(config.theme).toBe("auto");
    expect(config.limit).toBe(1);
    expect(sanitizeUtmSource("https://hotelmolicardedeu.com/")).toBe(
      "hotelmolicardedeu.com"
    );
  });

  it("omits default params from canonical widget URLs and respects locale prefix", () => {
    const caDefault = createDefaultEmbedConfig("ca", "cardedeu");
    expect(
      buildEmbedWidgetUrl("https://www.esdeveniments.cat/", caDefault)
    ).toBe("https://www.esdeveniments.cat/embed/cardedeu");

    const esCustom = {
      ...createDefaultEmbedConfig("es", "cardedeu"),
      accent: "99A797",
      layout: "cards" as const,
      limit: 8,
    };
    expect(
      buildEmbedWidgetUrl("https://www.esdeveniments.cat", esCustom)
    ).toBe(
      "https://www.esdeveniments.cat/es/embed/cardedeu?limit=8&layout=cards&accent=99A797"
    );
  });

  it("escapes HTML attributes safely and emits Google-safe host-DOM canonical backlinks in both snippets", () => {
    const config = {
      ...createDefaultEmbedConfig("ca", "cardedeu"),
      accent: "99A797",
      title: `Agenda "Hotel" & <script>alert(1)</script>`,
      utmSource: "hotelmolicardedeu.com",
    };

    const result = buildEmbedSnippets(
      "https://www.esdeveniments.cat",
      config,
      `Agenda "Cardedeu" <test>`
    );

    expect(result.canonicalPlaceUrl).toBe(
      "https://www.esdeveniments.cat/cardedeu"
    );
    expect(result.scriptSnippet).toContain(
      'src="https://www.esdeveniments.cat/embed.js"'
    );
    expect(result.scriptSnippet).toContain('class="esdeveniments-widget"');
    expect(result.scriptSnippet).toContain('data-place="cardedeu"');
    expect(result.scriptSnippet).toContain('data-accent="#99A797"');
    expect(result.scriptSnippet).not.toContain("data-radius=");
    expect(result.scriptSnippet).not.toContain("data-font=");
    expect(result.scriptSnippet).toContain(
      '<a href="https://www.esdeveniments.cat/cardedeu" target="_blank" rel="noopener">Agenda &quot;Cardedeu&quot; &lt;test&gt;</a>'
    );
    expect(result.scriptSnippet).not.toContain("<script>alert(1)");
    expect(result.scriptSnippet).toContain("&lt;script&gt;alert(1)&lt;/script&gt;");

    expect(result.iframeSnippet).toContain(
      'src="https://www.esdeveniments.cat/embed/cardedeu?'
    );
    expect(result.iframeSnippet).toContain("footer=0");
    expect(result.iframeSnippet).toContain('loading="lazy"');
    expect(result.iframeSnippet).toContain(
      'title="Agenda &quot;Cardedeu&quot; &lt;test&gt;"'
    );
    expect(result.iframeSnippet).toContain(
      '<a href="https://www.esdeveniments.cat/cardedeu" target="_blank" rel="noopener">Agenda &quot;Cardedeu&quot; &lt;test&gt;</a>'
    );
    expect(result.iframeSnippet).not.toContain("utm_source");
  });

  it("localizes canonical backlink URLs cleanly for es and en without UTM params", () => {
    const esRes = buildEmbedSnippets(
      "https://www.esdeveniments.cat",
      createDefaultEmbedConfig("es", "cardedeu"),
      "Agenda cultural de Cardedeu en Esdeveniments.cat"
    );
    expect(esRes.canonicalPlaceUrl).toBe(
      "https://www.esdeveniments.cat/es/cardedeu"
    );
    expect(esRes.scriptSnippet).toContain('data-lang="es"');
    expect(esRes.scriptSnippet).toContain(
      'href="https://www.esdeveniments.cat/es/cardedeu"'
    );

    const enRes = buildEmbedSnippets(
      "https://www.esdeveniments.cat",
      createDefaultEmbedConfig("en", "catalunya"),
      "Events calendar of Catalonia on Esdeveniments.cat"
    );
    expect(enRes.canonicalPlaceUrl).toBe(
      "https://www.esdeveniments.cat/en/catalunya"
    );
    expect(enRes.iframeSnippet).toContain(
      'href="https://www.esdeveniments.cat/en/catalunya"'
    );
  });

  it("emits data-radius and data-font when theme is explicit or style differs from defaults", () => {
    const explicitLight = buildEmbedSnippets(
      "https://www.esdeveniments.cat",
      { ...createDefaultEmbedConfig("ca", "cardedeu"), theme: "light" },
      "Agenda cultural de Cardedeu a Esdeveniments.cat"
    );
    expect(explicitLight.scriptSnippet).toContain('data-radius="md"');
    expect(explicitLight.scriptSnippet).toContain('data-font="sans"');

    const autoCustomStyle = buildEmbedSnippets(
      "https://www.esdeveniments.cat",
      {
        ...createDefaultEmbedConfig("ca", "cardedeu"),
        theme: "auto",
        radius: "lg",
        font: "serif",
      },
      "Agenda cultural de Cardedeu a Esdeveniments.cat"
    );
    expect(autoCustomStyle.scriptSnippet).toContain('data-radius="lg"');
    expect(autoCustomStyle.scriptSnippet).toContain('data-font="serif"');
  });
});
