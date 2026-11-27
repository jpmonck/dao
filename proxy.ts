import { updateSession } from "@/lib/supabase/middleware";
import { type NextRequest } from "next/server";

/**
 * Next 16 renamed the `middleware` file convention to `proxy`. The body is
 * unchanged: refresh the Supabase session cookie and gate `/dashboard`. With
 * Supabase unconfigured (the account-free product) this passes through.
 */
export function proxy(request: NextRequest) {
  return updateSession(request);
}

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)",
  ],
};
