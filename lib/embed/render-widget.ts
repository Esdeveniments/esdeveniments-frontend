import type { EventSummaryResponseDTO } from "types/api/event";
import type {
  EmbedConfig,
  EmbedWidgetCopy,
  ResolvedEmbedPalette,
} from "types/embed";
import type { AppLocale } from "types/i18n";
import {
  EMBED_FONT_STACKS,
  EMBED_RADIUS_PX,
  resolveEmbedPalette,
} from "@utils/embed-colors";
import { getFormattedDate } from "@utils/date-helpers";
import { buildOptimizedImageUrl } from "@utils/image-cache";
import { getOptimalImageQuality } from "@utils/image-quality";
import { getShortMonthNames } from "@utils/constants";
import { escapeHtmlAttr } from "@utils/embed-snippet";
import { localizePath } from "@utils/i18n-routing";

const escapeHtml = escapeHtmlAttr;
const EMBED_IMAGE_QUALITY = getOptimalImageQuality({ isExternal: true });

function buildUtmUrl(
  baseUrl: string,
  hostCampaign: string | null
): string {
  const params = new URLSearchParams({
    utm_source: "widget",
    utm_medium: "embed",
    utm_campaign: hostCampaign || "partner",
  });
  return `${baseUrl}?${params.toString()}`;
}

function formatPaletteCssVars(palette: ResolvedEmbedPalette): string {
  return [
    `--esd-bg:${palette.bg}`,
    `--esd-surface:${palette.surface}`,
    `--esd-surface-hover:${palette.surfaceHover}`,
    `--esd-text:${palette.text}`,
    `--esd-muted:${palette.muted}`,
    `--esd-border:${palette.border}`,
    `--esd-border-subtle:${palette.borderSubtle}`,
    `--esd-accent:${palette.accent}`,
    `--esd-accent-fg:${palette.accentFg}`,
    `--esd-accent-text:${palette.accentText}`,
    `--esd-accent-soft:${palette.accentSoft}`,
  ].join(";");
}

function extractDayAndMonth(
  startDate: string,
  locale: AppLocale
): { day: string; month: string } {
  const parsed = new Date(startDate);
  if (Number.isNaN(parsed.getTime())) {
    return { day: "—", month: "" };
  }
  const madrid = new Date(
    parsed.toLocaleString("en-US", { timeZone: "Europe/Madrid" })
  );
  const shortMonths = getShortMonthNames(locale);
  const day = String(madrid.getDate());
  const month = (shortMonths[madrid.getMonth()] ?? "").replace(/\.$/, "");
  return { day, month };
}

function formatEventLocation(event: EventSummaryResponseDTO): string {
  const cityName = event.city?.name?.trim();
  const rawLocation = event.location?.trim();
  if (rawLocation && cityName) {
    if (rawLocation.toLowerCase().includes(cityName.toLowerCase())) {
      return rawLocation;
    }
    return `${rawLocation} · ${cityName}`;
  }
  return rawLocation || cityName || "";
}

function renderEventItem(input: {
  event: EventSummaryResponseDTO;
  config: EmbedConfig;
  siteOrigin: string;
  categoryLabel: string | null;
}): string {
  const { event, config, siteOrigin, categoryLabel } = input;
  const eventPath = localizePath(`/e/${event.slug}`, config.locale);
  const href = buildUtmUrl(`${siteOrigin}${eventPath}`, config.utmSource);
  const dateInfo = getFormattedDate(
    event.startDate,
    event.endDate,
    config.locale
  );
  const dateLabel =
    dateInfo.formattedEnd && dateInfo.formattedEnd !== dateInfo.formattedStart
      ? `${dateInfo.formattedStart} – ${dateInfo.formattedEnd}`
      : dateInfo.formattedStart;
  const locationLabel = formatEventLocation(event);
  const badge = extractDayAndMonth(event.startDate, config.locale);

  const isCards = config.layout === "cards";
  const imageSrc =
    config.showImages && event.imageUrl
      ? buildOptimizedImageUrl(event.imageUrl, event.hash, {
          width: isCards ? 480 : 240,
          quality: EMBED_IMAGE_QUALITY,
          format: "webp",
        })
      : "";
  const imgWidth = isCards ? 480 : 68;
  const imgHeight = isCards ? 300 : 68;

  const categoryChip =
    config.showCategory && categoryLabel
      ? `<span class="esd-chip">${escapeHtml(categoryLabel)}</span>`
      : "";

  if (config.layout === "compact") {
    return `<li class="esd-item esd-item-compact">
      <a class="esd-row" href="${escapeHtml(href)}" target="_blank" rel="noopener">
        <span class="esd-date-box" aria-hidden="true">
          <span class="esd-date-day">${escapeHtml(badge.day)}</span>
          <span class="esd-date-month">${escapeHtml(badge.month)}</span>
        </span>
        <span class="esd-body">
          <span class="esd-title">${escapeHtml(event.title)}</span>
          <span class="esd-meta">${escapeHtml(
            [dateLabel, locationLabel].filter(Boolean).join(" · ")
          )}</span>
        </span>
        ${categoryChip}
      </a>
    </li>`;
  }

  const mediaHtml = config.showImages
    ? imageSrc
      ? `<span class="esd-media"><img src="${escapeHtml(imageSrc)}" alt="" width="${imgWidth}" height="${imgHeight}" loading="lazy" decoding="async" /></span>`
      : `<span class="esd-media esd-media-fallback" aria-hidden="true"><span class="esd-fb-day">${escapeHtml(badge.day)}</span><span class="esd-fb-month">${escapeHtml(badge.month)}</span></span>`
    : "";

  if (config.layout === "cards") {
    return `<li class="esd-item esd-item-card">
      <a class="esd-card" href="${escapeHtml(href)}" target="_blank" rel="noopener">
        ${mediaHtml}
        <span class="esd-card-body">
          <span class="esd-card-top">
            <span class="esd-date-pill">${escapeHtml(dateLabel)}</span>
            ${categoryChip}
          </span>
          <span class="esd-title">${escapeHtml(event.title)}</span>
          ${
            locationLabel
              ? `<span class="esd-meta">${escapeHtml(locationLabel)}</span>`
              : ""
          }
        </span>
      </a>
    </li>`;
  }

  return `<li class="esd-item esd-item-list">
    <a class="esd-row" href="${escapeHtml(href)}" target="_blank" rel="noopener">
      ${mediaHtml}
      <span class="esd-body">
        <span class="esd-row-top">
          <span class="esd-date-pill">${escapeHtml(dateLabel)}</span>
          ${categoryChip}
        </span>
        <span class="esd-title">${escapeHtml(event.title)}</span>
        ${
          locationLabel
            ? `<span class="esd-meta">${escapeHtml(locationLabel)}</span>`
            : ""
        }
      </span>
    </a>
  </li>`;
}

const RESIZE_AND_THEME_SCRIPT = `<script>(function(){
var root=document.documentElement;
var frameId="";
try{frameId=new URLSearchParams(window.location.search).get("eid")||"";}catch(e){}
function postHeight(){
  var el=document.getElementById("esd-widget");
  if(!el||!window.parent||window.parent===window)return;
  var h=Math.ceil(el.getBoundingClientRect().height);
  if(h>0){window.parent.postMessage({type:"esdeveniments:resize",id:frameId,height:h},"*");}
}
if(typeof ResizeObserver==="function"){
  var ro=new ResizeObserver(postHeight);
  var target=document.getElementById("esd-widget");
  if(target)ro.observe(target);
}
window.addEventListener("load",postHeight);
setTimeout(postHeight,120);
var HEX=/^#[0-9A-Fa-f]{6}$/;
var RADII={none:"0px",sm:"6px",md:"12px",lg:"18px"};
var RADII_SM={none:"0px",sm:"2px",md:"8px",lg:"14px"};
var FONTS={
  sans:"system-ui,-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif",
  serif:"Georgia,'Iowan Old Style','Palatino Linotype',Palatino,'Times New Roman',serif",
  mono:"ui-monospace,SFMono-Regular,Menlo,Monaco,Consolas,'Liberation Mono',monospace"
};
var VARS={
  bg:"--esd-bg",surface:"--esd-surface",surfaceHover:"--esd-surface-hover",
  text:"--esd-text",muted:"--esd-muted",border:"--esd-border",borderSubtle:"--esd-border-subtle",
  accent:"--esd-accent",accentFg:"--esd-accent-fg",accentText:"--esd-accent-text",accentSoft:"--esd-accent-soft"
};
window.addEventListener("message",function(ev){
  if(ev.origin!==window.location.origin)return;
  var d=ev&&ev.data;
  if(!d||d.type!=="esdeveniments:theme")return;
  if(d.palette&&typeof d.palette==="object"){
    for(var k in VARS){
      var v=d.palette[k];
      if(typeof v==="string"&&HEX.test(v)){root.style.setProperty(VARS[k],v);}
    }
  }
  if(typeof d.radius==="string"&&RADII[d.radius]){
    root.style.setProperty("--esd-radius",RADII[d.radius]);
    root.style.setProperty("--esd-radius-sm",RADII_SM[d.radius]);
  }
  if(typeof d.font==="string"&&FONTS[d.font]){root.style.setProperty("--esd-font",FONTS[d.font]);}
  postHeight();
});
})();</script>`;

export function renderEmbedWidgetHtml(input: {
  config: EmbedConfig;
  events: EventSummaryResponseDTO[];
  siteOrigin: string;
  placeUrlPath: string;
  copy: EmbedWidgetCopy;
  resolveCategoryLabel: (event: EventSummaryResponseDTO) => string | null;
  usedFallback: boolean;
}): string {
  const {
    config,
    events,
    siteOrigin,
    placeUrlPath,
    copy,
    resolveCategoryLabel,
    usedFallback,
  } = input;

  const lightPalette = resolveEmbedPalette({
    mode: "light",
    accent: config.accent,
    bg: config.bg,
    surface: config.surface,
    text: config.text,
  });
  const darkPalette = resolveEmbedPalette({
    mode: "dark",
    accent: config.accent,
    bg: config.bg,
    surface: config.surface,
    text: config.text,
  });

  const primaryPalette = config.theme === "dark" ? darkPalette : lightPalette;
  const supportsAutoDark = config.theme === "auto" && !config.bg;

  const radiusPx = EMBED_RADIUS_PX[config.radius];
  const radiusInnerPx = Math.max(0, radiusPx - 4);
  const fontStack = EMBED_FONT_STACKS[config.font];
  const headingText = config.title || copy.defaultTitle;
  const canonicalPlaceUrl = `${siteOrigin}${localizePath(placeUrlPath, config.locale)}`;
  const viewAllUrl = buildUtmUrl(canonicalPlaceUrl, config.utmSource);
  const homeBrandUrl = buildUtmUrl(
    `${siteOrigin}${localizePath("/", config.locale)}`,
    config.utmSource
  );

  const itemsHtml = events
    .slice(0, config.limit)
    .map((event) =>
      renderEventItem({
        event,
        config,
        siteOrigin,
        categoryLabel: resolveCategoryLabel(event),
      })
    )
    .join("");

  const subtitleText = usedFallback
    ? copy.fallbackSubtitle
    : copy.subtitleCount;

  const headerHtml = config.showHeader
    ? `<header class="esd-header">
        <div class="esd-header-text">
          <h1 class="esd-heading">${escapeHtml(headingText)}</h1>
          ${
            subtitleText
              ? `<p class="esd-subtitle">${escapeHtml(subtitleText)}</p>`
              : ""
          }
        </div>
        <a class="esd-view-all" href="${escapeHtml(viewAllUrl)}" target="_blank" rel="noopener">
          <span>${escapeHtml(copy.viewAllLabel)}</span>
          <span aria-hidden="true">→</span>
        </a>
      </header>`
    : "";

  const contentHtml =
    events.length > 0
      ? `<ul class="esd-list esd-layout-${config.layout}">${itemsHtml}</ul>`
      : `<div class="esd-empty">
          <p class="esd-empty-title">${escapeHtml(copy.emptyTitle)}</p>
          <p class="esd-empty-sub">${escapeHtml(copy.emptySubtitle)}</p>
          <a class="esd-empty-cta" href="${escapeHtml(viewAllUrl)}" target="_blank" rel="noopener">${escapeHtml(copy.viewAllLabel)}</a>
        </div>`;

  const css = `
:root{${formatPaletteCssVars(primaryPalette)};--esd-radius:${radiusPx}px;--esd-radius-sm:${radiusInnerPx}px;--esd-font:${fontStack};color-scheme:${config.theme === "dark" ? "dark" : supportsAutoDark ? "light dark" : "light"}}
${supportsAutoDark ? `@media (prefers-color-scheme:dark){:root{${formatPaletteCssVars(darkPalette)}}}` : ""}
*,*::before,*::after{box-sizing:border-box}
html,body{margin:0;padding:0;background:var(--esd-bg);color:var(--esd-text);font-family:var(--esd-font);-webkit-font-smoothing:antialiased;line-height:1.45}
.esd-widget{background:var(--esd-bg);color:var(--esd-text);border:1px solid var(--esd-border);border-radius:var(--esd-radius);overflow:hidden}
.esd-header{display:flex;align-items:flex-end;justify-content:space-between;gap:12px;padding:16px 18px 14px;border-bottom:1px solid var(--esd-border-subtle)}
.esd-header-text{min-width:0}
.esd-heading{margin:0;font-size:1.05rem;font-weight:700;letter-spacing:-0.015em;color:var(--esd-text);line-height:1.25}
.esd-subtitle{margin:3px 0 0;font-size:0.78rem;color:var(--esd-muted)}
.esd-view-all{display:inline-flex;align-items:center;gap:4px;flex-shrink:0;font-size:0.8rem;font-weight:600;color:var(--esd-accent-text);text-decoration:none;padding:5px 10px;border-radius:999px;background:var(--esd-accent-soft);transition:opacity .15s ease}
.esd-view-all:hover{opacity:.85}
.esd-view-all:focus-visible,.esd-row:focus-visible,.esd-card:focus-visible,.esd-brand-link:focus-visible,.esd-empty-cta:focus-visible{outline:2px solid var(--esd-accent);outline-offset:2px}
.esd-list{list-style:none;margin:0;padding:8px;display:flex;flex-direction:column;gap:4px}
.esd-layout-cards{display:grid;grid-template-columns:repeat(auto-fill,minmax(210px,1fr));gap:12px;padding:14px}
.esd-item{margin:0;padding:0;min-width:0}
.esd-row{display:flex;align-items:center;gap:12px;padding:10px;border-radius:var(--esd-radius-sm);text-decoration:none;color:inherit;transition:background-color .15s ease}
.esd-row:hover{background:var(--esd-surface-hover)}
.esd-item-compact .esd-row{padding:8px 10px;gap:10px}
.esd-media{width:68px;height:68px;flex-shrink:0;border-radius:var(--esd-radius-sm);overflow:hidden;background:var(--esd-surface);display:flex;align-items:center;justify-content:center;border:1px solid var(--esd-border-subtle)}
.esd-media img{width:100%;height:100%;object-fit:cover;display:block}
.esd-media-fallback{flex-direction:column;background:var(--esd-accent-soft);color:var(--esd-accent-text);border-color:transparent}
.esd-fb-day{font-size:1.2rem;font-weight:700;line-height:1}
.esd-fb-month{font-size:0.68rem;font-weight:600;text-transform:uppercase;letter-spacing:.04em;margin-top:2px}
.esd-body{min-width:0;flex:1;display:flex;flex-direction:column;gap:3px}
.esd-row-top,.esd-card-top{display:flex;align-items:center;flex-wrap:wrap;gap:6px}
.esd-date-pill{font-size:0.74rem;font-weight:600;color:var(--esd-accent-text)}
.esd-chip{font-size:0.7rem;font-weight:500;color:var(--esd-muted);background:var(--esd-surface);border:1px solid var(--esd-border-subtle);padding:1px 7px;border-radius:999px;white-space:nowrap;max-width:160px;overflow:hidden;text-overflow:ellipsis}
.esd-title{font-size:0.93rem;font-weight:650;color:var(--esd-text);display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;line-height:1.3}
.esd-meta{font-size:0.78rem;color:var(--esd-muted);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.esd-date-box{width:42px;height:42px;flex-shrink:0;border-radius:var(--esd-radius-sm);background:var(--esd-accent);color:var(--esd-accent-fg);display:flex;flex-direction:column;align-items:center;justify-content:center;line-height:1}
.esd-date-day{font-size:0.95rem;font-weight:700}
.esd-date-month{font-size:0.62rem;font-weight:600;text-transform:uppercase;letter-spacing:.03em;margin-top:2px}
.esd-card{display:flex;flex-direction:column;height:100%;border-radius:var(--esd-radius-sm);border:1px solid var(--esd-border-subtle);background:var(--esd-surface);overflow:hidden;text-decoration:none;color:inherit;transition:transform .15s ease,border-color .15s ease}
.esd-card:hover{transform:translateY(-1px);border-color:var(--esd-border)}
.esd-item-card .esd-media{width:100%;height:auto;aspect-ratio:16/10;border-radius:0;border:0;border-bottom:1px solid var(--esd-border-subtle)}
.esd-card-body{padding:11px 12px 13px;display:flex;flex-direction:column;gap:5px;flex:1}
.esd-empty{padding:28px 18px;text-align:center}
.esd-empty-title{margin:0;font-size:0.95rem;font-weight:650;color:var(--esd-text)}
.esd-empty-sub{margin:4px 0 14px;font-size:0.82rem;color:var(--esd-muted)}
.esd-empty-cta{display:inline-flex;align-items:center;padding:7px 14px;border-radius:999px;background:var(--esd-accent);color:var(--esd-accent-fg);font-size:0.82rem;font-weight:600;text-decoration:none}
.esd-footer{display:flex;align-items:center;justify-content:space-between;gap:8px;padding:10px 18px;border-top:1px solid var(--esd-border-subtle);background:var(--esd-surface);font-size:0.74rem;color:var(--esd-muted)}
.esd-brand-link{color:var(--esd-accent-text);font-weight:650;text-decoration:none}
.esd-brand-link:hover{text-decoration:underline}
@media (max-width:420px){
  .esd-header{padding:14px 14px 12px;flex-direction:column;align-items:flex-start}
  .esd-media{width:56px;height:56px}
  .esd-footer{padding:9px 14px}
}
@media (prefers-reduced-motion:reduce){*{transition:none!important}}
`.trim();

  const footerHtml = config.showFooter
    ? `<footer class="esd-footer">
  <span>${escapeHtml(copy.poweredByPrefix)} <a class="esd-brand-link" href="${escapeHtml(homeBrandUrl)}" target="_blank" rel="noopener">esdeveniments.cat</a></span>
  <a class="esd-brand-link" href="${escapeHtml(viewAllUrl)}" target="_blank" rel="noopener">${escapeHtml(copy.viewAllLabel)}</a>
</footer>`
    : "";

  return `<!DOCTYPE html>
<html lang="${escapeHtml(config.locale)}">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width,initial-scale=1" />
<meta name="robots" content="noindex,follow" />
<link rel="canonical" href="${escapeHtml(canonicalPlaceUrl)}" />
<title>${escapeHtml(headingText)} — Esdeveniments.cat</title>
<style>${css}</style>
</head>
<body>
<section id="esd-widget" class="esd-widget" aria-label="${escapeHtml(headingText)}">
${headerHtml}
${contentHtml}
${footerHtml}
</section>
${RESIZE_AND_THEME_SCRIPT}
</body>
</html>`;
}
