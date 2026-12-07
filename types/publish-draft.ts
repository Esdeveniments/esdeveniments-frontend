import type { AuthUser } from "./auth";
import type { CreateEventFailureReason, EventFormStep, FormData } from "./event";
import type { z } from "zod";
import type { PublishDraftRecordSchema, PublishResumeIntentSchema } from "@lib/validation/publish-draft";

export type PublishDraftOwner =
  | { kind: "guest" }
  | { kind: "account"; accountId: AuthUser["id"] };

export type PublishDraftForm = Partial<Omit<FormData, "id">>;
export type PublishDraftRevision = string | null;
export type PublishDraftLog =
  | { step: "poster_scan"; result: "completed" | "failed"; status: number }
  | { step: "publish"; result: "started" }
  | {
      step: "publish";
      result: "rejected" | "unconfirmed";
      status?: number;
      reason?: CreateEventFailureReason | "missing-payload" | "invalid-payload-json" | "missing-event-id";
    }
  | { step: "publish"; result: "created"; event_id: string };
export type PublishResumeIntent = z.infer<typeof PublishResumeIntentSchema>;
export type PublishDraftRecord = z.infer<typeof PublishDraftRecordSchema>;
export type PublishResumeStage = PublishResumeIntent["stage"];
export type PublishResumeAction = NonNullable<PublishResumeIntent["action"]>;
export type PublishResumeReadResult =
  | { ok: true; intent: PublishResumeIntent }
  | { ok: false; reason: "missing" | "invalid" | "unavailable" };

export interface PublishDraftInput {
  draftId?: string;
  form: PublishDraftForm;
  imageFile: File | null;
  step?: EventFormStep;
}

export interface PublishDraft extends PublishDraftInput {
  updatedAt: number;
}

export interface PublishDraftFailure {
  ok: false;
  reason:
    | "unavailable"
    | "blocked"
    | "denied"
    | "quota"
    | "transaction"
    | "stale"
    | "account-conflict"
    | "too-large"
    | "capacity"
    | "invalid-input"
    | "version"
    | "corrupt";
  revision?: PublishDraftRevision;
}

export type PublishDraftLoadResult =
  | {
      ok: true;
      status: "found";
      revision: PublishDraftRevision;
      draft: PublishDraft;
    }
  | {
      ok: true;
      status: "empty" | "expired";
      revision: PublishDraftRevision;
    }
  | PublishDraftFailure;

export type PublishDraftWriteResult =
  | { ok: true; revision: string }
  | PublishDraftFailure;

export type PublishDraftTransactionAction<T> = (
  store: IDBObjectStore,
  revision: PublishDraftRevision,
  finish: (result: T | PublishDraftFailure) => void,
  advance: () => string,
) => void;

export type PublishDraftFlushResult =
  | { ok: true; revision: PublishDraftRevision }
  | PublishDraftFailure;

export type PublishDraftWarning = "date" | "city" | "category";

export interface PublishDraftSessionState {
  status: "loading" | "decision" | "idle" | "saving" | "saved" | "error" | "discarding";
  pendingDraft: PublishDraft | null;
  failure: PublishDraftFailure | null;
  dirty: boolean;
  canDiscard: boolean;
  guestConflict: boolean;
}

export interface UsePublishDraftOptions {
  accountId: string | undefined;
  isAuthLoading?: boolean;
  form: FormData;
  imageFile: File | null;
  step?: EventFormStep;
  onRestore: (draft: PublishDraft, resumed?: boolean, intent?: PublishResumeIntent) => void;
  onReset: () => void;
}

export type PublishDraftRequestHandler<T> = (value: T) => void;
