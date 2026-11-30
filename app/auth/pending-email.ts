/**
 * Carrying the pending address from the sign-up form to the success screen.
 *
 * The success screen offers a resend, which needs the address the learner just
 * typed. Passing it in the URL would put a private address in the address bar,
 * the history, and any referrer header the page later sends; a module-level
 * variable would not survive the route transition. `sessionStorage` keeps it in
 * this tab, for this sign-up, and nowhere else — no log, no query string, no
 * server.
 *
 * Storage can be unavailable (private modes, embedded webviews). Every helper
 * is therefore best-effort: when it fails, the success screen falls back to an
 * empty email field the learner can type into.
 */

export const PENDING_EMAIL_KEY = "dao.auth.pending-email";

export function rememberPendingEmail(email: string): void {
  try {
    window.sessionStorage.setItem(PENDING_EMAIL_KEY, email.trim());
  } catch {
    // Nothing to do: the field on the success screen is editable.
  }
}

export function readPendingEmail(): string {
  try {
    return window.sessionStorage.getItem(PENDING_EMAIL_KEY) ?? "";
  } catch {
    return "";
  }
}

export function forgetPendingEmail(): void {
  try {
    window.sessionStorage.removeItem(PENDING_EMAIL_KEY);
  } catch {
    // See above.
  }
}
