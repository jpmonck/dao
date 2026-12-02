import { NextRequest, NextResponse } from "next/server";

import { readJsonBody } from "@/lib/api/request-body";
import { createOptionalClient } from "@/lib/supabase/server";

/**
 * Delete the signed-in learner's account.
 *
 *   DELETE /api/account   { "confirm": "<the account's email>" }
 *
 * The account exists to carry progress between devices; deleting it is the only
 * way out, and it has to actually delete. The work is done by
 * `public.delete_own_account()` (scripts/015), a `SECURITY DEFINER` function that
 * takes no argument and deletes `auth.uid()` — so this handler never holds a
 * service-role key, and a stolen session can only delete the account it already
 * controls.
 *
 * The confirmation is the email address, typed. A dialog with one "Delete"
 * button is one misclick away from losing a year of study; typing the address
 * is the same gesture as typing the name of a branch you are about to drop.
 *
 * The device's own copy is untouched: progress lives in the browser and stays
 * there. The UI says so, because "deleted my account" and "deleted my progress"
 * are different promises.
 */

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function json(body: unknown, status = 200) {
  return NextResponse.json(body, { status, headers: { "Cache-Control": "no-store" } });
}

export async function DELETE(req: NextRequest) {
  const supabase = await createOptionalClient();
  if (!supabase) {
    return json({ error: "Accounts are not installed in this build." }, 501);
  }

  // The session, not the body, decides whose account this is.
  const { data: session } = await supabase.auth.getUser();
  const user = session?.user ?? null;
  if (!user) {
    return json({ error: "Sign in first. This endpoint deletes the account it is signed into." }, 401);
  }

  const body = await readJsonBody(req);
  if (!body.ok) {
    return json({ error: "body must be a JSON object" }, body.reason === "too_large" ? 413 : 400);
  }

  const confirm = typeof body.value.confirm === "string" ? body.value.confirm.trim() : "";
  const email = user.email?.trim().toLowerCase() ?? "";
  // Phone-only accounts have no address to type. They are rare and unsupported
  // by the sign-in screens here; asking for the literal word keeps the same
  // two-step shape rather than falling back to one click.
  const expected = email.length > 0 ? email : "delete";
  if (confirm.toLowerCase() !== expected) {
    return json({ error: "The confirmation did not match this account." }, 409);
  }

  const { error } = await supabase.rpc("delete_own_account");

  if (error) {
    // A deployment that has not applied migration 015 answers 503 with the fix,
    // rather than a 500 that says nothing.
    if (/function .*delete_own_account|does not exist/i.test(error.message)) {
      return json(
        {
          error:
            "This database has no account-deletion function yet. Run pnpm db:migrate (scripts/015_delete_own_account.sql).",
        },
        503,
      );
    }
    console.error("[account] delete failed:", error.message);
    return json({ error: "The account could not be deleted. Nothing was changed." }, 500);
  }

  return json({ deleted: true });
}
