/** JSON-RPC 2.0 types for the MCP Streamable HTTP endpoint */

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

export interface McpSearchArgs {
  place?: string;
  category?: string;
  term?: string;
  from?: string;
  to?: string;
  free?: boolean;
  lat?: number;
  lon?: number;
  radiusKm?: number;
  page: number;
  size: number;
}

export type ParseResult<T> = { ok: true; value: T } | { ok: false; message: string };
