import * as Sentry from "@sentry/nextjs";
import { getMetricsEnv, getPublicEnv, getSentryEnv } from "./lib/env";
import { sentryOptions } from "./lib/observability/sentry";

export async function register(): Promise<void> {
  getPublicEnv();

  if (process.env.NEXT_RUNTIME === "nodejs") {
    // Imported here so the edge bundle never pulls the Node-only OTLP exporter.
    const { registerMetrics } = await import("./lib/observability/metrics");
    registerMetrics(getMetricsEnv());
  }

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
