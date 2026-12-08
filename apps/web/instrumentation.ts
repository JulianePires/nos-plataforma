import * as Sentry from "@sentry/nextjs";
import { getPublicEnv, getSentryEnv } from "./lib/env";
import { sentryOptions } from "./lib/observability/sentry";

export function register(): void {
  getPublicEnv();
  const env = getSentryEnv();
  if (!env.dsn) return;

  Sentry.init({
    ...sentryOptions(env),
    integrations:
      process.env.NEXT_RUNTIME === "nodejs"
        ? [Sentry.consoleLoggingIntegration({ levels: ["warn", "error"] })]
        : [],
  });
}

export const onRequestError = Sentry.captureRequestError;
