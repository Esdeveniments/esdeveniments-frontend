import { describe, expect, it } from "vitest";
import { filterPublishDraftLog } from "@lib/publish-draft-log";

const log = (message: string, attributes: Record<string, unknown>) => ({
  level: "info" as const,
  message,
  attributes,
});

describe("filterPublishDraftLog", () => {
  it("keeps only the correlation fields", () => {
    const filtered = filterPublishDraftLog(
      log("Publish draft", {
        draft_id: "bb227dda-9010-4bbb-8a8e-68ce39978c4a",
        step: "publish",
        result: "rejected",
        status: 403,
        reason: "profile-incomplete",
        event_id: "86ee142c-4c64-4adb-8921-8c76f6c0bfb4",
        "sentry.environment": "production",
        "sentry.release": "abc123",
        "user.id": "creator-uuid",
        "user.email": "organizer@example.com",
        "sentry.sdk.name": "sentry.javascript.nextjs",
        "sentry.trace.parent_span_id": "9f2c1b7a4d5e6f30",
      }),
    );

    expect(filtered?.attributes).toEqual({
      draft_id: "bb227dda-9010-4bbb-8a8e-68ce39978c4a",
      step: "publish",
      result: "rejected",
      status: 403,
      reason: "profile-incomplete",
      event_id: "86ee142c-4c64-4adb-8921-8c76f6c0bfb4",
      "sentry.environment": "production",
      "sentry.release": "abc123",
    });
  });

  it("leaves other logs untouched", () => {
    const other = log("Something else", { "user.email": "organizer@example.com" });

    expect(filterPublishDraftLog(other)).toBe(other);
  });
});
