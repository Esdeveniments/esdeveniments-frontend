// This file configures the initialization of Sentry on the server.
// The config you add here will be used whenever a page is built on the server or SSR is used.
// https://docs.sentry.io/platforms/javascript/guides/nextjs/

import { init } from "@sentry/nextjs";
import type { NodeOptions } from "@sentry/nextjs";
import { PUBLISH_DRAFT_LOG_ATTRIBUTES, PUBLISH_DRAFT_LOG_MESSAGE } from "@lib/publish-draft-log";
import {
  beforeSendServer,
  SENTRY_DATA_COLLECTION,
  SENTRY_IGNORE_ERRORS,
  sentryEnvironment,
} from "@utils/sentry-helpers";

const environment = sentryEnvironment();

// Only our production and staging builds report (see sentryEnvironment).
if (process.env.NODE_ENV === "production" && environment !== "preview") {
  const config: NodeOptions = {
    dsn: process.env.SENTRY_DSN,
    environment,
    // Release tracking: associate errors with deployments
    // Vercel automatically provides VERCEL_GIT_COMMIT_SHA
    release:
      process.env.SENTRY_RELEASE ||
      process.env.VERCEL_GIT_COMMIT_SHA ||
      undefined,
    tracesSampleRate: 0,
    // Skip OpenTelemetry setup: OTel's trace context propagation calls crypto.randomUUID()
    // during server render, which is incompatible with Next.js 16 cacheComponents.
    // Since tracesSampleRate is 0, we don't need OTel. Error capture still works without it.
    enableOpenTelemetrySetup: false,
    // Privacy: keep the v10 no-PII baseline (v11 default collects more)
    dataCollection: SENTRY_DATA_COLLECTION,
    debug: false,
    // SDK-level filtering: drop well-known noise before serialization (more performant than beforeSend)
    ignoreErrors: SENTRY_IGNORE_ERRORS,
    // Filter and sanitize events before sending (removes sensitive data, filters non-critical errors)
    beforeSend: beforeSendServer,
    // The SDK re-adds scope attributes after this callback; nothing here sets any.
    beforeSendLog(log) {
      if (log.message !== PUBLISH_DRAFT_LOG_MESSAGE) return log;
      return {
        ...log,
        attributes: Object.fromEntries(
          Object.entries(log.attributes ?? {}).filter(([key]) =>
            PUBLISH_DRAFT_LOG_ATTRIBUTES.has(key),
          ),
        ),
      };
    },
  };

  init(config);
}
