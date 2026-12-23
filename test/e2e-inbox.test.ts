import { beforeEach, describe, expect, it, vi } from "vitest";

type MockResponse = {
  ok: () => boolean;
  status: () => number;
  headers: () => Record<string, string>;
  json: () => Promise<unknown>;
  text: () => Promise<string>;
};

const fetchMock = vi.fn();
const disposeMock = vi.fn().mockResolvedValue(undefined);

vi.mock("@playwright/test", () => ({
  request: {
    newContext: vi.fn(async () => ({
      fetch: fetchMock,
      dispose: disposeMock,
    })),
  },
  expect: {
    poll: (fn: () => Promise<boolean>) => ({
      toBe: async (expected: boolean) => {
        for (let i = 0; i < 3; i++) {
          if ((await fn()) === expected) return;
        }
        throw new Error("poll did not match expected value");
      },
    }),
  },
}));

function makeResponse(
  body: unknown,
  { status = 200, headers = {} }: { status?: number; headers?: Record<string, string> } = {},
): MockResponse {
  return {
    ok: () => status >= 200 && status < 300,
    status: () => status,
    headers: () => headers,
    json: async () => body,
    text: async () => (typeof body === "string" ? body : JSON.stringify(body)),
  };
}

beforeEach(() => {
  fetchMock.mockReset();
  disposeMock.mockClear();
});

describe("extractVerificationCode", () => {
  it("extracts the standalone 6-digit code from Logto HTML without matching hex colors or scripts", async () => {
    const { extractVerificationCode } = await import("../e2e/helpers/inbox");
    const html = [
      '<!DOCTYPE html><html><head><style>.x{color:#111827;}</style></head><body>',
      '<h1 style="color:#111827;">Verifica el teu compte</h1>',
      '<div style="color:#dc2626;">482913</div>',
      '<p>Aquest codi és vàlid durant <strong>10 minuts</strong>.</p>',
      '<script>const fake = 999999;</script>',
      "</body></html>",
    ].join("");

    expect(extractVerificationCode(html)).toBe("482913");
  });

  it("extracts the 6-digit code from plain text", async () => {
    const { extractVerificationCode } = await import("../e2e/helpers/inbox");

    expect(extractVerificationCode("Your verification code:\n\n 731045 \n\nExpires in 10m")).toBe("731045");
  });

  it("returns undefined when no standalone 6-digit code exists", async () => {
    const { extractVerificationCode } = await import("../e2e/helpers/inbox");

    expect(extractVerificationCode('<div style="color:#111827;">No code here 12345</div>')).toBeUndefined();
  });
});

describe("createInbox provider selection", () => {
  it("uses InboxKitten as primary and reads the code from getHtml", async () => {
    fetchMock
      .mockResolvedValueOnce(makeResponse([]))
      .mockResolvedValueOnce(
        makeResponse([{ storage: { region: "us-east4", key: "msg-key-1" } }]),
      )
      .mockResolvedValueOnce(
        makeResponse('<html><body><div style="color:#111827;">654321</div></body></html>'),
      );

    const { createInbox } = await import("../e2e/helpers/inbox");
    const inbox = await createInbox("e2e-signup");

    expect(inbox.address).toMatch(/^e2e-signup-\d+@inboxkitten\.com$/);
    expect(await inbox.waitForCode()).toBe("654321");
    await inbox.dispose();
    expect(disposeMock).toHaveBeenCalledTimes(1);
  });

  it("falls back to mail.tm when InboxKitten probe fails", async () => {
    fetchMock
      .mockResolvedValueOnce(makeResponse("down", { status: 503 }))
      .mockResolvedValueOnce(
        makeResponse({ "hydra:member": [{ domain: "example.tm", isActive: true }] }),
      )
      .mockResolvedValueOnce(makeResponse({ id: "acc-1" }))
      .mockResolvedValueOnce(makeResponse({ token: "tok-1" }))
      .mockResolvedValueOnce(makeResponse({ "hydra:member": [{ id: "m-1" }] }))
      .mockResolvedValueOnce(makeResponse({ text: "Code:\n\n192837\n" }))
      .mockResolvedValueOnce(makeResponse(undefined, { status: 204 }));

    const { createInbox } = await import("../e2e/helpers/inbox");
    const inbox = await createInbox("e2e-signup");

    expect(inbox.address).toMatch(/^e2e-signup-\d+@example\.tm$/);
    expect(await inbox.waitForCode()).toBe("192837");
    await inbox.dispose();
    expect(disposeMock).toHaveBeenCalledTimes(1);
  });

  it("disposes the API context and surfaces both errors when all providers fail", async () => {
    fetchMock
      .mockResolvedValueOnce(makeResponse("down", { status: 503 }))
      .mockResolvedValueOnce(makeResponse({ "hydra:member": [] }));

    const { createInbox } = await import("../e2e/helpers/inbox");

    await expect(createInbox("e2e-signup")).rejects.toThrow(/inboxkitten.*mail\.tm/i);
    expect(disposeMock).toHaveBeenCalledTimes(1);
  });
});
