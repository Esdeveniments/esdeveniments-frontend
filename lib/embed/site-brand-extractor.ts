import type { AppLocale } from "types/i18n";
import type { PlaceResponseDTO } from "types/api/place";
import type {
  DetectedSiteBrand,
  DetectedSitePlace,
  EmbedFontFamily,
  EmbedRadius,
  SiteBrandExtractionInput,
} from "types/embed";
import {
  colorDistance,
  hexToRgb,
  isDarkColor,
  normalizeHexColor,
  parseCssColorToHex,
  rgbToHsl,
} from "@utils/embed-colors";
import { foldForSearch } from "@utils/string-helpers";

const MAX_STYLESHEET_URLS = 2;
const MAX_ACCENT_CANDIDATES = 5;

const SERIF_FONT_RE =
  /\b(georgia|garamond|playfair|merriweather|lora|cormorant|baskerville|bodoni|palatino|caslon|didot|cambria|times new roman)\b|(?:^|[,\s'"])serif(?=$|[,\s'"])/i;
const MONO_FONT_RE =
  /\b(ui-monospace|sfmono|jetbrains mono|fira code|roboto mono|ibm plex mono|menlo|monaco|consolas|courier|monospace)\b/i;

const GENERIC_PLACE_IGNORE = new Set([
  "catalunya",
  "espanya",
  "pla",
  "alt",
  "baix",
  "pont",
  "prats",
  "sants",
]);

function decodeBasicEntities(input: string): string {
  return input
    .replace(/&amp;/gi, "&")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&nbsp;/gi, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function extractStylesheetUrls(html: string, baseUrl: string): string[] {
  const urls: string[] = [];
  const seen = new Set<string>();
  const linkTagRe = /<link\b[^>]*>/gi;
  let baseOrigin: string;
  try {
    baseOrigin = new URL(baseUrl).origin;
  } catch {
    return [];
  }

  for (const match of html.matchAll(linkTagRe)) {
    const tag = match[0];
    const relMatch = tag.match(/\brel\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i);
    const rel = (relMatch?.[1] ?? relMatch?.[2] ?? relMatch?.[3] ?? "").toLowerCase();
    if (!rel.split(/\s+/).includes("stylesheet")) continue;

    const hrefMatch = tag.match(/\bhref\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i);
    const href = (hrefMatch?.[1] ?? hrefMatch?.[2] ?? hrefMatch?.[3] ?? "").trim();
    if (!href || href.startsWith("data:") || href.startsWith("javascript:")) continue;

    try {
      const resolved = new URL(href, baseUrl);
      if (resolved.origin !== baseOrigin) continue;
      if (resolved.protocol !== "http:" && resolved.protocol !== "https:") continue;
      const hrefStr = resolved.toString();
      if (!seen.has(hrefStr)) {
        seen.add(hrefStr);
        urls.push(hrefStr);
        if (urls.length >= MAX_STYLESHEET_URLS) break;
      }
    } catch {
      continue;
    }
  }

  return urls;
}

function extractInlineStyles(html: string): string {
  const blocks: string[] = [];
  const styleRe = /<style\b[^>]*>([\s\S]*?)<\/style>/gi;
  for (const match of html.matchAll(styleRe)) {
    if (match[1]) blocks.push(match[1]);
  }
  return blocks.join("\n");
}

function extractHtmlLang(html: string): AppLocale | null {
  const match = html.match(
    /<html\b[^>]*\blang\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i
  );
  const raw = (match?.[1] ?? match?.[2] ?? match?.[3] ?? "")
    .trim()
    .toLowerCase();
  if (raw.startsWith("ca")) return "ca";
  if (raw.startsWith("es")) return "es";
  if (raw.startsWith("en")) return "en";
  return null;
}

function extractMetaContent(html: string, metaName: string): string | null {
  const metaTagRe = /<meta\b[^>]*>/gi;
  for (const match of html.matchAll(metaTagRe)) {
    const tag = match[0];
    const nameMatch = tag.match(
      /\b(?:name|property)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i
    );
    const name = (nameMatch?.[1] ?? nameMatch?.[2] ?? nameMatch?.[3] ?? "")
      .trim()
      .toLowerCase();
    if (name !== metaName.toLowerCase()) continue;

    const contentMatch = tag.match(
      /\bcontent\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i
    );
    const content = contentMatch?.[1] ?? contentMatch?.[2] ?? contentMatch?.[3];
    if (content) return decodeBasicEntities(content);
  }
  return null;
}

function extractTitle(html: string): string | null {
  const match = html.match(/<title\b[^>]*>([\s\S]*?)<\/title>/i);
  if (!match?.[1]) return null;
  const cleaned = decodeBasicEntities(match[1]);
  return cleaned || null;
}

function extractHeadingAndVisibleText(html: string): {
  headings: string;
  bodyText: string;
} {
  const headings: string[] = [];
  const headingRe = /<(?:h1|h2|address)\b[^>]*>([\s\S]*?)<\/(?:h1|h2|address)>/gi;
  for (const match of html.matchAll(headingRe)) {
    const stripped = decodeBasicEntities(match[1].replace(/<[^>]+>/g, " "));
    if (stripped) headings.push(stripped);
    if (headings.length >= 12) break;
  }

  const withoutScripts = html
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, " ")
    .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, " ")
    .replace(/<svg\b[^>]*>[\s\S]*?<\/svg>/gi, " ")
    .replace(/<[^>]+>/g, " ");

  return {
    headings: headings.join(" "),
    bodyText: decodeBasicEntities(withoutScripts).slice(0, 6000),
  };
}

function isUsableAccentColor(hex: string): boolean {
  const rgb = hexToRgb(hex);
  const spread = Math.max(rgb.r, rgb.g, rgb.b) - Math.min(rgb.r, rgb.g, rgb.b);
  const { l } = rgbToHsl(rgb);
  if (l < 0.08 || l > 0.92) return false;
  if (spread < 8) return false;
  return true;
}

function parseColorValueWithVarMap(
  rawValue: string,
  varMap: Map<string, string>
): string | null {
  const cleaned = rawValue.replace(/!important/gi, "").trim();
  const varMatch = cleaned.match(/var\(\s*(--[a-z0-9_-]+)/i);
  if (varMatch) {
    const resolved = varMap.get(varMatch[1].toLowerCase());
    if (resolved) return resolved;
  }

  const colorTokenRe =
    /#[0-9a-f]{3,8}\b|rgba?\([^)]+\)|hsla?\([^)]+\)/gi;
  for (const token of cleaned.matchAll(colorTokenRe)) {
    const parsed = parseCssColorToHex(token[0], 0.85);
    if (parsed) return parsed;
  }

  return parseCssColorToHex(cleaned, 0.85);
}

function addWeightedColor(
  scores: Map<string, number>,
  hex: string | null,
  weight: number
): void {
  if (!hex) return;
  const normalized = normalizeHexColor(hex);
  if (!normalized || !isUsableAccentColor(normalized)) return;
  scores.set(normalized, (scores.get(normalized) ?? 0) + weight);
}

function collectCssVariables(css: string): Map<string, string> {
  const map = new Map<string, string>();
  const varRe = /(--[a-z0-9_-]+)\s*:\s*([^;{}]+)/gi;
  for (const match of css.matchAll(varRe)) {
    const name = match[1].toLowerCase();
    const rawVal = match[2].trim();
    const direct = parseCssColorToHex(rawVal, 0.85);
    if (direct && !map.has(name)) {
      map.set(name, direct);
    }
  }
  return map;
}

function extractCssBrandSignals(css: string, html: string): {
  bg: string | null;
  text: string | null;
  accents: string[];
  radius: EmbedRadius;
  font: EmbedFontFamily;
} {
  const strippedCss = css.replace(/\/\*[\s\S]*?\*\//g, " ");
  const varMap = collectCssVariables(strippedCss);
  const accentScores = new Map<string, number>();

  const themeColor = extractMetaContent(html, "theme-color");
  if (themeColor) {
    addWeightedColor(accentScores, parseCssColorToHex(themeColor), 35);
  }
  const tileColor = extractMetaContent(html, "msapplication-TileColor");
  if (tileColor) {
    addWeightedColor(accentScores, parseCssColorToHex(tileColor), 25);
  }

  let bg: string | null = null;
  let text: string | null = null;

  for (const [name, hex] of varMap.entries()) {
    if (
      /^--(?:color-)?(?:primary|brand|accent|theme-primary|main-color|wp--preset--color--primary|e-global-color-primary|p)\b/.test(
        name
      )
    ) {
      addWeightedColor(accentScores, hex, 40);
    } else if (
      /^--(?:color-)?(?:secondary|highlight|cta|button|wp--preset--color--secondary|e-global-color-accent)\b/.test(
        name
      )
    ) {
      addWeightedColor(accentScores, hex, 22);
    } else if (!bg && /^--(?:color-)?(?:bg|background|surface|page-bg|b1)$/.test(name)) {
      bg = hex;
    } else if (!text && /^--(?:color-)?(?:text|foreground|fg|body-color|bc)$/.test(name)) {
      text = hex;
    }
  }

  const radiusCounts: Record<EmbedRadius, number> = {
    none: 0,
    sm: 0,
    md: 0,
    lg: 0,
  };
  let serifScore = 0;
  let monoScore = 0;

  const ruleRe = /([^{}@]+)\{([^{}]+)\}/g;
  for (const match of strippedCss.matchAll(ruleRe)) {
    const selector = match[1].trim().toLowerCase();
    const body = match[2];
    if (!selector || selector.startsWith("from") || selector.startsWith("to")) {
      continue;
    }

    const isRootOrBody =
      /(?:^|,|\s)(?:html|body|:root)(?:$|,|\s|:|\.)/.test(selector) &&
      !selector.includes("dark");
    const isPrimaryClass =
      /\.(?:bg|text|border|btn|button|badge|link|fill)-primary(?:-focus|-dark|-light)?\b|\.primary\b|\.brand\b|\.accent\b/.test(
        selector
      );
    const isButtonOrCta =
      /(?:^|,|\s|\.)(?:btn|button|cta|submit|wp-block-button__link|elementor-button)\b/.test(
        selector
      );
    const isNavOrHeader = /(?:^|,|\s|\.)(?:header|navbar|nav|footer)\b/.test(
      selector
    );
    const isLink = /(?:^|,|\s)a(?:$|,|\s|:)/.test(selector);
    const isFocusRingOnly =
      selector.includes("focus") && body.includes("--tw-ring-color");

    for (const decl of body.split(";")) {
      const colonIdx = decl.indexOf(":");
      if (colonIdx === -1) continue;
      const prop = decl.slice(0, colonIdx).trim().toLowerCase();
      const val = decl.slice(colonIdx + 1).trim();
      if (!val) continue;

      if (prop === "background-color" || prop === "background") {
        if (val.includes("gradient")) continue;
        const hex = parseColorValueWithVarMap(val, varMap);
        if (!hex) continue;
        if (isRootOrBody && !bg) {
          bg = hex;
        } else if (isPrimaryClass) {
          addWeightedColor(accentScores, hex, 38);
        } else if (isButtonOrCta) {
          addWeightedColor(accentScores, hex, 18);
        } else if (isNavOrHeader) {
          addWeightedColor(accentScores, hex, 10);
        }
      } else if (prop === "color") {
        const hex = parseColorValueWithVarMap(val, varMap);
        if (!hex) continue;
        if (isRootOrBody && !text) {
          text = hex;
        } else if (isPrimaryClass) {
          addWeightedColor(accentScores, hex, 26);
        } else if (isLink && !isFocusRingOnly) {
          addWeightedColor(accentScores, hex, 12);
        }
      } else if (prop === "border-radius" && (isButtonOrCta || selector.includes("card") || selector.includes("rounded"))) {
        const pxMatch = val.match(/(\d+(?:\.\d+)?)\s*(px|rem|em)/i);
        if (pxMatch) {
          const rawNum = Number.parseFloat(pxMatch[1]);
          const px = pxMatch[2].toLowerCase() === "px" ? rawNum : rawNum * 16;
          if (px <= 1) radiusCounts.none += 1;
          else if (px <= 7) radiusCounts.sm += 1;
          else if (px <= 14) radiusCounts.md += 1;
          else if (px < 100) radiusCounts.lg += 1;
        }
      } else if (prop === "font-family" && (isRootOrBody || selector.includes("h1") || selector.includes("heading"))) {
        const cleanedFont = val.replace(/\bsans-serif\b/gi, "");
        if (MONO_FONT_RE.test(cleanedFont)) monoScore += isRootOrBody ? 3 : 1;
        else if (SERIF_FONT_RE.test(cleanedFont)) serifScore += isRootOrBody ? 3 : 1;
      }
    }
  }

  const inlineStyleRe = /\bstyle\s*=\s*(?:"([^"]*)"|'([^']*)')/gi;
  for (const match of html.matchAll(inlineStyleRe)) {
    const styleStr = match[1] ?? match[2] ?? "";
    const colorMatch = styleStr.match(
      /(?:background-color|background|color)\s*:\s*([^;]+)/i
    );
    if (colorMatch) {
      const hex = parseColorValueWithVarMap(colorMatch[1], varMap);
      addWeightedColor(accentScores, hex, 6);
    }
  }

  const ranked = [...accentScores.entries()].sort((a, b) => b[1] - a[1]);
  const deduped: string[] = [];
  for (const [hex] of ranked) {
    if (deduped.every((existing) => colorDistance(existing, hex) >= 12)) {
      deduped.push(hex);
      if (deduped.length >= MAX_ACCENT_CANDIDATES) break;
    }
  }

  let radius: EmbedRadius = "md";
  let topRadiusCount = 0;
  for (const key of ["none", "sm", "md", "lg"] as const) {
    if (radiusCounts[key] > topRadiusCount) {
      topRadiusCount = radiusCounts[key];
      radius = key;
    }
  }

  const font: EmbedFontFamily =
    monoScore > serifScore && monoScore >= 2
      ? "mono"
      : serifScore >= 2
        ? "serif"
        : "sans";

  return { bg, text, accents: deduped, radius, font };
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

export function matchPlaceFromSiteMetadata(input: {
  hostname: string;
  title: string | null;
  description: string | null;
  headings: string;
  bodyText: string;
  places: PlaceResponseDTO[];
}): DetectedSitePlace | null {
  if (!input.places.length) return null;

  const foldedHost = foldForSearch(input.hostname.replace(/^www\./i, ""));
  const compactHost = foldedHost.replace(/\s+/g, "");
  const foldedTitle = foldForSearch(input.title ?? "");
  const foldedHeadings = foldForSearch(input.headings);
  const foldedDesc = foldForSearch(input.description ?? "");
  const foldedBody = foldForSearch(input.bodyText);

  let bestPlace: DetectedSitePlace | null = null;
  let bestScore = 0;

  for (const place of input.places) {
    const slug = place.slug?.trim().toLowerCase();
    const name = place.name?.trim();
    if (!slug || !name || GENERIC_PLACE_IGNORE.has(slug)) continue;

    const foldedName = foldForSearch(name);
    if (foldedName.length < 4) continue;

    const compactName = foldedName.replace(/\s+/g, "");
    const wordBoundaryRe = new RegExp(`(?:^|\\s)${escapeRegExp(foldedName)}(?:$|\\s)`);

    let score = 0;
    if (compactName.length >= 5 && compactHost.includes(compactName)) {
      score += 120 + compactName.length;
    }
    if (foldedTitle && wordBoundaryRe.test(foldedTitle)) {
      score += 80 + foldedName.length;
    }
    if (foldedHeadings && wordBoundaryRe.test(foldedHeadings)) {
      score += 40 + Math.min(foldedName.length, 20);
    }
    if (foldedDesc && wordBoundaryRe.test(foldedDesc)) {
      score += 18;
    }
    if (score === 0 && foldedBody && wordBoundaryRe.test(foldedBody)) {
      score += 8;
    }

    if (score > 0 && place.type === "CITY") {
      score += 5;
    }

    if (score > bestScore) {
      bestScore = score;
      bestPlace = { slug, name };
    }
  }

  return bestScore >= 18 ? bestPlace : null;
}

export function extractSiteBrand(
  input: SiteBrandExtractionInput
): DetectedSiteBrand {
  const inlineCss = extractInlineStyles(input.html);
  const combinedCss = [inlineCss, ...input.cssTexts].join("\n");
  const title = extractTitle(input.html);
  const description =
    extractMetaContent(input.html, "description") ??
    extractMetaContent(input.html, "og:description");
  const locale = extractHtmlLang(input.html);
  const { headings, bodyText } = extractHeadingAndVisibleText(input.html);
  const cssSignals = extractCssBrandSignals(combinedCss, input.html);

  const bg = cssSignals.bg ?? "FFFFFF";
  const theme: "light" | "dark" = isDarkColor(bg) ? "dark" : "light";
  const detectedPlace = matchPlaceFromSiteMetadata({
    hostname: input.hostname,
    title,
    description,
    headings,
    bodyText,
    places: input.places,
  });

  return {
    siteUrl: input.siteUrl,
    hostname: input.hostname,
    siteTitle: title,
    locale,
    theme,
    accent: cssSignals.accents[0] ?? null,
    accentCandidates: cssSignals.accents,
    bg: cssSignals.bg,
    text: cssSignals.text,
    radius: cssSignals.radius,
    font: cssSignals.font,
    detectedPlace,
  };
}
