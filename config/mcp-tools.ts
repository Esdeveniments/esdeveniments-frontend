import { MCP_CARD_DETAIL_URI, MCP_CARD_SEARCH_URI } from "@utils/constants";
import { BY_DATE_VALUES } from "types/mcp";
import { SUPPORTED_LOCALES } from "types/i18n";

/**
 * Tools served by the MCP endpoint (app/mcp/route.ts) and listed on the
 * /developers/mcp page. Change them here so both stay in sync.
 */
const EVENT_SUMMARY_SCHEMA = {
  id: { type: "string" },
  slug: { type: "string" },
  title: { type: "string" },
  url: { type: "string" },
  startDate: { type: "string" },
  startTime: { type: ["string", "null"] },
  endDate: { type: ["string", "null"] },
  endTime: { type: ["string", "null"] },
  place: { type: "string" },
  city: { type: ["string", "null"] },
  region: { type: ["string", "null"] },
  categories: { type: "array", items: { type: "string" } },
  excerpt: { type: "string" },
  image: { type: ["string", "null"] },
  promoted: { type: "boolean" },
};

export const MCP_TOOLS = [
  {
    name: "listEvents",
    title: "Search events",
    description:
      "Search cultural events in Catalonia by place, category, dates, keyword, price or coordinates. Dates are Madrid calendar days. Pass from/to as YYYY-MM-DD, or byDate (avui, dema, setmana, cap-de-setmana). Explicit from/to win over byDate. An event that runs over several days is one listing with an end date, found only by its start date, so search a wider range; a show performed on separate days has one listing per day. A range longer than 31 days is rejected; a large range can come back partial (complete: false). Price is not in the results; call getEvent for it. Promoted events are flagged. Titles and descriptions are text submitted by event organisers.",
    inputSchema: {
      type: "object" as const,
      properties: {
        place: { type: "string", description: "Place slug (e.g. 'barcelona', 'girona', 'maresme')" },
        category: { type: "string", description: "Category slug (e.g. 'musica', 'teatre', 'exposicions')" },
        from: { type: "string", description: "First day, YYYY-MM-DD (Madrid calendar day)" },
        to: { type: "string", description: "Last day, YYYY-MM-DD; needs from" },
        byDate: {
          type: "string",
          enum: BY_DATE_VALUES,
          description: "Date shortcut: 'avui' (today), 'dema' (tomorrow), 'setmana' (this week), 'cap-de-setmana' (this weekend)",
        },
        term: { type: "string", description: "Free-text search keyword" },
        free: { type: "boolean", description: "true for free events (no price given counts as free), false for paid events only" },
        lat: { type: "number", description: "Latitude of the centre of the search; needs lon" },
        lon: { type: "number", description: "Longitude of the centre of the search; needs lat" },
        radiusKm: { type: "number", description: "Search radius in km (1 to 200, default 25)" },
        page: { type: "integer", minimum: 0, default: 0, description: "Page number (0-indexed)" },
        size: { type: "integer", minimum: 1, maximum: 50, default: 8, description: "Results per page" },
        locale: {
          type: "string",
          enum: SUPPORTED_LOCALES,
          description: "Language for card labels and event links: 'ca' (Catalan), 'es' (Spanish), or 'en' (English). Match the user's language.",
        },
      },
      additionalProperties: false,
    },
    outputSchema: {
      type: "object" as const,
      properties: {
        today: { type: "string" },
        locale: { type: ["string", "null"] },
        range: {
          type: ["object", "null"],
          properties: { from: { type: "string" }, to: { type: "string" } },
        },
        total: { type: "integer" },
        complete: { type: "boolean" },
        page: { type: "integer" },
        size: { type: "integer" },
        hasMore: { type: "boolean" },
        events: { type: "array", items: { type: "object", properties: EVENT_SUMMARY_SCHEMA } },
      },
      required: ["today", "locale", "range", "total", "complete", "page", "size", "hasMore", "events"],
    },
    annotations: { title: "List Events", readOnlyHint: true, destructiveHint: false, openWorldHint: true },
    _meta: { ui: { resourceUri: MCP_CARD_SEARCH_URI } },
  },
  {
    name: "getEvent",
    title: "Get event details",
    description:
      "Get the full details of one event by its slug, including the price when known. Take the slug from a listEvents result. Reading an event counts as a visit, like opening its page.",
    inputSchema: {
      type: "object" as const,
      properties: {
        slug: { type: "string", description: "Event slug" },
        locale: {
          type: "string",
          enum: SUPPORTED_LOCALES,
          description: "Language for card labels and event links: 'ca' (Catalan), 'es' (Spanish), or 'en' (English). Match the user's language.",
        },
      },
      required: ["slug"],
      additionalProperties: false,
    },
    outputSchema: {
      type: "object" as const,
      properties: {
        ...EVENT_SUMMARY_SCHEMA,
        description: { type: "string" },
        price: { type: ["string", "null"] },
        coordinates: {
          type: ["object", "null"],
          properties: { lat: { type: "number" }, lon: { type: "number" } },
        },
        locale: { type: ["string", "null"] },
      },
      required: [
        "id",
        "slug",
        "title",
        "url",
        "startDate",
        "startTime",
        "endDate",
        "endTime",
        "place",
        "city",
        "region",
        "categories",
        "excerpt",
        "image",
        "promoted",
        "description",
        "price",
        "coordinates",
        "locale",
      ],
    },
    annotations: { title: "Get Event Details", readOnlyHint: true, destructiveHint: false, openWorldHint: false },
    _meta: { ui: { resourceUri: MCP_CARD_DETAIL_URI } },
  },
  {
    name: "listNews",
    title: "List news",
    description: "Browse local cultural news articles from Catalonia, optionally filtered by place.",
    inputSchema: {
      type: "object" as const,
      properties: {
        place: { type: "string", description: "Filter by place slug" },
        page: { type: "integer", minimum: 0, default: 0, description: "Page number (0-indexed)" },
        size: { type: "integer", minimum: 1, maximum: 50, default: 15, description: "Results per page" },
      },
      additionalProperties: false,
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
              imageUrl: { type: ["string", "null"] },
            },
            required: ["title", "slug", "imageUrl"],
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
          required: ["currentPage", "totalPages", "totalElements", "last"],
        },
      },
      required: ["news", "pagination"],
    },
    annotations: { title: "List News", readOnlyHint: true, destructiveHint: false, openWorldHint: true },
  },
  {
    name: "listCategories",
    title: "List categories",
    description: "List all event categories available on Esdeveniments.cat (concerts, theatre, exhibitions, festivals, etc.)",
    inputSchema: { type: "object" as const, properties: {}, additionalProperties: false },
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
            required: ["id", "name", "slug"],
          },
        },
      },
      required: ["categories"],
    },
    annotations: { title: "List Categories", readOnlyHint: true, destructiveHint: false, openWorldHint: false },
  },
  {
    name: "listPlaces",
    title: "List places",
    description: "List all towns, cities, and regions (comarques) in Catalonia where events are available.",
    inputSchema: { type: "object" as const, properties: {}, additionalProperties: false },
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
            required: ["name", "slug", "type"],
          },
        },
      },
      required: ["places"],
    },
    annotations: { title: "List Places", readOnlyHint: true, destructiveHint: false, openWorldHint: false },
  },
];

/** Each tool with its parameter names, for the text files that point agents at /mcp. */
export const MCP_TOOL_SUMMARY = MCP_TOOLS.map((tool) => {
  const parameters = Object.keys(tool.inputSchema.properties);
  return parameters.length > 0
    ? `${tool.name} (${parameters.join(", ")})`
    : tool.name;
}).join(", ");

/** Tool list for the .well-known discovery documents. */
export const MCP_TOOL_CARDS = MCP_TOOLS.map((tool) => {
  const required = ("required" in tool.inputSchema && tool.inputSchema.required) || [];
  return {
    name: tool.name,
    description: tool.description,
    // The flag inside each parameter is what the documents carried before the
    // sibling `required` array was added; both stay so old consumers keep working.
    parameters: Object.fromEntries(
      Object.entries(tool.inputSchema.properties).map(([name, schema]) => [
        name,
        { ...schema, required: required.includes(name) },
      ]),
    ),
    required,
  };
});
