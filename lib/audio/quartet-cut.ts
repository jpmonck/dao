/**
 * Cut a spoken four-tone list into four syllable clips.
 *
 * The tone-voice corpus asks a learner "which tone?" about one syllable. Azure's
 * zh-CN voices do not reliably realise a citation tone on a bare, phrase-final
 * character: measured on `妈/麻/马/骂`, Xiaochen and Yunjian return four
 * near-identical falling contours, and no male voice returns a level T1 or a
 * dipping T3. The same syllable spoken *mid-phrase* keeps its contour.
 *
 * So `scripts/generate-tone-voices.ts` asks for the whole quartet once —
 * `妈，麻，马，骂。` — and slices it here. That also guarantees the four clips of
 * a quartet come from one recording: same voice, same level, same room, and the
 * only thing that changes between them is the tone.
 *
 * Pure: no filesystem, no ffmpeg, no network. The caller decodes and encodes.
 */

const FRAME_MS = 10;
const HOP_MS = 5;
/** No syllable is shorter than this, so a boundary closer than this is wrong. */
const MIN_SYLLABLE_MS = 90;
/** Below this fraction of the clip's own peak, a frame is padding, not speech. */
const LOCAL_FLOOR = 0.15;

export interface QuartetCut {
  /** First sample kept. */
  from: number;
  /** One past the last sample kept. */
  to: number;
}

function rmsFrames(samples: Float32Array, sampleRate: number): number[] {
  const frame = Math.max(1, Math.round((FRAME_MS / 1000) * sampleRate));
  const hop = Math.max(1, Math.round((HOP_MS / 1000) * sampleRate));
  const frames: number[] = [];
  for (let start = 0; start + frame <= samples.length; start += hop) {
    let sum = 0;
    for (let index = 0; index < frame; index += 1) {
      const value = samples[start + index];
      sum += value * value;
    }
    frames.push(Math.sqrt(sum / frame));
  }
  return frames;
}

/**
 * Split `samples` into `count` syllable clips, or null when the audio does not
 * contain that many separable syllables.
 *
 * Boundaries are the quietest frames of the gaps — for a comma-separated list
 * that is the pause itself. Each clip is then trimmed to its own voiced core so
 * it starts on the syllable instead of on room tone.
 */
export function cutQuartet(
  samples: Float32Array,
  sampleRate: number,
  count = 4,
): QuartetCut[] | null {
  if (count < 2 || samples.length < sampleRate * 0.2) return null;
  const frames = rmsFrames(samples, sampleRate);
  if (frames.length < count * 4) return null;
  const hop = Math.max(1, Math.round((HOP_MS / 1000) * sampleRate));
  const frame = Math.max(1, Math.round((FRAME_MS / 1000) * sampleRate));
  const peak = Math.max(...frames);
  if (peak < 1e-6) return null;

  const minGap = Math.max(2, Math.round(MIN_SYLLABLE_MS / HOP_MS));

  // Search inside the voiced span only. A clip that ends with a long tail of
  // room tone would otherwise pull the last boundary into that silence, so the
  // final "syllable" would be an empty segment and the real last one would be
  // glued to its neighbour.
  const audible = frames.map((value) => value >= peak * 0.02);
  const firstLoud = audible.indexOf(true);
  const lastLoud = audible.lastIndexOf(true);
  if (firstLoud < 0 || lastLoud - firstLoud < minGap * 2) return null;
  const start = firstLoud;
  const end = lastLoud + 1;

  // Candidate boundaries: local minima of the envelope, cheapest first. Pauses
  // sit at minima, so the three deepest widely-spaced minima are the three
  // boundaries. Taking them by rank (rather than per-window) handles uneven
  // syllable lengths, which an even split does not.
  const raw: number[] = [];
  for (let index = start + minGap; index < end - minGap; index += 1) {
    if (frames[index] <= frames[index - 1] && frames[index] <= frames[index + 1]) {
      raw.push(index);
    }
  }
  // A flat pause is a plateau of equal minima, not one minimum: collapse each
  // run to its middle so one 250 ms pause cannot fill the whole candidate list
  // and starve the later pauses of slots.
  const minima: number[] = [];
  for (let index = 0; index < raw.length; index += 1) {
    const runStart = index;
    while (index + 1 < raw.length && raw[index + 1] === raw[index] + 1) index += 1;
    minima.push(raw[Math.floor((runStart + index) / 2)]);
  }
  minima.sort((a, b) => frames[a] - frames[b] || a - b);
  // The 64 quietest minima, put back in time order so a partial prefix is
  // always a left-to-right partition and spacing can be checked incrementally.
  const candidates = minima.slice(0, 64).sort((a, b) => a - b);

  // No syllable is more than twice the average length. Without this the three
  // deepest minima of a flat silence are all in the same pause, and the "four
  // clips" are three slivers of silence.
  const maxLen = Math.round(((end - start) / count) * 2);

  const loudest = (left: number, right: number): number => {
    let value = 0;
    for (let index = left; index < right; index += 1) {
      if (frames[index] > value) value = frames[index];
    }
    return value;
  };
  // Every part must contain speech. Without this the three deepest minima of a
  // flat silence can all fall in one pause, and a "clip" is 90 ms of nothing.
  const floor = peak * 0.15;

  const best: { value: number[] | null } = { value: null };
  let bestScore = Infinity;
  const pick = (prefix: number[], from: number): void => {
    if (prefix.length === count - 1) {
      if (end - prefix[prefix.length - 1] > maxLen) return;
      if (loudest(prefix[prefix.length - 1], end) < floor) return;
      const score = prefix.reduce((total, index) => total + frames[index], 0);
      if (score < bestScore) {
        bestScore = score;
        best.value = [...prefix];
      }
      return;
    }
    for (let index = from; index < candidates.length; index += 1) {
      const boundary = candidates[index];
      const previous = prefix.length > 0 ? prefix[prefix.length - 1] : start;
      if (boundary - previous < minGap || boundary - previous > maxLen) continue;
      if (end - boundary < minGap * (count - prefix.length)) continue;
      if (loudest(previous, boundary) < floor) continue;
      prefix.push(boundary);
      pick(prefix, index + 1);
      prefix.pop();
    }
  };
  pick([], 0);
  if (!best.value) return null;
  const chosen = best.value;

  const cuts: QuartetCut[] = [];
  const edges = [start, ...[...chosen].sort((a, b) => a - b), end];
  for (let index = 0; index < count; index += 1) {
    const left = edges[index];
    const right = edges[index + 1];
    const localPeak = Math.max(...frames.slice(left, right));
    if (localPeak <= peak * 0.02) return null;
    let from = left;
    let to = right;
    while (from < right && frames[from] < localPeak * LOCAL_FLOOR) from += 1;
    while (to > from && frames[to - 1] < localPeak * LOCAL_FLOOR) to -= 1;
    if ((to - from) * HOP_MS < MIN_SYLLABLE_MS) return null;
    const pad = Math.round(0.02 * sampleRate);
    cuts.push({
      from: Math.max(0, from * hop - pad),
      to: Math.min(samples.length, (to - 1) * hop + frame + pad),
    });
  }
  return cuts;
}

/**
 * Trim leading and trailing room tone from one clip, or null when nothing
 * voiced is left.
 *
 * A cut quartet piece is trimmed by `cutQuartet` because the list supplies its
 * own edges. A whole word has no cut, so the synthesiser's padding is whatever
 * it chose: measured on these voices, roughly 0.2 s before and 0.9 s after a
 * two-syllable word. Left in, the learner hears the prompt and then waits — and
 * the file is three times the size it needs to be.
 *
 * The same 15% of local peak threshold as the cut, so both paths agree on where
 * speech starts.
 */
export function trimToVoiced(
  samples: Float32Array,
  sampleRate: number,
): QuartetCut | null {
  if (samples.length === 0) return null;
  const frames = rmsFrames(samples, sampleRate);
  if (frames.length === 0) return null;
  const peak = Math.max(...frames);
  if (peak < 1e-6) return null;

  const hop = Math.max(1, Math.round((HOP_MS / 1000) * sampleRate));
  const frame = Math.max(1, Math.round((FRAME_MS / 1000) * sampleRate));
  const floor = peak * LOCAL_FLOOR;

  let from = frames.findIndex((value) => value >= floor);
  let to = frames.length - 1 - [...frames].reverse().findIndex((value) => value >= floor);
  if (from < 0 || to < from) return null;

  // A 20 ms pad keeps the attack and release from being clipped off, which
  // would click.
  const pad = Math.round(0.02 * sampleRate);
  return {
    from: Math.max(0, from * hop - pad),
    to: Math.min(samples.length, (to - 1) * hop + frame + pad),
  };
}

/** 16-bit mono WAV. Browser-safe: no `Buffer`, no `node:` imports. */
export function encodeWavPcm16(samples: Float32Array, sampleRate: number): Uint8Array {
  const bytes = 44 + samples.length * 2;
  const view = new DataView(new ArrayBuffer(bytes));
  const ascii = (offset: number, text: string) => {
    for (let index = 0; index < text.length; index += 1) {
      view.setUint8(offset + index, text.charCodeAt(index));
    }
  };
  ascii(0, "RIFF");
  view.setUint32(4, bytes - 8, true);
  ascii(8, "WAVE");
  ascii(12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  ascii(36, "data");
  view.setUint32(40, samples.length * 2, true);
  for (let index = 0; index < samples.length; index += 1) {
    const value = Math.max(-1, Math.min(1, samples[index]));
    view.setInt16(44 + index * 2, Math.round(value * 32767), true);
  }
  return new Uint8Array(view.buffer);
}
