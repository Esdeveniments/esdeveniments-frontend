import { execFileSync } from "node:child_process";
import { NextRequest } from "next/server";
import { describe, expect, it, vi } from "vitest";
import { siteUrl } from "@config/index";
import { CARD_RESOURCES, readCardResource } from "@lib/mcp/cards";
import { POST } from "../app/mcp/route";
import {
  MCP_APP_BUNDLE_PATH,
  MCP_CARD_DETAIL_URI,
  MCP_CARD_MIME_TYPE,
  MCP_CARD_SEARCH_URI,
} from "@utils/constants";

vi.mock("@lib/api/fetch-wrapper", () => ({ fetchWithHmac: vi.fn() }));
vi.mock("@sentry/nextjs", () => ({
  captureException: vi.fn(),
  captureMessage: vi.fn(),
}));

function buildRequest(body: object, clientIp: string): NextRequest {
  return new NextRequest("http://localhost:3000/mcp", {
    method: "POST",
    headers: { "content-type": "application/json", "x-real-ip": clientIp },
    body: JSON.stringify(body),
  });
}

async function call(method: string, params: object, clientIp: string) {
  const response = await POST(
    buildRequest({ jsonrpc: "2.0", id: 1, method, params }, clientIp),
  );
  return response.json();
}

function moduleScriptOf(html: string): string {
  const open = '<script type="module">';
  const start = html.indexOf(open) + open.length;
  return html.slice(start, html.indexOf("</script>", start));
}

function checkModuleScript(source: string): void {
  execFileSync("node", ["--input-type=module", "--check"], {
    input: source,
    stdio: ["pipe", "pipe", "pipe"],
  });
}

type CardHandlers = Record<string, ((params: unknown) => void) | undefined>;

const cardEvent = {
  id: "e1",
  slug: "fira",
  title: "Fira de Nadal",
  url: `${siteUrl}/e/fira`,
  startDate: "2026-12-11",
  startTime: null,
  endDate: "2026-12-13",
  endTime: null,
  place: "Diferents espais",
  city: "Cardedeu",
  region: "Vallès Oriental",
  categories: [],
  excerpt: "",
  image: null,
  promoted: false,
};

function runCard(
  uri: string,
  hostContext: Record<string, unknown>,
  moreResult: unknown = { structuredContent: { events: [], hasMore: false } },
  onCall: () => void = () => {},
): CardHandlers {
  const handlers: CardHandlers = {};
  const app = {
    addEventListener: (type: string, handler: (params: unknown) => void) => {
      handlers[type] = handler;
    },
    connect: async () => {},
    getHostContext: () => hostContext,
    callServerTool: async () => {
      onCall();
      return moreResult;
    },
    openLink: async () => ({ isError: false }),
  };
  const globals = globalThis as Record<string, unknown>;
  globals.__mcpCardSdk = {
    App: class {
      constructor() {
        return app;
      }
    },
    applyDocumentTheme: () => {},
    applyHostStyleVariables: () => {},
  };
  const root = document.createElement("div");
  root.id = "root";
  document.body.replaceChildren(root);
  document.documentElement.lang = "";

  const source = moduleScriptOf(readCardResource(uri)?.text ?? "")
    .replace(
      /^import .*$/m,
      "const { App, applyDocumentTheme, applyHostStyleVariables } = globalThis.__mcpCardSdk;",
    )
    .replace("await app.connect();", "app.connect();");
  new Function(source)();
  delete globals.__mcpCardSdk;
  return handlers;
}

function showResult(handlers: CardHandlers, hasMore = false): void {
  handlers.toolresult?.({
    structuredContent: { events: [cardEvent], page: 0, hasMore },
  });
}

describe("MCP App cards", () => {
  it("lists both cards with the MCP App MIME type", async () => {
    expect(CARD_RESOURCES.every((resource) => resource.mimeType === MCP_CARD_MIME_TYPE)).toBe(
      true,
    );

    const body = await call("resources/list", {}, "203.0.113.110");
    const uris = body.result.resources.map((resource: { uri: string }) => resource.uri);

    expect(uris).toContain(MCP_CARD_SEARCH_URI);
    expect(uris).toContain(MCP_CARD_DETAIL_URI);
  });

  it("returns the search card with CSP and no border", () => {
    const origin = new URL(siteUrl).origin;
    const meta = readCardResource(MCP_CARD_SEARCH_URI)?._meta as {
      ui?: { domain?: unknown };
    };

    expect(meta).toEqual({
      ui: {
        prefersBorder: false,
        csp: { resourceDomains: [origin] },
      },
      "openai/widgetDomain": origin,
    });
    expect(meta.ui?.domain).toBeUndefined();
  });

  it("asks for a border on the detail card", () => {
    expect(readCardResource(MCP_CARD_DETAIL_URI)?._meta).toMatchObject({
      ui: { prefersBorder: true },
    });
  });

  it("returns null for a URI that is not a card", () => {
    expect(readCardResource("ui://esdeveniments-cat/other")).toBeNull();
  });

  it("builds the cards without innerHTML, fetch or storage", () => {
    for (const uri of [MCP_CARD_SEARCH_URI, MCP_CARD_DETAIL_URI]) {
      const html = readCardResource(uri)?.text ?? "";

      expect(html).toContain(MCP_APP_BUNDLE_PATH);
      expect(html).not.toContain("innerHTML");
      expect(html).not.toContain("fetch(");
      expect(html).not.toContain("document.cookie");
      expect(html).not.toContain("localStorage");
      expect(html).not.toContain("sessionStorage");
    }
  });

  it("has a module script that parses", () => {
    expect(() => checkModuleScript("const = ;")).toThrow();

    for (const uri of [MCP_CARD_SEARCH_URI, MCP_CARD_DETAIL_URI]) {
      const html = readCardResource(uri)?.text ?? "";

      expect(() => checkModuleScript(moduleScriptOf(html))).not.toThrow();
    }
  });

  it("points the two event tools at the versioned cards", async () => {
    const body = await call("tools/list", {}, "203.0.113.111");
    const tools = body.result.tools as {
      name: string;
      _meta?: { ui?: { resourceUri: string } };
    }[];

    expect(tools.find((tool) => tool.name === "listEvents")?._meta?.ui?.resourceUri).toBe(
      MCP_CARD_SEARCH_URI,
    );
    expect(tools.find((tool) => tool.name === "getEvent")?._meta?.ui?.resourceUri).toBe(
      MCP_CARD_DETAIL_URI,
    );
    for (const name of ["listNews", "listCategories", "listPlaces"]) {
      expect(tools.find((tool) => tool.name === name)?._meta?.ui).toBeUndefined();
    }
  });

  it("answers resources/read for a card with the card HTML", async () => {
    const body = await call("resources/read", { uri: MCP_CARD_SEARCH_URI }, "203.0.113.112");

    expect(body.result.contents[0].mimeType).toBe(MCP_CARD_MIME_TYPE);
    expect(body.result.contents[0].text).toContain(MCP_APP_BUNDLE_PATH);
  });

  it("returns an error for an unknown ui:// URI", async () => {
    const body = await call(
      "resources/read",
      { uri: "ui://esdeveniments-cat/unknown" },
      "203.0.113.113",
    );

    expect(body.error.code).toBe(-32602);
  });

  it("renders the card in the host locale", () => {
    const handlers = runCard(MCP_CARD_SEARCH_URI, { locale: "en-US" });
    showResult(handlers);

    expect(document.querySelector(".card a")?.textContent).toBe("See event");

    handlers.hostcontextchanged?.({ locale: "es-ES" });

    expect(document.querySelector(".card a")?.textContent).toBe("Ver el evento");
  });

  it("keeps Catalan when the host sends no locale", () => {
    const handlers = runCard(MCP_CARD_SEARCH_URI, {});
    showResult(handlers);

    expect(document.querySelector(".card a")?.textContent).toBe("Veure l'acte");
  });

  it("lets structuredContent.locale override the host locale", () => {
    const handlers = runCard(MCP_CARD_SEARCH_URI, { locale: "en-US" });
    handlers.toolresult?.({
      structuredContent: {
        events: [cardEvent],
        page: 0,
        hasMore: false,
        locale: "ca",
      },
    });

    expect(document.querySelector(".card a")?.textContent).toBe("Veure l'acte");

    handlers.hostcontextchanged?.({ locale: "en-US" });

    expect(document.querySelector(".card a")?.textContent).toBe("Veure l'acte");
  });

  it("renders a forced Spanish result and falls back to the host on null locale", () => {
    const handlers = runCard(MCP_CARD_SEARCH_URI, { locale: "en-US" });
    handlers.toolresult?.({
      structuredContent: {
        events: [cardEvent],
        page: 0,
        hasMore: false,
        locale: "es",
      },
    });

    expect(document.querySelector(".card a")?.textContent).toBe("Ver el evento");

    handlers.toolresult?.({
      structuredContent: {
        events: [cardEvent],
        page: 0,
        hasMore: false,
        locale: null,
      },
    });

    expect(document.querySelector(".card a")?.textContent).toBe("See event");
  });

  it("resets to Catalan when the host locale is unsupported", () => {
    const handlers = runCard(MCP_CARD_SEARCH_URI, { locale: "en-US" });
    showResult(handlers);

    expect(document.querySelector(".card a")?.textContent).toBe("See event");

    handlers.hostcontextchanged?.({ locale: "fr-FR" });

    expect(document.querySelector(".card a")?.textContent).toBe("Veure l'acte");
  });

  it("lets the detail card honor, fall back and reset structuredContent.locale", () => {
    const handlers = runCard(MCP_CARD_DETAIL_URI, { locale: "en-US" });
    handlers.toolresult?.({
      structuredContent: { ...cardEvent, locale: "ca" },
    });

    expect(document.querySelector(".card a")?.textContent).toBe("Veure l'acte");

    handlers.hostcontextchanged?.({ locale: "en-US" });

    expect(document.querySelector(".card a")?.textContent).toBe("Veure l'acte");

    handlers.toolresult?.({
      structuredContent: { ...cardEvent, locale: null },
    });

    expect(document.querySelector(".card a")?.textContent).toBe("See event");

    handlers.hostcontextchanged?.({ locale: "fr-FR" });

    expect(document.querySelector(".card a")?.textContent).toBe("Veure l'acte");
  });

  it("does not repeat the city in the place line", () => {
    const handlers = runCard(MCP_CARD_SEARCH_URI, {});
    handlers.toolresult?.({
      structuredContent: {
        events: [
          { ...cardEvent, id: "e1", place: "Cardedeu", city: "Cardedeu" },
          { ...cardEvent, id: "e2", place: "", city: "Cardedeu" },
          { ...cardEvent, id: "e3", place: "Sala, Cardedeu", city: "Cardedeu" },
        ],
        page: 0,
        hasMore: false,
      },
    });

    const metas = [...document.querySelectorAll(".card .meta")].map(
      (node) => node.textContent,
    );
    expect(metas.filter((meta) => meta === "Cardedeu")).toHaveLength(2);
    expect(metas).toContain("Sala, Cardedeu");
    expect(metas).not.toContain("Cardedeu, Cardedeu");
  });

  it("shows the last day of a multi-day event", () => {
    const handlers = runCard(MCP_CARD_SEARCH_URI, {});
    showResult(handlers);

    const when = document.querySelector(".card .meta")?.textContent ?? "";

    expect(when).toContain("11");
    expect(when).toContain("13");
  });

  it("keeps loaded cards when the host language changes", async () => {
    const second = { ...cardEvent, id: "e2", slug: "gota", title: "Gota" };
    const handlers = runCard(MCP_CARD_SEARCH_URI, { locale: "en-US" }, {
      structuredContent: { events: [second], page: 1, hasMore: false },
    });
    handlers.toolinput?.({ arguments: { place: "cardedeu" } });
    showResult(handlers, true);

    document.querySelector<HTMLButtonElement>(".more")?.click();
    await new Promise((resolve) => setTimeout(resolve, 0));

    expect(document.querySelectorAll(".card").length).toBe(2);

    handlers.hostcontextchanged?.({ locale: "es-ES" });

    expect(document.querySelectorAll(".card").length).toBe(2);
    expect(document.querySelector(".card a")?.textContent).toBe("Ver el evento");
    expect(document.querySelector(".more")).toBeNull();
  });

  it("ignores a second More click while a page is loading", async () => {
    const second = { ...cardEvent, id: "e2", slug: "gota", title: "Gota" };
    let calls = 0;
    let release: (value: unknown) => void = () => {};
    const pending = new Promise((resolve) => {
      release = resolve;
    });
    const handlers = runCard(MCP_CARD_SEARCH_URI, { locale: "en-US" }, pending, () => {
      calls += 1;
    });
    handlers.toolinput?.({ arguments: { place: "cardedeu" } });
    showResult(handlers, true);

    document.querySelector<HTMLButtonElement>(".more")?.click();
    handlers.hostcontextchanged?.({ locale: "es-ES" });
    const replacement = document.querySelector<HTMLButtonElement>(".more");
    replacement?.click();
    replacement?.dispatchEvent(new MouseEvent("click"));

    expect(replacement?.disabled).toBe(true);
    expect(calls).toBe(1);

    release({ structuredContent: { events: [second], page: 1, hasMore: true } });
    await new Promise((resolve) => setTimeout(resolve, 0));

    expect(document.querySelectorAll(".card").length).toBe(2);
    expect(document.querySelector<HTMLButtonElement>(".more")?.disabled).toBe(false);
  });

  it("removes the More button after the last page", async () => {
    const second = { ...cardEvent, id: "e2", slug: "gota", title: "Gota" };
    const handlers = runCard(MCP_CARD_SEARCH_URI, {}, {
      structuredContent: { events: [second], page: 1, hasMore: false },
    });
    handlers.toolinput?.({ arguments: { place: "cardedeu" } });
    showResult(handlers, true);

    document.querySelector<HTMLButtonElement>(".more")?.click();
    await new Promise((resolve) => setTimeout(resolve, 0));

    expect(document.querySelectorAll(".card").length).toBe(2);
    expect(document.querySelector(".more")).toBeNull();
  });

  it("ignores a stale loadMore page when a fresh toolresult lands mid-flight", async () => {
    const second = { ...cardEvent, id: "e2", slug: "gota", title: "Gota" };
    const fresh = { ...cardEvent, id: "e3", slug: "nova", title: "Nova" };
    let release: (value: unknown) => void = () => {};
    const pending = new Promise((resolve) => {
      release = resolve;
    });
    const handlers = runCard(MCP_CARD_SEARCH_URI, {}, pending);
    handlers.toolinput?.({ arguments: { place: "cardedeu" } });
    showResult(handlers, true);

    document.querySelector<HTMLButtonElement>(".more")?.click();
    handlers.toolresult?.({
      structuredContent: { events: [fresh], page: 0, hasMore: false },
    });
    release({ structuredContent: { events: [second], page: 1, hasMore: true } });
    await new Promise((resolve) => setTimeout(resolve, 0));

    expect(document.querySelectorAll(".card").length).toBe(1);
    expect(document.querySelector(".card .title")?.textContent).toBe("Nova");
    expect(document.querySelector(".more")).toBeNull();
  });

  it("draws the More button when toolinput lands after toolresult", () => {
    const handlers = runCard(MCP_CARD_SEARCH_URI, {});
    showResult(handlers, true);

    expect(document.querySelector(".more")).toBeNull();

    handlers.toolinput?.({ arguments: { place: "cardedeu" } });

    expect(document.querySelector(".more")).not.toBeNull();
  });
});
