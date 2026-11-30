/**
 * The learner's own pitch range, measured once so a tone score means something.
 *
 * A tone is a shape *inside* a range. Without knowing where a learner's range
 * sits, the only thing left to compare is the shape of one utterance after
 * centring it on its own median — which deletes the level that separates 妈 from
 * 马. That is why the citation tier was stuck at 65% on the old clips and why
 * the speaker-space model needs a bootstrap before it can grade anything.
 *
 * The bootstrap is the calibration drill the plan already named: the learner
 * says 妈麻马骂 once, and those four tones span almost the whole usable range
 * (T1 at the top, T3 at the bottom, T2 and T4 crossing it). Everything needed
 * afterwards is `lowSt`, `highSt` and the Hz those numbers are relative to.
 *
 * Stored in `localStorage` under `CALIBRATION_KEY`. Nothing leaves the device:
 * this is four numbers derived from a recording, not the recording.
 */
import { toSemitones } from "./tone-scorer";
import { speakerSpaceFromContours, type SpeakerSpace } from "./speaker-space";

export interface VoiceCalibration {
  /** The learner's median F0 in Hz; every semitone below is relative to it. */
  referenceHz: number;
  lowSt: number;
  highSt: number;
  /** Milliseconds since the epoch, so the UI can show the age. */
  takenAt: number;
  /** How many syllables the range was measured from. */
  syllables: number;
}

export const CALIBRATION_KEY = "dao.tone.calibration.v1";

/**
 * Four syllables, because the drill is 妈麻马骂. Fewer would be a guess about
 * the range, and the range is the entire point.
 */
export const MIN_CALIBRATION_SYLLABLES = 4;

/**
 * A take whose whole range is under this is almost certainly a mumble at one
 * pitch. Scoring on it would stretch a few semitones across the whole Chao space
 * and turn noise into confident grades, so it is refused instead.
 */
export const MIN_CALIBRATION_SPAN_ST = 6;

/** Sanity bounds used when re-reading stored values. */
const MIN_HZ = 60;
const MAX_HZ = 500;
const MAX_SPAN_ST = 30;

function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)];
}

/**
 * Build a calibration from one take of 妈麻马骂, given as one Hz contour per
 * syllable.
 *
 * Returns `null` when the take cannot support a range: too few usable
 * syllables, too little pitch movement, or a boring monotone.
 */
export function buildVoiceCalibration(
  contoursHz: ReadonlyArray<ReadonlyArray<number>>,
  takenAt = Date.now(),
): VoiceCalibration | null {
  const usable = contoursHz
    .map((contour) => contour.filter((hz) => Number.isFinite(hz) && hz > 0))
    .filter((contour) => contour.length >= 3);
  if (usable.length < MIN_CALIBRATION_SYLLABLES) return null;

  // The reference is the learner's own median, so the stored space describes
  // their voice and not the absolute pitch of the room.
  const referenceHz = median(usable.flat());
  if (referenceHz < MIN_HZ || referenceHz > MAX_HZ) return null;

  const semitones = usable.map((contour) => toSemitones(contour, referenceHz));
  const space = speakerSpaceFromContours(semitones);
  if (!space) return null;
  if (space.highSt - space.lowSt < MIN_CALIBRATION_SPAN_ST) return null;

  return {
    referenceHz,
    lowSt: space.lowSt,
    highSt: space.highSt,
    takenAt,
    syllables: usable.length,
  };
}

/** The speaker space a stored calibration describes. */
export function spaceFromCalibration(calibration: VoiceCalibration): SpeakerSpace {
  return { lowSt: calibration.lowSt, highSt: calibration.highSt, source: "reference" };
}

/** How wide the measured range is, in semitones. */
export function calibrationSpanSt(calibration: VoiceCalibration): number {
  return calibration.highSt - calibration.lowSt;
}

/**
 * Validate a value read back from storage.
 *
 * `localStorage` is user-editable and survives deploys, so a stored shape is
 * treated as untrusted input rather than as a fact.
 */
export function parseVoiceCalibration(value: unknown): VoiceCalibration | null {
  if (typeof value !== "object" || value === null) return null;
  const record = value as Record<string, unknown>;
  const referenceHz = Number(record.referenceHz);
  const lowSt = Number(record.lowSt);
  const highSt = Number(record.highSt);
  const takenAt = Number(record.takenAt);
  const syllables = Number(record.syllables);

  if (!Number.isFinite(referenceHz) || referenceHz < MIN_HZ || referenceHz > MAX_HZ) return null;
  if (!Number.isFinite(lowSt) || !Number.isFinite(highSt)) return null;
  const span = highSt - lowSt;
  if (span < MIN_CALIBRATION_SPAN_ST || span > MAX_SPAN_ST) return null;
  if (!Number.isFinite(syllables) || syllables < MIN_CALIBRATION_SYLLABLES) return null;
  if (!Number.isFinite(takenAt) || takenAt <= 0) return null;

  return { referenceHz, lowSt, highSt, takenAt, syllables };
}

/** Read a calibration from storage, tolerating absent or corrupt values. */
export function readVoiceCalibration(storage: Pick<Storage, "getItem"> | null): VoiceCalibration | null {
  if (!storage) return null;
  try {
    const raw = storage.getItem(CALIBRATION_KEY);
    if (!raw) return null;
    return parseVoiceCalibration(JSON.parse(raw));
  } catch {
    return null;
  }
}

export interface CalibrationWrite {
  /** False when this browser refused to keep (or clear) the range. */
  saved: boolean;
}

export function writeVoiceCalibration(
  storage: Pick<Storage, "setItem" | "removeItem"> | null,
  calibration: VoiceCalibration | null,
): CalibrationWrite {
  if (!storage) return { saved: false };
  try {
    if (calibration) storage.setItem(CALIBRATION_KEY, JSON.stringify(calibration));
    else storage.removeItem(CALIBRATION_KEY);
    return { saved: true };
  } catch {
    // Private mode and quota errors are not worth failing a drill over.
    return { saved: false };
  }
}
