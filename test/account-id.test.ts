import { describe, expect, it } from "vitest";
import { getAuthAccountId } from "@lib/auth/account-id";
import type { AuthUser } from "types/auth";

const user = (fields: Partial<AuthUser>) => ({ id: "backend-id", ...fields }) as AuthUser;

describe("getAuthAccountId", () => {
  it("uses the Logto id when the backend profile supplied one", () => {
    expect(getAuthAccountId(user({ logtoId: "logto-id" }))).toBe("logto-id");
  });

  it("falls back to the id when there is no Logto id", () => {
    expect(getAuthAccountId(user({}))).toBe("backend-id");
  });
});
