import { z } from "zod";

// Names only, never values: some variables carry secrets (the Grafana token in the OTLP headers).
function envError(error: z.ZodError): Error {
  const names = [
    ...new Set(error.issues.map((issue) => String(issue.path[0]))),
  ];
  return new Error(
    `Invalid or missing environment variables: ${names.join(", ")}`,
  );
}

// An empty value (`NAME=` in the local env file) means "not configured", like an unset one.
const emptyAsUnset = <T extends z.ZodType>(schema: T) =>
  z
    .union([schema, z.literal("")])
    .optional()
    .transform((value) => value || undefined);

const vercelEnv = z.enum(["production", "preview", "development"]).optional();

function requiredInProduction<Name extends string>(names: readonly Name[]) {
  return (
    env: { VERCEL_ENV?: string | undefined } & Partial<Record<Name, unknown>>,
    ctx: z.RefinementCtx,
  ) => {
    if (env.VERCEL_ENV !== "production") return;
    for (const name of names) {
      if (!env[name]) {
        ctx.addIssue({
          code: "custom",
          path: [name],
          message: "required in production",
        });
      }
    }
  };
}

const publicEnvSchema = z.object({
  NEXT_PUBLIC_SUPABASE_URL: z.url({ protocol: /^https?$/ }),
  NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: z.string().regex(/^sb_publishable_.+/),
});

export type PublicEnv = z.infer<typeof publicEnvSchema>;

export function parsePublicEnv(
  source: Record<keyof PublicEnv, string | undefined>,
): PublicEnv {
  const result = publicEnvSchema.safeParse(source);
  if (!result.success) throw envError(result.error);
  return result.data;
}

export function getPublicEnv(): PublicEnv {
  // Next.js only inlines NEXT_PUBLIC_* into the browser bundle when each variable is read by its literal name.
  return parsePublicEnv({
    NEXT_PUBLIC_SUPABASE_URL: process.env.NEXT_PUBLIC_SUPABASE_URL,
    NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY:
      process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
  });
}

const sentryEnvSchema = z
  .object({
    VERCEL_ENV: vercelEnv,
    NEXT_PUBLIC_SENTRY_DSN: emptyAsUnset(z.url({ protocol: /^https$/ })),
  })
  .superRefine(requiredInProduction(["NEXT_PUBLIC_SENTRY_DSN"]));

export type SentryEnv = { dsn: string | undefined; environment: string };

export function parseSentryEnv(source: {
  VERCEL_ENV: string | undefined;
  NEXT_PUBLIC_SENTRY_DSN: string | undefined;
}): SentryEnv {
  const result = sentryEnvSchema.safeParse(source);
  if (!result.success) throw envError(result.error);
  return {
    dsn: result.data.NEXT_PUBLIC_SENTRY_DSN,
    environment: result.data.VERCEL_ENV ?? "development",
  };
}

// The browser has no VERCEL_ENV; Vercel exposes the same value as NEXT_PUBLIC_VERCEL_ENV.
export function getSentryEnv(): SentryEnv {
  return parseSentryEnv({
    VERCEL_ENV: process.env.VERCEL_ENV ?? process.env.NEXT_PUBLIC_VERCEL_ENV,
    NEXT_PUBLIC_SENTRY_DSN: process.env.NEXT_PUBLIC_SENTRY_DSN,
  });
}

const metricsEnvSchema = z
  .object({
    VERCEL_ENV: vercelEnv,
    OTEL_EXPORTER_OTLP_ENDPOINT: emptyAsUnset(z.url({ protocol: /^https?$/ })),
    OTEL_EXPORTER_OTLP_HEADERS: emptyAsUnset(z.string()),
  })
  .superRefine((env, ctx) => {
    // The headers carry the Grafana token; plain http would expose it on the wire.
    if (
      env.VERCEL_ENV === "production" &&
      env.OTEL_EXPORTER_OTLP_ENDPOINT?.startsWith("http:")
    ) {
      ctx.addIssue({
        code: "custom",
        path: ["OTEL_EXPORTER_OTLP_ENDPOINT"],
        message: "must use https in production",
      });
    }
  })
  .superRefine(
    requiredInProduction([
      "OTEL_EXPORTER_OTLP_ENDPOINT",
      "OTEL_EXPORTER_OTLP_HEADERS",
    ]),
  );

export type MetricsEnv = { endpoint: string | undefined; environment: string };

export function parseMetricsEnv(source: {
  VERCEL_ENV: string | undefined;
  OTEL_EXPORTER_OTLP_ENDPOINT: string | undefined;
  OTEL_EXPORTER_OTLP_HEADERS: string | undefined;
}): MetricsEnv {
  const result = metricsEnvSchema.safeParse(source);
  if (!result.success) throw envError(result.error);
  return {
    endpoint: result.data.OTEL_EXPORTER_OTLP_ENDPOINT,
    environment: result.data.VERCEL_ENV ?? "development",
  };
}

// Server only: the OTLP exporter reads the same variables itself when it sends.
export function getMetricsEnv(): MetricsEnv {
  return parseMetricsEnv({
    VERCEL_ENV: process.env.VERCEL_ENV,
    OTEL_EXPORTER_OTLP_ENDPOINT: process.env.OTEL_EXPORTER_OTLP_ENDPOINT,
    OTEL_EXPORTER_OTLP_HEADERS: process.env.OTEL_EXPORTER_OTLP_HEADERS,
  });
}
