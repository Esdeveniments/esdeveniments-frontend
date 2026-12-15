"use client";

import { useCallback, useState } from "react";
import type {
  DetectedSiteBrand,
  DetectSiteErrorResponse,
  DetectSiteOptions,
  EmbedDetectErrorCode,
  UseDetectSiteBrandResult,
} from "types/embed";
import { sendGoogleEvent } from "@utils/analytics";

export function useDetectSiteBrand(): UseDetectSiteBrandResult {
  const [isDetecting, setIsDetecting] = useState(false);
  const [detectedBrand, setDetectedBrand] = useState<DetectedSiteBrand | null>(
    null
  );
  const [errorCode, setErrorCode] = useState<EmbedDetectErrorCode | null>(null);

  const trackDetectError = (
    code: EmbedDetectErrorCode,
    usedExample: boolean
  ) => {
    setErrorCode(code);
    sendGoogleEvent("embed_detect_site_error", {
      context: "embed_builder",
      error_code: code,
      used_example: usedExample,
    });
  };

  const detectSite = useCallback(
    async (
      url: string,
      options?: DetectSiteOptions
    ): Promise<DetectedSiteBrand | null> => {
      const usedExample = Boolean(options?.isExample);
      const trimmed = url.trim();
      if (!trimmed) {
        trackDetectError("invalid_url", usedExample);
        return null;
      }

      setIsDetecting(true);
      setErrorCode(null);

      try {
        const response = await fetch("/api/embed/detect-site", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ url: trimmed }),
        });

        if (response.status === 429) {
          trackDetectError("rate_limited", usedExample);
          return null;
        }

        const payload = (await response.json()) as
          | DetectedSiteBrand
          | DetectSiteErrorResponse;

        if (!response.ok || "error" in payload) {
          const code =
            "code" in payload && payload.code ? payload.code : "fetch_failed";
          trackDetectError(code, usedExample);
          return null;
        }

        setDetectedBrand(payload);
        sendGoogleEvent("embed_detect_site", {
          context: "embed_builder",
          hostname: payload.hostname,
          place_slug: payload.detectedPlace?.slug,
          theme: payload.theme,
          used_example: usedExample,
        });
        return payload;
      } catch {
        trackDetectError("fetch_failed", usedExample);
        return null;
      } finally {
        setIsDetecting(false);
      }
    },
    []
  );

  const resetDetection = useCallback(() => {
    setDetectedBrand(null);
    setErrorCode(null);
  }, []);

  return {
    detectSite,
    isDetecting,
    detectedBrand,
    errorCode,
    resetDetection,
  };
}
