"use server";
import { updateTag } from "next/cache";
import { after } from "next/server";
import { captureException } from "@sentry/nextjs";
import { createEvent } from "@lib/api/events";
import { logPublishDraft, parsePublishLogId } from "@lib/publish-draft-log";
import { getErrorStatus, isSessionAuthError } from "@utils/error-status";
import type { E2EEventExtras } from "types/api/event";
import type { EventCreateRequestDTO } from "types/api/event";
import type { EventSummaryResponseDTO } from "types/api/event";
import type {
  CreateEventActionResult,
  CreateFestaBatchActionResult,
} from "types/event";
import {
  eventsTag,
  eventsCategorizedTag,
  eventTag,
  placeTag,
} from "@lib/cache/tags";
import { purgeEventPagesFromCdn } from "@lib/cdn/cloudflare-purge";
import { submitEventsToIndexNow } from "@lib/seo/indexnow";
import { hubPathsFor } from "@utils/festivity";
import { getValidatedImageFile } from "@utils/image-validation";
import { matchCreateEventFailureReason } from "@utils/publica-analytics";
import {
  PUBLISH_ALERT_IMMEDIATE,
  PUBLISH_ALERT_SPIKE,
  PUBLISH_ALERT_TAG,
} from "@utils/sentry-helpers";

/**
 * `formData` carries `event` (EventCreateRequestDTO as a JSON string) and an
 * optional `imageFile`. FormData is the server-action-safe way to send a File.
 */
export async function createEventAction(
  formData: FormData,
  e2eExtras?: E2EEventExtras
): Promise<CreateEventActionResult> {
  const draftId = parsePublishLogId(formData.get("draftId"));
  logPublishDraft(draftId, { step: "publish", result: "started" });

  const capturePublicaCreateError = (
    error: unknown,
    tags: Record<string, string>,
    extra?: Record<string, unknown>,
  ) =>
    captureException(error, {
      tags: {
        section: "publica-create",
        [PUBLISH_ALERT_TAG]: PUBLISH_ALERT_IMMEDIATE,
        ...(draftId ? { draft_id: draftId } : {}),
        ...tags,
      },
      ...(extra ? { extra } : {}),
    });

  const rawEvent = formData.get("event");
  if (typeof rawEvent !== "string") {
    const err = new Error("createEventAction: missing event payload");
    logPublishDraft(draftId, { step: "publish", result: "rejected", reason: "missing-payload" });
    capturePublicaCreateError(err, { failureKind: "missing-payload" });
    throw err;
  }
  // The backend validates the fields; this only rejects a malformed payload.
  let data: EventCreateRequestDTO;
  try {
    data = JSON.parse(rawEvent) as EventCreateRequestDTO;
  } catch {
    logPublishDraft(draftId, { step: "publish", result: "rejected", reason: "invalid-payload-json" });
    // The parser message can quote the payload, so report and rethrow a fixed error.
    const err = new Error("createEventAction: invalid payload JSON");
    capturePublicaCreateError(err, { failureKind: "invalid-payload-json" });
    throw err;
  }
  let imageFile: File | null;
  try {
    imageFile = await getValidatedImageFile(formData.get("imageFile"));
  } catch {
    logPublishDraft(draftId, { step: "publish", result: "rejected", reason: "invalid-image" });
    return { success: false, reason: "invalid-image" };
  }

  // Actionable client errors are *returned* as a CreateEventActionResult, not
  // re-thrown: Next.js redacts thrown Server Action error messages/properties
  // in production (only a generic message + digest reach the client), so
  // PublishForm could never tell duplicates, size limits, or validation errors
  // apart from a 5xx if we threw here. Anything unexpected (5xx / network)
  // still throws.
  let created;
  try {
    // 1. Create the event in your backend
    created = await createEvent(data, imageFile, e2eExtras, draftId);
  } catch (err) {
    const status = getErrorStatus(err);
    const message = err instanceof Error ? err.message : String(err);

    if (status === 401 || status === 403) {
      const reason = status === 401 ? "stale-session" : "profile-incomplete";
      logPublishDraft(draftId, { step: "publish", result: "rejected", status, reason });
      const isLocalSessionExpiry = status === 401 && isSessionAuthError(err);
      const nextAction =
        status === 401 ? "logout-and-relogin" : "complete-profile";
      console.error(
        `createEventAction: ${isLocalSessionExpiry ? "local session expired (401)" : `backend rejected with ${status}`} \u2014 ${status === 401 ? "Likely stale Bearer \u2014 user should log out and back in." : "Likely profileCompleted: false \u2014 user should complete profile onboarding."}`,
      );
      if (isLocalSessionExpiry) {
        // Use a distinct section so Sentry rule 1542803 (immediate OR section:publica-create)
        // never pages on one expired browser tab; bursts still trigger spike rule 1542804.
        captureException(new Error("createEvent session expired: 401"), {
          tags: {
            section: "publica-session",
            [PUBLISH_ALERT_TAG]: PUBLISH_ALERT_SPIKE,
            ...(draftId ? { draft_id: draftId } : {}),
            authStatus: "401",
            nextAction,
          },
          extra: { dataFields: Object.keys(data ?? {}) },
        });
      } else {
        capturePublicaCreateError(
          new Error(`createEvent rejected: ${status}`),
          { authStatus: String(status), nextAction },
          { dataFields: Object.keys(data ?? {}) },
        );
      }
      return { success: false, reason };
    }

    const failureReason = matchCreateEventFailureReason(message, status);
    if (failureReason) {
      logPublishDraft(draftId, { step: "publish", result: "rejected", status, reason: failureReason });
      return { success: false, reason: failureReason };
    }

    // A 4xx the backend did not map to a reason is still a refusal: no event exists.
    const refused = typeof status === "number" && status >= 400 && status < 500;
    logPublishDraft(draftId, {
      step: "publish",
      result: refused ? "rejected" : "unconfirmed",
      status,
    });
    throw err;
  }

  const eventId = parsePublishLogId(created?.id);
  if (eventId) {
    logPublishDraft(draftId, { step: "publish", result: "created", event_id: eventId });
  } else {
    logPublishDraft(draftId, { step: "publish", result: "unconfirmed", reason: "missing-event-id" });
  }

  // 2. Immediately expire cache tags for event lists, categorized collections,
  // and the newly created slug so the redirect destination renders fresh.
  // Publish notification emails are sent asynchronously by esdeveniments-backend
  // after transaction commit (EventPublishedEmailListener).
  updateTag(eventsTag);
  updateTag(eventsCategorizedTag);
  if (created?.slug) {
    updateTag(eventTag(created.slug));
  }
  // Next's tags don't reach Cloudflare: purge the listings that show the
  // event. after() runs once the action's revalidations are applied.
  after(async () => {
    await purgeEventPagesFromCdn([created]);
    await submitEventsToIndexNow(
      [created?.slug],
      hubPathsFor([created]),
    );
  });

  // 3. Return the created event or result for your client
  return { success: true, event: created };
}

/**
 * The multi-act festa publish: creates each act with the shared festa
 * fields, then expires/purges once. `formData` carries `events` (a JSON array
 * of EventCreateRequestDTO) and one optional shared `imageFile`.
 */
export async function createFestaBatchAction(
  formData: FormData,
): Promise<CreateFestaBatchActionResult> {
  const rawEvents = formData.get("events");
  if (typeof rawEvents !== "string") {
    throw new Error("createFestaBatchAction: missing events payload");
  }
  let events: EventCreateRequestDTO[];
  try {
    const parsed: unknown = JSON.parse(rawEvents);
    if (!Array.isArray(parsed) || parsed.length === 0 || parsed.length > 20) {
      throw new Error("bad shape");
    }
    events = parsed as EventCreateRequestDTO[];
  } catch {
    throw new Error("createFestaBatchAction: invalid payload JSON");
  }
  let imageFile: File | null;
  try {
    imageFile = await getValidatedImageFile(formData.get("imageFile"));
  } catch {
    return { success: false, created: [], failed: [{ index: -1, reason: "invalid-image" }] };
  }

  const created: EventSummaryResponseDTO[] = [];
  const failed: { index: number; reason: string }[] = [];
  for (const [index, event] of events.entries()) {
    try {
      const eventCreated = await createEvent(event, imageFile);
      created.push(eventCreated);
    } catch (err) {
      const status = getErrorStatus(err);
      if (status === 401 || status === 403) {
        // Every later act would fail the same way; stop and say why.
        failed.push({
          index,
          reason: status === 401 ? "stale-session" : "profile-incomplete",
        });
        for (let rest = index + 1; rest < events.length; rest++) {
          failed.push({ index: rest, reason: "not-attempted" });
        }
        break;
      }
      const message = err instanceof Error ? err.message : String(err);
      failed.push({
        index,
        reason: matchCreateEventFailureReason(message, status) ?? "rejected",
      });
    }
  }
  if (created.length === 0 && failed.every((f) => f.reason !== "invalid-image")) {
    return { success: false, created, failed };
  }

  // One expiry+purge pass for the batch: lists, each new slug, and the town's
  // festa hub (placeTag on the shared city).
  updateTag(eventsTag);
  updateTag(eventsCategorizedTag);
  for (const event of created) {
    if (event?.slug) updateTag(eventTag(event.slug));
  }
  const citySlug = created[0]?.city?.slug;
  if (citySlug) {
    try {
      updateTag(placeTag(citySlug));
    } catch {
      // Non-fatal: the CDN purge still clears the cached hub HTML.
    }
  }
  after(async () => {
    await purgeEventPagesFromCdn(created);
    await submitEventsToIndexNow(
      created.map((event) => event?.slug),
      hubPathsFor(created),
    );
  });

  return { success: created.length > 0, created, failed };
}
