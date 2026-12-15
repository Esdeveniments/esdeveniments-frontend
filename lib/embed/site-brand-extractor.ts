import type { AppLocale } from "types/i18n";
import type { PlaceResponseDTO } from "types/api/place";
import type {
  DetectedSiteBrand,
  DetectedSitePlace,
  EmbedFontFamily,
  EmbedRadius,
  ParsedHtmlSignals,
  ScannedCssRule,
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
const MAX_HEADING_ENTRIES = 12;
const MAX_BODY_TEXT_CHARS = 6000;
const MAX_INLINE_STYLES = 200;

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

const RAW_SKIP_TAGS = new Set(["script", "svg", "noscript", "template"]);
const HEADING_TAGS = new Set(["h1", "h2", "address"]);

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

function isAsciiWs(code: number): boolean {
  return code === 32 || code === 9 || code === 10 || code === 13 || code === 12;
}

function isTagNameChar(code: number): boolean {
  return (
    (code >= 65 && code <= 90) ||
    (code >= 97 && code <= 122) ||
    (code >= 48 && code <= 57) ||
    code === 45
  );
}

function parseTagAttrs(tagInner: string): Map<string, string> {
  const attrs = new Map<string, string>();
  const len = tagInner.length;
  let i = 0;

  while (i < len) {
    while (i < len && (isAsciiWs(tagInner.charCodeAt(i)) || tagInner.charCodeAt(i) === 47)) {
      i += 1;
    }
    if (i >= len) break;

    const nameStart = i;
    while (
      i < len &&
      !isAsciiWs(tagInner.charCodeAt(i)) &&
      tagInner.charCodeAt(i) !== 61 &&
      tagInner.charCodeAt(i) !== 47
    ) {
      i += 1;
    }
    const name = tagInner.slice(nameStart, i).toLowerCase();

    while (i < len && isAsciiWs(tagInner.charCodeAt(i))) i += 1;
    if (i >= len || tagInner.charCodeAt(i) !== 61) {
      if (name) attrs.set(name, "");
      continue;
    }
    i += 1;
    while (i < len && isAsciiWs(tagInner.charCodeAt(i))) i += 1;
    if (i >= len) {
      if (name) attrs.set(name, "");
      break;
    }

    const quote = tagInner.charCodeAt(i);
    let val: string;
    if (quote === 34 || quote === 39) {
      i += 1;
      const valStart = i;
      const closeIdx = tagInner.indexOf(quote === 34 ? '"' : "'", i);
      if (closeIdx === -1) {
        val = tagInner.slice(valStart);
        i = len;
      } else {
        val = tagInner.slice(valStart, closeIdx);
        i = closeIdx + 1;
      }
    } else {
      const valStart = i;
      while (i < len && !isAsciiWs(tagInner.charCodeAt(i))) i += 1;
      val = tagInner.slice(valStart, i);
    }

    if (name && !attrs.has(name)) {
      attrs.set(name, val.trim());
    }
  }

  return attrs;
}

function findTagEnd(html: string, start: number): { index: number; closed: boolean } {
  const len = html.length;
  let quote = 0;
  for (let i = start; i < len; i += 1) {
    const code = html.charCodeAt(i);
    if (quote !== 0) {
      if (code === quote) quote = 0;
    } else if (code === 34 || code === 39) {
      quote = code;
    } else if (code === 62) {
      return { index: i, closed: true };
    } else if (code === 60) {
      return { index: i, closed: false };
    }
  }
  return { index: -1, closed: false };
}

function parseLocaleCode(raw: string | undefined): AppLocale | null {
  if (!raw) return null;
  const lower = raw.trim().toLowerCase();
  if (lower.startsWith("ca")) return "ca";
  if (lower.startsWith("es")) return "es";
  if (lower.startsWith("en")) return "en";
  return null;
}

function parseHtmlDocument(html: string, baseUrl?: string): ParsedHtmlSignals {
  const lower = html.toLowerCase();
  const len = html.length;

  let locale: AppLocale | null = null;
  let title: string | null = null;
  const metas = new Map<string, string>();
  const stylesheets: string[] = [];
  const seenSheets = new Set<string>();
  const styleBlocks: string[] = [];
  const inlineStyleAttrs: string[] = [];
  const headings: string[] = [];
  const bodyChunks: string[] = [];
  let bodyLen = 0;
  let activeHeadingTag: string | null = null;
  let activeHeadingChunks: string[] = [];

  let baseOrigin: string | null = null;
  if (baseUrl) {
    try {
      baseOrigin = new URL(baseUrl).origin;
    } catch {
      baseOrigin = null;
    }
  }

  let i = 0;
  while (i < len) {
    const lt = html.indexOf("<", i);
    const textEnd = lt === -1 ? len : lt;
    if (textEnd > i) {
      const slice = html.slice(i, textEnd);
      if (activeHeadingTag) {
        activeHeadingChunks.push(slice);
      }
      if (bodyLen < MAX_BODY_TEXT_CHARS) {
        bodyChunks.push(slice);
        bodyLen += slice.length;
      }
    }
    if (lt === -1) break;

    if (html.startsWith("<!--", lt)) {
      const closeComment = html.indexOf("-->", lt + 4);
      i = closeComment === -1 ? len : closeComment + 3;
      continue;
    }

    const nextCode = lt + 1 < len ? html.charCodeAt(lt + 1) : 0;
    const isClosing = nextCode === 47;
    if (!isClosing && !isTagNameChar(nextCode)) {
      const gt = html.indexOf(">", lt + 1);
      i = gt === -1 ? len : gt + 1;
      continue;
    }

    let nameStart = isClosing ? lt + 2 : lt + 1;
    let nameEnd = nameStart;
    while (nameEnd < len && isTagNameChar(html.charCodeAt(nameEnd))) {
      nameEnd += 1;
    }
    const tagName = lower.slice(nameStart, nameEnd);
    const tagEnd = findTagEnd(html, nameEnd);
    if (tagEnd.index === -1) break;
    if (!tagEnd.closed) {
      i = tagEnd.index;
      continue;
    }
    const gt = tagEnd.index;
    i = gt + 1;

    if (isClosing) {
      if (activeHeadingTag && tagName === activeHeadingTag) {
        const cleaned = decodeBasicEntities(activeHeadingChunks.join(" "));
        if (cleaned && headings.length < MAX_HEADING_ENTRIES) {
          headings.push(cleaned);
        }
        activeHeadingTag = null;
        activeHeadingChunks = [];
      }
      continue;
    }

    if (tagName === "style" || tagName === "title" || RAW_SKIP_TAGS.has(tagName)) {
      const closeNeedle = `</${tagName}`;
      const closeStart = lower.indexOf(closeNeedle, i);
      const rawContent =
        closeStart === -1 ? html.slice(i) : html.slice(i, closeStart);
      if (tagName === "style" && rawContent.trim()) {
        styleBlocks.push(rawContent);
      } else if (tagName === "title" && title === null) {
        const cleaned = decodeBasicEntities(rawContent);
        if (cleaned) title = cleaned;
      }
      if (closeStart === -1) break;
      const closeGt = html.indexOf(">", closeStart + closeNeedle.length);
      i = closeGt === -1 ? len : closeGt + 1;
      continue;
    }

    const attrSlice = html.slice(nameEnd, gt);
    const hasAttrs = attrSlice.includes("=");

    if (tagName === "html" && locale === null && hasAttrs) {
      const attrs = parseTagAttrs(attrSlice);
      locale = parseLocaleCode(attrs.get("lang"));
    } else if (tagName === "meta" && hasAttrs) {
      const attrs = parseTagAttrs(attrSlice);
      const metaKey = (attrs.get("name") ?? attrs.get("property") ?? "").toLowerCase();
      const content = attrs.get("content");
      if (metaKey && content && !metas.has(metaKey)) {
        metas.set(metaKey, decodeBasicEntities(content));
      }
    } else if (
      tagName === "link" &&
      baseOrigin &&
      baseUrl &&
      stylesheets.length < MAX_STYLESHEET_URLS &&
      hasAttrs
    ) {
      const attrs = parseTagAttrs(attrSlice);
      const rel = (attrs.get("rel") ?? "").toLowerCase();
      const href = attrs.get("href") ?? "";
      if (
        rel.split(/\s+/).includes("stylesheet") &&
        href &&
        !href.startsWith("data:") &&
        !href.startsWith("javascript:")
      ) {
        try {
          const resolved = new URL(href, baseUrl);
          if (
            resolved.origin === baseOrigin &&
            (resolved.protocol === "http:" || resolved.protocol === "https:")
          ) {
            const hrefStr = resolved.toString();
            if (!seenSheets.has(hrefStr)) {
              seenSheets.add(hrefStr);
              stylesheets.push(hrefStr);
            }
          }
        } catch {
          continue;
        }
      }
    }

    if (
      hasAttrs &&
      inlineStyleAttrs.length < MAX_INLINE_STYLES &&
      lower.slice(nameEnd, gt).includes("style")
    ) {
      const attrs = parseTagAttrs(attrSlice);
      const styleVal = attrs.get("style");
      if (styleVal) inlineStyleAttrs.push(styleVal);
    }

    if (
      HEADING_TAGS.has(tagName) &&
      !activeHeadingTag &&
      headings.length < MAX_HEADING_ENTRIES
    ) {
      activeHeadingTag = tagName;
      activeHeadingChunks = [];
    }
  }

  return {
    locale,
    title,
    metas,
    stylesheets,
    inlineCss: styleBlocks.join("\n"),
    inlineStyleAttrs,
    headings: headings.join(" "),
    bodyText: decodeBasicEntities(bodyChunks.join(" ")).slice(
      0,
      MAX_BODY_TEXT_CHARS
    ),
  };
}

export function extractStylesheetUrls(html: string, baseUrl: string): string[] {
  return parseHtmlDocument(html, baseUrl).stylesheets;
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
  if (!cleaned) return null;

  const varMatch = cleaned.match(/var\(\s*(--[a-z0-9_-]+)/i);
  if (varMatch) {
    const resolved = varMap.get(varMatch[1].toLowerCase());
    if (resolved) return resolved;
  }

  const colorTokenRe = /#[0-9a-f]{3,8}\b|rgba?\([^)]{1,110}\)|hsla?\([^)]{1,110}\)/gi;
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

function stripCssCommentsLinear(input: string): string {
  if (!input.includes("/*")) return input;
  const parts: string[] = [];
  let i = 0;
  const len = input.length;
  while (i < len) {
    const start = input.indexOf("/*", i);
    if (start === -1) {
      parts.push(input.slice(i));
      break;
    }
    if (start > i) parts.push(input.slice(i, start));
    const end = input.indexOf("*/", start + 2);
    if (end === -1) break;
    parts.push(" ");
    i = end + 2;
  }
  return parts.join("");
}

function scanCssRulesAndVars(css: string): {
  rules: ScannedCssRule[];
  varMap: Map<string, string>;
} {
  const rules: ScannedCssRule[] = [];
  const varMap = new Map<string, string>();
  const len = css.length;

  let i = 0;
  let tokenStart = 0;
  let quote = 0;
  const blockStack: Array<{ selector: string; start: number; isAtWrapper: boolean; skip: boolean }> = [];
  let skipDepth = 0;

  while (i < len) {
    const ch = css.charCodeAt(i);

    if (quote !== 0) {
      if (ch === 92 && i + 1 < len) {
        i += 2;
        continue;
      }
      if (ch === quote) quote = 0;
      i += 1;
      continue;
    }

    if (ch === 47 && i + 1 < len && css.charCodeAt(i + 1) === 42) {
      const endComment = css.indexOf("*/", i + 2);
      i = endComment === -1 ? len : endComment + 2;
      if (blockStack.length === 0) tokenStart = i;
      continue;
    }

    if (ch === 34 || ch === 39) {
      quote = ch;
      i += 1;
      continue;
    }

    if (ch === 123) {
      const rawSelector = stripCssCommentsLinear(css.slice(tokenStart, i)).trim();
      const lastSemi = rawSelector.lastIndexOf(";");
      const selector = (lastSemi === -1 ? rawSelector : rawSelector.slice(lastSemi + 1)).trim();
      const lowerSel = selector.toLowerCase();
      const isAtRule = lowerSel.startsWith("@");
      const isSkipAt =
        isAtRule &&
        (lowerSel.startsWith("@keyframes") ||
          lowerSel.startsWith("@-webkit-keyframes") ||
          lowerSel.startsWith("@font-face"));
      if (isSkipAt) skipDepth += 1;
      blockStack.push({
        selector: lowerSel,
        start: i + 1,
        isAtWrapper: isAtRule,
        skip: isSkipAt,
      });
      tokenStart = i + 1;
      i += 1;
      continue;
    }

    if (ch === 125) {
      const frame = blockStack.pop();
      if (frame) {
        if (frame.skip) {
          skipDepth = Math.max(0, skipDepth - 1);
        } else if (skipDepth === 0 && !frame.isAtWrapper && frame.selector) {
          const body = css.slice(frame.start, i);
          if (!body.includes("{")) {
            rules.push({ selector: frame.selector, body });
            for (const decl of body.split(";")) {
              const colonIdx = decl.indexOf(":");
              if (colonIdx === -1) continue;
              const prop = decl.slice(0, colonIdx).trim().toLowerCase();
              if (!prop.startsWith("--")) continue;
              const val = decl.slice(colonIdx + 1).trim();
              if (!varMap.has(prop)) {
                const direct = parseCssColorToHex(val, 0.85);
                if (direct) varMap.set(prop, direct);
              }
            }
          }
        }
      }
      tokenStart = i + 1;
      i += 1;
      continue;
    }

    i += 1;
  }

  return { rules, varMap };
}

function extractCssBrandSignals(
  css: string,
  parsedHtml: ParsedHtmlSignals
): {
  bg: string | null;
  text: string | null;
  accents: string[];
  radius: EmbedRadius;
  font: EmbedFontFamily;
} {
  const { rules, varMap } = scanCssRulesAndVars(css);
  const accentScores = new Map<string, number>();

  const themeColor = parsedHtml.metas.get("theme-color");
  if (themeColor) {
    addWeightedColor(accentScores, parseCssColorToHex(themeColor), 35);
  }
  const tileColor = parsedHtml.metas.get("msapplication-tilecolor");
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

  for (const { selector, body } of rules) {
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
      } else if (
        prop === "border-radius" &&
        (isButtonOrCta || selector.includes("card") || selector.includes("rounded"))
      ) {
        const pxMatch = val.match(/(\d+(?:\.\d+)?)\s*(px|rem|em)/i);
        if (pxMatch) {
          const rawNum = Number.parseFloat(pxMatch[1]);
          const px = pxMatch[2].toLowerCase() === "px" ? rawNum : rawNum * 16;
          if (px <= 1) radiusCounts.none += 1;
          else if (px <= 7) radiusCounts.sm += 1;
          else if (px <= 14) radiusCounts.md += 1;
          else if (px < 100) radiusCounts.lg += 1;
        }
      } else if (
        prop === "font-family" &&
        (isRootOrBody || selector.includes("h1") || selector.includes("heading"))
      ) {
        const cleanedFont = val.replace(/\bsans-serif\b/gi, "");
        if (MONO_FONT_RE.test(cleanedFont)) monoScore += isRootOrBody ? 3 : 1;
        else if (SERIF_FONT_RE.test(cleanedFont)) serifScore += isRootOrBody ? 3 : 1;
      }
    }
  }

  for (const styleStr of parsedHtml.inlineStyleAttrs) {
    for (const decl of styleStr.split(";")) {
      const colonIdx = decl.indexOf(":");
      if (colonIdx === -1) continue;
      const prop = decl.slice(0, colonIdx).trim().toLowerCase();
      if (prop === "background-color" || prop === "background" || prop === "color") {
        const hex = parseColorValueWithVarMap(decl.slice(colonIdx + 1), varMap);
        addWeightedColor(accentScores, hex, 6);
        break;
      }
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
  const parsedHtml = parseHtmlDocument(input.html, input.siteUrl);
  const combinedCss = [parsedHtml.inlineCss, ...input.cssTexts].join("\n");
  const description =
    parsedHtml.metas.get("description") ??
    parsedHtml.metas.get("og:description") ??
    null;
  const cssSignals = extractCssBrandSignals(combinedCss, parsedHtml);

  const bg = cssSignals.bg ?? "FFFFFF";
  const theme: "light" | "dark" = isDarkColor(bg) ? "dark" : "light";
  const detectedPlace = matchPlaceFromSiteMetadata({
    hostname: input.hostname,
    title: parsedHtml.title,
    description,
    headings: parsedHtml.headings,
    bodyText: parsedHtml.bodyText,
    places: input.places,
  });

  return {
    siteUrl: input.siteUrl,
    hostname: input.hostname,
    siteTitle: parsedHtml.title,
    locale: parsedHtml.locale,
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
