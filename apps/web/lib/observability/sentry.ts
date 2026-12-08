import type { Breadcrumb, Event } from "@sentry/nextjs";
import * as Sentry from "@sentry/nextjs";
import type { SentryEnv } from "../env";

// Whoever holds these signs in: token_hash (magic link), code (OAuth) and the session tokens
// Supabase puts in the URL fragment on the implicit flow.
const SECRET_PARAMS = ["token_hash", "code", "access_token", "refresh_token"];
const SECRET_HEADERS = ["cookie", "authorization"];

function scrubSearch(search: string): string {
  const params = new URLSearchParams(search);
  for (const name of SECRET_PARAMS) params.delete(name);
  return params.toString();
}

// A fragment is only treated as params when it looks like "a=b"; "#section-2" stays as is.
function scrubFragment(fragment: string): string {
  if (!fragment.includes("=")) return `#${fragment}`;
  const kept = scrubSearch(fragment);
  return kept ? `#${kept}` : "";
}

function scrubUrl(url: string): string {
  const hashAt = url.indexOf("#");
  const beforeHash = hashAt === -1 ? url : url.slice(0, hashAt);
  const fragment = hashAt === -1 ? "" : scrubFragment(url.slice(hashAt + 1));
  const queryAt = beforeHash.indexOf("?");
  if (queryAt === -1) return `${beforeHash}${fragment}`;
  const kept = scrubSearch(beforeHash.slice(queryAt + 1));
  return `${beforeHash.slice(0, queryAt)}${kept ? `?${kept}` : ""}${fragment}`;
}

type QueryString = NonNullable<Event["request"]>["query_string"];

function scrubQueryString(query: QueryString): QueryString {
  if (typeof query === "string") return scrubSearch(query);
  if (Array.isArray(query)) {
    return query.filter(([name]) => !SECRET_PARAMS.includes(name));
  }
  if (query) {
    return Object.fromEntries(
      Object.entries(query).filter(([name]) => !SECRET_PARAMS.includes(name)),
    );
  }
  return query;
}

// Breadcrumbs and span attributes (OpenTelemetry semantic conventions) that carry a URL or a query.
const URL_KEYS = ["url", "from", "to", "url.full", "http.url", "http.target"];
const QUERY_KEYS = ["url.query", "http.query"];

function scrubData<T extends Record<string, unknown>>(data: T): T {
  const overrides: Record<string, string> = {};
  for (const [key, value] of Object.entries(data)) {
    if (typeof value !== "string") continue;
    if (URL_KEYS.includes(key)) overrides[key] = scrubUrl(value);
    if (QUERY_KEYS.includes(key)) overrides[key] = scrubSearch(value);
  }
  return { ...data, ...overrides };
}

function scrubBreadcrumb(crumb: Breadcrumb): Breadcrumb {
  return crumb.data ? { ...crumb, data: scrubData(crumb.data) } : crumb;
}

// LGPD: events carry the Supabase user id only, never e-mail, name or IP.
export function scrubEvent<T extends Event>(event: T): T {
  const scrubbed: T = { ...event };

  if (event.request) {
    const request = { ...event.request };
    if (request.url) request.url = scrubUrl(request.url);
    if (request.query_string !== undefined) {
      request.query_string = scrubQueryString(request.query_string);
    }
    if (request.headers) {
      request.headers = Object.fromEntries(
        Object.entries(request.headers)
          .filter(([name]) => !SECRET_HEADERS.includes(name.toLowerCase()))
          .map(([name, value]) => [
            name,
            name.toLowerCase() === "referer" ? scrubUrl(value) : value,
          ]),
      );
    }
    // The Supabase session lives in a cookie.
    delete request.cookies;
    scrubbed.request = request;
  }

  if (typeof event.message === "string") {
    scrubbed.message = scrubText(event.message);
  }

  if (event.exception?.values) {
    scrubbed.exception = {
      ...event.exception,
      values: event.exception.values.map((value) =>
        value.value ? { ...value, value: scrubText(value.value) } : value,
      ),
    };
  }

  if (event.breadcrumbs) {
    scrubbed.breadcrumbs = event.breadcrumbs.map(scrubBreadcrumb);
  }

  const traceData = event.contexts?.trace?.data;
  if (event.contexts?.trace && traceData) {
    scrubbed.contexts = {
      ...event.contexts,
      trace: { ...event.contexts.trace, data: scrubData(traceData) },
    };
  }

  if (event.spans) {
    scrubbed.spans = event.spans.map((span) => ({
      ...span,
      data: scrubData(span.data),
    }));
  }

  if ("user" in event) {
    const id = event.user?.id;
    if (id === undefined) delete scrubbed.user;
    else scrubbed.user = { id };
  }

  return scrubbed;
}

// Shared by the browser, server and edge inits; each runtime adds its own integrations.
export function sentryOptions({ dsn, environment }: SentryEnv) {
  return {
    dsn,
    environment,
    tracesSampleRate: environment === "production" ? 0.1 : 1,
    sendDefaultPii: false,
    dataCollection: { urlQueryParams: { deny: SECRET_PARAMS } },
    enableLogs: true,
    beforeSend: scrubEvent,
    beforeSendTransaction: scrubEvent,
    beforeSendLog: scrubLog,
  };
}

export function identifyUser(id: string | null): void {
  Sentry.setUser(id ? { id } : null);
}

type Log = Parameters<NonNullable<Sentry.BrowserOptions["beforeSendLog"]>>[0];

// "_" may arrive percent-encoded (%5F) when the URL was encoded twice.
const SECRET_NAME = SECRET_PARAMS.map((name) =>
  name.replace("_", "(?:_|%5F)"),
).join("|");
const SECRET_PAIR = new RegExp(`\\b(${SECRET_NAME})=[^&#\\s"']*`, "gi");
const SECRET_JSON = new RegExp(`"(${SECRET_NAME})"\\s*:\\s*"[^"]*"`, "gi");

// Messages and logs are free text, so secrets are masked as "name=value" or JSON "name":"value".
function scrubText(text: string): string {
  return text
    .replace(SECRET_PAIR, "$1=[Filtered]")
    .replace(SECRET_JSON, '"$1":"[Filtered]"');
}

function scrubAttribute(name: string, value: unknown): unknown {
  if (SECRET_PARAMS.includes(name)) return "[Filtered]";
  return typeof value === "string" ? scrubText(value) : value;
}

export function scrubLog(log: Log): Log {
  const attributes = log.attributes
    ? Object.fromEntries(
        Object.entries(log.attributes).map(([name, value]) => [
          name,
          scrubAttribute(name, value),
        ]),
      )
    : log.attributes;
  return { ...log, message: scrubText(String(log.message)), attributes };
}
