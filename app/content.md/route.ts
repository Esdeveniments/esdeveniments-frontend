import {
  contactEmail,
  getSiteUrlFromRequest,
  githubRepoUrl,
  socialLinks,
} from "@config/index";
import { MCP_TOOLS } from "@config/mcp-tools";
import {
  CHATGPT_PLUGIN_DIRECTORY_URL,
  CLAUDE_CONNECTOR_DIRECTORY_URL,
  MCP_PROTOCOL_VERSION,
  MCP_RATE_LIMIT_PER_MINUTE,
  MCP_RATE_LIMIT_TOTAL_PER_MINUTE,
  MCP_REGISTRY_URL,
  NO_STORE_CACHE_CONTROL,
  PUBLIC_RATE_LIMIT_PER_MINUTE,
} from "@utils/constants";
import { stripLocalePrefix } from "@utils/i18n-routing";
import { isProductionHost } from "@utils/production-host";
import {
  getMarkdownTwinPath,
  MARKDOWN_CONTENT_TYPE,
} from "@utils/proxy-agent";

const NOT_FOUND_MARKDOWN = `# Not found

There is no markdown twin at this URL on Esdeveniments.cat.

- Guide for agents: /llms.txt
- All pages: /sitemap.xml
`;

// The copy below mirrors the /developers pages (messages/en.json). Update it
// when their text changes.
function developersMarkdown(url: string): string {
  return `# Esdeveniments.cat API

A free public REST API for Catalonia's cultural agenda: events, news, categories and places, in Catalan, Spanish and English. Use it in your app, your website or an AI agent.

## API keys

You don't need a key. Read (GET) endpoints are public and need no authentication. Please stay under ${PUBLIC_RATE_LIMIT_PER_MINUTE} requests per minute per IP. The MCP server has its own limits: ${MCP_RATE_LIMIT_PER_MINUTE} per IP and ${MCP_RATE_LIMIT_TOTAL_PER_MINUTE} per minute in total. Above either limit it answers with a 429 and a Retry-After header.

## Quickstart

Make your first call with curl. Lists are paginated: when the last field is false, ask for the next page.

\`\`\`sh
# Today's events in Barcelona
curl "${url}/api/events?place=barcelona&byDate=avui"

# Search events by keyword
curl "${url}/api/events?term=jazz&size=10"

# One event
curl "${url}/api/events/{slug}"
\`\`\`

## Documentation

- [OpenAPI 3.1 spec](${url}/openapi.json)
- [LLM guide (llms.txt)](${url}/llms.txt)
- [Plain-text API reference](${url}/api/llms.txt)

## Try the API

Read calls change nothing, so you can try them right against the production API. Open these examples in your browser:

- [Today's events in Barcelona](${url}/api/events?place=barcelona&byDate=avui&size=5)
- [Search for jazz concerts](${url}/api/events?term=jazz&size=5)
- [All categories](${url}/api/categories)

## AI agents and MCP

Connect an AI agent to our MCP server, or use the WebMCP tools the site registers in the browser.

[Esdeveniments.cat MCP server](${url}/developers/mcp)

## Embeddable website widget

Add an auto-updating local cultural agenda to a hotel, campsite, blog or local portal with one line of code. It detects your website's brand colors and town automatically.

[Configure your website widget](${url}/embed)

## Writes and idempotency

Sponsor checkout (POST /api/sponsors/checkout) accepts an Idempotency-Key header. Send a new key (a UUID) for each attempt and reuse it when you retry: only one checkout session is created.

## GitHub and contact

Follow the project on GitHub, or email us if you need more data or a higher limit.

- [Esdeveniments.cat on GitHub](${socialLinks.github})
- [Website source code (with AGENTS.md)](${githubRepoUrl})
- Email: ${contactEmail}
`;
}

function developersMcpMarkdown(url: string): string {
  const clientConfig = JSON.stringify(
    { mcpServers: { "esdeveniments-cat": { type: "http", url: `${url}/mcp` } } },
    null,
    2,
  );
  const tools = MCP_TOOLS.map(
    (tool) => `- **${tool.name}**: ${tool.description}`,
  ).join("\n");

  return `# Esdeveniments.cat MCP server

The Esdeveniments.cat MCP (Model Context Protocol) server lets an AI agent search cultural events in Catalonia. It is free, read-only and needs no key.

## Connect

If you use Claude, ChatGPT, or Codex, add the connector directly from the directory:

- [Connect in Claude](${CLAUDE_CONNECTOR_DIRECTORY_URL})
- [Connect in ChatGPT](${CHATGPT_PLUGIN_DIRECTORY_URL})

Streamable HTTP transport (JSON-RPC 2.0). Add this to your MCP client config:

\`\`\`json
${clientConfig}
\`\`\`

Protocol version: ${MCP_PROTOCOL_VERSION}.

## Tools

${tools}

## Cards

In Claude and ChatGPT, event searches and event details open in cards. The search is a row of events with image, date, place and link, plus a button that loads more results. The detail card shows the description, price and categories.

## Rate limit

Up to ${MCP_RATE_LIMIT_PER_MINUTE} requests per minute per IP and ${MCP_RATE_LIMIT_TOTAL_PER_MINUTE} requests per minute in total. Above either limit, /mcp answers HTTP 429 with a Retry-After header.

## WebMCP in the browser

Every page of the site also registers WebMCP tools (document.modelContext.registerTool), so browser agents can search events from the page itself.

## Discovery

The server card and the agent skills are at:

- [${url}/.well-known/mcp/server-card.json](${url}/.well-known/mcp/server-card.json)
- [${url}/.well-known/agent-skills/index.json](${url}/.well-known/agent-skills/index.json)

Listed in the official MCP Registry as \`cat.esdeveniments/esdeveniments\`: [${MCP_REGISTRY_URL}](${MCP_REGISTRY_URL})

[All API documentation](${url}/developers)
`;
}

function sitemapMarkdown(url: string): string {
  return `# Cultural events archive

Discover everything that has happened in Catalonia each year. Browse by counties and towns to find the cultural history of the territory.

## Counties of Catalonia

Every county has its own archive page: \`${url}/sitemap/<county-slug>\`

## Main towns

Every town has its own archive page: \`${url}/sitemap/<town-slug>\`

The archive contains cultural events from all the counties of Catalonia. Each link takes you to a detailed history organized by years and months.

- A county or town archive: \`${url}/sitemap/<place-slug>\`
- One month of a place's archive: \`${url}/sitemap/<place-slug>/<year>/<month>\`

## Full lists

The HTML page lists every county and the main towns. These endpoints return the complete lists:

- Counties (comarques): [${url}/api/regions](${url}/api/regions)
- Towns: [${url}/api/cities](${url}/api/cities)

## Sitemap index

- [XML sitemap index](${url}/sitemap.xml): static pages, festes majors, Christmas and Carnival pages, events, places, news
- [Home](${url}/)
`;
}

const MARKDOWN_TWINS = new Map<string, (url: string) => string>([
  ["/developers", developersMarkdown],
  ["/developers/mcp", developersMcpMarkdown],
  ["/sitemap", sitemapMarkdown],
]);

/**
 * /content.md — markdown twins of /developers, /developers/mcp and /sitemap.
 * proxy.ts rewrites a page's `.md` URL here with the page path in a header.
 */
export async function GET(request: Request) {
  const url = getSiteUrlFromRequest({ headers: request.headers });
  const path = getMarkdownTwinPath(request) ?? "";
  const { pathnameWithoutLocale } = stripLocalePrefix(path);
  const renderMarkdown = MARKDOWN_TWINS.get(pathnameWithoutLocale);

  if (!renderMarkdown) {
    return new Response(NOT_FOUND_MARKDOWN, {
      status: 404,
      headers: {
        "Content-Type": MARKDOWN_CONTENT_TYPE,
        "Cache-Control": NO_STORE_CACHE_CONTROL,
      },
    });
  }

  return new Response(renderMarkdown(url), {
    status: 200,
    headers: {
      "Content-Type": MARKDOWN_CONTENT_TYPE,
      "Cache-Control": "public, max-age=86400, stale-while-revalidate=86400",
      // Keep search engines indexing the HTML page, not its markdown twin.
      // The twins are English, so a locale-prefixed URL canonicalizes to the unprefixed page.
      Link: `<${url}${pathnameWithoutLocale}>; rel="canonical"`,
      ...(!isProductionHost(request.headers.get("host")) && {
        "X-Robots-Tag": "noindex, nofollow",
      }),
    },
  });
}
