import { Activity, StrictMode } from "react";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { EventFormProps } from "types/event";
import type { PublishDraftOwner, PublishResumeAction } from "types/publish-draft";
import { PUBLISH_RESUME_STORAGE_KEY } from "@utils/constants";
import * as publishResume from "@utils/publish-draft-resume";
import Publica from "@app/[locale]/publica/page";
vi.mock("next/navigation", () => ({ useSearchParams: () => new URLSearchParams(window.location.search) }));
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const mocks = vi.hoisted(() => ({
  load: vi.fn(), save: vi.fn(), discard: vi.fn(), create: vi.fn(), push: vi.fn(), signIn: vi.fn(),
  user: { id: "a", profileCompleted: true as boolean | undefined }, locale: "es",
  authenticated: true, loading: false, track: vi.fn(), optionsFailed: false, retryOptions: vi.fn(),
}));
vi.mock("@utils/publish-draft-storage", () => ({
  loadPublishDraft: mocks.load, savePublishDraft: mocks.save, discardPublishDraft: mocks.discard,
}));
vi.mock("@components/hooks/useAuth", () => ({
  useAuth: () => ({ user: mocks.user, signIn: mocks.signIn, isAuthenticated: mocks.authenticated, isLoading: mocks.loading }),
}));
vi.mock("next-intl", () => ({
  useLocale: () => mocks.locale, useTranslations: () => (key: string) => key,
}));
vi.mock("@i18n/routing", () => ({
  Link: "a", useRouter: () => ({ push: mocks.push }),
  getPathname: ({ href, locale }: { href: string; locale: string }) => locale === "ca" ? href : `/${locale}${href}`,
}));
vi.mock("@components/hooks/useGetRegionsWithCities", () => ({
  useGetRegionsWithCities: () => ({ regionsWithCities: [{ id: 2, name: "Region", cities: [{ id: 1, value: "town", label: "Town" }] }],
    isLoading: false, isError: mocks.optionsFailed, mutate: mocks.retryOptions }),
}));
vi.mock("@components/hooks/useCategories", () => ({
  useCategories: () => ({ categories: [], isLoading: false, isError: mocks.optionsFailed, refetch: mocks.retryOptions }),
}));
vi.mock("@utils/analytics", () => ({ sendGoogleEvent: mocks.track }));
vi.mock("@sentry/nextjs", () => ({ addBreadcrumb: vi.fn(), captureException: vi.fn() }));
vi.mock("@app/[locale]/publica/actions", () => ({ createEventAction: mocks.create }));
vi.mock("next/dynamic", () => ({ default: () => () => <div>preview-content</div> }));
vi.mock("@components/ui/EventForm", () => ({
  default: ({ form, imageFile, imageToUpload, handleFormChange, handleImageChange, onSubmit, onImagePreparingChange, submitLabel, isSubmitDisabled, onPreview, initialStep, onStepChange }: EventFormProps) => (
    <div>
      <input aria-label="title" value={form.title} onChange={(e) => handleFormChange("title", e.target.value)} />
      <output data-testid="image">{imageFile?.name}</output>
      <output data-testid="step">{initialStep}</output>
      <button onClick={() => onStepChange?.(1)}>step-two</button>
      <button onClick={() => onStepChange?.(2)}>step-three</button>
      <output data-testid="preview-image">{imageToUpload}</output>
      <button onClick={() => handleImageChange(new File(["image"], "poster.png", { type: "image/png" }))}>image</button>
      <button onClick={() => onImagePreparingChange?.(true)}>prepare-image</button>
      <button onClick={() => onImagePreparingChange?.(false)}>finish-image</button>
      <button onClick={onSubmit}>submit</button>
      <button onClick={onSubmit} disabled={isSubmitDisabled}>{submitLabel}</button>
      <button onClick={onPreview}>preview</button>
      <button onClick={() => {
        handleFormChange("description", "A detailed description for validation.");
        handleFormChange("location", "Park");
        handleFormChange("town", { value: "1", label: "Town" });
        handleFormChange("region", { value: "2", label: "Region" });
        handleFormChange("url", "https://example.com");
        handleImageChange(new File(["image"], "poster.png", { type: "image/png" }));
      }}>valid-fields</button>
    </div>
  ),
}));
const revision = "00000000-0000-4000-8000-000000000001";
const saved = { form: { title: "Preserved" }, imageFile: new File(["image"], "poster.png", { type: "image/png" }), updatedAt: 1 };
const completeSaved = { ...saved, step: 2 as const, form: { ...saved.form, description: "Description", location: "Park",
  town: { value: "1", label: "Town" }, region: { value: "2", label: "Region" } } };
function setReturn(owner: string | PublishDraftOwner = "a", expectedRevision = revision, action?: PublishResumeAction) {
  sessionStorage.setItem(PUBLISH_RESUME_STORAGE_KEY, JSON.stringify({
    version: 1, owner: typeof owner === "string" ? { kind: "account", accountId: owner } : owner,
    revision: expectedRevision, stage: "login", createdAt: Date.now(), ...(action ? { action } : {}),
  }));
  window.history.replaceState(null, "", "/es/publica?resume=1&auth_success=1");
}
beforeEach(() => {
  vi.clearAllMocks();
  sessionStorage.clear();
  window.history.replaceState(null, "", "/es/publica");
  mocks.user = { id: "a", profileCompleted: true };
  mocks.authenticated = true;
  mocks.locale = "es";
  mocks.loading = false;
  mocks.optionsFailed = false;
  mocks.load.mockResolvedValue({ ok: true, status: "empty", revision: null });
  mocks.save.mockImplementation(async (_owner, input) => {
    mocks.load.mockResolvedValue({ ok: true, status: "found", revision, draft: { ...input, updatedAt: 1 } });
    return { ok: true, revision };
  });
  mocks.discard.mockResolvedValue({ ok: true, revision });
  mocks.create.mockResolvedValue({ success: false, reason: "stale-session" });
});
afterEach(() => { vi.restoreAllMocks(); window.history.replaceState(null, "", "/"); });

async function rejectPublication(reason = "stale-session") {
  mocks.create.mockResolvedValue({ success: false, reason });
  render(<Publica />);
  await waitFor(() => expect(screen.getByText("image")).toBeEnabled());
  fireEvent.change(screen.getByLabelText("title"), { target: { value: "Latest" } });
  fireEvent.click(screen.getByText("image"));
  await act(async () => { fireEvent.click(screen.getByText("submit")); });
}

describe("publish auth handoff", () => {
  it("allows another explicit publication after a completed cached editor returns", async () => {
    mocks.create.mockResolvedValue({ success: true, event: { slug: "created" } });
    mocks.discard.mockImplementation(async () => {
      mocks.load.mockResolvedValue({ ok: true, status: "empty", revision });
      return { ok: true, revision };
    });
    const view = render(<Activity mode="visible"><Publica /></Activity>);
    await waitFor(() => expect(screen.getByLabelText("title")).toBeEnabled());
    fireEvent.change(screen.getByLabelText("title"), { target: { value: "First" } });
    fireEvent.click(screen.getByText("valid-fields"));
    await act(async () => { fireEvent.click(screen.getByText("submit")); });
    expect(mocks.create).toHaveBeenCalledTimes(1);
    view.rerender(<Activity mode="hidden"><Publica /></Activity>);
    view.rerender(<Activity mode="visible"><Publica /></Activity>);
    await waitFor(() => expect(screen.getByLabelText("title")).toBeEnabled());
    await waitFor(() => expect(screen.getByLabelText("title")).toHaveValue(""));
    fireEvent.change(screen.getByLabelText("title"), { target: { value: "Second" } });
    fireEvent.click(screen.getByText("valid-fields"));
    await act(async () => { fireEvent.click(screen.getByText("submit")); });
    expect(mocks.create).toHaveBeenCalledTimes(2);
  });

  it("consumes a fresh profile publish intent and continues once when a cached editor reactivates", async () => {
    mocks.user.profileCompleted = false;
    mocks.load.mockResolvedValue({ ok: true, status: "found", revision, draft: saved });
    setReturn();
    const view = render(<Activity mode="visible"><Publica /></Activity>);
    await waitFor(() => expect(screen.getByTestId("preview-modal")).toBeVisible());
    fireEvent.click(screen.getByText("valid-fields"));
    await act(async () => { fireEvent.click(screen.getAllByText("publishCta.completeProfile")[0]); });
    expect(mocks.push).toHaveBeenCalledOnce();
    expect(JSON.parse(sessionStorage.getItem(PUBLISH_RESUME_STORAGE_KEY)!)).toMatchObject({ stage: "profile" });
    view.rerender(<Activity mode="hidden"><Publica /></Activity>);
    mocks.user.profileCompleted = true;
    window.history.replaceState(null, "", "/es/publica?resume=1");
    view.rerender(<Activity mode="visible"><Publica /></Activity>);
    await waitFor(() => expect(sessionStorage.getItem(PUBLISH_RESUME_STORAGE_KEY)).toBeNull());
    expect(screen.queryByText("draftResumeFailed")).not.toBeInTheDocument();
    await waitFor(() => expect(mocks.create).toHaveBeenCalledOnce());
    expect(screen.getByLabelText("title")).toHaveValue("Preserved");
    expect(screen.queryByTestId("preview-modal")).not.toBeInTheDocument();
  });

  it("uses shared conflict guidance on repeated auth actions", async () => {
    await rejectPublication(); mocks.save.mockResolvedValue({ ok: false, reason: "stale" });
    await act(async () => { fireEvent.click(screen.getAllByText("publishCta.signIn")[0]); });
    await act(async () => { fireEvent.click(screen.getAllByText("publishCta.signIn")[0]); });
    expect(screen.getByText("draftResolveBeforePublish")).toBeVisible();
  });
  it("awaits the exact pending save before localized sign-in and never retries create", async () => {
    await rejectPublication();
    let finish!: (result: { ok: true; revision: string }) => void;
    mocks.save.mockReturnValue(new Promise((resolve) => { finish = resolve; }));
    fireEvent.click(screen.getAllByText("publishCta.signIn")[0]);
    expect(mocks.signIn).not.toHaveBeenCalled();
    mocks.load.mockResolvedValue({ ok: true, status: "found", revision, draft: saved });
    await act(async () => { finish({ ok: true, revision }); });
    expect(mocks.signIn).toHaveBeenCalledWith("/es/publica?resume=1");
    expect(JSON.parse(sessionStorage.getItem(PUBLISH_RESUME_STORAGE_KEY)!)).toMatchObject({ revision, owner: { accountId: "a" } });
    expect(mocks.create).toHaveBeenCalledTimes(1);
    expect(mocks.save).toHaveBeenCalledWith({ kind: "account", accountId: "a" },
      { draftId: expect.stringMatching(UUID_RE), form: expect.objectContaining({ title: "Latest" }), imageFile: expect.any(File), step: 0 }, null);
  });

  it.each(["retry", "discard"])("blocks failed navigation until explicit %s", async (action) => {
    await rejectPublication();
    mocks.save.mockResolvedValueOnce({ ok: false, reason: "quota" });
    await act(async () => { fireEvent.click(screen.getAllByText("publishCta.signIn")[0]); });
    expect(screen.getByText("draftHandoffFailed")).toBeVisible();
    expect(mocks.signIn).not.toHaveBeenCalled();
    const denied = vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => { throw new DOMException("denied"); });
    await act(async () => { fireEvent.click(screen.getAllByText("publishCta.signIn")[0]); });
    expect(mocks.signIn).not.toHaveBeenCalled();
    denied.mockRestore();
    if (action === "discard") {
      fireEvent.click(screen.getByText("restoreDraftDiscard"));
      await act(async () => { fireEvent.click(screen.getByTestId("draft-discard-modal-action-button")); });
    }
    await act(async () => { fireEvent.click(screen.getAllByText("publishCta.signIn")[0]); });
    expect(mocks.signIn).toHaveBeenCalledExactlyOnceWith(action === "discard" ? "/es/publica" : "/es/publica?resume=1");
  });

  it("keeps fields for copying, saves before profile navigation and waits for image preparation", async () => {
    await rejectPublication("profile-incomplete");
    expect(screen.getByLabelText("title")).toHaveValue("Latest");
    fireEvent.click(screen.getByText("prepare-image"));
    expect(screen.getAllByText("publishCta.completeProfile")[0]).toBeDisabled();
    expect(mocks.push).not.toHaveBeenCalled();
    fireEvent.click(screen.getByText("finish-image"));
    expect(screen.getAllByText("publishCta.completeProfile")[0]).toBeEnabled();
    await act(async () => { fireEvent.click(screen.getAllByText("publishCta.completeProfile")[0]); });
    expect(mocks.push).toHaveBeenCalledWith("/perfil/edita?redirect=%2Fpublica%3Fresume%3D1");
  });

  it("awaits saving fields and File before the safe, unprefixed profile destination", async () => {
    await rejectPublication("profile-incomplete");
    let finish!: (result: { ok: true; revision: string }) => void;
    mocks.save.mockReturnValue(new Promise((resolve) => { finish = resolve; }));
    fireEvent.click(screen.getAllByText("publishCta.completeProfile")[0]);
    expect(mocks.push).not.toHaveBeenCalled();
    mocks.load.mockResolvedValue({ ok: true, status: "found", revision, draft: saved });
    await act(async () => { finish({ ok: true, revision }); });
    expect(mocks.save).toHaveBeenCalledWith({ kind: "account", accountId: "a" },
      { draftId: expect.stringMatching(UUID_RE), form: expect.objectContaining({ title: "Latest" }), imageFile: expect.any(File), step: 0 }, null);
    expect(mocks.push).toHaveBeenCalledWith("/perfil/edita?redirect=%2Fpublica%3Fresume%3D1");
    expect(mocks.signIn).not.toHaveBeenCalled();
    expect(mocks.create).toHaveBeenCalledTimes(1);
  });

  it("unlocks a completed handoff only on persisted pageshow and allows another deliberate action", async () => {
    await rejectPublication();
    await act(async () => { fireEvent.click(screen.getAllByText("publishCta.signIn")[0]); });
    expect(screen.getByLabelText("title")).toBeDisabled();
    act(() => { window.dispatchEvent(new PageTransitionEvent("pageshow", { persisted: false })); });
    expect(screen.getByLabelText("title")).toBeDisabled();
    act(() => { window.dispatchEvent(new PageTransitionEvent("pageshow", { persisted: true })); });
    expect(screen.getByLabelText("title")).toBeEnabled();
    await act(async () => { fireEvent.click(screen.getAllByText("publishCta.signIn")[0]); });
    expect(mocks.signIn).toHaveBeenCalledTimes(2);
    expect(mocks.create).toHaveBeenCalledTimes(1);
  });
});

describe("one-shot publish return", () => {
  it.each(["publish", "restore"] as const)("returns to the saved step with %s intent and only continues an explicit publication", async (action) => {
    setReturn("a", revision, action);
    mocks.load.mockResolvedValue({ ok: true, status: "found", revision, draft: completeSaved });
    const view = render(<StrictMode><Publica /></StrictMode>);
    await waitFor(() => expect(screen.getByTestId("step")).toHaveTextContent("2"));
    if (action === "publish") await waitFor(() => expect(mocks.create).toHaveBeenCalledTimes(1));
    else expect(mocks.create).not.toHaveBeenCalled();
    expect(screen.getByLabelText("title")).toHaveValue("Preserved");
    expect(sessionStorage.getItem(PUBLISH_RESUME_STORAGE_KEY)).toBeNull();
    view.unmount();
    render(<Publica />);
    await screen.findByText("restoreDraftApply");
    expect(mocks.create).toHaveBeenCalledTimes(action === "publish" ? 1 : 0);
  });

  it.each(["invalid", "stale", "options", "profile", "missing-image", "past-date", "unknown-city", "unknown-category"])("does not automatically create after a %s return", async (scenario) => {
    setReturn("a", revision, "publish");
    if (scenario === "profile") {
      const intent = JSON.parse(sessionStorage.getItem(PUBLISH_RESUME_STORAGE_KEY)!);
      sessionStorage.setItem(PUBLISH_RESUME_STORAGE_KEY, JSON.stringify({ ...intent, stage: "profile" }));
      mocks.user.profileCompleted = false;
    }
    mocks.optionsFailed = scenario === "options";
    mocks.load.mockResolvedValue({ ok: true, status: "found", revision, draft: {
      ...completeSaved, imageFile: scenario === "missing-image" ? null : completeSaved.imageFile,
      form: { ...completeSaved.form, description: scenario === "invalid" ? "" : "Description",
        ...(scenario === "past-date" ? { startDate: "2000-01-01T10:00" } : {}),
        ...(scenario === "unknown-city" ? { town: { value: "999", label: "Unknown" } } : {}),
        ...(scenario === "unknown-category" ? { categories: [{ value: "999", label: "Unknown" }] } : {}),
      },
    } });
    if (scenario === "stale") mocks.save.mockResolvedValue({ ok: false, reason: "stale" });
    render(<Publica />);
    await screen.findByText(scenario === "stale" ? "draftResolveBeforePublish" : "draftAutoPublishStopped");
    expect(screen.getByTestId("step")).toHaveTextContent("2");
    expect(mocks.create).not.toHaveBeenCalled();
    expect(mocks.push).not.toHaveBeenCalled();
  });

  it("does not repeat an automatic create after an uncertain network failure or a rerender", async () => {
    setReturn("a", revision, "publish");
    mocks.load.mockResolvedValue({ ok: true, status: "found", revision, draft: completeSaved });
    mocks.create.mockRejectedValue(new Error("network disconnected"));
    const view = render(<StrictMode><Publica /></StrictMode>);
    await waitFor(() => expect(mocks.create).toHaveBeenCalledOnce());
    await screen.findByText("errorGeneric");
    view.rerender(<StrictMode><Publica /></StrictMode>);
    expect(mocks.create).toHaveBeenCalledOnce();
    expect(mocks.discard).not.toHaveBeenCalled();
    expect(sessionStorage.getItem(PUBLISH_RESUME_STORAGE_KEY)).toBeNull();
    expect(screen.getByTestId("step")).toHaveTextContent("2");
  });

  it("carries an explicit publish intent through the required profile completion", async () => {
    setReturn("a", revision, "publish");
    mocks.user.profileCompleted = false;
    mocks.load.mockResolvedValue({ ok: true, status: "found", revision, draft: completeSaved });
    render(<Publica />);
    await waitFor(() => expect(mocks.push).toHaveBeenCalledWith("/perfil/edita?redirect=%2Fpublica%3Fresume%3D1"));
    expect(JSON.parse(sessionStorage.getItem(PUBLISH_RESUME_STORAGE_KEY)!)).toMatchObject({ stage: "profile", action: "publish" });
    expect(mocks.create).not.toHaveBeenCalled();
  });

  it.each([1, 2])("saves step %s during early sign-in without a publish intent", async (step) => {
    mocks.authenticated = false;
    render(<Publica />);
    await waitFor(() => expect(screen.getByLabelText("title")).toBeEnabled());
    fireEvent.click(screen.getByText(step === 1 ? "step-two" : "step-three"));
    await act(async () => { fireEvent.click(screen.getByTestId("publish-early-sign-in")); });
    expect(mocks.save).toHaveBeenCalledWith({ kind: "guest" }, expect.objectContaining({ step }), null);
    expect(JSON.parse(sessionStorage.getItem(PUBLISH_RESUME_STORAGE_KEY)!)).toMatchObject({ action: "restore" });
    expect(mocks.create).not.toHaveBeenCalled();
  });

  it("keeps the explicit metadata repair action available and clears the unusable return intent", async () => {
    setReturn({ kind: "guest" });
    vi.spyOn(publishResume, "preparePublishDraftResume").mockResolvedValue({ ok: false, reason: "version", revision: null });
    mocks.load.mockResolvedValue({ ok: false, reason: "version", revision: null });
    render(<Publica />);
    await screen.findByText("restoreDraftDiscard");
    expect(screen.queryByTestId("draft-restore-guest")).not.toBeInTheDocument();
    expect(sessionStorage.getItem(PUBLISH_RESUME_STORAGE_KEY)).toBeNull();
    expect(window.location.search).not.toContain("resume");
    expect(mocks.create).not.toHaveBeenCalled();
  });

  it.each(["corrupt", "version"] as const)("allows an explicit guest choice after a %s account read", async (reason) => {
    setReturn({ kind: "guest" });
    vi.spyOn(publishResume, "preparePublishDraftResume")
      .mockResolvedValueOnce({ ok: false, reason: "account-conflict" })
      .mockResolvedValue({ ok: true, revision });
    mocks.load.mockResolvedValueOnce({ ok: false, reason, revision })
      .mockResolvedValue({ ok: true, status: "found", revision, draft: saved });
    render(<Publica />);
    const choice = await screen.findByTestId("draft-restore-guest");
    expect(screen.getByText("draftRecordInvalid")).toBeVisible();
    expect(choice).toBeEnabled();
    await act(async () => { fireEvent.click(choice); });
    await screen.findByTestId("preview-modal");
    expect(screen.getByLabelText("title")).toHaveValue("Preserved");
    expect(screen.getByTestId("image")).toHaveTextContent("poster.png");
    expect(mocks.create).not.toHaveBeenCalled();
  });

  it("restores fields, File and preview when an empty-account handoff succeeds on explicit retry", async () => {
    setReturn({ kind: "guest" });
    vi.spyOn(publishResume, "preparePublishDraftResume")
      .mockResolvedValueOnce({ ok: false, reason: "transaction" })
      .mockResolvedValue({ ok: true, revision });
    mocks.load.mockResolvedValueOnce({ ok: true, status: "empty", revision })
      .mockResolvedValue({ ok: true, status: "found", revision, draft: saved });
    render(<Publica />);
    await screen.findByText("draftRetry");
    expect(sessionStorage.getItem(PUBLISH_RESUME_STORAGE_KEY)).not.toBeNull();
    await act(async () => { fireEvent.click(screen.getByText("draftRetry")); });
    await screen.findByTestId("preview-modal");
    expect(screen.getByLabelText("title")).toHaveValue("Preserved");
    expect(screen.getByTestId("image")).toHaveTextContent("poster.png");
    expect(sessionStorage.getItem(PUBLISH_RESUME_STORAGE_KEY)).toBeNull();
    expect(window.location.search).not.toContain("resume");
    expect(mocks.create).not.toHaveBeenCalled();
  });

  it.each(["stale", "transaction"] as const)("handles %s replacement without losing return state", async (reason) => {
    setReturn({ kind: "guest" });
    vi.spyOn(publishResume, "preparePublishDraftResume")
      .mockResolvedValueOnce({ ok: false, reason: "account-conflict" })
      .mockResolvedValueOnce({ ok: false, reason })
      .mockResolvedValueOnce({ ok: false, reason: "account-conflict" });
    mocks.load.mockResolvedValue({ ok: true, status: "found", revision, draft: saved });
    const view = render(<Publica />);
    await screen.findByTestId("draft-restore-guest");
    expect(sessionStorage.getItem(PUBLISH_RESUME_STORAGE_KEY)).not.toBeNull();
    expect(window.location.search).toContain("resume=1");
    await act(async () => { fireEvent.click(screen.getByTestId("draft-restore-guest")); });
    if (reason === "transaction") {
      expect(sessionStorage.getItem(PUBLISH_RESUME_STORAGE_KEY)).not.toBeNull();
      expect(window.location.search).toContain("resume=1");
      await act(async () => { fireEvent.click(screen.getByText("draftRetry")); });
      expect(screen.getByTestId("draft-restore-guest")).toBeEnabled();
      expect(sessionStorage.getItem(PUBLISH_RESUME_STORAGE_KEY)).not.toBeNull();
      expect(window.location.search).toContain("resume=1");
      return;
    }
    expect(sessionStorage.getItem(PUBLISH_RESUME_STORAGE_KEY)).toBeNull();
    expect(window.location.search).not.toContain("resume");
    expect(mocks.create).not.toHaveBeenCalled();
    view.unmount();
    render(<Publica />);
    await screen.findByText("restoreDraftApply");
    expect(screen.queryByText("draftResumeFailed")).not.toBeInTheDocument();
  });

  it("restores the real File and preview, including StrictMode, with zero create calls", async () => {
    setReturn();
    mocks.load.mockResolvedValue({ ok: true, status: "found", revision, draft: saved });
    render(<StrictMode><Publica /></StrictMode>);
    await screen.findByTestId("preview-modal");
    expect(screen.getByLabelText("title")).toHaveValue("Preserved");
    expect(screen.getByTestId("image")).toHaveTextContent("poster.png");
    await waitFor(() => expect(screen.getByTestId("preview-image")).toHaveTextContent("data:image/png"));
    expect(mocks.create).not.toHaveBeenCalled();
    expect(sessionStorage.getItem(PUBLISH_RESUME_STORAGE_KEY)).toBeNull();
    expect(window.location.search).not.toContain("resume");
  });

  it.each(["missing", "changed", "account"])("does not resume a %s snapshot", async (kind) => {
    setReturn(kind === "account" ? "other-account" : "a");
    mocks.load.mockResolvedValue(kind === "missing" ? { ok: true, status: "expired", revision } :
      { ok: true, status: "found", revision: kind === "changed" ? crypto.randomUUID() : revision, draft: saved });
    render(<Publica />);
    await screen.findByText("draftResumeFailed");
    expect(screen.queryByTestId("preview-modal")).not.toBeInTheDocument();
    expect(screen.getByLabelText("title")).toHaveValue("");
    expect(mocks.create).not.toHaveBeenCalled();
  });

  it("a cancelled auth/manual revisit offers ordinary restore, not automatic preview", async () => {
    setReturn();
    window.history.replaceState(null, "", "/es/publica");
    mocks.load.mockResolvedValue({ ok: true, status: "found", revision, draft: saved });
    render(<Publica />);
    await screen.findByText("restoreDraftApply");
    expect(screen.queryByTestId("preview-modal")).not.toBeInTheDocument();
    expect(sessionStorage.getItem(PUBLISH_RESUME_STORAGE_KEY)).not.toBeNull();
    expect(mocks.create).not.toHaveBeenCalled();
  });

  it("restores an incomplete-profile return into editable preview without publishing", async () => {
    mocks.user.profileCompleted = false;
    setReturn();
    mocks.load.mockResolvedValue({ ok: true, status: "found", revision, draft: saved });
    render(<Publica />);
    await screen.findByTestId("preview-modal");
    expect(screen.getByTestId("preview-modal-action-button")).toHaveTextContent("publishCta.completeProfile");
    expect(sessionStorage.getItem(PUBLISH_RESUME_STORAGE_KEY)).toBeNull();
    expect(mocks.create).not.toHaveBeenCalled();
  });

  describe("guest editor publication policy", () => {
    it("allows edits during hydration and keeps them in the resolved account without creating", async () => {
      mocks.loading = true;
      const view = render(<Publica />);
      fireEvent.change(screen.getByLabelText("title"), { target: { value: "While loading" } });
      expect(screen.getByText("publishCta.resolving")).toBeDisabled();
      fireEvent.click(screen.getByText("submit"));
      expect(mocks.load).not.toHaveBeenCalled();
      mocks.loading = false;
      view.rerender(<Publica />);
      await waitFor(() => expect(screen.getByLabelText("title")).toBeEnabled());
      expect(screen.getByLabelText("title")).toHaveValue("While loading");
      expect(mocks.load).toHaveBeenCalledWith({ kind: "account", accountId: "a" });
      expect(mocks.create).not.toHaveBeenCalled();
      expect(mocks.track.mock.calls.filter(([name]) => name === "publish_form_start")).toHaveLength(1);
    });

    it("keeps newer hydration edits separate from an authenticated resume snapshot", async () => {
      setReturn();
      mocks.loading = true;
      mocks.load.mockResolvedValue({ ok: true, status: "found", revision, draft: saved });
      const view = render(<Publica />);
      fireEvent.change(screen.getByLabelText("title"), { target: { value: "Newer input" } });
      fireEvent.click(screen.getByText("valid-fields"));
      mocks.loading = false;
      view.rerender(<Publica />);
      await screen.findByText("restoreDraftApply");
      expect(screen.getByLabelText("title")).toHaveValue("Newer input");
      expect(screen.queryByTestId("preview-modal")).not.toBeInTheDocument();
      expect(screen.queryByText("draftResumeFailed")).not.toBeInTheDocument();
      expect(mocks.save).not.toHaveBeenCalled();
      expect(mocks.create).not.toHaveBeenCalled();
      expect(mocks.track.mock.calls.filter(([name]) => name === "publish_form_start")).toHaveLength(1);
    });

    it("retains pre-auth fields and File across a real route unmount without guessing an owner", async () => {
      mocks.loading = true;
      const view = render(<Publica />);
      fireEvent.change(screen.getByLabelText("title"), { target: { value: "Before resolution" } });
      fireEvent.click(screen.getByText("image"));
      view.unmount();
      expect(mocks.load).not.toHaveBeenCalled();
      expect(mocks.save).not.toHaveBeenCalled();
      const unloading = new Event("beforeunload", { cancelable: true });
      window.dispatchEvent(unloading);
      expect(unloading.defaultPrevented).toBe(true);
      mocks.loading = false;
      render(<Publica />);
      await waitFor(() => expect(mocks.save).toHaveBeenCalledWith({ kind: "account", accountId: "a" },
        { draftId: expect.stringMatching(UUID_RE), form: expect.objectContaining({ title: "Before resolution" }), imageFile: expect.any(File), step: 0 }, null));
      expect(screen.getByLabelText("title")).toHaveValue("Before resolution");
      expect(screen.getByTestId("image")).toHaveTextContent("poster.png");
      expect(mocks.create).not.toHaveBeenCalled();
    });

    it("fences an older pre-auth editor cleanup from replacing the newest buffer", async () => {
      mocks.loading = true;
      const older = render(<Publica />);
      fireEvent.change(within(older.container).getByLabelText("title"), { target: { value: "Older" } });
      const newer = render(<Publica />);
      fireEvent.change(within(newer.container).getByLabelText("title"), { target: { value: "Newest" } });
      newer.unmount();
      older.unmount();
      mocks.loading = false;
      render(<Publica />);
      await waitFor(() => expect(screen.getByLabelText("title")).toBeEnabled());
      expect(screen.getByLabelText("title")).toHaveValue("Newest");
    });

    it("reports public option failures and retries both without a backend bypass", async () => {
      mocks.authenticated = false;
      mocks.optionsFailed = true;
      render(<Publica />);
      await waitFor(() => expect(screen.getByLabelText("title")).toBeEnabled());
      expect(screen.getByText("optionsFailed")).toBeVisible();
      fireEvent.click(screen.getByText("draftRetry"));
      expect(mocks.retryOptions).toHaveBeenCalledTimes(2);
      expect(mocks.create).not.toHaveBeenCalled();
    });

    it("never creates twice while an explicit publication is pending", async () => {
      let finish!: (result: { success: false; reason: "stale-session" }) => void;
      mocks.create.mockReturnValue(new Promise((resolve) => { finish = resolve; }));
      render(<Publica />);
      await waitFor(() => expect(screen.getByLabelText("title")).toBeEnabled());
      fireEvent.click(screen.getByText("image"));
      act(() => {
        fireEvent.click(screen.getByText("submit"));
        fireEvent.click(screen.getByText("submit"));
      });
      expect(mocks.create).toHaveBeenCalledTimes(1);
      await act(async () => { finish({ success: false, reason: "stale-session" }); });
      expect(mocks.create).toHaveBeenCalledTimes(1);
    });

    it.each(["ca", "es", "en"])("saves incomplete guest fields before early %s sign-in without submit telemetry", async (locale) => {
      mocks.locale = locale;
      mocks.authenticated = false;
      render(<Publica />);
      await waitFor(() => expect(screen.getByLabelText("title")).toBeEnabled());
      fireEvent.change(screen.getByLabelText("title"), { target: { value: "Incomplete guest" } });
      await act(async () => { fireEvent.click(screen.getByTestId("publish-early-sign-in")); });
      expect(mocks.save).toHaveBeenCalledWith({ kind: "guest" },
        { draftId: expect.stringMatching(UUID_RE), form: expect.objectContaining({ title: "Incomplete guest" }), imageFile: null, step: 0 }, null);
      expect(mocks.signIn).toHaveBeenCalledWith(`${locale === "ca" ? "" : `/${locale}`}/publica?resume=1`);
      act(() => { window.dispatchEvent(new Event("beforeunload")); });
      expect(mocks.track.mock.calls.some(([name]) => name === "publish_submit_attempt" || name === "publish_success" || name === "publish_form_abandon")).toBe(false);
      expect(mocks.create).not.toHaveBeenCalled();
    });

    it("shares guest auth policy with preview, keeps it open and restores focus after failed storage", async () => {
      mocks.authenticated = false;
      render(<Publica />);
      await waitFor(() => expect(screen.getByLabelText("title")).toBeEnabled());
      fireEvent.change(screen.getByLabelText("title"), { target: { value: "Guest preview" } });
      fireEvent.click(screen.getByText("valid-fields"));
      fireEvent.click(screen.getByText("preview"));
      const action = await screen.findByTestId("preview-modal-action-button");
      expect(action).toHaveTextContent("publishCta.signIn");
      mocks.save.mockResolvedValueOnce({ ok: false, reason: "quota" });
      action.focus();
      await act(async () => { fireEvent.click(action); });
      expect(screen.getByTestId("preview-modal")).toBeVisible();
      expect(screen.getByTestId("preview-modal")).toHaveTextContent("draftHandoffFailed");
      await waitFor(() => expect(action).toHaveFocus());
      expect(mocks.signIn).not.toHaveBeenCalled();
      expect(mocks.create).not.toHaveBeenCalled();
    });

    it("preserves guest edits on an in-document login without implicitly adopting them", async () => {
      mocks.authenticated = false;
      const view = render(<Publica />);
      await waitFor(() => expect(screen.getByLabelText("title")).toBeEnabled());
      fireEvent.change(screen.getByLabelText("title"), { target: { value: "Guest edits" } });
      fireEvent.click(screen.getByText("valid-fields"));
      await waitFor(() => expect(mocks.save).toHaveBeenCalledWith({ kind: "guest" },
        { draftId: expect.stringMatching(UUID_RE), form: expect.objectContaining({ title: "Guest edits" }), imageFile: expect.any(File), step: 0 }, null));
      mocks.authenticated = true;
      view.rerender(<Publica />);
      expect(screen.getByLabelText("title")).toHaveValue("Guest edits");
      expect(screen.getByText("draftOwnerChanged")).toBeVisible();
      await act(async () => { fireEvent.click(screen.getByText("submit")); });
      expect(mocks.save.mock.calls.every(([owner]) => owner.kind === "guest")).toBe(true);
      expect(mocks.save).not.toHaveBeenCalledWith({ kind: "account", accountId: "a" }, expect.anything(), expect.anything());
      expect(mocks.load).not.toHaveBeenCalledWith({ kind: "account", accountId: "a" });
      expect(mocks.create).not.toHaveBeenCalled();
    });
  });

  it.each(["unknown-profile", "signed-out"])("keeps auth authoritative for %s", async (status) => {
    mocks.user.profileCompleted = undefined;
    mocks.authenticated = status !== "signed-out";
    setReturn();
    mocks.load.mockResolvedValue({ ok: true, status: "found", revision, draft: saved });
    render(<Publica />);
    if (mocks.authenticated) await screen.findByTestId("preview-modal");
    else {
      await screen.findByText("restoreDraftApply");
      expect(screen.queryByTestId("preview-modal")).not.toBeInTheDocument();
      expect(sessionStorage.getItem(PUBLISH_RESUME_STORAGE_KEY)).not.toBeNull();
      expect(mocks.load).toHaveBeenCalledWith({ kind: "guest" });
    }
    expect(mocks.create).not.toHaveBeenCalled();
  });
});
