import "server-only";
import { logger } from "@sentry/nextjs";
import type { NodeOptions } from "@sentry/nextjs";
import { isUuid } from "@utils/user-helpers";
import type { PublishDraftLog } from "types/publish-draft";

export const PUBLISH_DRAFT_LOG_MESSAGE = "Publish draft";
export const PUBLISH_DRAFT_LOG_ATTRIBUTES = new Set([
  "draft_id",
  "step",
  "result",
  "status",
  "reason",
  "event_id",
  "sentry.environment",
  "sentry.release",
]);

export function parsePublishLogId(value: unknown): string | undefined {
  return typeof value === "string" && isUuid(value) ? value.toLowerCase() : undefined;
}

export function logPublishDraft(draftId: string | undefined, entry: PublishDraftLog) {
  if (draftId) logger.info(PUBLISH_DRAFT_LOG_MESSAGE, { draft_id: draftId, ...entry });
}

// The SDK re-adds scope attributes after this callback; nothing here sets any.
export const filterPublishDraftLog: NonNullable<NodeOptions["beforeSendLog"]> = (log) => {
  if (log.message !== PUBLISH_DRAFT_LOG_MESSAGE) return log;
  return {
    ...log,
    attributes: Object.fromEntries(
      Object.entries(log.attributes ?? {}).filter(([key]) =>
        PUBLISH_DRAFT_LOG_ATTRIBUTES.has(key),
      ),
    ),
  };
};
