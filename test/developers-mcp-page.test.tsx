import type { ReactElement } from "react";
import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { siteUrl } from "@config/index";
import { CLAUDE_CONNECTOR_DIRECTORY_URL } from "@utils/constants";
import DevelopersMcpPage from "../app/[locale]/developers/mcp/page";

vi.mock("next/root-params", () => ({
  locale: () => Promise.resolve("ca"),
}));

describe("DevelopersMcpPage", () => {
  it("links to the Claude connectors directory and shows the client config", async () => {
    const page = DevelopersMcpPage as unknown as () => Promise<ReactElement>;
    const jsx = await page();
    const { container } = render(jsx);

    const cta = screen.getByRole("link", { name: "Connecta a Claude" });
    expect(cta).toHaveAttribute("href", CLAUDE_CONNECTOR_DIRECTORY_URL);
    expect(cta).toHaveAttribute("target", "_blank");
    expect(cta).toHaveAttribute("rel", "noopener noreferrer");

    expect(container.textContent).toContain('"mcpServers"');
    expect(container.textContent).toContain(`${siteUrl}/mcp`);
  });
});
