/**
 * Tools served by the MCP endpoint (app/mcp/route.ts) and listed on the
 * /developers/mcp page. Change them here so both stay in sync.
 */
export const MCP_TOOLS = [
  {
    name: "listEvents",
    title: "Search events",
    description:
      "Search and browse cultural events in Catalonia by place, date, category, or keyword. Returns paginated event listings.",
    inputSchema: {
      type: "object" as const,
      properties: {
        place: { type: "string", description: "Place slug (e.g. 'barcelona', 'girona', 'maresme')" },
        category: { type: "string", description: "Category slug (e.g. 'musica', 'teatre', 'exposicions')" },
        byDate: {
          type: "string",
          description: "Date shortcut: 'avui' (today), 'dema' (tomorrow), 'setmana' (this week), 'cap-de-setmana' (this weekend)",
        },
        term: { type: "string", description: "Free-text search keyword" },
        page: { type: "integer", description: "Page number (0-indexed, default 0)" },
        size: { type: "integer", description: "Results per page (default 15, max 50)" },
      },
    },
    annotations: { title: "List Events", readOnlyHint: true, destructiveHint: false, openWorldHint: true },
    _meta: { ui: { resourceUri: "ui://esdeveniments-cat/events-search" } },
  },
  {
    name: "getEvent",
    title: "Get event details",
    description: "Get full details for a single cultural event by its slug. Returns title, dates, location, description, and categories.",
    inputSchema: {
      type: "object" as const,
      properties: {
        slug: { type: "string", description: "Event slug" },
      },
      required: ["slug"],
    },
    annotations: { title: "Get Event Details", readOnlyHint: true, destructiveHint: false, openWorldHint: false },
    _meta: { ui: { resourceUri: "ui://esdeveniments-cat/event-detail" } },
  },
  {
    name: "listNews",
    title: "List news",
    description: "Browse local cultural news articles from Catalonia, optionally filtered by place.",
    inputSchema: {
      type: "object" as const,
      properties: {
        place: { type: "string", description: "Filter by place slug" },
        page: { type: "integer", description: "Page number (0-indexed)" },
        size: { type: "integer", description: "Results per page (default 15)" },
      },
    },
    outputSchema: {
      type: "object" as const,
      properties: {
        news: {
          type: "array",
          items: {
            type: "object",
            properties: {
              title: { type: "string" },
              slug: { type: "string" },
              url: { type: "string" },
              description: { type: "string" },
              imageUrl: { type: "string" },
            },
          },
        },
        pagination: {
          type: "object",
          properties: {
            currentPage: { type: "integer" },
            totalPages: { type: "integer" },
            totalElements: { type: "integer" },
            last: { type: "boolean" },
          },
        },
      },
    },
    annotations: { title: "List News", readOnlyHint: true, destructiveHint: false, openWorldHint: true },
  },
  {
    name: "listCategories",
    title: "List categories",
    description: "List all event categories available on Esdeveniments.cat (concerts, theatre, exhibitions, festivals, etc.)",
    inputSchema: { type: "object" as const, properties: {} },
    outputSchema: {
      type: "object" as const,
      properties: {
        categories: {
          type: "array",
          items: {
            type: "object",
            properties: {
              id: { type: "integer" },
              name: { type: "string" },
              slug: { type: "string" },
            },
          },
        },
      },
    },
    annotations: { title: "List Categories", readOnlyHint: true, destructiveHint: false, openWorldHint: false },
  },
  {
    name: "listPlaces",
    title: "List places",
    description: "List all towns, cities, and regions (comarques) in Catalonia where events are available.",
    inputSchema: { type: "object" as const, properties: {} },
    outputSchema: {
      type: "object" as const,
      properties: {
        places: {
          type: "array",
          items: {
            type: "object",
            properties: {
              name: { type: "string" },
              slug: { type: "string" },
              type: { type: "string", enum: ["PROVINCE", "REGION", "CITY"] },
            },
          },
        },
      },
    },
    annotations: { title: "List Places", readOnlyHint: true, destructiveHint: false, openWorldHint: false },
  },
];
