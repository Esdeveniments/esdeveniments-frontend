"use client";
/* eslint-disable @eslint-react/web-api-no-leaked-timeout --
   Timeouts in this file are tracked in timeoutIds array and cleared on cleanup.
   The ESLint rule can't detect this pattern with nested async callbacks. */

import { useEffect, useRef } from "react";
import { usePathname } from "next/navigation";

import { isE2ETestBuild } from "@utils/env";
import { ensureGtag, isAdFreePath } from "@utils/analytics";
import { scheduleIdleCallback } from "@utils/browser";
import { ADS_SCRIPT_SETTLED_EVENT } from "@lib/context/AdContext";
import type { GoogleScriptsHeavyProps } from "types/ads";

const GA_MEASUREMENT_ID = process.env.NEXT_PUBLIC_GOOGLE_ANALYTICS;
const ADS_CLIENT = process.env.NEXT_PUBLIC_GOOGLE_ADS;
const ADS_SRC = ADS_CLIENT
  ? `https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=${ADS_CLIENT}`
  : "";

/**
 * Classify outbound link type from domain/path when no explicit
 * `data-analytics-link-type` attribute is set on the anchor.
 * Eliminates `(not set)` in GA4 outbound_click reports.
 */
const SOCIAL_DOMAINS = [
  "instagram.com",
  "facebook.com",
  "twitter.com",
  "x.com",
  "tiktok.com",
  "youtube.com",
  "linkedin.com",
];
const MESSAGING_DOMAINS = ["wa.me", "t.me"];
const OUTLOOK_DOMAINS = ["outlook.live.com", "outlook.office.com"];
const OUTLOOK_COMPOSE_PATHS = ["/calendar/action/compose", "/calendar/0/deeplink/compose"];

function classifyOutboundLinkType(hostname: string, pathname: string, owaPath: string | null): string {
  const h = hostname.toLowerCase();

  // Maps
  if (
    h === "maps.google.com" ||
    h.endsWith(".maps.google.com") ||
    h === "maps.app.goo.gl" ||
    ((h === "google.com" || h.endsWith(".google.com")) &&
      pathname.startsWith("/maps"))
  ) {
    return "maps";
  }

  // The add-to-calendar menu already sends `add_to_calendar` for these.
  if (
    ((h === "google.com" || h === "www.google.com") &&
      pathname === "/calendar/render") ||
    (OUTLOOK_DOMAINS.includes(h) &&
      (OUTLOOK_COMPOSE_PATHS.includes(pathname) ||
        (pathname.startsWith("/owa/") && OUTLOOK_COMPOSE_PATHS.includes(owaPath ?? ""))))
  ) {
    return "calendar";
  }

  // Social profiles
  if (SOCIAL_DOMAINS.some((d) => h === d || h.endsWith(`.${d}`))) {
    return "social_profile";
  }

  // Messaging
  if (MESSAGING_DOMAINS.some((d) => h === d || h.endsWith(`.${d}`))) {
    return "messaging";
  }

  return "external_website";
}

const GA4_EVENT_NAME_PATTERN = /^[a-z][a-z0-9_]{0,39}$/;

function getUrlHostname(value: string | undefined): string | undefined {
  if (!value) return undefined;
  try {
    return new URL(value).hostname || undefined;
  } catch {
    return undefined;
  }
}

export default function GoogleScriptsHeavy({
  adsAllowed,
  adsScriptReady,
}: GoogleScriptsHeavyProps) {
  const autoAdsInitRef = useRef(false);
  const autoAdsPendingToken = useRef<symbol | null>(null);
  const routerPathname = usePathname();
  const currentPathname =
    routerPathname ??
    (typeof window !== "undefined" ? window.location.pathname : "/");
  const adFreeRoute = isAdFreePath(currentPathname);

  useEffect(() => {
    if (adFreeRoute) {
      document.documentElement.dataset.adFree = "true";
    } else {
      delete document.documentElement.dataset.adFree;
    }
    return () => {
      delete document.documentElement.dataset.adFree;
    };
  }, [adFreeRoute]);

  // Track outbound link clicks (external http/https) with optional enrichment via data attributes.
  useEffect(() => {
    if (!GA_MEASUREMENT_ID || isE2ETestBuild) return;
    if (!adsAllowed) return;
    const win = ensureGtag();
    if (!win) return;

    const getClosestAnchor = (
      target: EventTarget | null
    ): HTMLAnchorElement | null => {
      if (!target) return null;
      const el = target as Element | null;
      if (!el) return null;
      if (el instanceof HTMLAnchorElement) return el;
      return el.closest?.("a") as HTMLAnchorElement | null;
    };

    const getClosestAnalyticsElement = (
      target: EventTarget | null
    ): HTMLElement | null => {
      if (!target) return null;
      const el = target as Element | null;
      if (!el) return null;
      return el.closest?.("[data-analytics-event-name]") as HTMLElement | null;
    };

    const handleClick = (event: MouseEvent) => {
      const analyticsEl = getClosestAnalyticsElement(event.target);
      const anchor = getClosestAnchor(event.target);
      if (!analyticsEl && !anchor) return;

      const analyticsEventName = analyticsEl?.dataset.analyticsEventName;
      // GA4 names: letters, digits and underscores, max 40 characters.
      if (analyticsEventName && GA4_EVENT_NAME_PATTERN.test(analyticsEventName)) {
        const container = analyticsEl.closest(
          '[data-analytics-container="true"]'
        ) as HTMLElement | null;
        const dataset: DOMStringMap = {
          ...(container?.dataset || {}),
          ...(analyticsEl.dataset || {}),
        };

        const parsedPosition = dataset.analyticsPosition
          ? Number(dataset.analyticsPosition)
          : NaN;

        win.gtag("event", analyticsEventName, {
          context: dataset.analyticsContext || undefined,
          target: dataset.analyticsTarget || undefined,
          category_slug: dataset.analyticsCategorySlug || undefined,
          place_label: dataset.analyticsPlaceLabel || undefined,
          temporal_label: dataset.analyticsTemporalLabel || undefined,
          event_id: dataset.analyticsEventId || undefined,
          event_slug: dataset.analyticsEventSlug || undefined,
          place_slug: dataset.analyticsPlaceSlug || undefined,
          // The clicked event's own category and town. Separate names, because
          // a listing container's place/category is the page, not the event.
          event_category_slug: dataset.analyticsEventCategorySlug || undefined,
          event_place_slug: dataset.analyticsEventPlaceSlug || undefined,
          date_slug: dataset.analyticsDateSlug || undefined,
          position: Number.isFinite(parsedPosition) ? parsedPosition : undefined,
          source_event_id: dataset.analyticsSourceEventId || undefined,
          source_event_slug: dataset.analyticsSourceEventSlug || undefined,
          // Sponsor tracking
          sponsor_name: dataset.analyticsSponsorName || undefined,
          sponsor_place: dataset.analyticsSponsorPlace || undefined,
          sponsor_geo_scope: dataset.analyticsSponsorGeoScope || undefined,
          // Hostname only: full URLs pass GA's 100-character limit.
          sponsor_domain: getUrlHostname(dataset.analyticsSponsorUrl),
        });
      }

      if (!anchor) return;

      const hrefAttr = anchor.getAttribute("href") || "";
      if (!hrefAttr) return;

      const outboundContainer = anchor.closest(
        '[data-analytics-container="true"]'
      ) as HTMLElement | null;
      const outboundDataset: DOMStringMap = {
        ...(outboundContainer?.dataset || {}),
        ...(anchor.dataset || {}),
      };

      let url: URL;
      try {
        url = new URL(hrefAttr, window.location.origin);
      } catch {
        return;
      }

      const isHttp = url.protocol === "http:" || url.protocol === "https:";
      if (!isHttp) return;
      const isExternal = url.origin !== window.location.origin;
      if (!isExternal) return;

      // Classify link_type from domain when not explicitly set via data attribute
      const resolvedLinkType =
        outboundDataset.analyticsLinkType ||
        classifyOutboundLinkType(url.hostname, url.pathname, url.searchParams.get("path"));

      win.gtag("event", "outbound_click", {
        link_domain: url.hostname,
        link_path: url.pathname,
        link_type: resolvedLinkType,
        context: outboundDataset.analyticsContext || undefined,
        event_id: outboundDataset.analyticsEventId || undefined,
        event_slug: outboundDataset.analyticsEventSlug || undefined,
        category_slug: outboundDataset.analyticsCategorySlug || undefined,
        place_slug: outboundDataset.analyticsPlaceSlug || undefined,
        place_id: outboundDataset.analyticsPlaceId || undefined,
        place_name: outboundDataset.analyticsPlaceName || undefined,
      });
    };

    document.addEventListener("click", handleClick, true);
    return () => {
      document.removeEventListener("click", handleClick, true);
    };
  }, [adsAllowed]);

  // Trigger Google Auto Ads once consented and loader is (or becomes) available.
  useEffect(() => {
    if (isE2ETestBuild) return;
    if (!adsAllowed || !ADS_CLIENT || adFreeRoute) return;

    // Track all timers and idle callbacks for cleanup
    const timeoutIds: ReturnType<typeof setTimeout>[] = [];
    let cancelIdle: (() => void) | undefined;
    let active = true;

    const setPendingToken = () => {
      const token = Symbol("auto-ads-init");
      autoAdsPendingToken.current = token;
      window.__autoAdsInitPending = token;
      return token;
    };

    const clearPendingToken = (token: symbol) => {
      if (window.__autoAdsInitPending === token) {
        window.__autoAdsInitPending = undefined;
      }
      if (autoAdsPendingToken.current === token) {
        autoAdsPendingToken.current = null;
      }
    };

    if (
      autoAdsInitRef.current ||
      window.__autoAdsInitialized ||
      autoAdsPendingToken.current ||
      window.__autoAdsInitPending
    ) {
      return;
    }

    const pendingToken = setPendingToken();

    const pushAutoAds = () => {
      if (!active || autoAdsInitRef.current || window.__autoAdsInitialized) {
        clearPendingToken(pendingToken);
        return;
      }

      const initAds = () => {
        if (!active || autoAdsInitRef.current || window.__autoAdsInitialized) {
          clearPendingToken(pendingToken);
          return;
        }

        try {
          (window.adsbygoogle = window.adsbygoogle || []).push({
            google_ad_client: ADS_CLIENT,
            enable_page_level_ads: true,
          });
          autoAdsInitRef.current = true;
          window.__autoAdsInitialized = true;
          clearPendingToken(pendingToken);
        } catch {
          const retryId = setTimeout(() => {
            if (!active || autoAdsInitRef.current || window.__autoAdsInitialized) {
              clearPendingToken(pendingToken);
              return;
            }
            try {
              (window.adsbygoogle = window.adsbygoogle || []).push({
                google_ad_client: ADS_CLIENT,
                enable_page_level_ads: true,
              });
              autoAdsInitRef.current = true;
              window.__autoAdsInitialized = true;
            } catch {
              // swallow; individual slots will still render with manual pushes
            } finally {
              clearPendingToken(pendingToken);
            }
          }, 1000);
          timeoutIds.push(retryId);
        }
      };

      cancelIdle = scheduleIdleCallback(initAds, { timeout: 2000 });
    };

    const timer = setTimeout(pushAutoAds, 1000);
    timeoutIds.push(timer);
    return () => {
      active = false;
      cancelIdle?.();
      timeoutIds.forEach((id) => clearTimeout(id));
      if (autoAdsPendingToken.current === pendingToken) {
        autoAdsPendingToken.current = null;
      }
      if (window.__autoAdsInitPending === pendingToken) {
        window.__autoAdsInitPending = undefined;
      }
    };
  }, [adsAllowed, adFreeRoute]);

  // Load adsbygoogle.js after consent and the first interaction (or the load
  // fallback). The pushes above queue in window.adsbygoogle until it runs.
  useEffect(() => {
    if (isE2ETestBuild) return;
    if (!adsAllowed || !adsScriptReady || !ADS_SRC || adFreeRoute) return;
    if (document.querySelector(`script[src="${ADS_SRC}"]`)) return;

    const script = document.createElement("script");
    script.src = ADS_SRC;
    script.async = true;
    script.crossOrigin = "anonymous";
    const settle = () => {
      window.__adsScriptSettled = true;
      window.dispatchEvent(new Event(ADS_SCRIPT_SETTLED_EVENT));
    };
    script.onload = settle;
    script.onerror = settle;
    document.head.appendChild(script);
  }, [adsAllowed, adsScriptReady, adFreeRoute]);

  useEffect(() => {
    if (isE2ETestBuild) return;
    const handleTagErrors = (event: ErrorEvent) => {
      if (
        typeof event.message === "string" &&
        event.message.includes("adsbygoogle.push() error:")
      ) {
        event.preventDefault();
      }
    };

    window.addEventListener("error", handleTagErrors);
    return () => {
      window.removeEventListener("error", handleTagErrors);
    };
  }, []);

  // PWA install tracking
  useEffect(() => {
    if (isE2ETestBuild) return;
    const win = ensureGtag();
    if (!win) return;

    const handleInstallPrompt = () => {
      win.gtag("event", "pwa_install_prompt", {});
    };
    const handleInstalled = () => {
      win.gtag("event", "pwa_installed", {});
    };

    window.addEventListener("beforeinstallprompt", handleInstallPrompt);
    window.addEventListener("appinstalled", handleInstalled);
    return () => {
      window.removeEventListener("beforeinstallprompt", handleInstallPrompt);
      window.removeEventListener("appinstalled", handleInstalled);
    };
  }, []);

  // Standalone (installed-app) launch tracking — fires once per session when
  // the app runs from the home screen / installed window. This is the only
  // install-success signal that works on iOS, where Add to Home Screen emits
  // no JS event, so `pwa_installed` never fires there.
  useEffect(() => {
    if (isE2ETestBuild) return;
    const win = ensureGtag();
    if (!win) return;

    const SESSION_KEY = "pwa_standalone_tracked";
    try {
      if (sessionStorage.getItem(SESSION_KEY)) return;
    } catch {
      // sessionStorage unavailable (private mode / blocked) — skip dedupe.
    }

    const mediaStandalone =
      typeof window.matchMedia === "function" &&
      window.matchMedia("(display-mode: standalone)").matches;
    const iosStandalone =
      window.navigator.standalone === true;
    if (!mediaStandalone && !iosStandalone) return;

    win.gtag("event", "pwa_standalone_launch", {
      mode: iosStandalone ? "ios" : "standalone",
    });
    try {
      sessionStorage.setItem(SESSION_KEY, "1");
    } catch {
      // ignore
    }
  }, []);

  return null;
}
