import { afterEach, describe, expect, it, vi } from "vitest";
import {
  getPublicEnv,
  parseMetricsEnv,
  parsePublicEnv,
  parseSentryEnv,
} from "./env";

afterEach(() => {
  vi.unstubAllEnvs();
});

const valid = {
  NEXT_PUBLIC_SUPABASE_URL: "https://example.supabase.co",
  NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "sb_publishable_abc123",
};

describe("parsePublicEnv", () => {
  it("fails naming NEXT_PUBLIC_SUPABASE_URL when it is missing", () => {
    expect(() =>
      parsePublicEnv({ ...valid, NEXT_PUBLIC_SUPABASE_URL: undefined }),
    ).toThrow(/NEXT_PUBLIC_SUPABASE_URL/);
  });

  it("fails naming NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY when it holds a legacy JWT", () => {
    expect(() =>
      parsePublicEnv({
        ...valid,
        NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY:
          "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJyb2xlIjoiYW5vbiJ9.signature",
      }),
    ).toThrow(/NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY/);
  });

  it("fails when NEXT_PUBLIC_SUPABASE_URL is not a URL", () => {
    expect(() =>
      parsePublicEnv({ ...valid, NEXT_PUBLIC_SUPABASE_URL: "not-a-url" }),
    ).toThrow(/NEXT_PUBLIC_SUPABASE_URL/);
  });

  it("fails when NEXT_PUBLIC_SUPABASE_URL is not http(s)", () => {
    expect(() =>
      parsePublicEnv({
        ...valid,
        NEXT_PUBLIC_SUPABASE_URL: "ftp://example.supabase.co",
      }),
    ).toThrow(/NEXT_PUBLIC_SUPABASE_URL/);
  });

  it("returns the typed values when both are valid", () => {
    expect(parsePublicEnv(valid)).toEqual(valid);
  });
});

describe("getPublicEnv", () => {
  it("fails naming NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY when only the legacy anon key is set", () => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", valid.NEXT_PUBLIC_SUPABASE_URL);
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", "eyJhbGciOiJIUzI1NiJ9.e30.sig");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", undefined);

    expect(() => getPublicEnv()).toThrow(
      /NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY/,
    );
  });
});

describe("parseSentryEnv", () => {
  const dsn = "https://abc123@o1.ingest.us.sentry.io/42";

  it("fails naming NEXT_PUBLIC_SENTRY_DSN in production without it", () => {
    expect(() =>
      parseSentryEnv({
        VERCEL_ENV: "production",
        NEXT_PUBLIC_SENTRY_DSN: undefined,
      }),
    ).toThrow(/NEXT_PUBLIC_SENTRY_DSN/);
  });

  it.each([
    ["preview", "preview"],
    [undefined, "development"],
  ])("runs without Sentry when VERCEL_ENV is %s", (vercelEnv, environment) => {
    expect(
      parseSentryEnv({ VERCEL_ENV: vercelEnv, NEXT_PUBLIC_SENTRY_DSN: "" }),
    ).toEqual({ dsn: undefined, environment });
  });

  it("returns the DSN and the environment when they are valid", () => {
    expect(
      parseSentryEnv({ VERCEL_ENV: "production", NEXT_PUBLIC_SENTRY_DSN: dsn }),
    ).toEqual({ dsn, environment: "production" });
  });

  it("fails naming NEXT_PUBLIC_SENTRY_DSN when it is not a URL", () => {
    expect(() =>
      parseSentryEnv({ VERCEL_ENV: "preview", NEXT_PUBLIC_SENTRY_DSN: "dsn" }),
    ).toThrow(/NEXT_PUBLIC_SENTRY_DSN/);
  });
});

describe("parseMetricsEnv", () => {
  const endpoint = "https://otlp-gateway-prod-us-east-0.grafana.net/otlp";
  const headers = "Authorization=Basic c2VjcmV0";

  it("fails naming OTEL_EXPORTER_OTLP_ENDPOINT in production without it", () => {
    expect(() =>
      parseMetricsEnv({
        VERCEL_ENV: "production",
        OTEL_EXPORTER_OTLP_ENDPOINT: undefined,
        OTEL_EXPORTER_OTLP_HEADERS: headers,
      }),
    ).toThrow(/OTEL_EXPORTER_OTLP_ENDPOINT/);
  });

  it("fails naming OTEL_EXPORTER_OTLP_HEADERS in production without it", () => {
    expect(() =>
      parseMetricsEnv({
        VERCEL_ENV: "production",
        OTEL_EXPORTER_OTLP_ENDPOINT: endpoint,
        OTEL_EXPORTER_OTLP_HEADERS: undefined,
      }),
    ).toThrow(/OTEL_EXPORTER_OTLP_HEADERS/);
  });

  it("fails naming OTEL_EXPORTER_OTLP_ENDPOINT when production uses http", () => {
    expect(() =>
      parseMetricsEnv({
        VERCEL_ENV: "production",
        OTEL_EXPORTER_OTLP_ENDPOINT: "http://collector.example.com/otlp",
        OTEL_EXPORTER_OTLP_HEADERS: headers,
      }),
    ).toThrow(/OTEL_EXPORTER_OTLP_ENDPOINT/);
  });

  it("returns the endpoint and the environment in production when both are set", () => {
    expect(
      parseMetricsEnv({
        VERCEL_ENV: "production",
        OTEL_EXPORTER_OTLP_ENDPOINT: endpoint,
        OTEL_EXPORTER_OTLP_HEADERS: headers,
      }),
    ).toEqual({ endpoint, environment: "production" });
  });

  it.each([
    ["preview", "preview"],
    ["development", "development"],
    [undefined, "development"],
  ])(
    "runs without metrics when VERCEL_ENV is %s and the endpoint is missing",
    (vercelEnv, environment) => {
      expect(
        parseMetricsEnv({
          VERCEL_ENV: vercelEnv,
          OTEL_EXPORTER_OTLP_ENDPOINT: undefined,
          OTEL_EXPORTER_OTLP_HEADERS: undefined,
        }),
      ).toEqual({ endpoint: undefined, environment });
    },
  );

  it("treats an empty endpoint as absent outside production", () => {
    expect(
      parseMetricsEnv({
        VERCEL_ENV: "preview",
        OTEL_EXPORTER_OTLP_ENDPOINT: "",
        OTEL_EXPORTER_OTLP_HEADERS: "",
      }),
    ).toEqual({ endpoint: undefined, environment: "preview" });
  });

  it("treats empty endpoint and headers as missing in production", () => {
    expect(() =>
      parseMetricsEnv({
        VERCEL_ENV: "production",
        OTEL_EXPORTER_OTLP_ENDPOINT: "",
        OTEL_EXPORTER_OTLP_HEADERS: headers,
      }),
    ).toThrow(/OTEL_EXPORTER_OTLP_ENDPOINT/);
    expect(() =>
      parseMetricsEnv({
        VERCEL_ENV: "production",
        OTEL_EXPORTER_OTLP_ENDPOINT: endpoint,
        OTEL_EXPORTER_OTLP_HEADERS: "",
      }),
    ).toThrow(/OTEL_EXPORTER_OTLP_HEADERS/);
  });

  it.each(["http://localhost:4318", "https://collector.example.com"])(
    "accepts %s as endpoint",
    (value) => {
      expect(
        parseMetricsEnv({
          VERCEL_ENV: "preview",
          OTEL_EXPORTER_OTLP_ENDPOINT: value,
          OTEL_EXPORTER_OTLP_HEADERS: undefined,
        }).endpoint,
      ).toBe(value);
    },
  );

  it.each(["not-a-url", "ftp://collector.example.com"])(
    "fails naming OTEL_EXPORTER_OTLP_ENDPOINT when it is %s",
    (value) => {
      expect(() =>
        parseMetricsEnv({
          VERCEL_ENV: "preview",
          OTEL_EXPORTER_OTLP_ENDPOINT: value,
          OTEL_EXPORTER_OTLP_HEADERS: undefined,
        }),
      ).toThrow(/OTEL_EXPORTER_OTLP_ENDPOINT/);
    },
  );

  it("never leaks the headers value in the error message", () => {
    let message = "";
    try {
      parseMetricsEnv({
        VERCEL_ENV: "production",
        OTEL_EXPORTER_OTLP_ENDPOINT: "not-a-url",
        OTEL_EXPORTER_OTLP_HEADERS: "Authorization=Basic SECRET",
      });
    } catch (error) {
      message = (error as Error).message;
    }

    expect(message).toMatch(/OTEL_EXPORTER_OTLP_ENDPOINT/);
    expect(message).not.toContain("SECRET");
  });
});
