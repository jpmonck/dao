/**
 * What to tell a learner when the account service does not answer.
 *
 * Accounts only carry progress between devices; they never unlock material.
 * So an unreachable Supabase project must not surface the transport's own
 * words ("Load failed", "Failed to fetch", "ECONNREFUSED") as if the learner
 * had done something wrong. The honest sentence names the condition and says
 * where their work still lives — in this browser.
 *
 * The distinction this module exists for is the one a raw `catch` erases:
 * a wrong password is a real answer from a reachable server and must still say
 * so, while a rejected `fetch` means there was no server to answer at all.
 */

import { isUnreachableError } from "@/lib/net/transport";

export { isUnreachableError };

export type AuthSurface = "sign-up" | "login" | "reset";

export const ACCOUNTS_UNAVAILABLE: Record<AuthSurface, string> = {
  "sign-up":
    "Accounts are temporarily unavailable. Your progress is saved in this browser — you can keep studying and sign up later to carry it to other devices.",
  login:
    "Accounts are temporarily unavailable. Your progress is saved in this browser — you can keep studying and log in later to carry it to other devices.",
  reset:
    "Accounts are temporarily unavailable, so a reset link cannot be sent right now. Your progress is still in this browser, and your existing password still works once the account service answers again.",
};

export function accountsUnavailableMessage(surface: AuthSurface): string {
  return ACCOUNTS_UNAVAILABLE[surface];
}

/**
 * A backstop, not the normal path.
 *
 * A dead host usually rejects in about a tenth of a second (measured against
 * the configured project), and that rejection is what reaches the learner. But
 * a resolver that black-holes DNS can leave `fetch` pending for half a minute,
 * so the submit handler races the request against this deadline and treats
 * expiry as "no answer".
 *
 * The number is set by the other slow case, which is not a failure at all: a
 * Supabase project that was paused boots Postgres and GoTrue on the first
 * request, and that cold start takes tens of seconds while every later request
 * answers in ~50 ms. Four seconds was inside that boot window, so a login that
 * would have succeeded was reported as "accounts are temporarily unavailable".
 * Fifteen seconds leaves room for a cold project to finish without leaving a
 * learner on a dead spinner: the pages now show a pending label immediately and
 * a "waking up" line after `SLOW_HINT_MS` (4 s), and a genuinely dead host
 * still rejects in ~0.1 s, so the fast-fail case stays fast.
 */
export const AUTH_DEADLINE_MS = 15000;

export class AuthDeadlineError extends Error {
  constructor() {
    super("The account service did not answer in time.");
    this.name = "AuthDeadlineError";
  }
}

/**
 * Resolve with `work`, or reject with `AuthDeadlineError` once `ms` passes.
 *
 * The underlying request is not aborted: aborting a sign-up that may already
 * have created an account is worse than letting it finish quietly.
 */
export function withDeadline<T>(
  work: Promise<T>,
  ms: number = AUTH_DEADLINE_MS,
): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer: ReturnType<typeof setTimeout> = setTimeout(() => {
      reject(new AuthDeadlineError());
    }, ms);

    work.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (reason: unknown) => {
        clearTimeout(timer);
        reject(reason);
      },
    );
  });
}

interface ErrorLike {
  name?: unknown;
  message?: unknown;
  code?: unknown;
  status?: unknown;
  response?: unknown;
  isAxiosError?: unknown;
  cause?: unknown;
}

function asErrorLike(error: unknown): ErrorLike {
  return error !== null && typeof error === "object" ? (error as ErrorLike) : {};
}

function textOf(value: unknown): string {
  return typeof value === "string" ? value : "";
}

/**
 * Did the request fail before anything answered?
 *
 * The detector moved to `lib/net/transport.ts` so the study path can use the
 * same answer without importing the account copy. It is re-exported above, so
 * every existing `isUnreachableError` import keeps working.
 */

function statusOf(error: unknown): number | null {
  const status = asErrorLike(error).status;
  return typeof status === "number" && Number.isFinite(status) ? status : null;
}

const AUTH_MESSAGE_OVERRIDES: Array<[RegExp, string]> = [
  [/invalid login credentials/i, "Email or password is incorrect."],
  [/email not confirmed/i, "Check your email to confirm your account before logging in."],
  [
    /user already registered|already been registered/i,
    "An account already exists for this email. Log in instead.",
  ],
  [
    /email \(address\)? ?already confirmed|already confirmed/i,
    "This email address is already confirmed. Log in instead.",
  ],
  // Supabase's built-in mailer is rate-limited per project, not per learner, so
  // a resend can be refused even when this learner has only asked once. The
  // provider's wording ("email rate limit exceeded", "you can only request
  // this after 42 seconds") is not a sentence for a learner; this is.
  [
    /email rate limit exceeded|over_email_send_rate_limit|for security purposes.*only request this after|rate limit/i,
    "Too many confirmation emails have been sent from this site recently. Its mailer allows only a handful an hour, so please wait before trying again — the earlier email may still arrive, including in spam.",
  ],
  // `validation_failed` for a malformed address, which the reset form can reach
  // because it submits what was typed rather than trusting the browser's
  // `type="email"` check alone.
  [
    /unable to validate email|invalid email|email address.*invalid format/i,
    "That does not look like an email address. Check it and try again.",
  ],
];

/**
 * The site's own mailer is broken.
 *
 * A project with no SMTP configured does not fail the request softly: sign-up
 * answers `500 {"error_code":"unexpected_failure","msg":"Error sending
 * confirmation email"}`. Treating that as "accounts are temporarily
 * unavailable" is a lie twice over — the account service answered, and the
 * confirmation email will never arrive, not just late. The learner can still
 * study; that is what the sentence says, and it promises no delivery.
 */
export const MAILER_UNAVAILABLE =
  "This site can't send confirmation email right now. Your progress is still saved in this browser — you can keep studying and confirm your address later.";

/**
 * A 5xx whose message is about sending mail, and only that.
 *
 * "Error sending confirmation email" is the live shape; the others are the
 * provider's neighbouring wordings. A bare "Internal server error" or a 5xx
 * with no message stays "unavailable", because that is a different failure.
 */
const MAILER_FAILURE_MESSAGE =
  /(?:error|failed|could not|unable)\s+(?:to\s+)?send[^.]*\be-?mail\b|e-?mail[^.]*\b(?:could not|failed to|cannot|can't)\s+be\s+sent|\bsmtp\b/i;

export interface AuthFailure {
  /** True when there was no answer to show; the caller should say so calmly. */
  unreachable: boolean;
  /** True when the site's mailer could not send, not the account service. */
  mailer: boolean;
  /** Learner-facing text. Never the transport's own message. */
  message: string;
}

/**
 * Turn anything thrown by an auth call into copy that is true.
 *
 * Only a 4xx answer from an auth endpoint — a real, server-authored rejection
 * such as a wrong password — is passed through. A rejected `fetch`, a timeout
 * and a shapeless throw become the calm "temporarily unavailable" sentence, so
 * no transport string can reach JSX.
 *
 * A 5xx is normally also "unavailable", with one narrow exception: when its
 * message is about sending mail, the account service is up and only the
 * mailer is broken (`MAILER_UNAVAILABLE`). Everything else 5xx stays
 * unavailable — this must not become "any 500 means the mailer".
 */
export function describeAuthFailure(
  error: unknown,
  surface: AuthSurface,
): AuthFailure {
  const unavailableMessage = accountsUnavailableMessage(surface);

  if (isUnreachableError(error)) {
    return { unreachable: true, mailer: false, message: unavailableMessage };
  }

  const own = textOf(asErrorLike(error).message).trim();
  const status = statusOf(error);
  const isAuthRejection =
    own.length > 0 && status !== null && status >= 400 && status < 500;
  const isServerError =
    own.length > 0 && status !== null && status >= 500 && status < 600;

  if (isServerError && MAILER_FAILURE_MESSAGE.test(own)) {
    return { unreachable: false, mailer: true, message: MAILER_UNAVAILABLE };
  }

  if (!isAuthRejection) {
    return { unreachable: true, mailer: false, message: unavailableMessage };
  }

  for (const [pattern, copy] of AUTH_MESSAGE_OVERRIDES) {
    if (pattern.test(own)) return { unreachable: false, mailer: false, message: copy };
  }

  return { unreachable: false, mailer: false, message: own };
}
