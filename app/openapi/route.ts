import { NextResponse } from "next/server";
import { siteUrl } from "@config/index";
import {
  PUBLIC_API_VERSION,
  PUBLIC_RATE_LIMIT_PER_MINUTE,
  PUBLIC_RATE_LIMIT_TEXT,
} from "@utils/constants";
import { SPONSOR_DURATIONS, VALID_GEO_SCOPES } from "types/sponsor";
import { DEFAULT_LOCALE, SUPPORTED_LOCALES } from "types/i18n";

/**
 * OpenAPI 3.1.0 specification for public API endpoints.
 * Accessible at /openapi.json (via proxy.ts rewrite) or /openapi.
 */
export async function GET() {
  const spec = {
    openapi: "3.1.0",
    info: {
      title: "Esdeveniments.cat API",
      version: PUBLIC_API_VERSION,
      description:
        "Public API for discovering cultural events, news, places, and categories in Catalonia (Spain). Multilingual support (ca/es/en). All GET endpoints are public and require no authentication. POST /api/sponsors/checkout accepts an Idempotency-Key header so retries are safe. Developer portal: " + `${siteUrl}/developers` +
        ` Versioning: the API is version ${PUBLIC_API_VERSION}. Every response carries \`X-API-Version: ${PUBLIC_API_VERSION}\`; clients may send \`X-API-Version: ${PUBLIC_API_VERSION}\` to pin it, and any other value is rejected with 400. Within a version, changes are additive only (new endpoints, fields and query parameters). Breaking changes are announced on /developers and /llms.txt at least 30 days ahead, and the affected endpoints send \`Deprecation\` (RFC 9745) and \`Sunset\` (RFC 8594) headers until they are removed.`,
      contact: {
        name: "Esdeveniments.cat",
        url: `${siteUrl}/qui-som`,
      },
      license: {
        name: "Proprietary",
        url: `${siteUrl}/termes-servei`,
      },
    },
    servers: [{ url: siteUrl, description: "Production" }],
    "x-rateLimit": {
      description: PUBLIC_RATE_LIMIT_TEXT,
      limit: PUBLIC_RATE_LIMIT_PER_MINUTE,
      window: "1 minute",
    },
    externalDocs: {
      description: "LLM-friendly documentation and quickstart guide",
      url: `${siteUrl}/llms.txt`,
    },
    tags: [
      {
        name: "Events",
        description: "Cultural events in Catalonia — concerts, theatre, exhibitions, festivals, and more",
      },
      {
        name: "News",
        description: "Local news about events and culture in Catalonia",
      },
      {
        name: "Reference",
        description: "Categories, places, regions, and cities",
      },
      {
        name: "Sponsors",
        description: "Buy a sponsor banner for a place (Stripe Checkout)",
      },
    ],
    paths: {
      "/api/events": {
        get: {
          operationId: "listEvents",
          tags: ["Events"],
          summary: "List cultural events",
          description:
            "Search and browse cultural events in Catalonia. Supports filtering by place, category, date, location radius, and text search. Returns paginated results.",
          parameters: [
            {
              name: "page",
              in: "query",
              schema: { type: "integer", minimum: 0, default: 0 },
              description: "Page number (0-indexed)",
            },
            {
              name: "size",
              in: "query",
              schema: {
                type: "integer",
                minimum: 1,
                maximum: 50,
                default: 15,
              },
              description: "Results per page",
            },
            {
              name: "place",
              in: "query",
              schema: { type: "string" },
              description:
                "Place slug (e.g. 'barcelona', 'girona', 'tarragona')",
            },
            {
              name: "category",
              in: "query",
              schema: { type: "string" },
              description:
                "Category slug (e.g. 'musica', 'teatre', 'exposicions')",
            },
            {
              name: "byDate",
              in: "query",
              schema: {
                type: "string",
                enum: ["avui", "dema", "setmana", "cap-de-setmana"],
              },
              description: "Date shortcut filter",
            },
            {
              name: "from",
              in: "query",
              schema: { type: "string", format: "date" },
              description: "Start date (YYYY-MM-DD)",
            },
            {
              name: "to",
              in: "query",
              schema: { type: "string", format: "date" },
              description: "End date (YYYY-MM-DD)",
            },
            {
              name: "term",
              in: "query",
              schema: { type: "string" },
              description: "Free-text search term",
            },
            {
              name: "free",
              in: "query",
              schema: { type: "boolean" },
              description: "true for free events (no price given counts as free), false for paid events only",
            },
            {
              name: "lat",
              in: "query",
              schema: { type: "number", format: "float" },
              description: "Latitude for radius search",
            },
            {
              name: "lon",
              in: "query",
              schema: { type: "number", format: "float" },
              description: "Longitude for radius search",
            },
            {
              name: "radius",
              in: "query",
              schema: { type: "number", format: "float" },
              description: "Search radius in km (requires lat/lon)",
            },
            { $ref: "#/components/parameters/ApiVersionHeader" },
          ],
          responses: {
            "200": {
              description: "Paginated event list",
              content: {
                "application/json": {
                  schema: { $ref: "#/components/schemas/PagedEvents" },
                  example: {
                    content: [
                      {
                        id: "3f2b8c1e-7a4d-4e9b-9c2a-5d6e7f8a9b0c",
                        title: "Festival de Jazz de Barcelona",
                        slug: "festival-de-jazz-de-barcelona",
                        description: "Annual jazz festival in Barcelona",
                        startDate: "2026-07-01T20:00:00Z",
                        endDate: "2026-07-15T23:00:00Z",
                        location: "Barcelona",
                        category: "musica",
                      },
                    ],
                    currentPage: 0,
                    pageSize: 15,
                    totalElements: 342,
                    totalPages: 23,
                    last: false,
                  },
                },
              },
            },
            "429": {
              description: "Rate limit exceeded (60 req/min/IP)",
              headers: {
                "Retry-After": {
                  schema: { type: "integer" },
                  description: "Seconds to wait before retrying",
                },
              },
              content: {
                "application/json": {
                  schema: { $ref: "#/components/schemas/ErrorResponse" },
                  example: { error: "Rate limit exceeded", status: 429 },
                },
              },
            },
            "500": {
              description: "Internal server error",
              content: {
                "application/json": {
                  schema: { $ref: "#/components/schemas/ErrorResponse" },
                },
              },
            },
          },
        },
      },
      "/api/events/{slug}": {
        get: {
          operationId: "getEvent",
          tags: ["Events"],
          summary: "Get event details",
          description:
            "Retrieve full details for a single event by its slug.",
          parameters: [
            {
              name: "slug",
              in: "path",
              required: true,
              schema: { type: "string" },
              description: "Event slug",
            },
            { $ref: "#/components/parameters/ApiVersionHeader" },
          ],
          responses: {
            "200": {
              description: "Event details",
              content: {
                "application/json": {
                  schema: { $ref: "#/components/schemas/EventDetail" },
                },
              },
            },
            "404": {
              description: "Event not found",
              content: {
                "application/json": {
                  schema: { $ref: "#/components/schemas/ErrorResponse" },
                  example: { error: "Event not found", status: 404 },
                },
              },
            },
            "429": {
              description: "Rate limit exceeded",
              headers: { "Retry-After": { schema: { type: "integer" }, description: "Seconds to wait" } },
              content: { "application/json": { schema: { $ref: "#/components/schemas/ErrorResponse" } } },
            },
            "500": {
              description: "Internal server error",
              content: { "application/json": { schema: { $ref: "#/components/schemas/ErrorResponse" } } },
            },
          },
        },
      },
      "/api/news": {
        get: {
          operationId: "listNews",
          tags: ["News"],
          summary: "List news articles",
          description:
            "Browse local news about events and culture in Catalonia. Optionally filter by place.",
          parameters: [
            {
              name: "page",
              in: "query",
              description: "Page number (0-indexed)",
              schema: { type: "integer", minimum: 0, default: 0 },
            },
            {
              name: "size",
              in: "query",
              description: "Results per page (1-50)",
              schema: {
                type: "integer",
                minimum: 1,
                maximum: 50,
                default: 15,
              },
            },
            {
              name: "place",
              in: "query",
              schema: { type: "string" },
              description: "Filter news by place slug",
            },
            { $ref: "#/components/parameters/ApiVersionHeader" },
          ],
          responses: {
            "200": {
              description: "Paginated news list",
              content: {
                "application/json": {
                  schema: { $ref: "#/components/schemas/PagedNews" },
                },
              },
            },
            "429": {
              description: "Rate limit exceeded (60 req/min/IP)",
              headers: {
                "Retry-After": {
                  schema: { type: "integer" },
                  description: "Seconds to wait before retrying",
                },
              },
            },
            "500": {
              description: "Internal server error",
              content: {
                "application/json": {
                  schema: { $ref: "#/components/schemas/ErrorResponse" },
                },
              },
            },
          },
        },
      },
      "/api/news/{slug}": {
        get: {
          operationId: "getNewsArticle",
          tags: ["News"],
          summary: "Get news article details",
          parameters: [
            {
              name: "slug",
              in: "path",
              required: true,
              description: "News article slug identifier",
              schema: { type: "string" },
            },
            { $ref: "#/components/parameters/ApiVersionHeader" },
          ],
          responses: {
            "200": {
              description: "News article details",
              content: {
                "application/json": {
                  schema: { $ref: "#/components/schemas/NewsDetail" },
                },
              },
            },
            "404": {
              description: "Article not found",
              content: {
                "application/json": {
                  schema: { $ref: "#/components/schemas/ErrorResponse" },
                },
              },
            },
            "429": {
              description: "Rate limit exceeded (60 req/min/IP)",
              headers: {
                "Retry-After": {
                  schema: { type: "integer" },
                  description: "Seconds to wait before retrying",
                },
              },
            },
            "500": {
              description: "Internal server error",
              content: {
                "application/json": {
                  schema: { $ref: "#/components/schemas/ErrorResponse" },
                },
              },
            },
          },
        },
      },
      "/api/categories": {
        get: {
          operationId: "listCategories",
          tags: ["Reference"],
          summary: "List all event categories",
          description: "Returns all available event categories with slugs.",
          parameters: [{ $ref: "#/components/parameters/ApiVersionHeader" }],
          responses: {
            "200": {
              description: "Category list",
              content: {
                "application/json": {
                  schema: {
                    type: "array",
                    items: { $ref: "#/components/schemas/Category" },
                  },
                },
              },
            },
            "429": {
              description: "Rate limit exceeded",
              headers: { "Retry-After": { schema: { type: "integer" }, description: "Seconds to wait" } },
              content: { "application/json": { schema: { $ref: "#/components/schemas/ErrorResponse" } } },
            },
            "500": {
              description: "Internal server error",
              content: { "application/json": { schema: { $ref: "#/components/schemas/ErrorResponse" } } },
            },
          },
        },
      },
      "/api/places": {
        get: {
          operationId: "listPlaces",
          tags: ["Reference"],
          summary: "List all places",
          description:
            "Returns all towns, cities, and regions in Catalonia with their types.",
          parameters: [{ $ref: "#/components/parameters/ApiVersionHeader" }],
          responses: {
            "200": {
              description: "Place list",
              content: {
                "application/json": {
                  schema: {
                    type: "array",
                    items: { $ref: "#/components/schemas/Place" },
                  },
                },
              },
            },
            "429": {
              description: "Rate limit exceeded",
              headers: { "Retry-After": { schema: { type: "integer" }, description: "Seconds to wait" } },
              content: { "application/json": { schema: { $ref: "#/components/schemas/ErrorResponse" } } },
            },
            "500": {
              description: "Internal server error",
              content: { "application/json": { schema: { $ref: "#/components/schemas/ErrorResponse" } } },
            },
          },
        },
      },
      "/api/places/{slug}": {
        get: {
          operationId: "getPlace",
          tags: ["Reference"],
          summary: "Get place details",
          parameters: [
            {
              name: "slug",
              in: "path",
              required: true,
              description: "Place slug identifier (e.g. 'barcelona', 'girona')",
              schema: { type: "string" },
            },
            { $ref: "#/components/parameters/ApiVersionHeader" },
          ],
          responses: {
            "200": {
              description: "Place details",
              content: {
                "application/json": {
                  schema: { $ref: "#/components/schemas/PlaceDetail" },
                },
              },
            },
            "404": {
              description: "Place not found",
              content: {
                "application/json": {
                  schema: { $ref: "#/components/schemas/ErrorResponse" },
                },
              },
            },
            "429": {
              description: "Rate limit exceeded (60 req/min/IP)",
              headers: {
                "Retry-After": {
                  schema: { type: "integer" },
                  description: "Seconds to wait before retrying",
                },
              },
            },
            "500": {
              description: "Internal server error",
              content: {
                "application/json": {
                  schema: { $ref: "#/components/schemas/ErrorResponse" },
                },
              },
            },
          },
        },
      },
      "/api/regions": {
        get: {
          operationId: "listRegions",
          tags: ["Reference"],
          summary: "List all regions (comarques)",
          parameters: [{ $ref: "#/components/parameters/ApiVersionHeader" }],
          responses: {
            "200": {
              description: "Region list",
              content: {
                "application/json": {
                  schema: {
                    type: "array",
                    items: { $ref: "#/components/schemas/Region" },
                  },
                },
              },
            },
            "429": {
              description: "Rate limit exceeded",
              headers: { "Retry-After": { schema: { type: "integer" }, description: "Seconds to wait" } },
              content: { "application/json": { schema: { $ref: "#/components/schemas/ErrorResponse" } } },
            },
            "500": {
              description: "Internal server error",
              content: { "application/json": { schema: { $ref: "#/components/schemas/ErrorResponse" } } },
            },
          },
        },
      },
      "/api/cities": {
        get: {
          operationId: "listCities",
          tags: ["Reference"],
          summary: "List all cities",
          parameters: [{ $ref: "#/components/parameters/ApiVersionHeader" }],
          responses: {
            "200": {
              description: "City list",
              content: {
                "application/json": {
                  schema: {
                    type: "array",
                    items: { $ref: "#/components/schemas/City" },
                  },
                },
              },
            },
            "429": {
              description: "Rate limit exceeded",
              headers: { "Retry-After": { schema: { type: "integer" }, description: "Seconds to wait" } },
              content: { "application/json": { schema: { $ref: "#/components/schemas/ErrorResponse" } } },
            },
            "500": {
              description: "Internal server error",
              content: { "application/json": { schema: { $ref: "#/components/schemas/ErrorResponse" } } },
            },
          },
        },
      },
      "/api/sponsors/checkout": {
        post: {
          operationId: "createSponsorCheckout",
          tags: ["Sponsors"],
          summary: "Create a sponsor checkout session",
          description:
            "Creates a Stripe Checkout session to buy a sponsor banner for one place and returns its URL; a person completes the payment there. Browser-only: the request must come from an esdeveniments.cat page (Origin check). Send a new Idempotency-Key per purchase attempt and reuse it on retries: a retry with the same key returns the same session instead of creating a second one.",
          parameters: [
            { $ref: "#/components/parameters/IdempotencyKey" },
            { $ref: "#/components/parameters/ApiVersionHeader" },
          ],
          requestBody: {
            required: true,
            content: {
              "application/json": {
                schema: { $ref: "#/components/schemas/SponsorCheckoutRequest" },
              },
            },
          },
          responses: {
            "200": {
              description: "Checkout session created (or returned again for a repeated Idempotency-Key)",
              content: {
                "application/json": {
                  schema: {
                    type: "object",
                    required: ["url", "sessionId"],
                    properties: {
                      url: { type: "string", format: "uri", description: "Stripe Checkout URL to open" },
                      sessionId: { type: "string" },
                    },
                  },
                },
              },
            },
            "400": {
              description: "Invalid body or Idempotency-Key",
              content: { "application/json": { schema: { $ref: "#/components/schemas/ErrorResponse" } } },
            },
            "403": {
              description: "Request did not come from an esdeveniments.cat page",
              content: { "application/json": { schema: { $ref: "#/components/schemas/ErrorResponse" } } },
            },
            "409": {
              description:
                "The place already has an active sponsor, or the Idempotency-Key was already used for a different request",
              content: { "application/json": { schema: { $ref: "#/components/schemas/ErrorResponse" } } },
            },
            "500": {
              description: "Internal server error",
              content: { "application/json": { schema: { $ref: "#/components/schemas/ErrorResponse" } } },
            },
          },
        },
      },
    },
    components: {
      parameters: {
        ApiVersionHeader: {
          name: "X-API-Version",
          in: "header",
          required: false,
          description:
            "Pins the API version. Every response carries X-API-Version; any other value is rejected with 400.",
          schema: {
            type: "string",
            enum: [PUBLIC_API_VERSION],
            default: PUBLIC_API_VERSION,
          },
        },
        IdempotencyKey: {
          name: "Idempotency-Key",
          in: "header",
          required: false,
          description:
            "Client-generated unique key (a UUID v4 is recommended, max 255 characters). Reuse the same key when retrying the same request so it runs only once.",
          schema: { type: "string", minLength: 1, maxLength: 255 },
          example: "2f1c9c1e-4b8a-4d6e-9a0b-3c5d7e9f1a2b",
        },
      },
      schemas: {
        SponsorCheckoutRequest: {
          type: "object",
          required: ["duration", "place", "placeName", "geoScope"],
          properties: {
            duration: { type: "string", enum: SPONSOR_DURATIONS },
            geoScope: { type: "string", enum: VALID_GEO_SCOPES },
            place: { type: "string", description: "Place slug (e.g. barcelona)" },
            placeName: { type: "string", description: "Place display name (e.g. Barcelona)" },
            locale: { type: "string", enum: SUPPORTED_LOCALES, default: DEFAULT_LOCALE },
          },
        },
        PagedEvents: {
          type: "object",
          required: ["content", "currentPage", "pageSize", "totalElements", "totalPages", "last"],
          properties: {
            content: {
              type: "array",
              items: { $ref: "#/components/schemas/EventSummary" },
            },
            currentPage: { type: "integer" },
            pageSize: { type: "integer" },
            totalElements: { type: "integer" },
            totalPages: { type: "integer" },
            last: { type: "boolean" },
          },
        },
        EventSummary: {
          type: "object",
          required: ["id", "title", "slug"],
          properties: {
            id: { type: "string", description: "Unique event identifier (UUID)" },
            title: { type: "string" },
            slug: { type: "string" },
            description: { type: "string" },
            startDate: { type: "string", format: "date-time" },
            endDate: { type: "string", format: "date-time" },
            location: { type: "string" },
            imageUrl: { type: ["string", "null"], format: "uri" },
            url: { type: ["string", "null"], format: "uri" },
            isPromoted: { type: "boolean", description: "Whether the event has an active paid promotion" },
            category: { type: "string" },
          },
        },
        EventDetail: {
          type: "object",
          required: ["id", "title", "slug"],
          properties: {
            id: { type: "string", description: "Unique event identifier (UUID)" },
            title: { type: "string", description: "Event title" },
            slug: { type: "string", description: "URL-friendly event identifier" },
            description: { type: "string", description: "Full event description" },
            startDate: { type: "string", format: "date-time", description: "Event start date (ISO 8601)" },
            endDate: { type: "string", format: "date-time", description: "Event end date (ISO 8601)" },
            location: { type: "string", description: "Event venue or address" },
            imageUrl: { type: ["string", "null"], format: "uri", description: "Event image URL" },
            url: { type: ["string", "null"], format: "uri", description: "Original event source URL" },
            isPromoted: { type: "boolean", description: "Whether the event has an active paid promotion" },
            lat: { type: "number", description: "Latitude of event location" },
            lon: { type: "number", description: "Longitude of event location" },
            city: {
              type: "object",
              description: "City where the event takes place",
              properties: {
                id: { type: "integer" },
                name: { type: "string" },
                slug: { type: "string" },
              },
            },
            region: {
              type: "object",
              description: "Region (comarca) where the event takes place",
              properties: {
                id: { type: "integer" },
                name: { type: "string" },
                slug: { type: "string" },
              },
            },
            province: {
              type: "object",
              description: "Province where the event takes place",
              properties: {
                id: { type: "integer" },
                name: { type: "string" },
                slug: { type: "string" },
              },
            },
            categories: {
              type: "array",
              description: "Event categories",
              items: {
                type: "object",
                properties: {
                  id: { type: "integer" },
                  name: { type: "string" },
                  slug: { type: "string" },
                },
              },
            },
            visits: { type: "integer", description: "Number of page views" },
          },
        },
        PagedNews: {
          type: "object",
          required: ["content", "currentPage", "pageSize", "totalElements", "totalPages", "last"],
          properties: {
            content: {
              type: "array",
              items: { $ref: "#/components/schemas/NewsSummary" },
            },
            currentPage: { type: "integer" },
            pageSize: { type: "integer" },
            totalElements: { type: "integer" },
            totalPages: { type: "integer" },
            last: { type: "boolean" },
          },
        },
        NewsSummary: {
          type: "object",
          required: ["id", "title", "slug"],
          properties: {
            id: { type: "integer" },
            title: { type: "string" },
            slug: { type: "string" },
            summary: { type: "string" },
            imageUrl: { type: "string", format: "uri" },
            publishedAt: { type: "string", format: "date-time" },
          },
        },
        NewsDetail: {
          type: "object",
          required: ["id", "title", "slug"],
          properties: {
            id: { type: "integer", description: "Unique news article identifier" },
            title: { type: "string", description: "Article title" },
            slug: { type: "string", description: "URL-friendly article identifier" },
            content: { type: "string", description: "Full article content (may contain HTML)" },
            description: { type: "string", description: "Short article summary" },
            imageUrl: { type: "string", format: "uri", description: "Article image URL" },
            publishedAt: { type: "string", format: "date-time", description: "Publication date (ISO 8601)" },
            place: { type: "string", description: "Related place slug" },
          },
        },
        Category: {
          type: "object",
          required: ["id", "name", "slug"],
          properties: {
            id: { type: "integer" },
            name: { type: "string" },
            slug: { type: "string" },
          },
        },
        Place: {
          type: "object",
          required: ["id", "name", "slug", "type"],
          properties: {
            id: { type: "integer" },
            name: { type: "string" },
            slug: { type: "string" },
            type: {
              type: "string",
              enum: ["PROVINCE", "REGION", "CITY"],
            },
          },
        },
        PlaceDetail: {
          type: "object",
          required: ["id", "name", "slug", "type"],
          properties: {
            id: { type: "integer" },
            name: { type: "string" },
            slug: { type: "string" },
            type: { type: "string" },
            latitude: { type: "number" },
            longitude: { type: "number" },
          },
        },
        Region: {
          type: "object",
          required: ["id", "name", "slug"],
          properties: {
            id: { type: "integer" },
            name: { type: "string" },
            slug: { type: "string" },
          },
        },
        City: {
          type: "object",
          required: ["id", "name", "slug"],
          properties: {
            id: { type: "integer" },
            name: { type: "string" },
            slug: { type: "string" },
            latitude: { type: "number" },
            longitude: { type: "number" },
            postalCode: { type: "string" },
          },
        },
        ErrorResponse: {
          type: "object",
          required: ["error"],
          properties: {
            error: { type: "string", description: "Human-readable error message" },
            status: { type: "integer", description: "HTTP status code" },
            retryAfter: {
              type: "integer",
              description: "Seconds to wait before retrying (only on 429)",
            },
          },
          example: { error: "Not found", status: 404 },
        },
      },
    },
  };

  return NextResponse.json(spec, {
    status: 200,
    headers: {
      "Cache-Control": "public, max-age=86400, stale-while-revalidate=86400",
    },
  });
}
