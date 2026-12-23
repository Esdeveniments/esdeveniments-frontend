import { expect, request as playwrightRequest, type APIRequestContext } from "@playwright/test";

/**
 * Disposable inbox for the sign-up spec. Uses InboxKitten
 * (https://inboxkitten.com, Mailgun-backed) as primary and falls back to
 * mail.tm (https://mail.tm) if InboxKitten is unreachable. Keep the whole
 * inbox behind these functions so providers can change without touching the spec.
 */

const INBOXKITTEN_API = "https://inboxkitten.com/api/v1/mail";
const INBOXKITTEN_DOMAIN = "inboxkitten.com";
const MAIL_TM = "https://api.mail.tm";
const MAX_ATTEMPTS = 5;
const POLL_OPTIONS = {
  timeout: 90_000,
  intervals: [2_000, 3_000, 5_000],
};

export type Inbox = {
  address: string;
  /** The 6-digit code from the first message the inbox receives. */
  waitForCode: () => Promise<string>;
  dispose: () => Promise<void>;
};

export function extractVerificationCode(content: string): string | undefined {
  const plain = content
    .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, "\n")
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, "\n")
    .replace(/<[^>]+>/g, "\n")
    .replace(/&nbsp;|&#160;/gi, " ");
  // Logto's email puts the code on a line of its own.
  return plain.match(/^\s*(\d{6})\s*$/m)?.[1];
}

function formatError(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

async function createInboxKittenInbox(
  api: APIRequestContext,
  prefix: string,
): Promise<Inbox> {
  const localPart = `${prefix.toLowerCase()}-${Date.now()}`;
  const address = `${localPart}@${INBOXKITTEN_DOMAIN}`;
  const listUrl = `${INBOXKITTEN_API}/list?${new URLSearchParams({ recipient: localPart })}`;

  const probe = await api.fetch(listUrl, { method: "GET" });
  if (!probe.ok()) {
    throw new Error(`InboxKitten GET /list returned ${probe.status()}`);
  }
  const probeBody: unknown = await probe.json();
  if (!Array.isArray(probeBody)) {
    throw new Error("InboxKitten GET /list returned non-array payload");
  }

  return {
    address,
    async waitForCode() {
      let code: string | undefined;
      await expect
        .poll(
          async () => {
            const listRes = await api.fetch(listUrl, { method: "GET" });
            if (!listRes.ok()) return false;
            const messages: unknown = await listRes.json();
            if (!Array.isArray(messages) || messages.length === 0) return false;
            for (const msg of messages as {
              storage?: { region?: string; key?: string };
            }[]) {
              const region = msg.storage?.region;
              const key = msg.storage?.key;
              if (!region || !key) continue;
              const htmlUrl = `${INBOXKITTEN_API}/getHtml?${new URLSearchParams({ region, key })}`;
              const htmlRes = await api.fetch(htmlUrl, { method: "GET" });
              if (!htmlRes.ok()) continue;
              code = extractVerificationCode(await htmlRes.text());
              if (code) return true;
            }
            return false;
          },
          { message: `verification email for ${address}`, ...POLL_OPTIONS },
        )
        .toBe(true);
      return code!;
    },
    async dispose() {
      await api.dispose();
    },
  };
}

async function callMailTm<T>(
  api: APIRequestContext,
  method: "GET" | "POST" | "DELETE",
  path: string,
  options: { token?: string; data?: unknown } = {},
): Promise<T> {
  for (let attempt = 1; ; attempt++) {
    const response = await api.fetch(`${MAIL_TM}${path}`, {
      method,
      headers: options.token ? { Authorization: `Bearer ${options.token}` } : {},
      data: options.data,
    });
    if (response.status() === 429 && attempt < MAX_ATTEMPTS) {
      const retryAfter = Number(response.headers()["retry-after"]) || attempt;
      await new Promise((resolve) => setTimeout(resolve, retryAfter * 1_000));
      continue;
    }
    if (!response.ok()) {
      throw new Error(`mail.tm ${method} ${path} returned ${response.status()}`);
    }
    return (response.status() === 204 ? undefined : await response.json()) as T;
  }
}

async function createMailTmInbox(
  api: APIRequestContext,
  prefix: string,
): Promise<Inbox> {
  const domains = await callMailTm<{
    "hydra:member": { domain: string; isActive: boolean }[];
  }>(api, "GET", "/domains");
  const domain = domains["hydra:member"].find((d) => d.isActive)?.domain;
  if (!domain) throw new Error("mail.tm has no active domain");

  const address = `${prefix}-${Date.now()}@${domain}`;
  const password = crypto.randomUUID();
  const account = await callMailTm<{ id: string }>(api, "POST", "/accounts", {
    data: { address, password },
  });
  const { token } = await callMailTm<{ token: string }>(api, "POST", "/token", {
    data: { address, password },
  });

  return {
    address,
    async waitForCode() {
      let code: string | undefined;
      await expect
        .poll(
          async () => {
            const list = await callMailTm<{ "hydra:member": { id: string }[] }>(
              api,
              "GET",
              "/messages",
              { token },
            );
            const latest = list["hydra:member"][0];
            if (!latest) return false;
            const message = await callMailTm<{ text?: string; html?: string[] }>(
              api,
              "GET",
              `/messages/${latest.id}`,
              { token },
            );
            const body = message.text ?? message.html?.join("\n") ?? "";
            code = extractVerificationCode(body);
            return Boolean(code);
          },
          { message: `verification email for ${address}`, ...POLL_OPTIONS },
        )
        .toBe(true);
      return code!;
    },
    async dispose() {
      await callMailTm(api, "DELETE", `/accounts/${account.id}`, { token }).catch(
        () => {},
      );
      await api.dispose();
    },
  };
}

export async function createInbox(prefix: string): Promise<Inbox> {
  const api = await playwrightRequest.newContext();
  try {
    return await createInboxKittenInbox(api, prefix);
  } catch (inboxKittenError) {
    try {
      return await createMailTmInbox(api, prefix);
    } catch (mailTmError) {
      await api.dispose();
      throw new Error(
        `Failed to create disposable inbox (InboxKitten: ${formatError(inboxKittenError)}; mail.tm: ${formatError(mailTmError)})`,
      );
    }
  }
}
