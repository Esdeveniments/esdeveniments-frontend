"use client";

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { initialPublishDraftState, PublishDraftSession } from "@utils/publish-draft-session";
import { savePublishResumeIntent, takePublishResumeIntent } from "@utils/publish-draft-resume";
import type {
  PublishDraft, PublishDraftFlushResult, PublishDraftInput, PublishDraftSessionState, PublishResumeAction, PublishResumeStage, UsePublishDraftOptions,
} from "types/publish-draft";

// Auth may still be unresolved when this route unmounts. Do not guess an owner.
let pendingHydrationDraft: PublishDraftInput | null = null;
let hydrationGeneration = 0;
const bufferListeners = new Set<() => void>();
const subscribeBuffer = (listener: () => void) => {
  bufferListeners.add(listener);
  return () => { bufferListeners.delete(listener); };
};
const hasBufferedDraft = () => pendingHydrationDraft !== null;
const warnPendingHydration = (event: BeforeUnloadEvent) => {
  if (!pendingHydrationDraft) return;
  event.preventDefault();
  event.returnValue = "";
};

export function usePublishDraft({
  accountId, isAuthLoading = false, form, imageFile, step, onRestore, onReset,
}: UsePublishDraftOptions) {
  const [state, setState] = useState(initialPublishDraftState);
  const session = useRef<PublishDraftSession | null>(null);
  const edited = useRef(false);
  const latestInput = useRef({ form, imageFile, step });
  const currentDraftId = useRef<string | undefined>(undefined);
  const ensureDraftId = useCallback(() => (
    currentDraftId.current ??= globalThis.crypto?.randomUUID?.()
  ), []);
  const getDraftId = useCallback(() => {
    if (currentDraftId.current) return currentDraftId.current;
    const draftId = ensureDraftId();
    if (draftId) session.current?.edit({ ...latestInput.current, draftId });
    return draftId;
  }, [ensureDraftId]);
  const restoringBuffer = useSyncExternalStore(subscribeBuffer, hasBufferedDraft, hasBufferedDraft);
  const completed = useRef(false);
  // Owner of the open session: the ref is for the effect (it needs the previous
  // owner), the state is the same value for render.
  const ownerKey = useRef<string | null>(null);
  const [sessionOwnerKey, setSessionOwnerKey] = useState<string | null>(null);
  const resolvedOwnerKey = accountId ? `account:${accountId}` : "guest";
  const ownerChanged = !isAuthLoading && sessionOwnerKey === "guest" && resolvedOwnerKey !== "guest";
  if (!isAuthLoading && !restoringBuffer && !ownerChanged && sessionOwnerKey !== resolvedOwnerKey) {
    setSessionOwnerKey(resolvedOwnerKey);
  }
  const [resumeFailed, setResumeFailed] = useState(false);
  const resumeRequest = useRef<ReturnType<typeof takePublishResumeIntent> | null>(null);
  const restoreCallback = useRef(onRestore);
  const resetCallback = useRef(onReset);
  useEffect(() => { restoreCallback.current = onRestore; resetCallback.current = onReset; }, [onRestore, onReset]);
  const applyRestore = useCallback((...args: Parameters<typeof onRestore>) => {
    currentDraftId.current = args[0].draftId;
    restoreCallback.current(...args);
  }, []);

  useEffect(() => { latestInput.current = { form, imageFile, step }; }, [form, imageFile, step]);
  useEffect(() => {
    if (!pendingHydrationDraft) return;
    const buffered = pendingHydrationDraft;
    pendingHydrationDraft = null;
    window.removeEventListener("beforeunload", warnPendingHydration);
    edited.current = true;
    currentDraftId.current = buffered.draftId;
    if (buffered.form !== latestInput.current.form || buffered.imageFile !== latestInput.current.imageFile ||
        buffered.step !== latestInput.current.step) {
      restoreCallback.current({ ...buffered, updatedAt: Date.now() });
    }
    bufferListeners.forEach((listener) => listener());
  }, [isAuthLoading]);
  useEffect(() => {
    const generation = ++hydrationGeneration;
    if (!isAuthLoading) return;
    return () => {
      if (generation !== hydrationGeneration || !edited.current) return;
      pendingHydrationDraft = { ...latestInput.current, draftId: currentDraftId.current };
      window.addEventListener("beforeunload", warnPendingHydration);
    };
  }, [isAuthLoading]);

  useEffect(() => {
    if (isAuthLoading || restoringBuffer || ownerChanged) return;
    if (ownerKey.current !== null && ownerKey.current !== resolvedOwnerKey) {
      edited.current = false;
      completed.current = false;
      currentDraftId.current = undefined;
      resetCallback.current();
    }
    ownerKey.current = resolvedOwnerKey;
    const owner = accountId ? { kind: "account", accountId } as const : { kind: "guest" } as const;
    let active = true;
    const current = new PublishDraftSession(owner, (next) => { if (active) setState(next); });
    session.current = current;
    const url = new URL(window.location.href);
    const returning = !!accountId && (resumeRequest.current !== null || url.searchParams.get("resume") === "1");
    const request = returning
      ? (resumeRequest.current ??= takePublishResumeIntent()) : null;
    void (async () => {
      if (request?.ok) {
        await Promise.resolve();
        if (!active) return;
      }
      const result = await current.load(request?.ok ? request.intent : undefined);
      if (!active || !returning) return;
      if (result?.guestConflict && request?.ok) {
        const persisted = savePublishResumeIntent(request.intent);
        setResumeFailed(!persisted.ok);
        return;
      }
      url.searchParams.delete("resume");
      window.history.replaceState(window.history.state, "", url);
      resumeRequest.current = null;
      if (result?.matchesResume) {
        setResumeFailed(false);
        if (result.resumed && result.status === "found") {
          applyRestore(result.draft, true, request?.ok ? request.intent : undefined);
        }
      } else if (request?.ok || request?.reason !== "missing") {
        setResumeFailed(true);
      }
    })();
    return () => {
      active = false;
      session.current = null;
      if (completed.current) current.dispose();
      else void current.flush().finally(() => current.dispose());
    };
  }, [accountId, isAuthLoading, restoringBuffer, ownerChanged, resolvedOwnerKey, applyRestore]);

  useEffect(() => {
    if (!edited.current || completed.current || !session.current) return;
    edited.current = false;
    session.current.edit({ form, imageFile, step, draftId: ensureDraftId() });
  }, [form, imageFile, step, accountId, isAuthLoading, restoringBuffer, ensureDraftId]);

  // No deps: `edited` is a ref, so re-check after every render.
  useEffect(() => {
    if (!state.dirty && !edited.current) return;
    const warn = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = ""; };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  });

  const markEdited = useCallback(() => { edited.current = true; completed.current = false; }, []);
  const clearGuestReturn = () => {
    if (!resumeRequest.current?.ok) return;
    resumeRequest.current = null;
    takePublishResumeIntent();
    const url = new URL(window.location.href);
    url.searchParams.delete("resume");
    window.history.replaceState(window.history.state, "", url);
  };
  const restore = () => {
    const draft = session.current?.restore();
    if (draft) { clearGuestReturn(); edited.current = false; setResumeFailed(false); applyRestore(draft); }
  };
  const finishGuestReturn = (current: PublishDraftSession | null, draft: PublishDraft | null = null) => {
    if (!current || current !== session.current) return;
    const intent = resumeRequest.current?.ok ? resumeRequest.current.intent : undefined;
    if (!current.state.guestConflict) clearGuestReturn();
    if (draft) {
      edited.current = false;
      setResumeFailed(false);
      applyRestore(draft, true, intent);
    }
  };
  const restoreGuest = async () => {
    const current = session.current;
    finishGuestReturn(current, await current?.restoreGuest());
  };
  const retry = async () => {
    const current = session.current;
    const result = await current?.retry();
    finishGuestReturn(current, result && "resumed" in result && result.resumed && result.status === "found" ? result.draft : null);
  };
  const discard = async () => {
    edited.current = false;
    const current = session.current;
    const result = await current?.discard();
    if (result?.ok && session.current === current) {
      currentDraftId.current = undefined;
      clearGuestReturn();
      setResumeFailed(false);
      onReset();
    }
    return result;
  };
  const flush = async (override?: Partial<PublishDraftInput>): Promise<PublishDraftFlushResult> => {
    if (edited.current || override) {
      edited.current = false;
      session.current?.edit({ form, imageFile, step, ...override, draftId: ensureDraftId() });
    }
    return session.current?.flush() ?? { ok: false, reason: "unavailable" };
  };
  const complete = async () => {
    completed.current = true;
    edited.current = false;
    currentDraftId.current = undefined;
    return session.current?.discard() ?? { ok: false, reason: "unavailable" };
  };
  const prepareResume = async (
    stage: PublishResumeStage,
    action: PublishResumeAction = "restore",
    override?: Partial<PublishDraftInput>,
  ): Promise<PublishDraftFlushResult> => {
    const current = session.current;
    const result = await flush(override);
    if (!current || current !== session.current) return { ok: false, reason: "stale" };
    if (!result.ok) return result;
    if (!session.current?.state.canDiscard) return { ok: true, revision: null };
    const confirmed = await current.confirmSaved();
    if (current !== session.current) return { ok: false, reason: "stale" };
    if (!confirmed.ok) return confirmed;
    return savePublishResumeIntent({
      version: 1, owner: accountId ? { kind: "account", accountId } : { kind: "guest" },
      revision: confirmed.revision, stage, action, createdAt: Date.now(),
    });
  };
  const ownerState: PublishDraftSessionState = !ownerChanged ? state : {
    ...initialPublishDraftState, status: "error", dirty: state.dirty, failure: { ok: false, reason: "unavailable" },
  };
  return { ...ownerState, markEdited, restore, restoreGuest, discard, flush, complete, prepareResume, resumeFailed, ownerChanged, retry, getDraftId,
    claimPublication: () => session.current?.claimPublication() };
}
