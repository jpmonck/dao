/**
 * Did a request fail before any server answered, and what should we say?
 *
 * The account pages learned this the hard way: a paused Supabase project makes
 * every call reject at the transport layer, and WebKit's "Load failed" and
 * Chromium's "Failed to fetch" are not sentences about a learner's work. The
 * same is true on the study path — a lesson completion, a marked paper, a
 * character search — so the detector lives here, neutral, and every surface
 * uses it instead of copying a caught error's words into JSX.
 *
 * `app/auth/auth-error.ts` re-exports `isUnreachableError`; its sentences are
 * unchanged. This module only owns the question "was there an answer at all?"
 * and the honest copy for surfaces whose failure is not about an account.
 */

interface ErrorLike {
  name?: unknown;
  message?: unknown;
  code?: unknown;
  status?: unknown;
  response?: unknown;
  isAxiosError?: unknown;
  cause?: unknown;
}

const TRANSPORT_CODES = new Set([
  "ECONNREFUSED",
  "ECONNRESET",
  "ETIMEDOUT",
  "ENOTFOUND",
  "EAI_AGAIN",
  "EHOSTUNREACH",
  "ENETUNREACH",
  "UND_ERR_CONNECT_TIMEOUT",
  "UND_ERR_SOCKET",
  "ERR_NETWORK",
  "ERR_INTERNET_DISCONNECTED",
  "ERR_NAME_NOT_RESOLVED",
  "ERR_CONNECTION_REFUSED",
  "ERR_CONNECTION_TIMED_OUT",
]);

const TRANSPORT_MESSAGE =
  /load failed|failed to fetch|fetch failed|network ?error|network request failed|networkerror when attempting to fetch resource|connection refused|connection reset|network is unreachable|internet connection appears to be offline|timed out|timeout of \d+\s*ms exceeded|econnrefused|econnreset|etimedout|enotfound|eai_again|ehostunreach|enetunreach|und_err_connect_timeout|err_name_not_resolved|err_connection_refused|err_internet_disconnected/i;

function asErrorLike(error: unknown): ErrorLike {
  return error !== null && typeof error === "object" ? (error as ErrorLike) : {};
}

function textOf(value: unknown): string {
  return typeof value === "string" ? value : "";
}

/**
 * Did the request fail before anything answered?
 *
 * Recognises the shapes a rejected `fetch` actually arrives in across runtimes:
 * WebKit's `TypeError: Load failed`, Chromium's `TypeError: Failed to fetch`,
 * Node's `fetch failed` with an `ECONNREFUSED`/`ENOTFOUND` cause, an axios
 * `NetworkError`, and Supabase's `AuthRetryableFetchError` (status 0, which is
 * the absence of an answer, not a rejection). It deliberately does not look at
 * `status`: a 400 is an answer.
 */
export function isUnreachableError(error: unknown): boolean {
  if (error === null || error === undefined) return false;

  if (typeof error === "string") return TRANSPORT_MESSAGE.test(error);

  const shape = asErrorLike(error);
  // The auth deadline is a local timer expiring because nothing answered. Any
  // deadline-shaped error means the same thing for copy purposes.
  if (/DeadlineError$/.test(textOf(shape.name))) return true;

  const code = textOf(shape.code).toUpperCase();
  if (code && TRANSPORT_CODES.has(code)) return true;

  const message = textOf(shape.message);
  if (message && TRANSPORT_MESSAGE.test(message)) return true;

  const name = textOf(shape.name);
  if (/^(?:AuthRetryableFetchError|NetworkError|AxiosError)$/i.test(name) && !shape.response) {
    return true;
  }
  if (shape.isAxiosError === true && !shape.response) return true;

  // Node's fetch wraps the real failure in `cause`.
  if (shape.cause && shape.cause !== error) return isUnreachableError(shape.cause);

  return false;
}

/**
 * The surfaces that render a request failure.
 *
 * Each sentence says only what the surface actually knows: public content
 * failed to load and can be retried, a timed paper's answers are already kept
 * in this browser, or a lesson is already saved locally. None of them promises
 * that a failed call succeeded, and none is account-flavoured.
 */
export type FailureSurface =
  | "lesson-sync"
  | "lesson-attempt"
  | "exam-marking"
  | "character-search"
  | "listening-set"
  | "tone-set"
  | "placement-set";

export interface FailureCopy {
  /** Nothing answered: the service could not be reached. */
  unreachable: string;
  /** The service answered, but the request did not succeed. */
  answered: string;
}

export const FAILURE_COPY: Record<FailureSurface, FailureCopy> = {
  "lesson-sync": {
    unreachable:
      "This lesson is saved in this browser, but the copy for your account didn't go through because the account service couldn't be reached. It won't follow you to another device unless you save it again while signed in.",
    answered:
      "This lesson is saved in this browser, but the copy for your account didn't go through. It won't follow you to another device unless you save it again while signed in.",
  },
  "lesson-attempt": {
    unreachable:
      "This attempt is saved in this browser, but the copy for your account didn't go through because the account service couldn't be reached. It won't follow you to another device unless you save it again while signed in.",
    answered:
      "This attempt is saved in this browser, but the copy for your account didn't go through. It won't follow you to another device unless you save it again while signed in.",
  },
  "exam-marking": {
    unreachable:
      "The paper couldn't be marked because the marking service didn't answer. Your answers are kept in this browser — try marking again; you don't need to sit the paper again.",
    answered:
      "The paper couldn't be marked just now. Your answers are kept in this browser — try marking again; you don't need to sit the paper again.",
  },
  "character-search": {
    unreachable:
      "The character search didn't load because the search service couldn't be reached. Try again in a moment.",
    answered: "The character search didn't load. Try again in a moment.",
  },
  "listening-set": {
    unreachable:
      "A new listening set didn't load because the drill service couldn't be reached. The set you were on is still here — try again when you're ready.",
    answered:
      "A new listening set didn't load. The set you were on is still here — try again when you're ready.",
  },
  "tone-set": {
    unreachable:
      "A new tone-pair drill didn't load because the drill service couldn't be reached. The drill you were on is still here — try again when you're ready.",
    answered:
      "A new tone-pair drill didn't load. The drill you were on is still here — try again when you're ready.",
  },
  "placement-set": {
    unreachable:
      "A new placement test didn't load because the test service couldn't be reached. The test you were on is still here — try again when you're ready.",
    answered:
      "A new placement test didn't load. The test you were on is still here — try again when you're ready.",
  },
};

/**
 * Classify a failed request and return the sentence for that surface.
 *
 * Pass the caught value. A `null` error (a non-OK response with no throw) is
 * an answer, not a transport failure, so it takes the `answered` copy.
 */
export function describeFailure(surface: FailureSurface, error: unknown): string {
  return isUnreachableError(error) ? FAILURE_COPY[surface].unreachable : FAILURE_COPY[surface].answered;
}

/** Used only when the local write itself failed; the claim above would be false. */
export const LESSON_NOT_SAVED =
  "The lesson could not be saved in this browser, and the account copy didn't go through either. Try completing it again; the rest of the lesson still works.";

export const LESSON_ATTEMPT_NOT_SAVED =
  "The attempt could not be saved in this browser, and the account copy didn't go through either. Try again; the rest of the lesson still works.";
