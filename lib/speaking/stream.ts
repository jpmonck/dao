/**
 * Streaming one turn without showing the learner JSON.
 *
 * The model is asked for `{"reply":"…"}` because a schema-constrained answer is
 * easier to validate than free text, and validation is the guard rail that keeps
 * an out-of-band character off the screen. Streaming that body naively would put
 * `{"reply":"你` in front of the learner, which is worse than waiting.
 *
 * So the extraction happens here, incrementally: as chunks arrive, this module
 * walks the JSON string and hands back the reply characters that are already
 * complete. A half-received escape sequence is held back rather than guessed at,
 * because a guessed character would be emitted and then corrected — visible
 * flicker in the one place the learner is reading closely.
 *
 * `firstToken` is the first character of the sentence the learner will actually
 * read or hear. For a model turn that is the model's first character; for an
 * authored turn it is already on screen in the grade event, so it is measured
 * when the grade is sent. Nothing here measures bytes received.
 */

/** Incrementally pulls the `reply` string out of a JSON object. */
export interface ReplyStream {
  /** Feed one raw chunk. Returns the newly complete reply text, maybe empty. */
  push(chunk: string): string;
  /** Everything extracted so far, or null before `"reply"` has appeared. */
  text(): string | null;
  /** True once the closing quote has arrived. */
  closed(): boolean;
}

const KEY = /"reply"\s*:\s*"/;

function unescape(char: string): string | null {
  switch (char) {
    case "n":
      return "\n";
    case "t":
      return "\t";
    case "r":
      return "\r";
    case '"':
      return '"';
    case "\\":
      return "\\";
    case "/":
      return "/";
    default:
      // \uXXXX is not expected in a Chinese sentence; treating it as unknown
      // keeps the walk honest instead of emitting a wrong glyph.
      return null;
  }
}

export function createReplyStream(): ReplyStream {
  let buffer = "";
  /** Index in `buffer` where the reply's contents begin, or -1. */
  let start = -1;
  let cursor = 0;
  let closed = false;
  let text = "";

  return {
    push(chunk: string): string {
      if (closed) return "";
      buffer += chunk;
      let emitted = "";

      if (start < 0) {
        const match = KEY.exec(buffer);
        if (!match) return "";
        start = match.index + match[0].length;
        cursor = start;
      }

      while (cursor < buffer.length) {
        const char = buffer[cursor]!;
        if (char === '"') {
          closed = true;
          cursor += 1;
          break;
        }
        if (char === "\\") {
          // Hold the pair until both halves are here.
          if (cursor + 1 >= buffer.length) break;
          const decoded = unescape(buffer[cursor + 1]!);
          if (decoded === null) {
            closed = true;
            cursor = buffer.length;
            break;
          }
          emitted += decoded;
          cursor += 2;
          continue;
        }
        emitted += char;
        cursor += 1;
      }

      text += emitted;
      return emitted;
    },
    text(): string | null {
      return start < 0 ? null : text;
    },
    closed(): boolean {
      return closed;
    },
  };
}

/**
 * One server-sent event.
 *
 * `data` is always a single JSON line: SSE splits on newlines, so a pretty-printed
 * payload would silently become several frames.
 */
export function sseFrame(event: string, data: unknown): string {
  return `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
}

/**
 * Timing for one turn, from the server's side of the wire.
 *
 * `firstTokenMs` is the number the exit gate asks for: time from the request
 * arriving to the first character of the reply being ready to send. It excludes
 * network transit, so it measures the part this code controls.
 */
export interface TurnTiming {
  firstTokenMs: number;
  totalMs: number;
  /** `authored` when no model was consulted, `model` when one wrote the line. */
  source: "authored" | "model";
}

/** Nearest-rank percentile. Returns null for an empty sample rather than 0. */
export function percentile(samples: ReadonlyArray<number>, p: number): number | null {
  if (samples.length === 0) return null;
  const sorted = [...samples].sort((left, right) => left - right);
  const rank = Math.ceil((p / 100) * sorted.length);
  const index = Math.min(sorted.length - 1, Math.max(0, rank - 1));
  return sorted[index]!;
}
