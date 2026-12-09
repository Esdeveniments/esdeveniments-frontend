import { describe, expect, it, vi, beforeEach } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { FormData as EventFormData } from "types/event";
import type { Option } from "types/common";
import PublishFestaSection from "@components/ui/publish/PublishFestaSection";

vi.mock("next-intl", () => ({
  useTranslations: () => (key: string) => key,
}));

const { useTownFestes, createFestaBatchAction } = vi.hoisted(() => ({
  useTownFestes: vi.fn(),
  createFestaBatchAction: vi.fn(),
}));
vi.mock("@components/hooks/useTownFestes", () => ({ useTownFestes }));
vi.mock("app/[locale]/publica/actions", () => ({ createFestaBatchAction }));

const cardedeu: Option = {
  value: "148",
  label: "Cardedeu",
  slug: "cardedeu",
};
const cityOptions: Option[] = [cardedeu];
const cityToRegionOptionMap: Record<string, Option> = {
  "148": { value: "40", label: "Vallès Oriental" },
};
const categoryOptions: Option[] = [{ value: "7", label: "Música" }];

const baseForm: EventFormData = {
  title: "",
  description: "",
  startDate: "",
  endDate: "",
  startTime: null,
  endTime: null,
  location: "",
  town: null,
  region: null,
  categories: [],
  url: "",
};

const festaEdition = {
  editionId: 21,
  festaId: 10,
  festaSlug: "festa-major-de-cardedeu",
  festaName: "Festa Major de Cardedeu",
  season: 2026,
};

function renderSection(overrides: Partial<Parameters<typeof PublishFestaSection>[0]> = {}) {
  const handleFormChange = vi.fn();
  const onModeChange = vi.fn();
  const onAuthCta = vi.fn();
  render(
    <PublishFestaSection
      form={baseForm}
      handleFormChange={handleFormChange}
      handleTownChange={vi.fn()}
      cityOptions={cityOptions}
      cityToRegionOptionMap={cityToRegionOptionMap}
      categoryOptions={categoryOptions}
      isAuthenticated
      isProfileIncomplete={false}
      onModeChange={onModeChange}
      onAuthCta={onAuthCta}
      authCtaLabel="Entra"
      {...overrides}
    />,
  );
  return { handleFormChange, onModeChange, onAuthCta };
}

beforeEach(() => {
  useTownFestes.mockReset();
  createFestaBatchAction.mockReset();
  useTownFestes.mockReturnValue({ festes: [festaEdition], isLoading: false });
});

describe("PublishFestaSection", () => {
  it("starts in single mode with the festa picker", () => {
    renderSection();

    expect(screen.getByTestId("publish-festa-field")).toBeInTheDocument();
    expect(screen.getByTestId("publish-mode-single")).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    expect(
      screen.queryByTestId("publish-multi-act-form"),
    ).not.toBeInTheDocument();
  });

  it("switches to multi mode and back", () => {
    const { onModeChange } = renderSection();

    fireEvent.click(screen.getByTestId("publish-mode-multi"));
    expect(onModeChange).toHaveBeenCalledWith("multi");
    expect(screen.getByTestId("publish-multi-act-form")).toBeInTheDocument();
    expect(screen.queryByTestId("publish-festa-field")).not.toBeInTheDocument();
    expect(screen.getAllByTestId(/^publish-act-row-/)).toHaveLength(2);
  });

  it("writes festaEditionId when picking an existing festa", () => {
    const { handleFormChange } = renderSection({ form: { ...baseForm, town: cardedeu } });

    fireEvent.change(screen.getByLabelText("festa.label"), {
      target: { value: "21" },
    });

    expect(handleFormChange).toHaveBeenCalledWith("festaEditionId", 21);
    expect(handleFormChange).toHaveBeenCalledWith("festaName", "");
  });

  it("shows the custom festa name input for another festa", () => {
    const { handleFormChange } = renderSection({ form: { ...baseForm, town: cardedeu } });

    fireEvent.change(screen.getByLabelText("festa.label"), {
      target: { value: "__other__" },
    });

    expect(handleFormChange).toHaveBeenCalledWith("festaEditionId", null);
    expect(screen.getByTestId("publish-festa-custom-name")).toBeInTheDocument();
  });

  it("shows the auth CTA in multi mode when not authenticated", () => {
    const { onAuthCta } = renderSection({ isAuthenticated: false });

    fireEvent.click(screen.getByTestId("publish-mode-multi"));
    const cta = screen.getByTestId("publish-festa-auth-cta");

    expect(cta).toHaveTextContent("Entra");
    fireEvent.click(cta);
    expect(onAuthCta).toHaveBeenCalled();
  });

  it("adds and removes act rows in multi mode", () => {
    renderSection();
    fireEvent.click(screen.getByTestId("publish-mode-multi"));

    fireEvent.click(screen.getByTestId("publish-act-add"));
    expect(screen.getAllByTestId(/^publish-act-row-/)).toHaveLength(3);

    fireEvent.click(screen.getByTestId("publish-act-remove-1"));
    expect(screen.getAllByTestId(/^publish-act-row-/)).toHaveLength(2);
  });

  it("flags an incomplete act instead of submitting", () => {
    renderSection({ form: { ...baseForm, town: cardedeu } });
    fireEvent.click(screen.getByTestId("publish-mode-multi"));

    fireEvent.click(screen.getByTestId("publish-festa-submit"));

    expect(screen.getByRole("alert")).toHaveTextContent("festa.actIncomplete");
    expect(createFestaBatchAction).not.toHaveBeenCalled();
  });

  it("submits a shared festa batch and lists the created acts", async () => {
    createFestaBatchAction.mockResolvedValue({
      success: true,
      created: [{ slug: "correfoc", title: "Correfoc" }],
      failed: [{ index: 1, reason: "duplicat" }],
    });
    renderSection({ form: { ...baseForm, town: cardedeu } });
    fireEvent.click(screen.getByTestId("publish-mode-multi"));

    const rows = screen.getAllByTestId(/^publish-act-row-/);
    const [titleA, dateA] = rows[0].querySelectorAll("input");
    fireEvent.change(titleA, { target: { value: "Pregó" } });
    fireEvent.change(dateA, { target: { value: "2026-12-10" } });
    const [titleB, dateB] = rows[1].querySelectorAll("input");
    fireEvent.change(titleB, { target: { value: "Correfoc" } });
    fireEvent.change(dateB, { target: { value: "2026-12-12" } });

    fireEvent.click(screen.getByTestId("publish-festa-submit"));

    await waitFor(() =>
      expect(createFestaBatchAction).toHaveBeenCalledTimes(1),
    );
    const payload = createFestaBatchAction.mock.calls[0][0] as globalThis.FormData;
    const events = JSON.parse(String(payload.get("events")));
    expect(events).toHaveLength(2);
    expect(events[0]).toMatchObject({
      title: "Pregó",
      startDate: "2026-12-10",
      cityId: 148,
      regionId: 40,
    });
    expect(events[1].title).toBe("Correfoc");

    const panel = await screen.findByTestId("publish-multi-act-result");
    expect(panel).toHaveTextContent("Correfoc");
    expect(panel.querySelector('a[href="/e/correfoc"]')).not.toBeNull();
    expect(screen.getByRole("alert")).toBeInTheDocument();
    expect(
      panel.querySelector('a[href="/festa-major/cardedeu"]'),
    ).not.toBeNull();
  });
});
