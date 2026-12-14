import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, it } from "node:test";

/**
 * The audio renderer must not be able to hang.
 *
 * `pnpm audio:generate` walks ~14,000 clips. Each one that already exists is
 * cheap except for two blocking steps: an ffprobe call to read its duration and
 * the synthesis fetch for a missing one. A blocking call without a deadline
 * does not fail, it waits, and the pool never finishes.
 *
 * This has already cost a night: forty-eight renders were found alive the next
 * morning at 0% CPU, eight hours old, all waiting on `execFileSync("ffprobe")`
 * for a file whose duration would never arrive. Each one was also holding the
 * manifest, so whichever finished last would have overwritten the others.
 *
 * Two rules, checked against the source because the failure is "no timeout",
 * which no behavioural test can observe without waiting forever:
 *
 *   1. No synchronous child process call in the renderer without a timeout.
 *   2. The synthesis client keeps its `AbortSignal.timeout` on every fetch.
 */

const ROOT = new URL("../..", import.meta.url).pathname;
const RENDERER = join(ROOT, "scripts/generate-audio.ts");
const SYNTH = join(ROOT, "lib/audio/tts.ts");

function blockingCallsWithoutTimeout(source: string): string[] {
  const offenders: string[] = [];
  // Match the call and its argument list up to the first statement end. Options
  // are passed as the third argument object, so a timeout lives inside it.
  const pattern = /\b(execFileSync|execSync|spawnSync)\s*\(([\s\S]{0,600}?)\)\s*;/g;
  for (const match of source.matchAll(pattern)) {
    const [, name, args] = match;
    if (!/\btimeout\s*:/.test(args ?? "")) {
      offenders.push(`${name}: ${(match[0] ?? "").slice(0, 80).replace(/\s+/g, " ")}`);
    }
  }
  return offenders;
}

describe("audio generation cannot hang", () => {
  it("gives every blocking child process a deadline", () => {
    const source = readFileSync(RENDERER, "utf8");
    assert.deepEqual(blockingCallsWithoutTimeout(source), []);
  });

  it("gives every synthesis fetch a deadline", () => {
    const source = readFileSync(SYNTH, "utf8");
    const fetches = source.match(/\bfetch\s*\(/g) ?? [];
    const timeouts = source.match(/AbortSignal\.timeout\s*\(/g) ?? [];
    assert.ok(fetches.length > 0, "expected the synthesis client to fetch");
    assert.ok(
      timeouts.length >= fetches.length,
      `${fetches.length} fetches but only ${timeouts.length} deadlines`,
    );
  });
});
