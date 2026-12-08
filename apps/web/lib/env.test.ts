import { afterEach, describe, expect, it, vi } from "vitest";
import { getPublicEnv, parsePublicEnv, parseSentryEnv } from "./env";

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
