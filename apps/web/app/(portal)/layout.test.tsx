import { beforeEach, describe, expect, it, vi } from "vitest";
import PortalLayout from "./layout";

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

const render = () => PortalLayout({ children: null });

beforeEach(() => {
  metrics.recordAccessDenied.mockClear();
  metrics.flushAfterResponse.mockClear();
});

describe("PortalLayout access metrics", () => {
  it("records no_session (null role) and flushes when nobody is signed in", async () => {
    user.current = null;

    await expect(render()).rejects.toThrow("NEXT_REDIRECT:/login");

    expect(metrics.recordAccessDenied).toHaveBeenCalledOnce();
    expect(metrics.recordAccessDenied).toHaveBeenCalledWith("portal", null);
    expect(metrics.flushAfterResponse).toHaveBeenCalledOnce();
  });

  it("records nothing when a client is allowed in", async () => {
    user.current = { id: "u3", role: "client", fullName: "Cliente" };

    await render();

    expect(metrics.recordAccessDenied).not.toHaveBeenCalled();
    expect(metrics.flushAfterResponse).not.toHaveBeenCalled();
  });
});
