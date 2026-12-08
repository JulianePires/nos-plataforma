import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { register } from "./instrumentation";

const registerMetrics = vi.hoisted(() => vi.fn());
const sentryInit = vi.hoisted(() => vi.fn());

vi.mock("./lib/observability/metrics", () => ({ registerMetrics }));

vi.mock("@sentry/nextjs", () => ({
  init: sentryInit,
  captureRequestError: vi.fn(),
  consoleLoggingIntegration: vi.fn(() => ({})),
}));

beforeEach(() => {
  registerMetrics.mockClear();
  sentryInit.mockClear();
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://abc.supabase.co");
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "sb_publishable_test");
  vi.stubEnv("NEXT_PUBLIC_SENTRY_DSN", "");
  vi.stubEnv("OTEL_EXPORTER_OTLP_ENDPOINT", "");
  vi.stubEnv("OTEL_EXPORTER_OTLP_HEADERS", "");
  vi.stubEnv("VERCEL_ENV", undefined);
});

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("register", () => {
  it("registers metrics with the parsed env on the nodejs runtime", async () => {
    vi.stubEnv("NEXT_RUNTIME", "nodejs");
    vi.stubEnv("OTEL_EXPORTER_OTLP_ENDPOINT", "https://otlp.test/otlp");
    vi.stubEnv("OTEL_EXPORTER_OTLP_HEADERS", "Authorization=Basic x");
    vi.stubEnv("VERCEL_ENV", "preview");

    await register();

    expect(registerMetrics).toHaveBeenCalledOnce();
    expect(registerMetrics).toHaveBeenCalledWith({
      endpoint: "https://otlp.test/otlp",
      environment: "preview",
    });
  });

  it("does not register metrics on the edge runtime", async () => {
    vi.stubEnv("NEXT_RUNTIME", "edge");

    await register();

    expect(registerMetrics).not.toHaveBeenCalled();
  });

  it("resolves without Grafana or Sentry configured and starts neither", async () => {
    vi.stubEnv("NEXT_RUNTIME", "nodejs");

    await expect(register()).resolves.toBeUndefined();

    expect(registerMetrics).toHaveBeenCalledWith({
      endpoint: undefined,
      environment: "development",
    });
    expect(sentryInit).not.toHaveBeenCalled();
  });
});
