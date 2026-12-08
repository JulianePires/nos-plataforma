import type { Breadcrumb, Event } from "@sentry/nextjs";
import * as Sentry from "@sentry/nextjs";
import type { SentryEnv } from "../env";

// token_hash (magic link) and code (OAuth) are one-time credentials: whoever holds them signs in.
const SECRET_PARAMS = ["token_hash", "code"];

function scrubSearch(search: string): string {
  const params = new URLSearchParams(search);
  for (const name of SECRET_PARAMS) params.delete(name);
  return params.toString();
}

function scrubUrl(url: string): string {
  const hashAt = url.indexOf("#");
  const beforeHash = hashAt === -1 ? url : url.slice(0, hashAt);
  const hash = hashAt === -1 ? "" : url.slice(hashAt);
  const queryAt = beforeHash.indexOf("?");
  if (queryAt === -1) return url;
  const kept = scrubSearch(beforeHash.slice(queryAt + 1));
  return `${beforeHash.slice(0, queryAt)}${kept ? `?${kept}` : ""}${hash}`;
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
        Object.entries(request.headers).map(([name, value]) => [
          name,
          name.toLowerCase() === "referer" ? scrubUrl(value) : value,
        ]),
      );
    }
    scrubbed.request = request;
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

// Logs skip beforeSend and are free text, so secrets are masked wherever "name=value" shows up.
function scrubText(text: string): string {
  return text.replace(/\b(token_hash|code)=[^&#\s"']*/g, "$1=[Filtered]");
}

export function scrubLog(log: Log): Log {
  const attributes = log.attributes
    ? Object.fromEntries(
        Object.entries(log.attributes).map(([name, value]) => [
          name,
          typeof value === "string" ? scrubText(value) : value,
        ]),
      )
    : log.attributes;
  return { ...log, message: scrubText(String(log.message)), attributes };
}
