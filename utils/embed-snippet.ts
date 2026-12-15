import type { EmbedConfig, EmbedSnippetResult } from "types/embed";
import { DEFAULT_LOCALE } from "types/i18n";
import { DEFAULT_FILTER_VALUE } from "@utils/constants";
import { normalizeHexColor } from "@utils/embed-colors";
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
  const footer = 44;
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
  const widgetUrl = buildEmbedWidgetUrl(normalizedOrigin, config);
  const recommendedHeight = estimateWidgetHeight(config);

  const scriptAttrs: Array<[string, string]> = [
    ["src", `${normalizedOrigin}/embed.js`],
    ["data-place", sanitizeEmbedSlug(config.place, "catalunya")],
  ];

  if (config.locale !== DEFAULT_LOCALE) {
    scriptAttrs.push(["data-lang", config.locale]);
  }
  if (config.category && config.category !== DEFAULT_FILTER_VALUE) {
    scriptAttrs.push(["data-category", config.category]);
  }
  if (config.byDate !== "all") {
    scriptAttrs.push(["data-date", config.byDate]);
  }
  if (config.freeOnly) {
    scriptAttrs.push(["data-free", "1"]);
  }
  if (config.limit !== EMBED_DEFAULT_LIMIT) {
    scriptAttrs.push(["data-limit", String(config.limit)]);
  }
  if (config.layout !== "list") {
    scriptAttrs.push(["data-layout", config.layout]);
  }
  if (config.theme !== "auto") {
    scriptAttrs.push(["data-theme", config.theme]);
  }

  const accent = normalizeHexColor(config.accent);
  const bg = normalizeHexColor(config.bg);
  const surface = normalizeHexColor(config.surface);
  const text = normalizeHexColor(config.text);
  if (accent) scriptAttrs.push(["data-accent", `#${accent}`]);
  if (bg) scriptAttrs.push(["data-bg", `#${bg}`]);
  if (surface) scriptAttrs.push(["data-surface", `#${surface}`]);
  if (text) scriptAttrs.push(["data-text", `#${text}`]);

  if (config.radius !== "md") {
    scriptAttrs.push(["data-radius", config.radius]);
  }
  if (config.font !== "sans") {
    scriptAttrs.push(["data-font", config.font]);
  }
  if (config.title?.trim()) {
    scriptAttrs.push([
      "data-title",
      config.title.trim().slice(0, EMBED_MAX_TITLE_LENGTH),
    ]);
  }
  if (!config.showImages) scriptAttrs.push(["data-images", "0"]);
  if (!config.showCategory) scriptAttrs.push(["data-categories", "0"]);
  if (!config.showHeader) scriptAttrs.push(["data-header", "0"]);
  const utmSource = sanitizeUtmSource(config.utmSource);
  if (utmSource) scriptAttrs.push(["data-host", utmSource]);

  const attrString = scriptAttrs
    .map(([k, v]) => `${k}="${escapeHtmlAttr(v)}"`)
    .join(" ");

  const scriptSnippet = `<script ${attrString} async></script>`;

  const iframeSnippet = `<iframe src="${escapeHtmlAttr(widgetUrl)}" title="${escapeHtmlAttr(iframeTitle)}" width="100%" height="${recommendedHeight}" style="border:0;width:100%;max-width:100%;display:block;" loading="lazy" referrerpolicy="strict-origin-when-cross-origin"></iframe>`;

  return {
    widgetUrl,
    scriptSnippet,
    iframeSnippet,
    recommendedHeight,
  };
}
