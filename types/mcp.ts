/** JSON-RPC 2.0 types for the MCP Streamable HTTP endpoint */

import type { AppLocale } from "./i18n";

export interface JsonRpcRequest {
  jsonrpc: "2.0";
  id?: string | number | null;
  method: string;
  params?: Record<string, unknown>;
}

export interface JsonRpcResponse {
  jsonrpc: "2.0";
  id: string | number | null;
  result?: unknown;
  error?: { code: number; message: string; data?: unknown };
}

export interface McpToolResult {
  content: { type: "text"; text: string }[];
  structuredContent?: Record<string, unknown>;
  isError?: boolean;
}

export const BY_DATE_VALUES = ["avui", "dema", "setmana", "cap-de-setmana"] as const;
export type ByDateValue = (typeof BY_DATE_VALUES)[number];

export interface McpPageSize {
  page: number;
  size: number;
}

export interface McpSearchArgs extends McpPageSize {
  place?: string;
  category?: string;
  term?: string;
  from?: string;
  to?: string;
  free?: boolean;
  lat?: number;
  lon?: number;
  radiusKm?: number;
  locale?: AppLocale;
}

export type ParseResult<T> = { ok: true; value: T } | { ok: false; message: string };

export interface McpNewsArgs extends McpPageSize {
  place?: string;
}

export interface McpGetEventArgs {
  slug: string;
  locale?: AppLocale;
}

export interface McpEventSummary {
  id: string;
  slug: string;
  title: string;
  url: string;
  startDate: string;
  startTime: string | null;
  endDate: string | null;
  endTime: string | null;
  place: string;
  city: string | null;
  region: string | null;
  categories: string[];
  excerpt: string;
  image: string | null;
  promoted: boolean;
}

export interface McpEventDetail extends McpEventSummary {
  description: string;
  price: string | null;
  coordinates: { lat: number; lon: number } | null;
  locale: AppLocale | null;
}

export interface McpSearchResult {
  today: string;
  locale: AppLocale | null;
  range: { from: string; to: string } | null;
  total: number;
  complete: boolean;
  page: number;
  size: number;
  hasMore: boolean;
  events: McpEventSummary[];
}

export interface McpCardResource {
  uri: string;
  mimeType: string;
  text: string;
  _meta: Record<string, unknown>;
}
