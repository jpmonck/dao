/**
 * Does this browser hold a session at all?
 *
 * The account client is the largest thing this app can download, and most
 * visitors never need it: every lesson, drill and reading works signed out,
 * with progress in this browser. Before fetching that library, ask the cheap
 * question — does a session cookie exist? — because the answer decides whether
 * there is a session to read back.
 *
 * The provider stores the session as `sb-<ref>-auth-token`, and splits large
 * tokens into numbered chunks (`…-auth-token.0`, `…-auth-token.1`). Its default
 * cookie options are `httpOnly: false` (the browser client has to read it), so
 * `document.cookie` is the right surface — but treat an unreadable/absent
 * cookie as "signed out", never as an error. An expired cookie is still just a
 * cookie: the client loads, finds no user, and the UI settles signed out.
 */
const SESSION_COOKIE = /(?:^|;\s*)sb-[^=;\s]*-auth-token(?:\.\d+)?=/;

export function hasSessionCookie(cookie?: string): boolean {
  if (typeof cookie === "string") return SESSION_COOKIE.test(cookie);
  if (typeof document === "undefined") return false;
  return SESSION_COOKIE.test(document.cookie);
}
