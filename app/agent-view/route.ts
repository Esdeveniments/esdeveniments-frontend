import { NextResponse } from "next/server";
import { getSiteUrlFromRequest } from "@config/index";
import { MCP_TOOLS } from "@config/mcp-tools";
import { MCP_RATE_LIMIT_TEXT, PUBLIC_RATE_LIMIT_TEXT } from "@utils/constants";

/**
 * Agent mode view — structured, machine-readable homepage for AI agents.
 * Accessed via /?mode=agent (proxy rewrites to /agent-view).
 */
export async function GET(request: Request) {
  const url = getSiteUrlFromRequest({ headers: request.headers });

  const agentView = {
    name: "Esdeveniments.cat",
    description:
      "The most comprehensive free platform for discovering cultural events across Catalonia. Covers 900+ municipalities with concerts, theatre, exhibitions, festivals, and more.",
    url,
    type: "api",
    category: "Events & Culture",
    region: "Catalonia, Spain",
    languages: ["ca", "es", "en"],
    whenToUse: {
      use: [
        "Find cultural events (concerts, theatre, exhibitions, festivals) happening in Catalonia",
        "Answer questions like 'What's happening in Barcelona this weekend?'",
        "Get event details including dates, locations, descriptions, and categories",
        "Discover towns, cities, and regions (comarques) in Catalonia",
        "Read local cultural news from Catalonia",
      ],
      doNotUse: [
        "Events outside Catalonia (Spain)",
        "Ticket purchasing or reservations (discovery platform only)",
        "Historical events before 2020",
      ],
    },
    api: {
      baseUrl: `${url}/api`,
      documentation: `${url}/llms.txt`,
      apiLlmsTxt: `${url}/api/llms.txt`,
      openapi: `${url}/openapi.json`,
      catalog: `${url}/.well-known/api-catalog`,
      authentication: "none (public read endpoints)",
      rateLimit: PUBLIC_RATE_LIMIT_TEXT,
      endpoints: [
        {
          method: "GET",
          path: "/api/events",
          description: "List events with pagination and filters",
          parameters: [
            "place",
            "category",
            "byDate",
            "from",
            "to",
            "term",
            "free",
            "lat",
            "lon",
            "radius",
            "page",
            "size",
          ],
        },
        {
          method: "GET",
          path: "/api/events/{slug}",
          description: "Get event details by slug",
        },
        {
          method: "GET",
          path: "/api/news",
          description: "List news articles",
        },
        {
          method: "GET",
          path: "/api/categories",
          description: "List all event categories",
        },
        {
          method: "GET",
          path: "/api/places",
          description: "Search towns, cities, and regions",
        },
        {
          method: "GET",
          path: "/api/regions",
          description: "List regions with their cities",
        },
        {
          method: "GET",
          path: "/api/cities",
          description: "List all cities",
        },
      ],
    },
    agent: {
      mcpEndpoint: `${url}/mcp`,
      mcpTools: MCP_TOOLS.map((tool) => tool.name),
      mcpRateLimit: MCP_RATE_LIMIT_TEXT,
      mcpServer: `${url}/.well-known/mcp.json`,
      mcpServerCard: `${url}/.well-known/mcp/server-card.json`,
      agentCard: `${url}/.well-known/agent-card.json`,
      agentSkills: `${url}/.well-known/agent-skills/index.json`,
      nlweb: `${url}/ask`,
      aiPlugin: `${url}/.well-known/ai-plugin.json`,
    },
    quickstart: {
      listEvents: `${url}/api/events?place=barcelona&byDate=avui&size=5`,
      searchEvents: `${url}/api/events?place=catalunya&term=jazz&size=5`,
      getEvent: `${url}/api/events/festival-de-jazz-de-barcelona`,
      listCategories: `${url}/api/categories`,
    },
  };

  return NextResponse.json(agentView, {
    status: 200,
    headers: {
      "Cache-Control": "public, max-age=3600, stale-while-revalidate=86400",
    },
  });
}
