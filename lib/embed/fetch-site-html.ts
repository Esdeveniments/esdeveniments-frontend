import { fetch as undiciFetch } from "undici";
import { getPublicFetchSafety } from "@utils/public-fetch-safety";
import { buildPinnedDnsDispatcher } from "@utils/pinned-dns-dispatcher";
import { extractStylesheetUrls } from "@lib/embed/site-brand-extractor";

const MAX_REDIRECTS = 3;
const MAX_HTML_BYTES = 512 * 1024;
const MAX_CSS_BYTES = 256 * 1024;
const HTML_TIMEOUT_MS = 5000;
const CSS_TIMEOUT_MS = 2500;
const USER_AGENT =
  "Mozilla/5.0 (compatible; EsdevenimentsEmbedBot/1.0; +https://www.esdeveniments.cat/embed)";

async function readBodyPrefix(
  body: AsyncIterable<Uint8Array>,
  maxBytes: number
): Promise<Buffer> {
  const chunks: Uint8Array[] = [];
  let total = 0;
  for await (const chunk of body) {
    const remaining = maxBytes - total;
    if (remaining <= 0) break;
    if (chunk.byteLength > remaining) {
      chunks.push(chunk.subarray(0, remaining));
      break;
    }
    chunks.push(chunk);
    total += chunk.byteLength;
  }
  return Buffer.concat(chunks);
}

function isRedirectStatus(status: number): boolean {
  return (
    status === 301 ||
    status === 302 ||
    status === 303 ||
    status === 307 ||
    status === 308
  );
}

export function normalizeSiteUrlInput(raw: string): URL | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const withScheme = /^[a-z][a-z0-9+.-]*:\/\//i.test(trimmed)
    ? trimmed
    : `https://${trimmed}`;
  try {
    const parsed = new URL(withScheme);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      return null;
    }
    if (parsed.username || parsed.password) {
      return null;
    }
    if (!parsed.hostname || !parsed.hostname.includes(".")) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

async function resolveSafetyWithinDeadline(
  url: string,
  timeoutMs: number
): Promise<
  | { timedOut: true }
  | { timedOut: false; result: Awaited<ReturnType<typeof getPublicFetchSafety>> }
> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const lookup = getPublicFetchSafety(url, false);
  lookup.catch(() => {});
  try {
    return await Promise.race([
      lookup.then((result) => ({ timedOut: false as const, result })),
      new Promise<{ timedOut: true }>((resolve) => {
        timer = setTimeout(() => resolve({ timedOut: true }), timeoutMs);
      }),
    ]);
  } finally {
    if (timer !== undefined) clearTimeout(timer);
  }
}

async function closeDispatcherBounded(
  dispatcher: NonNullable<ReturnType<typeof buildPinnedDnsDispatcher>>,
  remainingMs: number
): Promise<void> {
  const waitMs = Math.max(50, Math.min(remainingMs, 250));
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    await Promise.race([
      dispatcher.close().catch(() => {}),
      new Promise<void>((resolve) => {
        timer = setTimeout(() => {
          void dispatcher.destroy().catch(() => {});
          resolve();
        }, waitMs);
      }),
    ]);
  } finally {
    if (timer !== undefined) clearTimeout(timer);
  }
}

async function fetchSafeTextResource(input: {
  startUrl: string;
  accept: string;
  allowedContentTypes: string[];
  maxBytes: number;
  timeoutMs: number;
}): Promise<
  | { ok: true; finalUrl: string; hostname: string; text: string }
  | { ok: false; reason: "blocked_host" | "fetch_failed" }
> {
  let currentUrl = input.startUrl;
  const deadline = Date.now() + input.timeoutMs;

  for (let hop = 0; hop <= MAX_REDIRECTS; hop += 1) {
    const preDnsRemainingMs = deadline - Date.now();
    if (preDnsRemainingMs <= 100) {
      return { ok: false, reason: "fetch_failed" };
    }

    const safetyCheck = await resolveSafetyWithinDeadline(
      currentUrl,
      preDnsRemainingMs
    );
    if (safetyCheck.timedOut) {
      return { ok: false, reason: "fetch_failed" };
    }
    const safety = safetyCheck.result;
    if (!safety.isSafe) {
      return { ok: false, reason: "blocked_host" };
    }

    const httpRemainingMs = deadline - Date.now();
    if (httpRemainingMs <= 100) {
      return { ok: false, reason: "fetch_failed" };
    }

    const dispatcher = safety.dnsRecords?.length
      ? buildPinnedDnsDispatcher(safety.dnsRecords, true)
      : null;
    try {
      const response = await undiciFetch(currentUrl, {
        method: "GET",
        redirect: "manual",
        ...(dispatcher ? { dispatcher } : {}),
        signal: AbortSignal.timeout(httpRemainingMs),
        headers: {
          "User-Agent": USER_AGENT,
          Accept: input.accept,
          "Accept-Language": "ca,es;q=0.9,en;q=0.8",
        },
      });

      if (isRedirectStatus(response.status)) {
        const location = response.headers.get("location");
        await response.body?.cancel().catch(() => {});
        if (!location || hop === MAX_REDIRECTS) {
          return { ok: false, reason: "fetch_failed" };
        }
        try {
          currentUrl = new URL(location, currentUrl).toString();
        } catch {
          return { ok: false, reason: "fetch_failed" };
        }
        continue;
      }

      if (!response.ok) {
        await response.body?.cancel().catch(() => {});
        return { ok: false, reason: "fetch_failed" };
      }

      const contentType = (
        response.headers.get("content-type") ?? ""
      ).toLowerCase();
      const typeAllowed =
        !contentType ||
        input.allowedContentTypes.some((allowed) =>
          contentType.includes(allowed)
        );
      if (!typeAllowed || !response.body) {
        await response.body?.cancel().catch(() => {});
        return { ok: false, reason: "fetch_failed" };
      }

      const buffer = await readBodyPrefix(response.body, input.maxBytes);
      if (buffer.byteLength === 0) {
        return { ok: false, reason: "fetch_failed" };
      }

      const parsedFinal = new URL(currentUrl);
      return {
        ok: true,
        finalUrl: parsedFinal.toString(),
        hostname: parsedFinal.hostname.replace(/^www\./i, ""),
        text: buffer.toString("utf-8"),
      };
    } catch {
      return { ok: false, reason: "fetch_failed" };
    } finally {
      if (dispatcher) {
        await closeDispatcherBounded(dispatcher, deadline - Date.now());
      }
    }
  }

  return { ok: false, reason: "fetch_failed" };
}

export async function fetchSiteDocumentAndCss(rawUrl: string): Promise<
  | {
      ok: true;
      finalUrl: string;
      hostname: string;
      html: string;
      cssTexts: string[];
    }
  | {
      ok: false;
      code: "invalid_url" | "blocked_host" | "fetch_failed";
    }
> {
  const normalized = normalizeSiteUrlInput(rawUrl);
  if (!normalized) {
    return { ok: false, code: "invalid_url" };
  }

  const pageResult = await fetchSafeTextResource({
    startUrl: normalized.toString(),
    accept: "text/html,application/xhtml+xml;q=0.9,*/*;q=0.1",
    allowedContentTypes: ["text/html", "application/xhtml+xml"],
    maxBytes: MAX_HTML_BYTES,
    timeoutMs: HTML_TIMEOUT_MS,
  });

  if (!pageResult.ok) {
    return { ok: false, code: pageResult.reason };
  }

  const stylesheetUrls = extractStylesheetUrls(
    pageResult.text,
    pageResult.finalUrl
  );

  const cssResults = await Promise.all(
    stylesheetUrls.map((cssUrl) =>
      fetchSafeTextResource({
        startUrl: cssUrl,
        accept: "text/css,*/*;q=0.1",
        allowedContentTypes: ["text/css", "text/plain"],
        maxBytes: MAX_CSS_BYTES,
        timeoutMs: CSS_TIMEOUT_MS,
      })
    )
  );

  const cssTexts = cssResults
    .filter((res): res is Extract<typeof res, { ok: true }> => res.ok)
    .map((res) => res.text);

  return {
    ok: true,
    finalUrl: pageResult.finalUrl,
    hostname: pageResult.hostname,
    html: pageResult.text,
    cssTexts,
  };
}
