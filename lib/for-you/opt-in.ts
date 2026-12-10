import { isForYouPreviewEnabled } from "@config/for-you";

export const FOR_YOU_OPT_IN_KEY = "for-you:opt-in";
const TOKEN_PATTERN = /^[\w-]{8,64}$/;

/** This browser's localStorage, or null when it is unavailable. */
export function storage(): Storage | null {
  try {
    return typeof window === "undefined" ? null : window.localStorage;
  } catch {
    return null;
  }
}

/** The opt-in token of this browser, or null when the feature is off. */
export function readOptInToken(): string | null {
  if (!isForYouPreviewEnabled()) return null;
  try {
    const value = storage()?.getItem(FOR_YOU_OPT_IN_KEY);
    return value && TOKEN_PATTERN.test(value) ? value : null;
  } catch {
    return null;
  }
}
