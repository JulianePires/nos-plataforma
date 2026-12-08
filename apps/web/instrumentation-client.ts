import * as Sentry from "@sentry/nextjs";
import { getSentryEnv, type SentryEnv } from "./lib/env";
import { sentryOptions } from "./lib/observability/sentry";

// The server validates the env strictly (register() fails); a bad value must not break the page.
function sentryEnv(): SentryEnv | undefined {
  try {
    return getSentryEnv();
  } catch {
    return undefined;
  }
}

const env = sentryEnv();

if (env?.dsn) {
  Sentry.init({
    ...sentryOptions(env),
    integrations: [
      Sentry.replayIntegration({
        maskAllText: true,
        maskAllInputs: true,
        blockAllMedia: true,
      }),
    ],
    replaysSessionSampleRate: 0,
    replaysOnErrorSampleRate: 1,
  });
}

export const onRouterTransitionStart = Sentry.captureRouterTransitionStart;
