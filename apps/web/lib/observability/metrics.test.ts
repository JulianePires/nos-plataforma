import {
  AggregationTemporality,
  type DataPoint,
  type Histogram,
  InMemoryMetricExporter,
  type MeterProvider,
  PeriodicExportingMetricReader,
  type ResourceMetrics,
} from "@opentelemetry/sdk-metrics";
import { after } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  createInstruments,
  createMeterProvider,
  flushAfterResponse,
  type LoginMethod,
  type LoginResult,
  magicLinkResult,
  registerMetrics,
  withExportLogging,
} from "./metrics";

vi.mock("next/server", () => ({ after: vi.fn() }));

vi.mock("@opentelemetry/exporter-metrics-otlp-http", () => ({
  OTLPMetricExporter: class {
    export(_metrics: unknown, done: (result: { code: number }) => void) {
      done({ code: 0 });
    }
    forceFlush() {
      return Promise.resolve();
    }
    shutdown() {
      return Promise.resolve();
    }
  },
}));

function setup(environment = "test") {
  const exporter = new InMemoryMetricExporter(
    AggregationTemporality.CUMULATIVE,
  );
  const reader = new PeriodicExportingMetricReader({
    exporter,
    exportIntervalMillis: 3_600_000,
  });
  const provider = createMeterProvider({ environment, reader });
  return { exporter, provider, instruments: createInstruments(provider) };
}

async function collect(
  exporter: InMemoryMetricExporter,
  provider: MeterProvider,
) {
  exporter.reset();
  await provider.forceFlush();
  return exporter.getMetrics();
}

async function points<T = number>(
  exporter: InMemoryMetricExporter,
  provider: MeterProvider,
  name: string,
): Promise<DataPoint<T>[]> {
  const batches = await collect(exporter, provider);
  const metrics = batches
    .flatMap((b) => b.scopeMetrics)
    .flatMap((s) => s.metrics)
    .filter((m) => m.descriptor.name === name);
  return metrics.flatMap((m) => m.dataPoints as DataPoint<T>[]);
}

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  Reflect.deleteProperty(globalThis, Symbol.for("nos.metrics"));
});

beforeEach(() => {
  vi.mocked(after).mockClear();
});

describe("recordLogin", () => {
  const methods: LoginMethod[] = ["magic_link", "google"];
  const results: LoginResult[] = ["success", "failure"];
  const table = methods.flatMap((m) => results.map((r) => [m, r] as const));

  it.each(table)(
    "counts exactly one login in the series %s/%s only",
    async (method, result) => {
      const { exporter, provider, instruments } = setup();

      instruments.recordLogin(method, result);

      const pts = await points(exporter, provider, "nos.auth.login");
      expect(pts).toHaveLength(1);
      expect(pts[0]?.attributes).toEqual({ method, result });
      expect(pts[0]?.value).toBe(1);
    },
  );

  it("accumulates two logins in the same series", async () => {
    const { exporter, provider, instruments } = setup();

    instruments.recordLogin("magic_link", "success");
    instruments.recordLogin("magic_link", "success");
    instruments.recordLogin("magic_link", "failure");

    const pts = await points(exporter, provider, "nos.auth.login");
    const success = pts.find((p) => p.attributes.result === "success");
    const failure = pts.find((p) => p.attributes.result === "failure");
    expect(success?.value).toBe(2);
    expect(failure?.value).toBe(1);
  });
});

describe("recordAccessDenied", () => {
  it.each([
    ["console", "client", "role"],
    ["console", "team", "role"],
    ["console", null, "no_session"],
    ["portal", null, "no_session"],
    ["portal", "admin", "role"],
  ] as const)(
    "area %s with role %s records reason %s",
    async (area, role, reason) => {
      const { exporter, provider, instruments } = setup();

      instruments.recordAccessDenied(area, role);

      const pts = await points(exporter, provider, "nos.access.denied");
      expect(pts).toHaveLength(1);
      expect(pts[0]?.attributes).toEqual({ area, reason });
      expect(pts[0]?.value).toBe(1);
    },
  );
});

describe("recordMagicLink", () => {
  it.each(["sent", "invalid_email", "rate_limited", "error"] as const)(
    "counts %s in its own series",
    async (result) => {
      const { exporter, provider, instruments } = setup();

      instruments.recordMagicLink(result);

      const pts = await points(
        exporter,
        provider,
        "nos.auth.magic_link.requested",
      );
      expect(pts).toHaveLength(1);
      expect(pts[0]?.attributes).toEqual({ result });
      expect(pts[0]?.value).toBe(1);
    },
  );
});

describe("magicLinkResult", () => {
  it.each([
    ["no error", null, "sent"],
    ["otp_disabled (unknown e-mail)", { code: "otp_disabled" }, "sent"],
    [
      "over_email_send_rate_limit",
      { code: "over_email_send_rate_limit" },
      "rate_limited",
    ],
    ["an unexpected code", { code: "unexpected_failure" }, "error"],
    ["the per-IP limit code", { code: "over_request_rate_limit" }, "error"],
    ["an empty code", { code: "" }, "error"],
    ["an error object without code", {}, "error"],
  ] as const)("maps %s to %s", (_case, error, expected) => {
    expect(magicLinkResult(error)).toBe(expected);
  });
});

// Controlled clock: the first read is the start (1000 ms), the second the end (1120 ms).
async function withClock<T>(run: () => Promise<T>): Promise<T> {
  const spy = vi
    .spyOn(performance, "now")
    .mockReturnValueOnce(1000)
    .mockReturnValueOnce(1120);
  try {
    return await run();
  } finally {
    spy.mockRestore();
  }
}

describe("timed", () => {
  it("records one duration point with the action and returns the value", async () => {
    const { exporter, provider, instruments } = setup();

    const value = await withClock(() =>
      instruments.timed("signOut", () => Promise.resolve(42)),
    );

    expect(value).toBe(42);
    const pts = await points<Histogram>(
      exporter,
      provider,
      "nos.server_action.duration",
    );
    expect(pts).toHaveLength(1);
    expect(pts[0]?.attributes).toEqual({ action: "signOut" });
    expect(pts[0]?.value.count).toBe(1);
    expect(pts[0]?.value.sum).toBe(120);
  });

  it("records the duration and rethrows the same error when fn rejects", async () => {
    const { exporter, provider, instruments } = setup();
    const boom = new Error("boom");

    await expect(
      withClock(() =>
        instruments.timed("requestMagicLink", () => Promise.reject(boom)),
      ),
    ).rejects.toBe(boom);

    const pts = await points<Histogram>(
      exporter,
      provider,
      "nos.server_action.duration",
    );
    expect(pts).toHaveLength(1);
    expect(pts[0]?.attributes).toEqual({ action: "requestMagicLink" });
    expect(pts[0]?.value.count).toBe(1);
    expect(pts[0]?.value.sum).toBe(120);
  });

  it("exports a short action on forceFlush without waiting for the interval", async () => {
    const { exporter, provider, instruments } = setup();

    await instruments.timed("signOut", () => Promise.resolve(undefined));
    await provider.forceFlush();

    const exported = exporter
      .getMetrics()
      .flatMap((b) => b.scopeMetrics)
      .flatMap((m) => m.metrics)
      .find((m) => m.descriptor.name === "nos.server_action.duration");
    expect(exported?.dataPoints[0]?.attributes).toEqual({ action: "signOut" });
  });
});

describe("duration histogram", () => {
  it("uses explicit ms buckets and unit", async () => {
    const { exporter, provider, instruments } = setup();

    await instruments.timed("signOut", () => Promise.resolve(undefined));

    const batches = await collect(exporter, provider);
    const metric = batches
      .flatMap((b) => b.scopeMetrics)
      .flatMap((s) => s.metrics)
      .find((m) => m.descriptor.name === "nos.server_action.duration");
    const point = metric?.dataPoints[0]?.value as Histogram;
    expect(metric?.descriptor.unit).toBe("ms");
    expect(point.buckets.boundaries).toEqual([50, 100, 250, 500, 1000, 2500]);
  });
});

describe("attributes carry no personal data", () => {
  it("keeps keys in the closed set and values free of e-mail, query string and UUID", async () => {
    const { exporter, provider, instruments } = setup();

    instruments.recordLogin("magic_link", "success");
    instruments.recordLogin("google", "failure");
    instruments.recordMagicLink("sent");
    instruments.recordMagicLink("invalid_email");
    instruments.recordMagicLink("rate_limited");
    instruments.recordAccessDenied("console", "client");
    instruments.recordAccessDenied("portal", null);
    await instruments.timed("requestMagicLink", () => Promise.resolve(1));

    const batches = await collect(exporter, provider);
    const all = batches
      .flatMap((b) => b.scopeMetrics)
      .flatMap((s) => s.metrics)
      .flatMap((m) => m.dataPoints as DataPoint<unknown>[]);
    expect(all.length).toBeGreaterThanOrEqual(8);
    const allowed = new Set(["method", "result", "area", "reason", "action"]);
    const uuid =
      /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i;
    for (const p of all) {
      for (const [key, value] of Object.entries(p.attributes)) {
        expect(allowed.has(key)).toBe(true);
        const text = String(value);
        expect(text).not.toContain("@");
        expect(text).not.toContain("?");
        expect(text).not.toMatch(uuid);
      }
    }
  });
});

describe("createMeterProvider resource", () => {
  async function resourceAttributes(environment: string) {
    const { exporter, provider, instruments } = setup(environment);
    instruments.recordMagicLink("sent");
    const batches = await collect(exporter, provider);
    return batches[0]?.resource.attributes ?? {};
  }

  it("sets service.name and deployment.environment.name", async () => {
    const attrs = await resourceAttributes("preview");

    expect(attrs["service.name"]).toBe("nos-plataforma");
    expect(attrs["deployment.environment.name"]).toBe("preview");
  });

  it("sets a non-empty service.instance.id that differs between providers", async () => {
    const a = (await resourceAttributes("test"))["service.instance.id"];
    const b = (await resourceAttributes("test"))["service.instance.id"];

    expect(typeof a).toBe("string");
    expect(String(a).length).toBeGreaterThan(0);
    expect(a).not.toBe(b);
  });
});

describe("createInstruments without a provider", () => {
  it("is a no-op that never throws and timed returns the value", async () => {
    const instruments = createInstruments(undefined);

    expect(() => {
      instruments.recordLogin("google", "failure");
    }).not.toThrow();
    expect(() => {
      instruments.recordMagicLink("sent");
    }).not.toThrow();
    expect(() => {
      instruments.recordAccessDenied("console", null);
    }).not.toThrow();
    await expect(
      instruments.timed("signOut", () => Promise.resolve("ok")),
    ).resolves.toBe("ok");
  });

  it("still rethrows the error of fn in timed", async () => {
    const instruments = createInstruments(undefined);
    const boom = new Error("boom");

    await expect(
      instruments.timed("signOut", () => Promise.reject(boom)),
    ).rejects.toBe(boom);
  });
});

describe("flushAfterResponse", () => {
  it("does nothing when no provider is registered", () => {
    flushAfterResponse();

    expect(after).not.toHaveBeenCalled();
  });

  it("calls after with a function once metrics are registered", async () => {
    vi.resetModules();
    const fresh = await import("./metrics");
    const { after: freshAfter } = await import("next/server");

    fresh.registerMetrics({
      endpoint: "https://x.test/otlp",
      environment: "preview",
    });
    fresh.flushAfterResponse();

    expect(freshAfter).toHaveBeenCalledOnce();
    expect(freshAfter).toHaveBeenCalledWith(expect.any(Function));
  });

  it("shares the provider between two copies of the module", async () => {
    vi.resetModules();
    const copyA = await import("./metrics");
    copyA.registerMetrics({
      endpoint: "https://x.test/otlp",
      environment: "preview",
    });

    vi.resetModules();
    const copyB = await import("./metrics");
    const { after: freshAfter } = await import("next/server");
    copyB.flushAfterResponse();

    expect(freshAfter).toHaveBeenCalledOnce();
    expect(freshAfter).toHaveBeenCalledWith(expect.any(Function));
  });

  it("stays a no-op after registerMetrics without an endpoint", async () => {
    vi.resetModules();
    const fresh = await import("./metrics");
    const { after: freshAfter } = await import("next/server");

    fresh.registerMetrics({ endpoint: undefined, environment: "development" });
    fresh.flushAfterResponse();

    expect(freshAfter).not.toHaveBeenCalled();
  });
});

describe("registerMetrics diagnostics", () => {
  it("logs once that metrics are disabled and names the missing variable", () => {
    const info = vi.spyOn(console, "info").mockImplementation(() => undefined);

    registerMetrics({ endpoint: undefined, environment: "preview" });

    expect(info).toHaveBeenCalledOnce();
    const message = String(info.mock.calls[0]?.[0]);
    expect(message).toContain("[metrics] disabled");
    expect(message).toContain("OTEL_EXPORTER_OTLP_ENDPOINT");
  });

  it("logs once that metrics are enabled with the environment, without the endpoint or headers", () => {
    vi.stubEnv("OTEL_EXPORTER_OTLP_HEADERS", "Authorization=Basic SECRET");
    const info = vi.spyOn(console, "info").mockImplementation(() => undefined);

    registerMetrics({
      endpoint: "https://x.test/otlp",
      environment: "preview",
    });

    expect(info).toHaveBeenCalledOnce();
    const message = String(info.mock.calls[0]?.[0]);
    expect(message).toContain("[metrics] enabled");
    expect(message).toContain("preview");
    expect(message).not.toContain("https://x.test/otlp");
    expect(message).not.toContain("SECRET");
  });
});

describe("withExportLogging", () => {
  const metrics = {} as ResourceMetrics;

  function fakeExporter(result: { code: number; error?: Error }) {
    return {
      export: vi.fn((_m: ResourceMetrics, done: (r: typeof result) => void) => {
        done(result);
      }),
      forceFlush: vi.fn(() => Promise.resolve()),
      shutdown: vi.fn(() => Promise.resolve()),
      selectAggregationTemporality: vi.fn(() => 1),
    };
  }

  const wrap = (inner: ReturnType<typeof fakeExporter>) =>
    withExportLogging(inner);

  it("warns once with the error and passes the same failed result through", () => {
    vi.stubEnv("OTEL_EXPORTER_OTLP_HEADERS", "Authorization=Basic SECRET");
    const errorLog = vi
      .spyOn(console, "error")
      .mockImplementation(() => undefined);
    const failed = { code: 1, error: new Error("401 Unauthorized") };
    const done = vi.fn();

    wrap(fakeExporter(failed)).export(metrics, done);

    expect(done).toHaveBeenCalledOnce();
    expect(done.mock.calls[0]?.[0]).toBe(failed);
    expect(errorLog).toHaveBeenCalledOnce();
    const message = String(errorLog.mock.calls[0]?.[0]);
    expect(message).toContain("[metrics] OTLP export failed");
    expect(message).toContain("401 Unauthorized");
    expect(message).not.toContain("SECRET");
  });

  it("stays silent on success and passes the same result through", () => {
    const errorLog = vi
      .spyOn(console, "error")
      .mockImplementation(() => undefined);
    const ok = { code: 0 };
    const done = vi.fn();

    wrap(fakeExporter(ok)).export(metrics, done);

    expect(done).toHaveBeenCalledOnce();
    expect(done.mock.calls[0]?.[0]).toBe(ok);
    expect(errorLog).not.toHaveBeenCalled();
  });

  it("delegates forceFlush and shutdown to the inner exporter", async () => {
    const inner = fakeExporter({ code: 0 });
    const wrapped = wrap(inner);

    await wrapped.forceFlush();
    await wrapped.shutdown();

    expect(inner.forceFlush).toHaveBeenCalledOnce();
    expect(inner.shutdown).toHaveBeenCalledOnce();
  });

  it("delegates selectAggregationTemporality when the inner exporter has it", () => {
    const inner = fakeExporter({ code: 0 });
    const wrapped = wrap(inner);

    const value = wrapped.selectAggregationTemporality?.(0 as never);

    expect(inner.selectAggregationTemporality).toHaveBeenCalledOnce();
    expect(value).toBe(1);
  });
});
