import { describe, it, expect } from "vitest";
import {
  extractSiteBrand,
  extractStylesheetUrls,
} from "../lib/embed/site-brand-extractor";
import type { PlaceResponseDTO } from "../types/api/place";

const PLACES_FIXTURE: PlaceResponseDTO[] = [
  { id: 1, type: "CITY", name: "Barcelona", slug: "barcelona" },
  { id: 2, type: "CITY", name: "Cardedeu", slug: "cardedeu" },
  { id: 3, type: "REGION", name: "Vallès Oriental", slug: "valles-oriental" },
  { id: 4, type: "CITY", name: "Girona", slug: "girona" },
  { id: 5, type: "CITY", name: "Sitges", slug: "sitges" },
];

const HOTEL_MOLI_HTML = `<!DOCTYPE html>
<html lang="ca">
<head>
  <title>Hotel Molí Cardedeu - Inici</title>
  <meta name="description" content="Hotel Molí Cardedeu és un espai d'allotjament rural a 30 minuts de Barcelona." />
  <link rel="stylesheet" href="/assets/index-7df92c3e.css" />
  <link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Inter" />
</head>
<body>
  <h1>Hotel Molí Cardedeu</h1>
  <a class="btn bg-primary">Reserva</a>
</body>
</html>`;

const HOTEL_MOLI_CSS = `
html, body {
  background-color: #ffffff;
  color: #000000;
  font-family: ui-sans-serif, system-ui, sans-serif;
}
.bg-primary { background-color: #99a797; }
.bg-primary-focus { background-color: #a6b3a4; }
.btn { border-radius: 12px; }
a:focus { --tw-ring-color: rgb(59 130 246 / .5); }
`;

describe("site-brand-extractor", () => {
  it("extracts only same-origin stylesheet URLs up to cap", () => {
    const urls = extractStylesheetUrls(
      HOTEL_MOLI_HTML,
      "https://hotelmolicardedeu.com/"
    );
    expect(urls).toEqual([
      "https://hotelmolicardedeu.com/assets/index-7df92c3e.css",
    ]);
  });

  it("extracts Hotel Moli Cardedeu sage palette, light theme, Catalan locale, and Cardedeu (not Barcelona)", () => {
    const brand = extractSiteBrand({
      siteUrl: "https://hotelmolicardedeu.com/",
      hostname: "hotelmolicardedeu.com",
      html: HOTEL_MOLI_HTML,
      cssTexts: [HOTEL_MOLI_CSS],
      places: PLACES_FIXTURE,
    });

    expect(brand.locale).toBe("ca");
    expect(brand.theme).toBe("light");
    expect(brand.bg).toBe("FFFFFF");
    expect(brand.text).toBe("000000");
    expect(brand.accent).toBe("99A797");
    expect(brand.accentCandidates).toContain("99A797");
    expect(brand.accentCandidates).toContain("A6B3A4");
    expect(brand.radius).toBe("md");
    expect(brand.font).toBe("sans");
    expect(brand.detectedPlace).toEqual({ slug: "cardedeu", name: "Cardedeu" });
  });

  it("detects dark theme, serif typography, and meta theme-color on a dark editorial blog", () => {
    const html = `<!DOCTYPE html>
      <html lang="es">
      <head>
        <title>Cultura y hoteles en Sitges</title>
        <meta name="theme-color" content="#E59866" />
        <style>
          :root { --color-bg: #121417; --color-text: #f3f4f6; }
          body { font-family: "Playfair Display", Georgia, serif; }
          .card { border-radius: 2px; }
        </style>
      </head>
      <body><h1>Sitges Nocturno</h1></body>
      </html>`;

    const brand = extractSiteBrand({
      siteUrl: "https://sitgesblog.example/",
      hostname: "sitgesblog.example",
      html,
      cssTexts: [],
      places: PLACES_FIXTURE,
    });

    expect(brand.locale).toBe("es");
    expect(brand.theme).toBe("dark");
    expect(brand.bg).toBe("121417");
    expect(brand.accent).toBe("E59866");
    expect(brand.font).toBe("serif");
    expect(brand.radius).toBe("sm");
    expect(brand.detectedPlace).toEqual({ slug: "sitges", name: "Sitges" });
  });

  it("ignores unsafe stylesheet hrefs and handles single-quoted or unquoted HTML attributes", () => {
    const html = `<!DOCTYPE html>
      <html lang=en>
      <head>
        <link rel='stylesheet' href='/styles/main.css'>
        <link rel="stylesheet" href="javascript:alert(1)">
        <link rel="stylesheet" href="data:text/css,body{color:red}">
        <link rel="stylesheet" href="https://evil.example/a.css">
        <meta property='theme-color' content='#2B6CB0'>
      </head>
      <body><h1>Girona Arts</h1></body>
      </html>`;

    expect(extractStylesheetUrls(html, "https://arts.example/page")).toEqual([
      "https://arts.example/styles/main.css",
    ]);

    const brand = extractSiteBrand({
      siteUrl: "https://arts.example/page",
      hostname: "arts.example",
      html,
      cssTexts: [],
      places: PLACES_FIXTURE,
    });
    expect(brand.locale).toBe("en");
    expect(brand.accent).toBe("2B6CB0");
    expect(brand.detectedPlace).toEqual({ slug: "girona", name: "Girona" });
  });

  it("handles pathological incomplete HTML and CSS in linear time without stalling", () => {
    const malformedHtml = `${"<link ".repeat(4000)}<meta name="theme-color" content="#99A797"><style>body{color:red`;
    const malformedCss = `${".broken-rule { color: #123456; ".repeat(4000)}@media (min-width: 768px) { .bg-primary { background-color: #99A797; } }`;

    const start = performance.now();
    const brand = extractSiteBrand({
      siteUrl: "https://malformed.example/",
      hostname: "malformed.example",
      html: malformedHtml,
      cssTexts: [malformedCss],
      places: PLACES_FIXTURE,
    });
    expect(performance.now() - start).toBeLessThan(200);
    expect(brand.accent).toBe("99A797");
  });
});
