/**
 * Thresholds shared by the loop, the evidence rule and the page's progress line.
 *
 * Kept out of `lib/atlas/evidence.ts` so the browser can import them without
 * pulling the milestone graph into the client bundle.
 */

/** The practice-log point the conversation loop records under. */
export const SPEAKING_CONVERSATION_POINT = "conversation";

/**
 * speaking.survival can be passed by the loop once twelve *distinct* prompts
 * have been answered and at least 90% of them were understood on the first
 * attempt. Twelve is three loops of four; 90% is eleven of the twelve.
 *
 * This is a proxy for the milestone's own eight-minute unscripted roleplay, and
 * every record it writes says so. It is strict on purpose: a retry never counts,
 * because the loop records only the first answer to an exchange.
 */
export const SPEAKING_CONVERSATION_LINES = 12;
export const SPEAKING_CONVERSATION_PASS = 0.9;

/** Two loops before a failure is a claim rather than a bad day. */
export const SPEAKING_CONVERSATION_FAIL_LINES = 8;
export const SPEAKING_CONVERSATION_FAIL = 0.5;
