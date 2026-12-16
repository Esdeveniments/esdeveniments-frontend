import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("undici", () => ({
  fetch: vi.fn(),
}));

vi.mock("../utils/public-fetch-safety", () => ({
  getPublicFetchSafety: vi.fn(),
}));

vi.mock("../utils/pinned-dns-dispatcher", () => ({
  buildPinnedDnsDispatcher: vi.fn(() => ({
    close: vi.fn().mockResolvedValue(undefined),
    destroy: vi.fn().mockResolvedValue(undefined),
  })),
}));

import { fetch as undiciFetch } from "undici";
import { getPublicFetchSafety } from "../utils/public-fetch-safety";
import { fetchSiteDocumentAndCss } from "../lib/embed/fetch-site-html";

async function* streamText(text: string): AsyncIterable<Uint8Array> {
  yield Buffer.from(text, "utf-8");
}

describe("fetchSiteDocumentAndCss SSRF & deadline bounds", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("blocks private targets before issuing any HTTP request", async () => {
    vi.mocked(getPublicFetchSafety).mockResolvedValueOnce({
      isSafe: false,
      reason: "private_ip",
    } as Awaited<ReturnType<typeof getPublicFetchSafety>>);

    const res = await fetchSiteDocumentAndCss("https://internal.example/");
    expect(res).toEqual({ ok: false, code: "blocked_host" });
    expect(undiciFetch).not.toHaveBeenCalled();
  });

  it("revalidates redirect destinations and blocks SSRF redirect to loopback", async () => {
    vi.mocked(getPublicFetchSafety)
      .mockResolvedValueOnce({
        isSafe: true,
        dnsRecords: [{ address: "93.184.216.34", family: 4 }],
      } as Awaited<ReturnType<typeof getPublicFetchSafety>>)
      .mockResolvedValueOnce({
        isSafe: false,
        reason: "private_ip",
      } as Awaited<ReturnType<typeof getPublicFetchSafety>>);

    vi.mocked(undiciFetch).mockResolvedValueOnce({
      status: 302,
      ok: false,
      headers: new Headers({ location: "http://127.0.0.1/secret" }),
      body: { cancel: vi.fn().mockResolvedValue(undefined) },
    } as unknown as Awaited<ReturnType<typeof undiciFetch>>);

    const res = await fetchSiteDocumentAndCss("https://public.example/");
    expect(res).toEqual({ ok: false, code: "blocked_host" });
    expect(getPublicFetchSafety).toHaveBeenCalledTimes(2);
    expect(undiciFetch).toHaveBeenCalledTimes(1);
  });

  it("fetches public HTML and same-origin CSS while ignoring cross-origin CSS", async () => {
    vi.mocked(getPublicFetchSafety).mockResolvedValue({
      isSafe: true,
      dnsRecords: [{ address: "93.184.216.34", family: 4 }],
    } as Awaited<ReturnType<typeof getPublicFetchSafety>>);

    vi.mocked(undiciFetch)
      .mockResolvedValueOnce({
        status: 200,
        ok: true,
        headers: new Headers({ "content-type": "text/html; charset=utf-8" }),
        body: streamText(
          '<html><head><link rel="stylesheet" href="/app.css" /><link rel="stylesheet" href="https://cdn.other.example/x.css" /></head><body>Hi</body></html>'
        ),
      } as unknown as Awaited<ReturnType<typeof undiciFetch>>)
      .mockResolvedValueOnce({
        status: 200,
        ok: true,
        headers: new Headers({ "content-type": "text/css" }),
        body: streamText(".bg-primary { background-color: #99A797; }"),
      } as unknown as Awaited<ReturnType<typeof undiciFetch>>);

    const res = await fetchSiteDocumentAndCss("https://hotelmolicardedeu.com/");
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.hostname).toBe("hotelmolicardedeu.com");
      expect(res.cssTexts).toEqual([
        ".bg-primary { background-color: #99A797; }",
      ]);
    }
    expect(undiciFetch).toHaveBeenCalledTimes(2);
  });

  it("fails cleanly within deadline when DNS lookup stalls", async () => {
    vi.useFakeTimers();
    try {
      vi.mocked(getPublicFetchSafety).mockImplementationOnce(
        () => new Promise(() => {})
      );
      const pending = fetchSiteDocumentAndCss("https://slow-dns.example/");
      await vi.advanceTimersByTimeAsync(5200);
      const res = await pending;
      expect(res).toEqual({ ok: false, code: "fetch_failed" });
      expect(undiciFetch).not.toHaveBeenCalled();
    } finally {
      vi.useRealTimers();
    }
  });
});
