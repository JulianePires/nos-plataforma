import { beforeEach, describe, expect, it, vi } from "vitest";
import ConsoleLayout from "./layout";

const user = vi.hoisted((): { current: unknown } => ({ current: null }));

const metrics = vi.hoisted(() => ({
  recordAccessDenied: vi.fn(),
  flushAfterResponse: vi.fn(),
}));

vi.mock("../../lib/observability/metrics", () => metrics);

vi.mock("next/headers", () => ({
  headers: () => Promise.resolve(new Headers()),
}));

vi.mock("next/navigation", () => ({
  redirect: (url: string) => {
    throw new Error(`NEXT_REDIRECT:${url}`);
  },
}));

vi.mock("../../features/auth/queries", () => ({
  getCurrentUser: () => Promise.resolve(user.current),
}));

const render = () => ConsoleLayout({ children: null });

beforeEach(() => {
  metrics.recordAccessDenied.mockClear();
  metrics.flushAfterResponse.mockClear();
});

describe("ConsoleLayout access metrics", () => {
  it("records a role denial and flushes when a client opens the console", async () => {
    user.current = { id: "u1", role: "client", fullName: "Cliente" };

    await expect(render()).rejects.toThrow("NEXT_REDIRECT:/portal");

    expect(metrics.recordAccessDenied).toHaveBeenCalledOnce();
    expect(metrics.recordAccessDenied).toHaveBeenCalledWith(
      "console",
      "client",
    );
    expect(metrics.flushAfterResponse).toHaveBeenCalledOnce();
  });

  it("records no_session (null role) when nobody is signed in", async () => {
    user.current = null;

    await expect(render()).rejects.toThrow("NEXT_REDIRECT:/login");

    expect(metrics.recordAccessDenied).toHaveBeenCalledOnce();
    expect(metrics.recordAccessDenied).toHaveBeenCalledWith("console", null);
    expect(metrics.flushAfterResponse).toHaveBeenCalledOnce();
  });

  it("records nothing when an admin is allowed in", async () => {
    user.current = { id: "u2", role: "admin", fullName: "Ju" };

    await render();

    expect(metrics.recordAccessDenied).not.toHaveBeenCalled();
    expect(metrics.flushAfterResponse).not.toHaveBeenCalled();
  });
});
