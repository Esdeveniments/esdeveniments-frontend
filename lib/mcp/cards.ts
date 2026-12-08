import { siteUrl } from "@config/index";
import {
  MCP_APP_BUNDLE_PATH,
  MCP_CARD_DETAIL_URI,
  MCP_CARD_MIME_TYPE,
  MCP_CARD_SEARCH_URI,
} from "@utils/constants";
import type { McpCardResource } from "types/mcp";

export const CARD_RESOURCES = [
  {
    uri: MCP_CARD_SEARCH_URI,
    name: "Events search card",
    description: "Horizontal list of the events a listEvents call returns",
    mimeType: MCP_CARD_MIME_TYPE,
  },
  {
    uri: MCP_CARD_DETAIL_URI,
    name: "Event detail card",
    description: "One event a getEvent call returns",
    mimeType: MCP_CARD_MIME_TYPE,
  },
] as const;

const CARD_STYLES = `html, body { margin: 0; background: transparent }
* { box-sizing: border-box }
body {
  color: var(--color-text-primary, light-dark(#141413, #faf9f5));
  font-family: var(--font-sans, system-ui, sans-serif);
  font-size: var(--font-text-sm-size, 14px);
  line-height: var(--font-text-sm-line-height, 1.45);
}
.track {
  display: flex;
  gap: 12px;
  overflow-x: auto;
  padding: 2px 0 12px;
  scroll-snap-type: x mandatory;
}
.card {
  flex: 0 0 clamp(240px, 72%, 280px);
  display: flex;
  flex-direction: column;
  overflow: hidden;
  scroll-snap-align: start;
  background: var(--color-background-primary, light-dark(#ffffff, #1f1f1d));
  border: 1px solid var(--color-border-secondary, light-dark(#e5e4df, #3a3a37));
  border-radius: var(--border-radius-md, 8px);
}
.card.detail { flex: 1 1 auto; max-width: 560px }
.image {
  display: block;
  width: 100%;
  aspect-ratio: 16 / 9;
  object-fit: cover;
  background: var(--color-background-secondary, light-dark(#f0efec, #2c2c2a));
}
.body { display: flex; flex: 1; flex-direction: column; gap: 6px; padding: 12px }
.title {
  margin: 0;
  font-size: var(--font-text-md-size, 16px);
  font-weight: var(--font-weight-semibold, 600);
  line-height: 1.3;
}
.meta { margin: 0; color: var(--color-text-secondary, light-dark(#5c5b57, #b8b7b2)) }
.description { margin: 0; white-space: pre-line }
.badge, .tag {
  align-self: flex-start;
  padding: 1px 8px;
  font-size: var(--font-text-xs-size, 12px);
  color: var(--color-text-tertiary, light-dark(#8a8984, #8f8e89));
  border: 1px solid var(--color-border-tertiary, light-dark(#d5d4cf, #4a4a46));
  border-radius: var(--border-radius-full, 999px);
}
.tags { display: flex; flex-wrap: wrap; gap: 6px }
.action {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-height: 44px;
  margin-top: auto;
  padding: 0 16px;
  font-weight: 600;
  color: #ffffff;
  text-decoration: none;
  background: #d6002f;
  border-radius: var(--border-radius-md, 8px);
}
.more {
  display: block;
  width: 100%;
  min-height: 44px;
  font: inherit;
  color: inherit;
  cursor: pointer;
  background: transparent;
  border: 1px solid var(--color-border-primary, light-dark(#cfcec9, #5a5a55));
  border-radius: var(--border-radius-md, 8px);
}
.more:disabled { cursor: progress; opacity: 0.6 }
.empty { margin: 0; padding: 12px 0; color: var(--color-text-secondary, light-dark(#5c5b57, #b8b7b2)) }
.skeleton { background: var(--color-background-secondary, light-dark(#f0efec, #2c2c2a)) }
.skeleton.line { height: 12px; border-radius: 4px }
.skeleton.line.short { width: 60% }`;

const SHARED_SCRIPT = `const root = document.getElementById("root");
const LABELS = {
  ca: { see: "Veure l'acte", more: "Més resultats", none: "Cap resultat", promoted: "Promocionat" },
  es: { see: "Ver el evento", more: "Más resultados", none: "Sin resultados", promoted: "Promocionado" },
  en: { see: "See event", more: "More results", none: "No results", promoted: "Promoted" },
};
let lang = "ca";
let labels = LABELS.ca;
let lastResult = null;
let hostLang = "ca";
let forcedLang = null;

function applyLang(next) {
  if (!LABELS[next]) return;
  lang = next;
  labels = LABELS[next];
  document.documentElement.lang = next;
}

function setLocale(locale) {
  const raw = String(locale || "").slice(0, 2).toLowerCase();
  const next = LABELS[raw] ? raw : "ca";
  hostLang = next;
  if (forcedLang || next === lang) return;
  applyLang(next);
  if (lastResult) render(lastResult);
}

// An explicit locale in structuredContent beats hostContext.locale; a null
// locale falls back to the host language.
function syncLocale(data) {
  const requested =
    data && typeof data.locale === "string" && LABELS[data.locale]
      ? data.locale
      : null;
  forcedLang = requested;
  applyLang(forcedLang || hostLang);
}

function el(tag, className) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  return node;
}

function text(tag, className, value) {
  const node = el(tag, className);
  node.textContent = value;
  return node;
}

function formatDay(ymd) {
  try {
    return new Intl.DateTimeFormat(lang, {
      weekday: "short",
      day: "numeric",
      month: "short",
      timeZone: "Europe/Madrid",
    }).format(new Date(ymd + "T12:00:00Z"));
  } catch {
    // An unsupported locale or a bad date leaves the raw value.
    return ymd;
  }
}

function formatWhen(event) {
  const start = formatDay(event.startDate);
  const days =
    event.endDate && event.endDate !== event.startDate
      ? start + " – " + formatDay(event.endDate)
      : start;
  return event.startTime ? days + " · " + event.startTime.slice(0, 5) : days;
}

function placeText(event) {
  const place = String(event.place || "").trim();
  const city = String(event.city || "").trim();
  if (!place) return city;
  if (!city) return place;
  const p = place.toLowerCase();
  const c = city.toLowerCase();
  if (p === c || p.endsWith(", " + c) || p.endsWith("(" + c + ")")) return place;
  return place + ", " + city;
}

function link(url, label) {
  const anchor = el("a", "action");
  anchor.href = url;
  anchor.target = "_blank";
  anchor.rel = "noopener";
  anchor.textContent = label;
  anchor.addEventListener("click", (event) => {
    if (typeof app.openLink !== "function") return;
    event.preventDefault();
    app.openLink({ url }).catch(() => window.open(url, "_blank", "noopener"));
  });
  return anchor;
}

function applyHostContext(ctx) {
  if (!ctx) return;
  if (ctx.theme) applyDocumentTheme(ctx.theme);
  if (ctx.styles && ctx.styles.variables) applyHostStyleVariables(ctx.styles.variables);
  if (ctx.locale) setLocale(ctx.locale);
}

function messageOf(result) {
  const block = result && result.content && result.content[0];
  return (block && block.text) || labels.none;
}`;

const SEARCH_SCRIPT = `let lastArgs = null;
let lastPage = 0;
let track = null;
let loadingMore = false;
let renderGen = 0;

function onToolResult(result) {
  renderGen += 1;
  loadingMore = false;
  render(result);
}

function eventCard(event) {
  const card = el("article", "card");
  if (event.image) {
    const image = el("img", "image");
    image.src = event.image;
    image.alt = "";
    image.loading = "lazy";
    card.append(image);
  }
  const body = el("div", "body");
  body.append(text("h2", "title", event.title));
  body.append(text("p", "meta", formatWhen(event)));
  body.append(text("p", "meta", placeText(event)));
  if (event.promoted) body.append(text("span", "badge", labels.promoted));
  body.append(link(event.url, labels.see));
  card.append(body);
  return card;
}

function render(result) {
  lastResult = result;
  const data = result && result.structuredContent;
  if (!data) {
    forcedLang = null;
    applyLang(hostLang);
    root.replaceChildren(text("p", "empty", messageOf(result)));
    return;
  }
  syncLocale(data);
  root.replaceChildren();
  const events = data.events || [];
  if (events.length === 0) {
    root.append(text("p", "empty", labels.none));
    return;
  }
  track = el("div", "track");
  for (const event of events) track.append(eventCard(event));
  root.append(track);
  lastPage = data.page || 0;
  if (data.hasMore && lastArgs) {
    const more = text("button", "more", labels.more);
    more.type = "button";
    more.disabled = loadingMore;
    more.addEventListener("click", () => loadMore(more));
    root.append(more);
  }
}

async function loadMore(button) {
  if (loadingMore) return;
  loadingMore = true;
  button.disabled = true;
  const gen = renderGen;
  try {
    const result = await app.callServerTool({
      name: "listEvents",
      arguments: { ...lastArgs, page: lastPage + 1 },
    });
    // A fresh toolresult arrived while this call was in flight; drop it.
    if (gen !== renderGen) return;
    const data = result.structuredContent;
    if (result.isError || !data) return;
    const events = data.events || [];
    for (const event of events) track.append(eventCard(event));
    lastPage = data.page;
    if (!data.hasMore) root.querySelector("button.more")?.remove();
    if (lastResult && lastResult.structuredContent) {
      const loaded = lastResult.structuredContent;
      loaded.events = (loaded.events || []).concat(events);
      loaded.page = data.page;
      loaded.hasMore = data.hasMore;
    }
  } catch {
    // Leave the button enabled so the reader can try again.
  } finally {
    if (gen === renderGen) {
      loadingMore = false;
      const current = root.querySelector("button.more");
      if (current) current.disabled = false;
    }
  }
}`;

const DETAIL_SCRIPT = `function onToolResult(result) {
  render(result);
}

function render(result) {
  lastResult = result;
  const event = result && result.structuredContent;
  if (!event) {
    forcedLang = null;
    applyLang(hostLang);
    root.replaceChildren(text("p", "empty", messageOf(result)));
    return;
  }
  syncLocale(event);
  const card = el("article", "card detail");
  if (event.image) {
    const image = el("img", "image");
    image.src = event.image;
    image.alt = "";
    card.append(image);
  }
  const body = el("div", "body");
  body.append(text("h1", "title", event.title));
  body.append(text("p", "meta", formatWhen(event)));
  body.append(text("p", "meta", placeText(event)));
  if (event.price) body.append(text("p", "meta", event.price));
  const description = (event.description || "").slice(0, 500);
  if (description) body.append(text("p", "description", description));
  const categories = event.categories || [];
  if (categories.length > 0) {
    const tags = el("div", "tags");
    for (const category of categories) tags.append(text("span", "tag", category));
    body.append(tags);
  }
  body.append(link(event.url, labels.see));
  card.append(body);
  root.replaceChildren(card);
}`;

const SEARCH_INPUT = `app.addEventListener("toolinput", (params) => {
  lastArgs = params.arguments || {};
  // toolinput can arrive after toolresult; the first render then lacked the
  // args the More button needs, so draw it now.
  if (
    lastResult &&
    lastResult.structuredContent &&
    lastResult.structuredContent.hasMore &&
    !root.querySelector("button.more")
  ) {
    render(lastResult);
  }
});`;

const SKELETON_CARD = `<div class="card"><div class="image skeleton"></div><div class="body"><div class="skeleton line"></div><div class="skeleton line short"></div><div class="skeleton line short"></div></div></div>`;

function cardHtml(appName: string, body: string, toolInput: string, root: string): string {
  return `<!DOCTYPE html>
<html lang="ca">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="color-scheme" content="light dark">
<style>
${CARD_STYLES}
</style>
</head>
<body>
${root}
<script type="module">
import { App, applyDocumentTheme, applyHostStyleVariables } from "${siteUrl}${MCP_APP_BUNDLE_PATH}";

${SHARED_SCRIPT}

${body}

const app = new App({ name: "${appName}", version: "1.0.0" });
app.addEventListener("hostcontextchanged", applyHostContext);
${toolInput}
app.addEventListener("toolresult", onToolResult);
await app.connect();
applyHostContext(app.getHostContext());
</script>
</body>
</html>`;
}

const SEARCH_HTML = cardHtml(
  "esdeveniments-cat-search",
  SEARCH_SCRIPT,
  SEARCH_INPUT,
  `<div id="root"><div class="track" aria-hidden="true">${SKELETON_CARD}${SKELETON_CARD}</div></div>`,
);

const DETAIL_HTML = cardHtml(
  "esdeveniments-cat-detail",
  DETAIL_SCRIPT,
  "",
  `<div id="root"></div>`,
);

// ChatGPT reads ui.domain before openai/widgetDomain, so a Claude sandbox
// domain breaks it. Omitting ui.domain lets Claude use its default
// per-conversation sandbox origin, which is all read-only cards need.
function cardMeta(prefersBorder: boolean): Record<string, unknown> {
  const origin = new URL(siteUrl).origin;
  return {
    ui: {
      prefersBorder,
      csp: { resourceDomains: [origin] },
    },
    "openai/widgetDomain": origin,
  };
}

export function readCardResource(uri: string): McpCardResource | null {
  if (uri === MCP_CARD_SEARCH_URI) {
    return { uri, mimeType: MCP_CARD_MIME_TYPE, text: SEARCH_HTML, _meta: cardMeta(false) };
  }
  if (uri === MCP_CARD_DETAIL_URI) {
    return { uri, mimeType: MCP_CARD_MIME_TYPE, text: DETAIL_HTML, _meta: cardMeta(true) };
  }
  return null;
}
