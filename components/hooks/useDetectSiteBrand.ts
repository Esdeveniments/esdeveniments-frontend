"use client";

import { useCallback, useState } from "react";
import type {
  DetectedSiteBrand,
  DetectSiteErrorResponse,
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

  const detectSite = useCallback(
    async (url: string): Promise<DetectedSiteBrand | null> => {
      const trimmed = url.trim();
      if (!trimmed) {
        setErrorCode("invalid_url");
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
          setErrorCode("rate_limited");
          return null;
        }

        const payload = (await response.json()) as
          | DetectedSiteBrand
          | DetectSiteErrorResponse;

        if (!response.ok || "error" in payload) {
          const code =
            "code" in payload && payload.code ? payload.code : "fetch_failed";
          setErrorCode(code);
          return null;
        }

        setDetectedBrand(payload);
        sendGoogleEvent("embed_detect_site", {
          category: "embed",
          label: payload.hostname,
        });
        return payload;
      } catch {
        setErrorCode("fetch_failed");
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
