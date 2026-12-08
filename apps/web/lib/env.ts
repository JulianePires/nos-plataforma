import { z } from "zod";

const publicEnvSchema = z.object({
  NEXT_PUBLIC_SUPABASE_URL: z.url({ protocol: /^https?$/ }),
  NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: z.string().regex(/^sb_publishable_.+/),
});

export type PublicEnv = z.infer<typeof publicEnvSchema>;

export function parsePublicEnv(
  source: Record<keyof PublicEnv, string | undefined>,
): PublicEnv {
  const result = publicEnvSchema.safeParse(source);
  if (!result.success) {
    const names = [
      ...new Set(result.error.issues.map((issue) => String(issue.path[0]))),
    ];
    throw new Error(
      `Invalid or missing environment variables: ${names.join(", ")}`,
    );
  }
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
    VERCEL_ENV: z.enum(["production", "preview", "development"]).optional(),
    // An empty value (`NEXT_PUBLIC_SENTRY_DSN=` in .env.local) means "no Sentry", like an unset one.
    NEXT_PUBLIC_SENTRY_DSN: z
      .union([z.url({ protocol: /^https$/ }), z.literal("")])
      .optional()
      .transform((dsn) => dsn || undefined),
  })
  .refine(
    (env) => env.VERCEL_ENV !== "production" || env.NEXT_PUBLIC_SENTRY_DSN,
    {
      path: ["NEXT_PUBLIC_SENTRY_DSN"],
      message: "required in production",
    },
  );

export type SentryEnv = { dsn: string | undefined; environment: string };

export function parseSentryEnv(source: {
  VERCEL_ENV: string | undefined;
  NEXT_PUBLIC_SENTRY_DSN: string | undefined;
}): SentryEnv {
  const result = sentryEnvSchema.safeParse(source);
  if (!result.success) {
    throw new Error(
      `Invalid or missing environment variables: ${String(result.error.issues[0]?.path[0])}`,
    );
  }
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
