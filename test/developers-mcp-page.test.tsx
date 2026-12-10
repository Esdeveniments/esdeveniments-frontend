import type { ReactElement } from "react";
import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { siteUrl } from "@config/index";
import {
  CHATGPT_PLUGIN_DIRECTORY_URL,
  CLAUDE_CONNECTOR_DIRECTORY_URL,
} from "@utils/constants";
import DevelopersMcpPage from "../app/[locale]/developers/mcp/page";

vi.mock("next/root-params", () => ({
  locale: () => Promise.resolve("ca"),
}));

describe("DevelopersMcpPage", () => {
  it("links to the Claude and ChatGPT directories and shows the client config", async () => {
    const page = DevelopersMcpPage as unknown as () => Promise<ReactElement>;
    const jsx = await page();
    const { container } = render(jsx);

    for (const [name, href] of [
      ["Connecta a Claude", CLAUDE_CONNECTOR_DIRECTORY_URL],
      ["Connecta a ChatGPT", CHATGPT_PLUGIN_DIRECTORY_URL],
    ] as const) {
      const cta = screen.getByRole("link", { name });
      expect(cta).toHaveAttribute("href", href);
      expect(cta).toHaveAttribute("target", "_blank");
      expect(cta).toHaveAttribute("rel", "noopener noreferrer");
    }

    expect(container.textContent).toContain('"mcpServers"');
    expect(container.textContent).toContain(`${siteUrl}/mcp`);
  });
});
