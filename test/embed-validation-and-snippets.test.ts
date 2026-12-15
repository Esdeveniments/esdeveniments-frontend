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

  it("escapes HTML attributes safely in generated script and iframe snippets", () => {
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

    expect(result.scriptSnippet).toContain(
      'src="https://www.esdeveniments.cat/embed.js"'
    );
    expect(result.scriptSnippet).toContain('data-place="cardedeu"');
    expect(result.scriptSnippet).toContain('data-accent="#99A797"');
    expect(result.scriptSnippet).not.toContain("<script>alert(1)");
    expect(result.scriptSnippet).toContain("&lt;script&gt;alert(1)&lt;/script&gt;");

    expect(result.iframeSnippet).toContain(
      'src="https://www.esdeveniments.cat/embed/cardedeu?'
    );
    expect(result.iframeSnippet).toContain('loading="lazy"');
    expect(result.iframeSnippet).toContain(
      'title="Agenda &quot;Cardedeu&quot; &lt;test&gt;"'
    );
  });
});
