import type { Event } from "@sentry/nextjs";
import { describe, expect, it } from "vitest";
import { scrubEvent, scrubLog, sentryOptions } from "./sentry";

describe("scrubEvent", () => {
  it("removes token_hash and code from the request, keeping other params", () => {
    const event: Event = {
      request: {
        url: "https://app.nos.dev/auth/confirm?token_hash=secret&type=email&next=%2Fportal",
        query_string: "token_hash=secret&type=email&next=%2Fportal",
        headers: {
          Referer: "https://app.nos.dev/auth/callback?code=abc&state=1",
          "User-Agent": "test",
        },
      },
    };

    expect(scrubEvent(event).request).toEqual({
      url: "https://app.nos.dev/auth/confirm?type=email&next=%2Fportal",
      query_string: "type=email&next=%2Fportal",
      headers: {
        Referer: "https://app.nos.dev/auth/callback?state=1",
        "User-Agent": "test",
      },
    });
  });

  it("handles query_string as pairs and as an object", () => {
    expect(
      scrubEvent({
        request: {
          query_string: [
            ["code", "abc"],
            ["aba", "1"],
          ],
        },
      }).request.query_string,
    ).toEqual([["aba", "1"]]);
    expect(
      scrubEvent({ request: { query_string: { token_hash: "x", aba: "1" } } })
        .request.query_string,
    ).toEqual({ aba: "1" });
  });

  it("scrubs URLs in breadcrumbs", () => {
    const event = scrubEvent({
      breadcrumbs: [
        {
          category: "navigation",
          data: {
            from: "/auth/confirm?token_hash=secret",
            to: "/portal",
          },
        },
        { category: "fetch", data: { url: "https://x.dev/a?code=1&b=2" } },
      ],
    });

    expect(event.breadcrumbs.map((crumb) => crumb.data)).toEqual([
      { from: "/auth/confirm", to: "/portal" },
      { url: "https://x.dev/a?b=2" },
    ]);
  });

  it("keeps only the user id", () => {
    expect(
      scrubEvent({
        user: {
          id: "user-1",
          email: "cliente@nos.local",
          username: "Cliente",
          ip_address: "203.0.113.7",
        },
      }).user,
    ).toEqual({ id: "user-1" });
    expect(scrubEvent({ user: { email: "x@y.z" } }).user).toBeUndefined();
  });

  it("keeps everything after a second ? or # in the URL", () => {
    expect(
      scrubEvent({ request: { url: "/a?b=1?c=2&code=x#h#i" } }).request.url,
    ).toBe("/a?b=1%3Fc%3D2#h#i");
  });

  it("leaves an event without URLs or user untouched", () => {
    expect(scrubEvent({ message: "boom" })).toEqual({ message: "boom" });
  });
});

describe("sentryOptions", () => {
  it.each([
    ["production", 0.1],
    ["preview", 1],
  ])(
    "samples %s traces at %d, without default PII and with logs",
    (environment, rate) => {
      const options = sentryOptions({
        dsn: "https://k@o1.ingest.sentry.io/1",
        environment,
      });

      expect(options).toMatchObject({
        environment,
        tracesSampleRate: rate,
        sendDefaultPii: false,
        enableLogs: true,
      });
      expect(options.beforeSend).toBe(scrubEvent);
    },
  );

  // The SDK filters URLs it collects itself (e.g. contexts.nextjs.request_path) before beforeSend runs.
  it("denies token_hash and code in URLs the SDK collects", () => {
    const options = sentryOptions({
      dsn: "https://k@o1.ingest.sentry.io/1",
      environment: "preview",
    });

    expect(options.dataCollection).toEqual({
      urlQueryParams: {
        deny: ["token_hash", "code", "access_token", "refresh_token"],
      },
    });
  });
});

describe("scrubEvent on transactions", () => {
  it("removes token_hash and code from span attributes", () => {
    const event = scrubEvent({
      type: "transaction",
      contexts: {
        trace: {
          trace_id: "t",
          span_id: "s",
          data: {
            "url.full":
              "https://app.nos.dev/auth/confirm?token_hash=secret&type=email",
            "http.target": "/auth/callback?code=abc&state=1",
            "url.query": "?code=abc&state=1",
            "http.query": "token_hash=secret",
            "http.method": "GET",
          },
        },
      },
      spans: [
        {
          span_id: "c",
          trace_id: "t",
          start_timestamp: 0,
          data: { "http.url": "https://x.dev/a?code=1&b=2", "db.system": "pg" },
        },
      ],
    });

    expect(event.contexts.trace.data).toEqual({
      "url.full": "https://app.nos.dev/auth/confirm?type=email",
      "http.target": "/auth/callback?state=1",
      "url.query": "state=1",
      "http.query": "",
      "http.method": "GET",
    });
    expect(event.spans[0]?.data).toEqual({
      "http.url": "https://x.dev/a?b=2",
      "db.system": "pg",
    });
  });
});

describe("scrubLog", () => {
  it("filters token_hash and code in the message and string attributes", () => {
    expect(
      scrubLog({
        level: "error",
        message: "failed GET /auth/confirm?token_hash=secret&type=email",
        attributes: { url: "/auth/callback?code=abc", status: 500 },
      }),
    ).toEqual({
      level: "error",
      message: "failed GET /auth/confirm?token_hash=[Filtered]&type=email",
      attributes: { url: "/auth/callback?code=[Filtered]", status: 500 },
    });
  });

  it("is wired as beforeSendLog", () => {
    expect(
      sentryOptions({
        dsn: "https://k@o1.ingest.sentry.io/1",
        environment: "preview",
      }).beforeSendLog,
    ).toBe(scrubLog);
  });
});

describe("scrubEvent credentials outside the query string", () => {
  it("drops Cookie and Authorization headers and request cookies", () => {
    const request = scrubEvent({
      request: {
        headers: {
          Cookie: "sb-ref-auth-token=secret",
          authorization: "Bearer secret",
          "User-Agent": "test",
        },
        cookies: { "sb-ref-auth-token": "secret" },
      },
    }).request;

    expect(request).toEqual({ headers: { "User-Agent": "test" } });
  });

  it("scrubs secret params in the URL fragment", () => {
    expect(
      scrubEvent({
        request: {
          url: "/portal#access_token=a&refresh_token=b&type=magiclink",
        },
      }).request.url,
    ).toBe("/portal#type=magiclink");
    expect(
      scrubEvent({ request: { url: "/docs#section-2" } }).request.url,
    ).toBe("/docs#section-2");
  });

  it("filters URLs inside the message and exception values", () => {
    const event = scrubEvent({
      message: "fetch failed: /auth/confirm?token_hash=secret",
      exception: {
        values: [{ type: "Error", value: "bad redirect /cb?code=abc&x=1" }],
      },
    });

    expect(event.message).toBe(
      "fetch failed: /auth/confirm?token_hash=[Filtered]",
    );
    expect(event.exception.values[0]?.value).toBe(
      "bad redirect /cb?code=[Filtered]&x=1",
    );
  });
});

describe("scrubLog credentials in other shapes", () => {
  it("filters attributes named after a secret", () => {
    expect(
      scrubLog({
        level: "warn",
        message: "callback",
        attributes: { code: "abc", token_hash: "secret", step: 2 },
      }).attributes,
    ).toEqual({ code: "[Filtered]", token_hash: "[Filtered]", step: 2 });
  });

  it("filters JSON and percent-encoded forms in text", () => {
    expect(
      scrubLog({
        level: "error",
        message: '{"code":"abc","next":"/portal"} /cb?token%5Fhash=secret',
      }).message,
    ).toBe(
      '{"code":"[Filtered]","next":"/portal"} /cb?token%5Fhash=[Filtered]',
    );
  });
});
