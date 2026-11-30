/**
 * Where a confirmation link may send the learner afterwards.
 *
 * The callback route accepts a `next` parameter so a link can return the
 * learner to the page that asked them to confirm. That parameter arrives in a
 * URL from an email, which means it is attacker-controlled: without a guard,
 * `next=https://evil.example` turns Dao's own confirmation link into a trusted
 * open redirect, and the learner types a password on someone else's page.
 *
 * So the rule is narrow: only a root-relative path is allowed. No scheme, no
 * protocol-relative `//host`, no backslash (browsers read `\` as `/`), no
 * control characters, no `.`/`..` segments, and no bounce back into the
 * callback itself. Anything else becomes the default destination.
 */

export const DEFAULT_NEXT = "/dashboard";

/** A path long enough to be real, short enough not to be a payload. */
const MAX_LENGTH = 512;

function isSafeRelativePath(value: string): boolean {
  // Exactly one leading slash. `https://…` has none, `//host` has two.
  if (!value.startsWith("/") || value.startsWith("//")) return false;
  // Browsers normalise `\` to `/`, so `/\evil.example` is protocol-relative.
  if (value.includes("\\")) return false;
  // A raw control character can truncate what a browser parses.
  if (/[\u0000-\u001f\u007f]/.test(value)) return false;

  const path = value.split(/[?#]/, 1)[0] ?? "";

  // `/` alone is not a destination; and the callback must not loop.
  if (path === "/") return false;
  if (path === "/auth/callback" || path.startsWith("/auth/callback/")) return false;

  const segments = path.split("/");
  if (segments.some((segment) => segment === "." || segment === "..")) return false;

  return true;
}

/**
 * The safe destination for `next`, or `/dashboard`.
 *
 * Percent-encoding is checked too: `/%2F%2Fevil.example` and `/%2e%2e/etc`
 * would pass the literal scan but not the decoded one, so a value that changes
 * when decoded must also be safe after decoding. A value that cannot be decoded
 * at all is refused rather than guessed at.
 */
export function safeNextPath(value: string | null | undefined): string {
  if (typeof value !== "string") return DEFAULT_NEXT;

  const candidate = value.trim();
  if (!candidate || candidate.length > MAX_LENGTH) return DEFAULT_NEXT;
  if (!isSafeRelativePath(candidate)) return DEFAULT_NEXT;

  let decoded: string;
  try {
    decoded = decodeURIComponent(candidate);
  } catch {
    return DEFAULT_NEXT;
  }

  if (decoded !== candidate && !isSafeRelativePath(decoded)) return DEFAULT_NEXT;

  return candidate;
}
