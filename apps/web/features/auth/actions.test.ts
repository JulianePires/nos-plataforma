import { beforeEach, describe, expect, it, vi } from "vitest";
import { requestMagicLink, signOut } from "./actions";

const auth = vi.hoisted(() => ({
  signInWithOtp: vi.fn(),
  signOut: vi.fn(),
}));

const redirect = vi.hoisted(() =>
  vi.fn((url: string) => {
    throw new Error(`NEXT_REDIRECT:${url}`);
  }),
);

vi.mock("next/navigation", () => ({ redirect }));

const metrics = vi.hoisted(() => ({
  recordMagicLink: vi.fn(),
  flushAfterResponse: vi.fn(),
  timed: vi.fn((_action: string, fn: () => Promise<unknown>) => fn()),
}));

vi.mock("../../lib/observability/metrics", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../lib/observability/metrics")>()),
  ...metrics,
}));

vi.mock("../../lib/supabase/server", () => ({
  createClient: () => Promise.resolve({ auth }),
}));

const requestHeaders = vi.hoisted(() => ({ current: new Headers() }));

vi.mock("next/headers", () => ({
  headers: () => Promise.resolve(requestHeaders.current),
}));

function formWith(email: string) {
  const form = new FormData();
  form.set("email", email);
  return form;
}

beforeEach(() => {
  metrics.recordMagicLink.mockClear();
  metrics.flushAfterResponse.mockClear();
  metrics.timed.mockClear();
  requestHeaders.current = new Headers({ origin: "https://preview.nos.dev" });
  auth.signInWithOtp.mockReset();
  auth.signInWithOtp.mockResolvedValue({ data: {}, error: null });
});

describe("requestMagicLink", () => {
  it("sends the link to an existing user without creating accounts", async () => {
    const state = await requestMagicLink(
      { status: "idle" },
      formWith("cliente@nos.local"),
    );

    expect(state).toEqual({ status: "sent" });
    expect(auth.signInWithOtp).toHaveBeenCalledWith({
      email: "cliente@nos.local",
      options: {
        shouldCreateUser: false,
        emailRedirectTo: "https://preview.nos.dev",
      },
    });
  });

  it("lets Supabase fall back to the site URL when the origin is missing", async () => {
    requestHeaders.current = new Headers();

    await requestMagicLink({ status: "idle" }, formWith("cliente@nos.local"));

    expect(auth.signInWithOtp).toHaveBeenCalledWith({
      email: "cliente@nos.local",
      options: { shouldCreateUser: false },
    });
  });

  it.each([
    ["an unknown e-mail", "otp_disabled", 422],
    ["the send-frequency limit", "over_email_send_rate_limit", 429],
    ["the per-IP limit", "over_request_rate_limit", 429],
  ])(
    "answers %s exactly like a successful send",
    async (_case, code, status) => {
      auth.signInWithOtp.mockResolvedValue({
        data: {},
        error: { code, status },
      });

      const state = await requestMagicLink(
        { status: "idle" },
        formWith("ninguem@exemplo.com"),
      );

      expect(state).toEqual({ status: "sent" });
    },
  );

  it("returns the field error and sends nothing for an invalid e-mail", async () => {
    const state = await requestMagicLink(
      { status: "idle" },
      formWith("nao-e-email"),
    );

    expect(state).toEqual({
      status: "invalid",
      error: "Informe um e-mail válido.",
    });
    expect(auth.signInWithOtp).not.toHaveBeenCalled();
  });
});

describe("requestMagicLink metrics", () => {
  const ask = (email: string) =>
    requestMagicLink({ status: "idle" }, formWith(email));

  it("records invalid_email once for an invalid e-mail", async () => {
    await ask("nao-e-email");

    expect(metrics.recordMagicLink).toHaveBeenCalledOnce();
    expect(metrics.recordMagicLink).toHaveBeenCalledWith("invalid_email");
  });

  it("records sent once when Supabase accepts the request", async () => {
    await ask("cliente@nos.local");

    expect(metrics.recordMagicLink).toHaveBeenCalledOnce();
    expect(metrics.recordMagicLink).toHaveBeenCalledWith("sent");
  });

  it("records rate_limited when the send-frequency limit is hit", async () => {
    auth.signInWithOtp.mockResolvedValue({
      data: {},
      error: { code: "over_email_send_rate_limit", status: 429 },
    });

    await ask("cliente@nos.local");

    expect(metrics.recordMagicLink).toHaveBeenCalledOnce();
    expect(metrics.recordMagicLink).toHaveBeenCalledWith("rate_limited");
  });

  it("records sent for an unknown e-mail (otp_disabled)", async () => {
    auth.signInWithOtp.mockResolvedValue({
      data: {},
      error: { code: "otp_disabled", status: 422 },
    });

    await ask("ninguem@exemplo.com");

    expect(metrics.recordMagicLink).toHaveBeenCalledOnce();
    expect(metrics.recordMagicLink).toHaveBeenCalledWith("sent");
  });

  it("records error and still answers sent for an unexpected Supabase failure", async () => {
    auth.signInWithOtp.mockResolvedValue({
      data: {},
      error: { code: "unexpected_failure", status: 500 },
    });

    const state = await ask("cliente@nos.local");

    expect(state).toEqual({ status: "sent" });
    expect(metrics.recordMagicLink).toHaveBeenCalledOnce();
    expect(metrics.recordMagicLink).toHaveBeenCalledWith("error");
  });

  it("records error and rethrows when signInWithOtp rejects", async () => {
    const boom = new Error("network");
    auth.signInWithOtp.mockRejectedValue(boom);

    await expect(ask("cliente@nos.local")).rejects.toBe(boom);

    expect(metrics.recordMagicLink).toHaveBeenCalledOnce();
    expect(metrics.recordMagicLink).toHaveBeenCalledWith("error");
  });

  it("runs inside timed with the action name and flushes after the response", async () => {
    await ask("cliente@nos.local");

    expect(metrics.timed).toHaveBeenCalledOnce();
    expect(metrics.timed.mock.calls[0]?.[0]).toBe("requestMagicLink");
    expect(metrics.flushAfterResponse).toHaveBeenCalledOnce();
  });
});

describe("signOut metrics", () => {
  it("runs inside timed with the action name and flushes after the response", async () => {
    auth.signOut.mockResolvedValue({ error: null });

    await expect(signOut()).rejects.toThrow("NEXT_REDIRECT:/login");

    expect(metrics.timed).toHaveBeenCalledOnce();
    expect(metrics.timed.mock.calls[0]?.[0]).toBe("signOut");
    expect(metrics.flushAfterResponse).toHaveBeenCalledOnce();
  });
});

describe("signOut", () => {
  it("ends the session and sends the user to /login", async () => {
    auth.signOut.mockResolvedValue({ error: null });

    await expect(signOut()).rejects.toThrow("NEXT_REDIRECT:/login");
    expect(auth.signOut).toHaveBeenCalledOnce();
  });
});
