import { withSentryConfig } from "@sentry/nextjs/config";

/** @type {import('next').NextConfig} */
const nextConfig = {
  transpilePackages: ["@nos/seixu", "@nos/pricing", "@nos/db"],
};

export default withSentryConfig(nextConfig, {
  // Build-only secrets, set in Vercel; without the token (local, CI) nothing is uploaded.
  org: process.env.SENTRY_ORG,
  project: process.env.SENTRY_PROJECT,
  authToken: process.env.SENTRY_AUTH_TOKEN,
  sourcemaps: {
    disable: !process.env.SENTRY_AUTH_TOKEN,
    deleteSourcemapsAfterUpload: true,
  },
  widenClientFileUpload: true,
  // Same-origin route so ad blockers do not drop browser events; proxy.ts skips it.
  tunnelRoute: "/monitoring",
  silent: !process.env.CI,
  telemetry: false,
});
