"use client";

import { useMemo, useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import { Link } from "@i18n/routing";
import { useTownFestes } from "@components/hooks/useTownFestes";
import { getTownSlug, getTownValue } from "@utils/form-helpers";
import { formatTimeForAPI } from "@utils/date-helpers";
import { normalizeUrl } from "@utils/event-url";
import { createFestaBatchAction } from "app/[locale]/publica/actions";
import type { EventCreateRequestDTO } from "types/api/event";
import type { CreateFestaBatchActionResult } from "types/event";
import type { Option } from "types/common";
import type {
  PublishFestaActDraft,
  PublishFestaMode,
  PublishFestaSectionProps,
} from "types/props";

const MAX_ACTS = 20;
const OTHER_FESTA = "__other__";

const emptyAct = (id: string): PublishFestaActDraft => ({
  id,
  title: "",
  date: "",
  startTime: "",
  endTime: "",
  location: "",
  description: "",
});

let actRowSeq = 0;
const nextActRow = () => emptyAct(`act-${++actRowSeq}`);

const inputClass =
  "w-full rounded-input border border-input bg-background px-3 py-2 text-base text-foreground placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary disabled:opacity-50";

/**
 * The festa part of /publica: a single/multi toggle, the optional festa pick
 * on a single act, and the shared-fields multi-act entry form.
 */
export default function PublishFestaSection({
  form,
  handleFormChange,
  handleTownChange,
  cityOptions,
  cityToRegionOptionMap,
  categoryOptions,
  isAuthenticated,
  isProfileIncomplete,
  disabled = false,
  onModeChange,
  onAuthCta,
  authCtaLabel,
}: PublishFestaSectionProps) {
  const t = useTranslations("App.Publish");
  const [mode, setMode] = useState<PublishFestaMode>("single");
  const townSlug = getTownSlug(form.town);
  const { festes, isLoading: festesLoading } = useTownFestes(townSlug);
  const [festaPick, setFestaPick] = useState("");
  const [acts, setActs] = useState<PublishFestaActDraft[]>(() => [
    nextActRow(),
    nextActRow(),
  ]);
  const [sharedCategories, setSharedCategories] = useState<Option[]>([]);
  const [sharedUrl, setSharedUrl] = useState("");
  const [imageFile, setImageFile] = useState<File | null>(null);
  const [result, setResult] = useState<CreateFestaBatchActionResult | null>(
    null,
  );
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  const switchMode = (next: PublishFestaMode) => {
    setMode(next);
    onModeChange(next);
    setResult(null);
    setError(null);
  };

  const festaSelectValue = useMemo(() => {
    if (form.festaEditionId) return String(form.festaEditionId);
    return form.festaName ? OTHER_FESTA : festaPick;
  }, [form.festaEditionId, form.festaName, festaPick]);

  const onFestaPick = (value: string) => {
    setFestaPick(value);
    if (value === OTHER_FESTA) {
      handleFormChange("festaEditionId", null);
      handleFormChange("festaName", form.festaName ?? "");
    } else if (value) {
      handleFormChange("festaEditionId", Number(value));
      handleFormChange("festaName", "");
    } else {
      handleFormChange("festaEditionId", null);
      handleFormChange("festaName", "");
    }
  };

  const festaPicker = (testId: string) => (
    <div className="stack gap-2">
      <label className="body-small font-medium text-foreground" htmlFor={testId}>
        {t("festa.label")}
      </label>
      <select
        id={testId}
        className={inputClass}
        value={festaSelectValue}
        disabled={disabled || !form.town}
        onChange={(event) => onFestaPick(event.target.value)}
      >
        <option value="">
          {!form.town
            ? t("festa.pickTownFirst")
            : festesLoading
              ? t("festa.loading")
              : t("festa.none")}
        </option>
        {festes.map((edition) => (
          <option key={edition.editionId} value={edition.editionId}>
            {edition.festaName} {edition.season}
          </option>
        ))}
        <option value={OTHER_FESTA}>{t("festa.other")}</option>
      </select>
      {festaSelectValue === OTHER_FESTA && (
        <input
          type="text"
          className={inputClass}
          value={form.festaName ?? ""}
          disabled={disabled}
          placeholder={t("festa.customPlaceholder")}
          onChange={(event) =>
            handleFormChange("festaName", event.target.value)
          }
          data-testid="publish-festa-custom-name"
        />
      )}
      <p className="body-small text-muted-foreground">
        {isAuthenticated ? t("festa.verifyNotice") : t("festa.reviewNotice")}
      </p>
    </div>
  );

  const updateAct = (
    id: string,
    field: keyof PublishFestaActDraft,
    value: string,
  ) =>
    setActs((current) =>
      current.map((act) => (act.id === id ? { ...act, [field]: value } : act)),
    );

  const submitBatch = () => {
    setError(null);
    setResult(null);
    if (!form.town) {
      setError(t("festa.townRequired"));
      return;
    }
    const townValue = getTownValue(form.town);
    const regionOption = townValue
      ? cityToRegionOptionMap[townValue]
      : null;
    if (!regionOption) {
      setError(t("festa.townRequired"));
      return;
    }
    const invalid = acts.findIndex(
      (act) => !act.title.trim() || !act.date,
    );
    if (invalid !== -1) {
      setError(t("festa.actIncomplete", { index: invalid + 1 }));
      return;
    }
    const festaName = form.festaName?.trim();
    const shared = {
      url: sharedUrl.trim() ? normalizeUrl(sharedUrl.trim()) : null,
      regionId: Number(regionOption.value),
      cityId: Number(townValue),
      categories: sharedCategories.map((cat) => Number(cat.value)),
      price: null,
      ...(form.festaEditionId ? { festaEditionId: form.festaEditionId } : {}),
      ...(festaName ? { festaName } : {}),
    };
    const events: EventCreateRequestDTO[] = acts.map((act) => ({
      title: act.title.trim(),
      description: act.description.trim() || act.title.trim(),
      startDate: act.date,
      startTime: act.startTime ? formatTimeForAPI(act.startTime) : "00:00",
      endDate: act.date,
      endTime: act.endTime
        ? formatTimeForAPI(act.endTime)
        : act.startTime
          ? formatTimeForAPI(act.startTime)
          : "23:59",
      location:
        act.location.trim() ||
        (form.town && "label" in form.town
          ? form.town.label
          : (form.town?.name ?? "")),
      ...shared,
    }));
    const payload = new FormData();
    payload.set("events", JSON.stringify(events));
    if (imageFile) payload.set("imageFile", imageFile);
    startTransition(async () => {
      try {
        setResult(await createFestaBatchAction(payload));
      } catch {
        setError(t("festa.submitFailed"));
      }
    });
  };

  return (
    <section className="stack gap-4 w-full">
      <div
        data-testid="publish-mode-toggle"
        className="grid grid-cols-2 gap-2 rounded-card border border-border bg-muted/40 p-1"
        role="group"
        aria-label={t("festa.modeLabel")}
      >
        {(["single", "multi"] as const).map((value) => (
          <button
            key={value}
            type="button"
            aria-pressed={mode === value}
            data-testid={`publish-mode-${value}`}
            disabled={disabled}
            onClick={() => switchMode(value)}
            className={`rounded-card px-3 py-2 text-base font-medium transition-interactive ${
              mode === value
                ? "bg-background text-foreground shadow-sm"
                : "text-muted-foreground hover:text-foreground"
            }`}
          >
            {t(value === "single" ? "festa.modeSingle" : "festa.modeMulti")}
          </button>
        ))}
      </div>

      {mode === "single" && (
        <div data-testid="publish-festa-field" className="card-bordered w-full">
          <div className="card-body">{festaPicker("publish-festa-select")}</div>
        </div>
      )}

      {mode === "multi" && (
        <div
          data-testid="publish-multi-act-form"
          className="card-bordered w-full"
        >
          <div className="card-body stack gap-4">
            {!isAuthenticated || isProfileIncomplete ? (
              <div className="stack gap-3">
                <p className="body-small text-foreground/80">
                  {isProfileIncomplete
                    ? t("festa.profileRequired")
                    : t("festa.authRequired")}
                </p>
                <button
                  type="button"
                  className="btn-primary self-start"
                  onClick={onAuthCta}
                  data-testid="publish-festa-auth-cta"
                >
                  {authCtaLabel}
                </button>
              </div>
            ) : (
              <>
                <div className="stack gap-2">
                  <label
                    className="body-small font-medium text-foreground"
                    htmlFor="publish-festa-town"
                  >
                    {t("festa.townLabel")}
                  </label>
                  <select
                    id="publish-festa-town"
                    className={inputClass}
                    disabled={disabled}
                    value={getTownValue(form.town) ?? ""}
                    onChange={(event) => {
                      const next =
                        cityOptions.find(
                          (option) => option.value === event.target.value,
                        ) ?? null;
                      handleTownChange(next);
                    }}
                    data-testid="publish-festa-town"
                  >
                    <option value="">{t("festa.townPlaceholder")}</option>
                    {cityOptions.map((option) => (
                      <option key={option.value} value={option.value}>
                        {option.label}
                      </option>
                    ))}
                  </select>
                </div>

                {festaPicker("publish-festa-select-multi")}

                <div className="stack gap-2">
                  <span className="body-small font-medium text-foreground">
                    {t("festa.categoriesLabel")}
                  </span>
                  <div className="flex flex-wrap gap-2">
                    {categoryOptions.map((option) => {
                      const checked = sharedCategories.some(
                        (cat) => cat.value === option.value,
                      );
                      return (
                        <label
                          key={option.value}
                          className="flex items-center gap-2 body-small text-foreground"
                        >
                          <input
                            type="checkbox"
                            checked={checked}
                            disabled={disabled}
                            onChange={(event) =>
                              setSharedCategories((current) =>
                                event.target.checked
                                  ? [...current, option]
                                  : current.filter(
                                      (cat) => cat.value !== option.value,
                                    ),
                              )
                            }
                          />
                          {option.label}
                        </label>
                      );
                    })}
                  </div>
                </div>

                <div className="stack gap-2">
                  <label
                    className="body-small font-medium text-foreground"
                    htmlFor="publish-festa-url"
                  >
                    {t("festa.sharedUrlLabel")}
                  </label>
                  <input
                    id="publish-festa-url"
                    type="url"
                    className={inputClass}
                    value={sharedUrl}
                    disabled={disabled}
                    onChange={(event) => setSharedUrl(event.target.value)}
                  />
                </div>

                <div className="stack gap-2">
                  <label
                    className="body-small font-medium text-foreground"
                    htmlFor="publish-festa-image"
                  >
                    {t("festa.sharedImageLabel")}
                  </label>
                  <input
                    id="publish-festa-image"
                    type="file"
                    accept="image/*"
                    className="body-small"
                    disabled={disabled}
                    onChange={(event) =>
                      setImageFile(event.target.files?.[0] ?? null)
                    }
                  />
                </div>

                <ul className="stack gap-4 w-full">
                  {acts.map((act, index) => (
                    <li
                      key={act.id}
                      className="stack gap-2 rounded-card border border-border/60 p-3"
                      data-testid={`publish-act-row-${index}`}
                    >
                      <div className="flex items-center justify-between">
                        <span className="body-small font-semibold text-foreground">
                          {t("festa.actHeading", { index: index + 1 })}
                        </span>
                        {acts.length > 1 && (
                          <button
                            type="button"
                            className="body-small text-error-dark"
                            disabled={disabled}
                            onClick={() =>
                              setActs((current) =>
                                current.filter((row) => row.id !== act.id),
                              )
                            }
                            data-testid={`publish-act-remove-${index}`}
                          >
                            {t("festa.removeAct")}
                          </button>
                        )}
                      </div>
                      <input
                        type="text"
                        className={inputClass}
                        aria-label={t("festa.actTitle")}
                        placeholder={t("festa.actTitle")}
                        value={act.title}
                        disabled={disabled}
                        onChange={(event) =>
                          updateAct(act.id, "title", event.target.value)
                        }
                      />
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                        <input
                          type="date"
                          className={inputClass}
                          aria-label={t("festa.actDate")}
                          value={act.date}
                          disabled={disabled}
                          onChange={(event) =>
                            updateAct(act.id, "date", event.target.value)
                          }
                        />
                        <input
                          type="time"
                          className={inputClass}
                          aria-label={t("festa.actStartTime")}
                          value={act.startTime}
                          disabled={disabled}
                          onChange={(event) =>
                            updateAct(act.id, "startTime", event.target.value)
                          }
                        />
                        <input
                          type="time"
                          className={inputClass}
                          aria-label={t("festa.actEndTime")}
                          value={act.endTime}
                          disabled={disabled}
                          onChange={(event) =>
                            updateAct(act.id, "endTime", event.target.value)
                          }
                        />
                      </div>
                      <input
                        type="text"
                        className={inputClass}
                        aria-label={t("festa.actLocation")}
                        placeholder={t("festa.actLocation")}
                        value={act.location}
                        disabled={disabled}
                        onChange={(event) =>
                          updateAct(act.id, "location", event.target.value)
                        }
                      />
                      <textarea
                        className={`${inputClass} min-h-20`}
                        aria-label={t("festa.actDescription")}
                        placeholder={t("festa.actDescription")}
                        value={act.description}
                        disabled={disabled}
                        onChange={(event) =>
                          updateAct(act.id, "description", event.target.value)
                        }
                      />
                    </li>
                  ))}
                </ul>

                {acts.length < MAX_ACTS && (
                  <button
                    type="button"
                    className="btn-outline self-start"
                    disabled={disabled}
                    onClick={() =>
                      setActs((current) => [...current, nextActRow()])
                    }
                    data-testid="publish-act-add"
                  >
                    {t("festa.addAct")}
                  </button>
                )}

                {error && (
                  <p role="alert" className="body-small font-medium text-error-dark">
                    {error}
                  </p>
                )}
                <button
                  type="button"
                  className="btn-primary self-start"
                  disabled={disabled || isPending}
                  aria-busy={isPending}
                  onClick={submitBatch}
                  data-testid="publish-festa-submit"
                >
                  {isPending ? t("festa.submitting") : t("festa.submit")}
                </button>
              </>
            )}
          </div>
        </div>
      )}

      {result && (
        <div
          data-testid="publish-multi-act-result"
          className="card-bordered w-full"
        >
          <div className="card-body stack gap-2">
            <p className="body-small font-semibold text-foreground">
              {result.success
                ? t("festa.resultSuccess", { count: result.created.length })
                : t("festa.resultFailed")}
            </p>
            {result.created.length > 0 && (
              <ul className="stack gap-1">
                {result.created.map((event) => (
                  <li key={event.slug}>
                    <Link
                      href={`/e/${event.slug}`}
                      className="body-small text-primary underline"
                    >
                      {event.title}
                    </Link>
                  </li>
                ))}
              </ul>
            )}
            {result.failed.map((failure) => (
              <p
                key={failure.index}
                role="alert"
                className="body-small font-medium text-error-dark"
              >
                {t("festa.actFailed", {
                  index: failure.index + 1,
                  reason: failure.reason,
                })}
              </p>
            ))}
            {townSlug && (
              <Link
                href={`/festa-major/${townSlug}`}
                className="body-small font-medium text-primary underline"
              >
                {t("festa.resultHubLink")}
              </Link>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
