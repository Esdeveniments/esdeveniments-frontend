import type { EmbedConfig, EmbedSnippetResult } from "types/embed";
import { DEFAULT_LOCALE } from "types/i18n";
import { DEFAULT_FILTER_VALUE } from "@utils/constants";
import { normalizeHexColor } from "@utils/embed-colors";
import { localizePath } from "@utils/i18n-routing";
import {
  buildEmbedWidgetUrl,
  EMBED_DEFAULT_LIMIT,
  EMBED_MAX_TITLE_LENGTH,
  sanitizeEmbedSlug,
  sanitizeUtmSource,
} from "@lib/validation/embed";

export function escapeHtmlAttr(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

export function estimateWidgetHeight(config: EmbedConfig): number {
  const header = config.showHeader ? 68 : 16;
  const footer = config.showFooter ? 44 : 8;
  if (config.layout === "cards") {
    const rows = Math.ceil(config.limit / 2);
    return header + rows * 250 + footer;
  }
  if (config.layout === "compact") {
    return header + config.limit * 56 + footer;
  }
  return header + config.limit * 92 + footer;
}

export function buildEmbedSnippets(
  origin: string,
  config: EmbedConfig,
  iframeTitle: string
): EmbedSnippetResult {
  const normalizedOrigin = origin.replace(/\/+$/, "");
  const place = sanitizeEmbedSlug(config.place, "catalunya");
  const widgetUrl = buildEmbedWidgetUrl(normalizedOrigin, config);
  const iframeOnlyUrl = buildEmbedWidgetUrl(normalizedOrigin, {
    ...config,
    showFooter: false,
  });
  const canonicalPlaceUrl = `${normalizedOrigin}${localizePath(`/${place}`, config.locale)}`;
  const recommendedHeight = estimateWidgetHeight({
    ...config,
    showFooter: false,
  });

  const containerAttrs: Array<[string, string]> = [
    ["class", "esdeveniments-widget"],
    ["data-place", place],
  ];

  if (config.locale !== DEFAULT_LOCALE) {
    containerAttrs.push(["data-lang", config.locale]);
  }
  if (config.category && config.category !== DEFAULT_FILTER_VALUE) {
    containerAttrs.push(["data-category", config.category]);
  }
  if (config.byDate !== "all") {
    containerAttrs.push(["data-date", config.byDate]);
  }
  if (config.freeOnly) {
    containerAttrs.push(["data-free", "1"]);
  }
  if (config.limit !== EMBED_DEFAULT_LIMIT) {
    containerAttrs.push(["data-limit", String(config.limit)]);
  }
  if (config.layout !== "list") {
    containerAttrs.push(["data-layout", config.layout]);
  }
  if (config.theme !== "auto") {
    containerAttrs.push(["data-theme", config.theme]);
  }

  const accent = normalizeHexColor(config.accent);
  const bg = normalizeHexColor(config.bg);
  const surface = normalizeHexColor(config.surface);
  const text = normalizeHexColor(config.text);
  if (accent) containerAttrs.push(["data-accent", `#${accent}`]);
  if (bg) containerAttrs.push(["data-bg", `#${bg}`]);
  if (surface) containerAttrs.push(["data-surface", `#${surface}`]);
  if (text) containerAttrs.push(["data-text", `#${text}`]);

  if (config.theme !== "auto" || config.radius !== "md") {
    containerAttrs.push(["data-radius", config.radius]);
  }
  if (config.theme !== "auto" || config.font !== "sans") {
    containerAttrs.push(["data-font", config.font]);
  }
  if (config.title?.trim()) {
    containerAttrs.push([
      "data-title",
      config.title.trim().slice(0, EMBED_MAX_TITLE_LENGTH),
    ]);
  }
  if (!config.showImages) containerAttrs.push(["data-images", "0"]);
  if (!config.showCategory) containerAttrs.push(["data-categories", "0"]);
  if (!config.showHeader) containerAttrs.push(["data-header", "0"]);
  const utmSource = sanitizeUtmSource(config.utmSource);
  if (utmSource) containerAttrs.push(["data-host", utmSource]);

  const attrString = containerAttrs
    .map(([k, v]) => `${k}="${escapeHtmlAttr(v)}"`)
    .join(" ");

  const escapedTitle = escapeHtmlAttr(iframeTitle);
  const escapedCanonical = escapeHtmlAttr(canonicalPlaceUrl);
  const attributionLink = `<a href="${escapedCanonical}" target="_blank" rel="noopener">${escapedTitle}</a>`;

  const scriptSnippet = `<div ${attrString}>${attributionLink}</div>\n<script src="${escapeHtmlAttr(`${normalizedOrigin}/embed.js`)}" async></script>`;

  const iframeSnippet = `<iframe src="${escapeHtmlAttr(iframeOnlyUrl)}" title="${escapedTitle}" width="100%" height="${recommendedHeight}" style="border:0;width:100%;max-width:100%;display:block;" loading="lazy" referrerpolicy="strict-origin-when-cross-origin"></iframe>\n<p style="margin:6px 0 0;font:12px/1.4 system-ui,-apple-system,sans-serif;text-align:right;">${attributionLink}</p>`;

  return {
    widgetUrl,
    canonicalPlaceUrl,
    scriptSnippet,
    iframeSnippet,
    recommendedHeight,
  };
}
