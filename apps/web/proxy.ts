import type { NextRequest } from "next/server";
import { updateSession } from "./lib/supabase/proxy";

export function proxy(request: NextRequest) {
  return updateSession(request);
}

// /monitoring is the Sentry tunnel (next.config.js): it needs no session refresh.
export const config = {
  matcher: [
    "/((?!_next/static|_next/image|monitoring(?:/|$)|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)",
  ],
};
