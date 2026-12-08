import { randomUUID } from "node:crypto";
import { createNoopMeter, type Meter } from "@opentelemetry/api";
import { OTLPMetricExporter } from "@opentelemetry/exporter-metrics-otlp-http";
import { resourceFromAttributes } from "@opentelemetry/resources";
import {
  MeterProvider,
  type MetricReader,
  PeriodicExportingMetricReader,
  type PushMetricExporter,
} from "@opentelemetry/sdk-metrics";
import { ATTR_SERVICE_NAME } from "@opentelemetry/semantic-conventions";
import { after } from "next/server";
import type { Area, Role } from "../../features/auth/access";
import type { MetricsEnv } from "../env";

// Attributes only take values from closed sets: no e-mail, user id or URL (LGPD, and the free
// Grafana plan caps active series).
export type LoginMethod = "magic_link" | "google";
export type LoginResult = "success" | "failure";
export type MagicLinkResult =
  | "sent"
  | "invalid_email"
  | "rate_limited"
  | "error";
export type AccessArea = Exclude<Area, "public">;
export type ActionName = "requestMagicLink" | "signOut";

const DURATION_BUCKETS_MS = [50, 100, 250, 500, 1000, 2500];

export function createMeterProvider({
  environment,
  reader,
}: {
  environment: string;
  reader: MetricReader;
}): MeterProvider {
  return new MeterProvider({
    resource: resourceFromAttributes({
      [ATTR_SERVICE_NAME]: "nos-plataforma",
      "deployment.environment.name": environment,
      // Each serverless instance keeps its own cumulative counters; a per-process id keeps their
      // series apart so Grafana never mixes them (ADR 0011).
      "service.instance.id": randomUUID(),
    }),
    readers: [reader],
  });
}

export function createInstruments(provider: MeterProvider | undefined) {
  const meter: Meter =
    provider?.getMeter("nos-plataforma") ?? createNoopMeter();
  const login = meter.createCounter("nos.auth.login");
  const magicLink = meter.createCounter("nos.auth.magic_link.requested");
  const denied = meter.createCounter("nos.access.denied");
  const duration = meter.createHistogram("nos.server_action.duration", {
    unit: "ms",
    advice: { explicitBucketBoundaries: DURATION_BUCKETS_MS },
  });

  return {
    recordLogin(method: LoginMethod, result: LoginResult): void {
      login.add(1, { method, result });
    },
    recordMagicLink(result: MagicLinkResult): void {
      magicLink.add(1, { result });
    },
    recordAccessDenied(area: AccessArea, role: Role | null): void {
      denied.add(1, { area, reason: role === null ? "no_session" : "role" });
    },
    async timed<T>(action: ActionName, fn: () => Promise<T>): Promise<T> {
      const start = performance.now();
      try {
        return await fn();
      } finally {
        duration.record(performance.now() - start, { action });
      }
    },
  };
}

// An unknown e-mail (otp_disabled) counts as sent, so the metric never tells who has an account;
// any other failure is an error, so an outage of the e-mail provider shows up in Grafana.
export function magicLinkResult(
  error: { code?: string } | null,
): "sent" | "rate_limited" | "error" {
  if (!error || error.code === "otp_disabled") return "sent";
  if (error.code === "over_email_send_rate_limit") return "rate_limited";
  return "error";
}

type MetricsState = {
  provider: MeterProvider;
  instruments: ReturnType<typeof createInstruments>;
};

// The build bundles this module twice (instrumentation and the app), each with its own module
// state, so the provider lives on globalThis to be shared by both copies (ADR 0011).
const STATE = Symbol.for("nos.metrics");
const store = globalThis as typeof globalThis & { [STATE]?: MetricsState };
const noop = createInstruments(undefined);

function instruments() {
  return store[STATE]?.instruments ?? noop;
}

// Node runtime only, called from register(). The provider stays off the OTel global API:
// Sentry registers its tracer through another copy of @opentelemetry/api.
export function registerMetrics({ endpoint, environment }: MetricsEnv): void {
  if (!endpoint) {
    // biome-ignore lint/suspicious/noConsole: one status line per cold start, to tell from the Vercel logs whether metrics are on.
    console.info("[metrics] disabled: OTEL_EXPORTER_OTLP_ENDPOINT not set");
    return;
  }
  const provider = createMeterProvider({
    environment,
    reader: new PeriodicExportingMetricReader({
      // Reads OTEL_EXPORTER_OTLP_ENDPOINT and OTEL_EXPORTER_OTLP_HEADERS itself.
      exporter: withExportLogging(new OTLPMetricExporter()),
    }),
  });
  store[STATE] = { provider, instruments: createInstruments(provider) };
  // biome-ignore lint/suspicious/noConsole: one status line per cold start, to tell from the Vercel logs whether metrics are on.
  console.info(`[metrics] enabled (${environment})`);
}

// OpenTelemetry drops failed exports silently; an error log (never the headers) makes a wrong
// endpoint or token visible in the Vercel logs and, through Sentry, as a log there too.
export function withExportLogging(
  exporter: PushMetricExporter,
): PushMetricExporter {
  const selectAggregationTemporality =
    exporter.selectAggregationTemporality?.bind(exporter);
  return {
    export(metrics, resultCallback) {
      exporter.export(metrics, (result) => {
        if (result.error) {
          console.error(
            `[metrics] OTLP export failed: ${result.error.message}`,
          );
        }
        resultCallback(result);
      });
    },
    forceFlush: () => exporter.forceFlush(),
    shutdown: () => exporter.shutdown(),
    ...(selectAggregationTemporality && { selectAggregationTemporality }),
  };
}

export function recordLogin(method: LoginMethod, result: LoginResult): void {
  instruments().recordLogin(method, result);
}

export function recordMagicLink(result: MagicLinkResult): void {
  instruments().recordMagicLink(result);
}

export function recordAccessDenied(area: AccessArea, role: Role | null): void {
  instruments().recordAccessDenied(area, role);
}

export function timed<T>(action: ActionName, fn: () => Promise<T>): Promise<T> {
  return instruments().timed(action, fn);
}

// A serverless instance may freeze before the periodic export, so each instrumented request
// flushes once its response is sent.
export function flushAfterResponse(): void {
  const provider = store[STATE]?.provider;
  if (!provider) return;
  after(() => provider.forceFlush());
}
