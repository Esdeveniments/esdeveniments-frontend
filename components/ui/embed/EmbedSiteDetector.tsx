"use client";

import { useState, type FormEvent } from "react";
import { useTranslations } from "next-intl";
import {
  SparklesIcon,
  ArrowPathIcon,
  CheckIcon,
} from "@heroicons/react/24/outline";
import type { EmbedDetectErrorCode, EmbedSiteDetectorProps } from "types/embed";

const SAMPLE_SITE_URL = "https://hotelmolicardedeu.com/";

export default function EmbedSiteDetector({
  isDetecting,
  detectedBrand,
  errorCode,
  selectedAccent,
  onDetect,
  onSelectSwatch,
  onReset,
}: EmbedSiteDetectorProps) {
  const t = useTranslations("Components.EmbedBuilder");
  const [urlInput, setUrlInput] = useState("");

  const handleSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    await onDetect(urlInput);
  };

  const handleTrySample = async () => {
    setUrlInput(SAMPLE_SITE_URL);
    await onDetect(SAMPLE_SITE_URL, { isExample: true });
  };

  const getErrorMessage = (code: EmbedDetectErrorCode): string => {
    switch (code) {
      case "invalid_url":
        return t("detectErrorInvalid");
      case "blocked_host":
        return t("detectErrorBlocked");
      case "rate_limited":
        return t("detectErrorRateLimited");
      default:
        return t("detectErrorFetch");
    }
  };

  return (
    <section
      className="card-bordered bg-background border-border"
      aria-labelledby="embed-detect-heading"
    >
      <div className="card-body stack gap-3">
        <div className="stack gap-1">
          <div className="flex items-start justify-between gap-2">
            <h2
              id="embed-detect-heading"
              className="heading-4 flex items-start gap-2 text-foreground-strong min-w-0"
            >
              <SparklesIcon
                className="h-4 w-4 text-primary shrink-0 mt-1"
                aria-hidden="true"
              />
              <span>{t("detectTitle")}</span>
            </h2>
            {detectedBrand && (
              <button
                type="button"
                onClick={() => {
                  setUrlInput("");
                  onReset();
                }}
                className="btn-outline btn-sm shrink-0 flex items-center gap-1.5"
              >
                <ArrowPathIcon className="h-3.5 w-3.5" aria-hidden="true" />
                {t("detectReset")}
              </button>
            )}
          </div>
          <p className="body-small text-muted-foreground">
            {t("detectSubtitle")}
          </p>
        </div>

        <form onSubmit={handleSubmit} className="flex flex-col sm:flex-row gap-2">
          <label htmlFor="embed-site-url" className="sr-only">
            {t("detectUrlLabel")}
          </label>
          <input
            id="embed-site-url"
            type="text"
            inputMode="url"
            autoComplete="url"
            spellCheck={false}
            value={urlInput}
            onChange={(e) => setUrlInput(e.target.value)}
            placeholder={t("detectPlaceholder")}
            data-testid="embed-site-url-input"
            className="flex-1 rounded-input border border-input bg-background px-3 py-2 text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary/30 focus:border-primary"
          />
          <button
            type="submit"
            disabled={isDetecting || !urlInput.trim()}
            data-testid="embed-detect-submit"
            className="btn-primary shrink-0 disabled:opacity-50"
          >
            {isDetecting ? t("detectLoading") : t("detectButton")}
          </button>
        </form>

        {!detectedBrand && (
          <div className="flex flex-wrap items-center gap-2">
            <span className="body-small text-muted-foreground">
              {t("detectTryLabel")}
            </span>
            <button
              type="button"
              onClick={handleTrySample}
              disabled={isDetecting}
              data-testid="embed-detect-sample"
              className="text-xs font-medium text-primary hover:underline underline-offset-2 disabled:opacity-50"
            >
              hotelmolicardedeu.com
            </button>
          </div>
        )}

        {errorCode && (
          <p
            role="alert"
            data-testid="embed-detect-error"
            className="body-small text-error-dark bg-muted px-3 py-2 rounded-input"
          >
            {getErrorMessage(errorCode)}
          </p>
        )}

        {detectedBrand && (
          <div
            data-testid="embed-detect-result"
            className="rounded-input bg-muted p-3 stack gap-2.5 border border-border"
          >
            <div className="flex flex-wrap items-center gap-2">
              <span className="badge-default bg-background text-foreground-strong border border-border">
                {detectedBrand.hostname}
              </span>
              {detectedBrand.detectedPlace && (
                <span className="badge-primary">
                  {t("detectMatchedPlace", {
                    place: detectedBrand.detectedPlace.name,
                  })}
                </span>
              )}
              <span className="badge-default bg-background text-muted-foreground border border-border">
                {detectedBrand.theme === "dark"
                  ? t("themeDark")
                  : t("themeLight")}
              </span>
            </div>

            {detectedBrand.accentCandidates.length > 0 && (
              <div className="flex flex-wrap items-center gap-2">
                <span className="body-small text-muted-foreground">
                  {t("detectPaletteLabel")}
                </span>
                {detectedBrand.accentCandidates.map((hex) => {
                  const isActive =
                    selectedAccent?.toUpperCase() === hex.toUpperCase();
                  return (
                    <button
                      key={hex}
                      type="button"
                      onClick={() => onSelectSwatch(hex)}
                      aria-label={`#${hex}`}
                      aria-pressed={isActive}
                      className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-mono border transition-interactive ${
                        isActive
                          ? "border-foreground-strong bg-background text-foreground-strong"
                          : "border-border bg-background text-muted-foreground hover:text-foreground"
                      }`}
                    >
                      <span
                        className="h-3.5 w-3.5 rounded-full border border-border shrink-0 flex items-center justify-center"
                        style={{ backgroundColor: `#${hex}` }}
                      >
                        {isActive && (
                          <CheckIcon className="h-2.5 w-2.5 text-background" aria-hidden="true" />
                        )}
                      </span>
                      #{hex}
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </div>
    </section>
  );
}
