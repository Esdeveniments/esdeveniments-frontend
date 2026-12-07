import type { McpToolResult } from "types/mcp";

export class McpToolError extends Error {}

export function toolResult(
  text: string,
  structuredContent: Record<string, unknown>,
): McpToolResult {
  return { content: [{ type: "text", text }], structuredContent };
}

export function toolError(message: string): McpToolResult {
  return { content: [{ type: "text", text: message }], isError: true };
}
