"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import {
  flushAfterResponse,
  magicLinkResult,
  recordMagicLink,
  timed,
} from "../../lib/observability/metrics";
import { createClient } from "../../lib/supabase/server";
import { magicLinkSchema } from "./schema";

export type MagicLinkState =
  | { status: "idle" }
  | { status: "invalid"; error: string }
  | { status: "sent" };

export async function requestMagicLink(
  _previous: MagicLinkState,
  form: FormData,
): Promise<MagicLinkState> {
  flushAfterResponse();
  return timed("requestMagicLink", async () => {
    const parsed = magicLinkSchema.safeParse({ email: form.get("email") });
    if (!parsed.success) {
      recordMagicLink("invalid_email");
      return {
        status: "invalid",
        error: parsed.error.issues[0]?.message ?? "",
      };
    }

    const origin = (await headers()).get("origin");
    const supabase = await createClient();

    // Errors never reach the user: unknown users fail with otp_disabled while only existing
    // users can hit the send-frequency limit, so surfacing either would reveal who has an account.
    // The template links to {{ .RedirectTo }}, so each preview gets its own link; Supabase only
    // honours origins on its redirect allow list and falls back to the site URL otherwise.
    let error: { code?: string } | null;
    try {
      ({ error } = await supabase.auth.signInWithOtp({
        email: parsed.data.email,
        options: {
          shouldCreateUser: false,
          ...(origin && { emailRedirectTo: origin }),
        },
      }));
    } catch (thrown) {
      recordMagicLink("error");
      throw thrown;
    }
    recordMagicLink(magicLinkResult(error));

    return { status: "sent" };
  });
}

export async function signOut(): Promise<never> {
  flushAfterResponse();
  return timed("signOut", async () => {
    const supabase = await createClient();
    await supabase.auth.signOut();
    redirect("/login");
  });
}
