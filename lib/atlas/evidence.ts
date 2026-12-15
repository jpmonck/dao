/**
 * Milestone evidence.
 *
 * The atlas is the product's spine, but a spine that never advances is a
 * diagram. This is the missing half: what the learner has actually demonstrated,
 * where it came from, and when.
 *
 * Two rules, because this module is where the app could start lying:
 *
 * 1. Evidence is either *measured* or *self-reported*, and the record says
 *    which. A measured record carries the numbers it came from. A self-reported
 *    record is still evidence — a tutor session you know you passed is real —
 *    but it never pretends to be a test.
 * 2. The latest record wins. Passing something and then failing it is a
 *    regression, not a completed milestone; failing and then passing is a fix.
 *
 * Storage is the browser, like every other account-free surface. When accounts
 * arrive, this is the state that gets migrated, not rebuilt.
 */

import {
  READING_FAIL,
  READING_MIN_CHARS,
  READING_PASS,
  READING_POINT,
  READING_QUESTIONS,
  readingAllowanceMs,
  readingSittingTooFast,
} from "@/lib/reading/passage-shared";
import {
  ESSAY_FAIL,
  ESSAY_PASS,
  ESSAY_POINT,
  ESSAY_QUESTIONS,
} from "@/lib/reading/essays-shared";
import {
  IDIOM_FAIL,
  IDIOM_ITEMS,
  IDIOM_POINT,
} from "@/lib/culture/idioms-shared";
import {
  FAST_FAIL_RATIO,
  FAST_PASS_RATIO,
  FAST_POINT,
  FAST_SEGMENTS,
} from "@/lib/listening/fast-shared";
import {
  REPORT_FAIL,
  REPORT_PASS,
  REPORT_POINT,
  REPORT_QUESTIONS,
} from "@/lib/reading/reports-shared";
import {
  PODCAST_FAIL,
  PODCAST_PASS,
  PODCAST_POINT,
  PODCAST_QUESTIONS,
} from "@/lib/listening/podcast-shared";
import {
  PROSE_CHAR_FAIL,
  PROSE_CHAR_PASS,
  PROSE_CHAR_QUESTIONS,
  PROSE_POINT,
  PROSE_WORD_FAIL,
  PROSE_WORD_PASS,
  PROSE_WORD_QUESTIONS,
} from "@/lib/reading/prose-shared";
import {
  NEWS_CHAR_QUESTIONS,
  NEWS_POINT,
  NEWS_WORD_QUESTIONS,
  newsVerdict,
} from "@/lib/reading/news-shared";
import {
  SPEAKING_CONVERSATION_FAIL,
  SPEAKING_CONVERSATION_FAIL_LINES,
  SPEAKING_CONVERSATION_LINES,
  SPEAKING_CONVERSATION_PASS,
  SPEAKING_CONVERSATION_POINT,
} from "@/lib/speaking/constants";
import { isLearned, PASSES_TO_LEARN, type WritingProgress } from "@/lib/writing/curriculum";
import type { Milestone } from "./graph";
import { MILESTONES } from "./milestones";
import {
  CHAR_DECOMPOSE_ITEMS,
  CHAR_DECOMPOSE_PASS,
  CHAR_READ_ITEMS,
  CHAR_READ_PASS,
  CHAR_DECOMPOSE_POINT,
  CHAR_READ_POINT,
  pointAccuracy,
  distinctProgress,
  vocabEstimate,
  VOCAB_FAIL,
  VOCAB_LEVELS,
  VOCAB_PASS,
  scriptProgress,
  type PracticeAttempt,
  type VocabLevel,
} from "@/lib/drills/local-log";

export const ATLAS_EVIDENCE_KEY = "dao.atlas.evidence.v1";
const MAX_RECORDS = 500;

export type EvidenceSource =
  | "tone-drill"
  | "tone-voices-drill"
  | "listening-drill"
  | "grammar-drill"
  | "dictation-drill"
  | "handwriting"
  | "character-drill"
  | "vocabulary-drill"
  | "speaking-drill"
  | "reading-drill"
  | "review"
  | "lesson"
  | "tutor"
  | "mock-exam"
  | "self";

export type EvidenceStatus = "passed" | "failed";

export interface EvidenceRecord {
  milestoneId: string;
  status: EvidenceStatus;
  /** ISO timestamp. */
  at: string;
  source: EvidenceSource;
  /** What justified it, in the learner's terms. Always present. */
  measurement: string;
}

const SOURCES: readonly EvidenceSource[] = [
  "tone-drill",
  "tone-voices-drill",
  "listening-drill",
  "grammar-drill",
  "dictation-drill",
  "handwriting",
  "character-drill",
  "vocabulary-drill",
  "speaking-drill",
  "reading-drill",
  "review",
  "lesson",
  "tutor",
  "mock-exam",
  "self",
];

function isSource(value: unknown): value is EvidenceSource {
  return typeof value === "string" && (SOURCES as readonly string[]).includes(value);
}

function parseRecord(value: unknown): EvidenceRecord | null {
  if (typeof value !== "object" || value === null) return null;
  const record = value as Record<string, unknown>;
  if (typeof record.milestoneId !== "string" || record.milestoneId.length === 0) return null;
  if (record.status !== "passed" && record.status !== "failed") return null;
  if (typeof record.at !== "string" || Number.isNaN(Date.parse(record.at))) return null;
  if (!isSource(record.source)) return null;
  if (typeof record.measurement !== "string" || record.measurement.length === 0) return null;

  return {
    milestoneId: record.milestoneId,
    status: record.status,
    at: record.at,
    source: record.source,
    measurement: record.measurement.slice(0, 240),
  };
}

function storageOf(explicit?: Storage): Storage | null {
  if (explicit) return explicit;
  if (typeof window === "undefined") return null;
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

/** Parse a raw store, dropping anything malformed. Never throws. */
export function parseEvidence(raw: string | null): EvidenceRecord[] {
  if (!raw) return [];
  let value: unknown;
  try {
    value = JSON.parse(raw);
  } catch {
    return [];
  }
  if (!Array.isArray(value)) return [];
  return value
    .map(parseRecord)
    .filter((record): record is EvidenceRecord => record !== null);
}

export function readEvidence(storage?: Storage): EvidenceRecord[] {
  const store = storageOf(storage);
  if (!store) return [];
  try {
    return parseEvidence(store.getItem(ATLAS_EVIDENCE_KEY));
  } catch {
    return [];
  }
}

/**
 * Append a record. History is kept, capped; resolution happens on read so that
 * "why did this clear?" stays answerable after the fact.
 */
export function recordEvidence(
  record: Omit<EvidenceRecord, "at"> & { at?: string },
  storage?: Storage,
): EvidenceRecord[] {
  const store = storageOf(storage);
  const clean = parseRecord({
    ...record,
    at: record.at ?? new Date().toISOString(),
  });
  if (!store || !clean) return readEvidence(storage);
  const next = [...readEvidence(storage), clean].slice(-MAX_RECORDS);
  try {
    store.setItem(ATLAS_EVIDENCE_KEY, JSON.stringify(next));
  } catch {
    // A blocked quota must not break a lesson.
  }
  return next;
}

export function clearEvidence(storage?: Storage): void {
  const store = storageOf(storage);
  if (!store) return;
  try {
    store.removeItem(ATLAS_EVIDENCE_KEY);
  } catch {
    // Ignore.
  }
}

// ---------------------------------------------------------------------------
// Reading completion
// ---------------------------------------------------------------------------

/**
 * Finishing a graded reading item is evidence of the input loop, and it is the
 * one reading event the browser can honestly record without a comprehension
 * question set: the learner opened a text measured at 95%+ coverage for their
 * band and read it through.
 *
 * It is deliberately not filed under `reading.sentences`. That milestone's bar
 * is 300 characters in four minutes with 90% comprehension, which the timed
 * passage drill measures; letting a 70-character notice pass it would make the
 * drill's evidence meaningless. `reading.input` states the smaller thing that
 * actually happened.
 *
 * Idempotent by exact measurement: finishing the same item at the same band
 * twice appends nothing the second time, so the record count is a count of
 * reading, not of button presses.
 */
export const READING_INPUT_MILESTONE = "reading.input";

export interface ReadingCompletion {
  itemId: string;
  title: string;
  /** The band the item was read at. */
  band: number;
  /** Measured coverage ratio for that band, 0–1. */
  coverage: number;
  /** Chinese characters in the item. */
  characters: number;
}

function readingMeasurement(completion: ReadingCompletion): string {
  const percent = (completion.coverage * 100).toFixed(1);
  return `Finished "${completion.title}" (${completion.itemId}): ${completion.characters} characters at ${percent}% measured coverage for HSK ${completion.band}.`;
}

/** The record for this item, if the learner has finished it before. */
export function recordedReadingCompletion(
  itemId: string,
  storage?: Storage,
): EvidenceRecord | null {
  return (
    readEvidence(storage).find(
      (record) =>
        record.milestoneId === READING_INPUT_MILESTONE &&
        record.measurement.includes(`(${itemId})`),
    ) ?? null
  );
}

/** Record one finished reading item. Safe to call twice for the same sitting. */
export function recordReadingCompletion(
  completion: ReadingCompletion,
  storage?: Storage,
): EvidenceRecord[] {
  const measurement = readingMeasurement(completion);
  const existing = readEvidence(storage);
  if (
    existing.some(
      (record) =>
        record.milestoneId === READING_INPUT_MILESTONE && record.measurement === measurement,
    )
  ) {
    return existing;
  }
  return recordEvidence(
    {
      milestoneId: "reading.input",
      status: "passed",
      source: "reading-drill",
      measurement,
    },
    storage,
  );
}

// ---------------------------------------------------------------------------
// Mock exams
// ---------------------------------------------------------------------------

/**
 * `exam.mock` asks for a full, timed sitting at the 60% pass mark. A completed
 * paper that scores below 60% is recorded as a failure, never as a pass: the
 * milestone is the capability, not the button press.
 *
 * Idempotent by attempt id: the result page can be reloaded and the same
 * sitting appends nothing the second time.
 */
export const EXAM_MOCK_MILESTONE = "exam.mock";

export interface MockExamCompletion {
  attemptId: string;
  paperId: string;
  band: number;
  points: number;
  maxPoints: number;
  share: number;
  passed: boolean;
  /** Seconds actually spent, including time burned after a reload. */
  seconds: number;
  at?: string;
}

function mockExamMeasurement(completion: MockExamCompletion): string {
  const percent = Math.round(completion.share * 100);
  return `Completed ${completion.paperId} in one sitting: ${completion.points} of ${completion.maxPoints} (${percent}%), ${
    completion.passed ? "at or above" : "below"
  } the 60% pass mark. ${completion.seconds}s against the section clocks. Attempt ${completion.attemptId}.`;
}

export function recordMockExamCompletion(
  completion: MockExamCompletion,
  storage?: Storage,
): EvidenceRecord[] {
  const measurement = mockExamMeasurement(completion);
  const existing = readEvidence(storage);
  if (
    existing.some(
      (record) =>
        record.milestoneId === EXAM_MOCK_MILESTONE && record.measurement === measurement,
    )
  ) {
    return existing;
  }
  return recordEvidence(
    {
      // Literal on purpose: the atlas evidence-coverage test scans these to
      // prove every rule names a milestone that exists.
      milestoneId: "exam.mock",
      status: completion.passed ? "passed" : "failed",
      source: "mock-exam",
      measurement,
      at: completion.at,
    },
    storage,
  );
}

/** Latest record per milestone. Ties break towards the later entry. */
export function resolveEvidence(
  records: ReadonlyArray<EvidenceRecord>,
): Map<string, EvidenceRecord> {
  const latest = new Map<string, EvidenceRecord>();
  for (const record of records) {
    const current = latest.get(record.milestoneId);
    if (!current) {
      latest.set(record.milestoneId, record);
      continue;
    }
    const incoming = Date.parse(record.at);
    const existing = Date.parse(current.at);
    // `>=` so that two records written in the same millisecond still resolve to
    // the one appended last, which is what "latest" means here.
    if (incoming >= existing) latest.set(record.milestoneId, record);
  }
  return latest;
}

export interface AtlasStanding {
  passed: ReadonlySet<string>;
  /** Milestones whose latest evidence is a failure. These drive repair. */
  failed: string[];
  latest: ReadonlyMap<string, EvidenceRecord>;
  cleared: number;
  total: number;
  /** Cleared count per domain, for the progress view. */
  byDomain: Record<string, { cleared: number; total: number }>;
}

/**
 * Reduce raw records to the planner's inputs. Records for unknown milestones are
 * ignored rather than counted: a renamed milestone must not inflate the score.
 */
export function standingOf(
  records: ReadonlyArray<EvidenceRecord>,
  milestones: Milestone[] = MILESTONES,
): AtlasStanding {
  const latest = resolveEvidence(records);
  const passed = new Set<string>();
  const failed: string[] = [];
  const byDomain: Record<string, { cleared: number; total: number }> = {};

  for (const milestone of milestones) {
    const row = byDomain[milestone.domain] ?? { cleared: 0, total: 0 };
    row.total += 1;
    byDomain[milestone.domain] = row;

    const record = latest.get(milestone.id);
    if (!record) continue;
    if (record.status === "passed") {
      passed.add(milestone.id);
      row.cleared += 1;
    } else {
      failed.push(milestone.id);
    }
  }

  return {
    passed,
    failed,
    latest,
    cleared: passed.size,
    total: milestones.length,
    byDomain,
  };
}

// ---------------------------------------------------------------------------
// Measured signals
// ---------------------------------------------------------------------------

/**
 * A signal is not evidence until it is decisive. Between these bounds, the
 * learner is still mid-milestone and the honest answer is "not yet".
 */
interface Threshold {
  pass: number;
  fail: number;
  minAttempts: number;
}

const TONE_ISOLATED: Threshold = { pass: 0.8, fail: 0.55, minAttempts: 30 };

/**
 * sound.tones-talkers asks for 80%+ on *4-option* tone identification across at
 * least six unfamiliar talkers. Both halves are checked.
 *
 * Four options puts chance at 25%, so 80% is a long way from guessing, and 45%
 * is close enough to it to call the contrast unheard. The talker count is a
 * separate gate: 24 perfect trials on one voice is a different claim from 24
 * across six, and only the log can tell them apart.
 *
 * Twenty-four trials is the whole screen, not proof — it is four tones x six
 * voices, which is the smallest set that can show every voice more than once.
 */
const TONES_TALKERS_POINT = "tones.talkers";
const TONES_TALKERS_PASS = 0.8;
const TONES_TALKERS_FAIL = 0.45;
const TONES_TALKERS_ITEMS = 24;
const TONES_TALKERS_VOICES = 6;
const LISTENING_SLOW: Threshold = { pass: 0.8, fail: 0.55, minAttempts: 20 };

/**
 * What each lexicon milestone actually asks for, in its own words.
 *
 * A failure record that ended "the milestone's own bar is not a word count" was
 * true of four levels and vague about all four. Naming the bar makes the record
 * say what is still missing rather than only what the sample was.
 */
const LEXICON_BAR: Record<VocabLevel, string> = {
  500: "recognising 90% of the five hundred in reading",
  1500: "sustaining a three-minute conversation",
  4000: "95% coverage of a graded news article, plus twenty collocations used correctly",
  9000: "98% coverage of a long-form essay, plus sixty chengyu recognised in context",
  20000: "tracing an essay's classical allusions to their source texts",
};
/** Grammar items are harder to guess than a two-way tone choice, so 20 items is enough. */
const GRAMMAR_ITEMS = 20;

/**
 * writing.type asks for 150 characters typed from dictation. Character counts
 * are the unit, not items: one long line is not the same as one short one, and
 * a boolean per item would erase that.
 */
const DICTATION_CHARACTERS = 150;
const DICTATION_PASS = 0.8;
const DICTATION_FAIL = 0.5;

/**
 * Character recognition is a typed reading plus a four-option sense, so chance
 * is around 10%: a rate below this is not "nearly there", it is guessing.
 */
const CHAR_READ_FAIL = 0.6;
/** Two four-option questions on a decomposition, so chance is nearer 25%. */
const CHAR_DECOMPOSE_FAIL = 0.5;

/**
 * speaking.survival asks for an eight-minute roleplay with a stranger.
 *
 * The drill reads authored lines aloud and asks the browser's recogniser to
 * transcribe them. That is not a conversation, so it can never pass this
 * milestone — but twelve distinct lines, half of them coming back as the wrong
 * sentence, is a real falsification: a stranger will not follow you, and the
 * milestone is out of reach whatever else is true.
 */
const SPEAKING_POINT = "intelligibility";
const SPEAKING_LINES = 12;
const SPEAKING_FAIL = 0.5;

/**
 * speaking.survival — the pass path added by the conversation loop.
 *
 * The milestone's own bar is an eight-minute unscripted roleplay with a
 * stranger. A browser cannot stage that, but the loop does ask the learner to
 * answer an authored prompt they cannot see printed, and to recover when the
 * answer does not land. Twelve distinct prompts (three loops) at 90%+ understood
 * on the *first* attempt is the smallest sample that is not one lucky scene, and
 * it is deliberately strict: a retry cannot lift an exchange into the pass,
 * because the loop records only the first answer.
 *
 * This is a proxy and the record says so. It can pass; the read-aloud rule below
 * remains fail-only and still fires when the conversation path has not spoken.
 */
export {
  SPEAKING_CONVERSATION_POINT,
  SPEAKING_CONVERSATION_LINES,
  SPEAKING_CONVERSATION_PASS,
  SPEAKING_CONVERSATION_FAIL_LINES,
  SPEAKING_CONVERSATION_FAIL,
};

export interface SpeakingConversationProgress {
  items: number;
  understood: number;
  required: number;
  rate: number;
  missing: number;
}

/**
 * Distinct conversation prompts answered, for the milestone and for the page's
 * progress line. Latest answer per prompt wins, so a later loop can regress an
 * earlier pass — the same rule as every other measured milestone.
 */
export function speakingConversationProgress(
  attempts: ReadonlyArray<PracticeAttempt>,
): SpeakingConversationProgress {
  const progress = distinctProgress(
    attempts,
    "speaking",
    SPEAKING_CONVERSATION_POINT,
    SPEAKING_CONVERSATION_LINES,
  );
  return {
    items: progress.items,
    understood: progress.correct,
    required: SPEAKING_CONVERSATION_LINES,
    rate: progress.rate,
    missing: progress.missing,
  };
}

/**
 * grammar.bei asks for fifteen sentences converted into 把/被 forms *and* an
 * explanation of when each is preferred.
 *
 * The drill asks the first half as a choice between four renderings and shows
 * the second half as a line of feedback after answering. Neither is what the
 * milestone names: choosing a rendering is recognition rather than conversion,
 * and a reason you read is not one you produced. So it fails and never passes.
 * One correct option in four makes a rate near the floor pure guesswork, which
 * is the falsification worth recording.
 */
const BEI_POINT = "bei.transform";
const BEI_ITEMS = 15;
const BEI_FAIL = 0.55;

/**
 * grammar.complements asks for fifteen sentences rewritten with the right
 * result, directional or potential complement, *and* a narrated sequence using
 * directionals.
 *
 * The drill asks the first half as a choice between four rewrites and does not
 * attempt the second at all, so it fails and never passes — the same rule as
 * 把/被, for the same reason: recognising a rewrite is not rewriting one, and
 * nothing here observes a narration. One grammatical option in four puts the
 * guess floor at 25%, so a rate near it across the whole bank is a genuine
 * falsification rather than a bad day.
 */
const COMPLEMENTS_POINT = "complement.rewrite";
const COMPLEMENTS_ITEMS = 15;
const COMPLEMENTS_FAIL = 0.55;

/**
 * listening.news asks for six questions on an unseen two-minute broadcast, no
 * transcript.
 *
 * Unlike most of the listening page, this one can pass: the bulletin is audio
 * only until the questions are answered, the questions are in English, and six
 * four-option items put the guess floor far below five of six. It is not live
 * radio — the voice is synthesised and the script is written — so the record says
 * what was actually heard.
 */
const NEWS_LISTEN_POINT = "news.listen";
const NEWS_LISTEN_TOTAL = 6;
const NEWS_LISTEN_PASSED = 5;
const NEWS_LISTEN_FAILED = 2;

/**
 * sound.connected-speech asks you to transcribe the tones of an unseen
 * eight-syllable phrase at natural speed, 75%+ correct.
 *
 * The drill does that with twelve synthesised phrases, and deliberately leaves
 * out third-tone sandhi and the 一/不 shifts: the phrases are synthesised and the
 * app cannot verify what the synthesizer does with those rules, so an answer key
 * for them would be a guess. Neutral-tone reduction and natural-rate delivery are
 * in. That makes this a fail-only measurement — below half, tone tracking at
 * speed is not happening, and the untested sandhi cannot rescue it.
 */
const SANDHI_POINT = "sandhi.transcribe";
const SANDHI_ITEMS = 12;
const SANDHI_FAIL = 0.5;

/**
 * script.char-1800 asks for an unseen 150-character news item read at 95%
 * character recognition with 80% of its compounds glossed.
 *
 * Unlike the grammar drills this one can pass: both questions are sampled from
 * the text the reader has just read, and a four-option score of 19/20 and 8/10 is
 * well clear of the 25% guess floor. What it cannot do is count every character
 * in the text, so the record says "19 of 20 sampled" rather than "95% of the
 * text". Only the first answer to each question counts: the correct pinyin and
 * glosses have been on screen after that.
 *
 * An item whose answers fall between the two bars is unjudged, not failed. The
 * difference matters: a failed record is a claim that the capability is absent.
 */

function accuracy(attempts: ReadonlyArray<PracticeAttempt>): {
  correct: number;
  total: number;
  rate: number;
} {
  const total = attempts.length;
  const correct = attempts.filter((attempt) => attempt.correct).length;
  return { correct, total, rate: total > 0 ? correct / total : 0 };
}

function percent(rate: number): number {
  return Math.round(rate * 100);
}

/**
 * The aspect-marker points in the official syllabus: 了1, 了2, 在/正在, 呢, 着,
 * and 过. These ids are the ones in `content/generated/grammar.json` under the
 * category 动作的态 (aspect); `lib/atlas/evidence.test.ts` asserts that they
 * still are, so a content rebuild that renumbers them fails a test rather than
 * silently measuring the wrong structures.
 *
 * Kept as a literal rather than loaded from the pack because this module is
 * imported by client components, and the pack is read with `node:fs`.
 */
export const ASPECT_POINT_IDS = new Set([
  "g062", // 了1
  "g063", // 了2 — change of state
  "g064", // 在/正在
  "g065", // 在/正在 … 呢
  "g066", // 呢
  "g142", // 着 — continuous state
  "g143", // 着 — ongoing action
  "g144", // 过 — experiential
]);

/**
 * Milestones the app can measure today, with the caveat stated in the record.
 *
 * Ten, deliberately, and in two kinds.
 *
 * Eight can be passed: four-option tone identification across six recorded
 * voices, slow listening comprehension, the two grammar points, typing from
 * dictation, and the two halves of character literacy — plus the single-voice
 * tone proxy, which is kept separate and labelled as a proxy so it can never be
 * read as the six-talker claim.
 *
 * Two can only be failed by the drills that predate the speaking loop.
 * lexicon.500 is passed on its recognition half, since that is what its evidence
 * line asks for; the higher lexicon milestones are ruled out when the estimate
 * cannot reach the count, and never confirmed. speaking.survival is the same
 * shape for the read-aloud drill: reading lines aloud cannot show you can hold
 * an eight-minute roleplay, but half the lines coming back as the wrong sentence
 * does show you cannot yet. The conversation loop records separately and can
 * pass it — see the speaking rule below.
 *
 * Everything else stays manual. Inventing a number for "can hold an argument" or
 * "can read a novel" would make the graph look alive while teaching the learner
 * that its verdicts mean nothing.
 */
/** The milestone's own number: 300 characters written from memory. */
const HANDWRITING_CHARACTERS = 300;

export function measureMilestones(
  attempts: ReadonlyArray<PracticeAttempt>,
  now: Date = new Date(),
  /** The browser's handwriting canvas log (`dao.writing.v1`). */
  writing: WritingProgress = {},
): EvidenceRecord[] {
  const records: EvidenceRecord[] = [];
  const at = now.toISOString();

  // --- sound.tones-talkers: four options, six voices ------------------------
  //
  // Kept apart from the single-voice milestone below by point id: those trials
  // come from a two-option contrast in one browser voice, so counting them here
  // would let a proxy pass a milestone that explicitly asks for six talkers.
  const talkerTrials = attempts.filter(
    (attempt) => attempt.kind === "tone" && attempt.point === TONES_TALKERS_POINT,
  );
  const voices = new Set(
    talkerTrials
      .map((attempt) => attempt.talker)
      .filter((talker): talker is string => typeof talker === "string" && talker.length > 0),
  );
  if (talkerTrials.length >= TONES_TALKERS_ITEMS && voices.size >= TONES_TALKERS_VOICES) {
    const trialRate = accuracy(talkerTrials);
    const base = `${trialRate.correct} of ${trialRate.total} four-option tone trials across ${voices.size} recorded voices`;
    if (trialRate.rate >= TONES_TALKERS_PASS) {
      records.push({
        milestoneId: "sound.tones-talkers",
        status: "passed",
        at,
        source: "tone-voices-drill",
        measurement: `${base} (${percent(trialRate.rate)}%). One screening set; chance on four options is 25%.`,
      });
    } else if (trialRate.rate < TONES_TALKERS_FAIL) {
      records.push({
        milestoneId: "sound.tones-talkers",
        status: "failed",
        at,
        source: "tone-voices-drill",
        measurement: `${base} (${percent(trialRate.rate)}%). That is close to the 25% floor of a four-option guess, so the tones are not being heard across voices yet.`,
      });
    }
  }

  // --- sound.tones-isolated: one voice, two options -------------------------
  //
  // The single-voice proxy. Trials from the multi-talker drill are excluded so
  // that this record keeps meaning what it says.
  const tone = accuracy(
    attempts.filter(
      (attempt) =>
        attempt.kind === "tone" && attempt.point !== TONES_TALKERS_POINT,
    ),
  );
  if (tone.total >= TONE_ISOLATED.minAttempts) {
    if (tone.rate >= TONE_ISOLATED.pass) {
      records.push({
        milestoneId: "sound.tones-isolated",
        status: "passed",
        at,
        source: "tone-drill",
        measurement: `${percent(tone.rate)}% over ${tone.total} tone trials. Single-voice proxy — this does not yet prove the six-talker version.`,
      });
    } else if (tone.rate < TONE_ISOLATED.fail) {
      records.push({
        milestoneId: "sound.tones-isolated",
        status: "failed",
        at,
        source: "tone-drill",
        measurement: `${percent(tone.rate)}% over ${tone.total} tone trials. Close to chance, so the contrast is not being heard yet.`,
      });
    }
  }

  // --- listening.slow: comprehension of recorded dialogue ------------------
  //
  // The milestone asks for comprehension of the course's own speech at a slow
  // speed. A clip read by the browser's synthesiser is not that: the voice is
  // whatever the operating system ships, and it differs per machine. Those
  // attempts are counted separately and only borrowed when there are too few
  // recorded ones to say anything — and then the record says so.
  const listeningAll = attempts.filter((attempt) => attempt.kind === "listening");
  const listeningRecorded = listeningAll.filter((attempt) => attempt.audio === "recorded");
  const listeningSynth = listeningAll.filter((attempt) => attempt.audio === "synth");
  const useRecorded = listeningRecorded.length >= LISTENING_SLOW.minAttempts;
  const listening = accuracy(useRecorded ? listeningRecorded : listeningAll);
  if (listening.total >= LISTENING_SLOW.minAttempts) {
    const source = useRecorded
      ? `${listeningRecorded.length} items of the course's recorded dialogue`
      : listeningSynth.length === listeningAll.length
        ? `${listeningAll.length} items read by browser speech synthesis, because no recorded clip was present`
        : `${listeningAll.length} items, only ${listeningRecorded.length} of them recorded`;
    if (listening.rate >= LISTENING_SLOW.pass) {
      records.push({
        milestoneId: "listening.slow",
        status: "passed",
        at,
        source: "listening-drill",
        measurement: `${percent(listening.rate)}% correct over ${source}.`,
      });
    } else if (listening.rate < LISTENING_SLOW.fail) {
      records.push({
        milestoneId: "listening.slow",
        status: "failed",
        at,
        source: "listening-drill",
        measurement: `${percent(listening.rate)}% correct over ${source}. Speed is not the problem yet.`,
      });
    }
  }

  const grammar = pointAccuracy(attempts);

  // --- grammar.aspect: 了/过/着 and the progressive forms -------------------
  const aspectRows = grammar.filter((row) => ASPECT_POINT_IDS.has(row.point));
  const aspectItems = aspectRows.reduce((sum, row) => sum + row.items, 0);
  const aspectCorrect = aspectRows.reduce((sum, row) => sum + row.correct, 0);
  if (aspectItems >= GRAMMAR_ITEMS) {
    const rate = aspectCorrect / aspectItems;
    const base = `${aspectCorrect} of ${aspectItems} aspect-marking items across ${aspectRows.length} syllabus points.`;
    if (rate >= 0.85) {
      records.push({
        milestoneId: "grammar.aspect",
        status: "passed",
        at,
        source: "grammar-drill",
        measurement: `${base} Recognition, not free production — but the choice was made against three other markers.`,
      });
    } else if (rate < 0.55) {
      records.push({
        milestoneId: "grammar.aspect",
        status: "failed",
        at,
        source: "grammar-drill",
        measurement: `${base} Close to guessing between the markers, so the distinction is not there yet.`,
      });
    }
  }

  // --- grammar.core: word order at band 1–2 --------------------------------
  // Only sentence-ordering items count. They are arrangement rather than free
  // production, so the record says so; cloze and translation are excluded
  // because neither isolates word order.
  const orderItems = new Map<string, boolean>();
  for (const attempt of attempts) {
    if (attempt.kind !== "grammar" || attempt.mode !== "order") continue;
    if (attempt.band > 2) continue;
    const itemId = attempt.exerciseId ?? `anon:${attempt.at}`;
    orderItems.set(itemId, attempt.correct);
  }

  if (orderItems.size >= GRAMMAR_ITEMS) {
    const answers = [...orderItems.values()];
    const correct = answers.filter(Boolean).length;
    const rate = correct / answers.length;
    const base = `${correct} of ${answers.length} distinct sentence-ordering items at HSK 1–2.`;
    if (rate >= 0.9) {
      records.push({
        milestoneId: "grammar.core",
        status: "passed",
        at,
        source: "grammar-drill",
        measurement: `${base} Arranging given pieces, not producing from scratch.`,
      });
    } else if (rate < 0.55) {
      records.push({
        milestoneId: "grammar.core",
        status: "failed",
        at,
        source: "grammar-drill",
        measurement: `${base} Word order is close to chance, so more vocabulary would not help yet.`,
      });
    }
  }

  // --- writing.type: characters written from dictation ----------------------
  // The milestone asks for 150 characters typed from dictation and for the
  // homophone errors to be corrected by hand. The first half is measurable; the
  // second is not, and the record says which half it is.
  let dictationCharacters = 0;
  let dictationCorrect = 0;
  let dictationItems = 0;
  for (const attempt of attempts) {
    if (attempt.kind !== "dictation") continue;
    if (attempt.characters === undefined || attempt.charactersCorrect === undefined) continue;
    dictationCharacters += attempt.characters;
    dictationCorrect += attempt.charactersCorrect;
    dictationItems += 1;
  }

  if (dictationCharacters >= DICTATION_CHARACTERS) {
    const rate = dictationCorrect / dictationCharacters;
    const base = `${dictationCorrect} of ${dictationCharacters} characters written correctly from dictation across ${dictationItems} lines.`;
    const caveat = " Self-correction of your own homophone errors is not measured by this app.";
    if (rate >= DICTATION_PASS) {
      records.push({
        milestoneId: "writing.type",
        status: "passed",
        at,
        source: "dictation-drill",
        measurement: `${base}${caveat}`,
      });
    } else if (rate < DICTATION_FAIL) {
      records.push({
        milestoneId: "writing.type",
        status: "failed",
        at,
        source: "dictation-drill",
        measurement: `${base} Most of what you hear is not arriving as characters yet, so the keyboard is not the bottleneck.${caveat}`,
      });
    }
  }

  // --- script.char-100: characters read with the right sound and a sense ----
  // The milestone says "read aloud". This measures recognition: a typed reading
  // and the right sense chosen from four. The record says which half it is,
  // because a silent test cannot prove pronunciation and should not imply it.
  const read = scriptProgress(attempts, CHAR_READ_POINT, CHAR_READ_ITEMS);
  if (read.characters >= CHAR_READ_ITEMS) {
    const base = `${read.correct} of ${read.characters} characters recognised — right pinyin and the right sense.`;
    const caveat =
      " Silent recognition from four sense options, not reading aloud: pronunciation is not tested here.";
    if (read.rate >= CHAR_READ_PASS) {
      records.push({
        milestoneId: "script.char-100",
        status: "passed",
        at,
        source: "character-drill",
        measurement: `${base}${caveat}`,
      });
    } else if (read.rate < CHAR_READ_FAIL) {
      records.push({
        milestoneId: "script.char-100",
        status: "failed",
        at,
        source: "character-drill",
        measurement: `${base} Close to guessing, so the characters are being met for the first time rather than recognised.${caveat}`,
      });
    }
  }

  // --- script.char-600: unseen characters taken apart by component ----------
  const decompose = scriptProgress(attempts, CHAR_DECOMPOSE_POINT, CHAR_DECOMPOSE_ITEMS);
  if (decompose.characters >= CHAR_DECOMPOSE_ITEMS) {
    const base = `${decompose.correct} of ${decompose.characters} characters had their meaning-bearing component identified from four.`;
    const caveat =
      " The component was chosen from options rather than produced, and the sound component was graded separately.";
    if (decompose.rate >= CHAR_DECOMPOSE_PASS) {
      records.push({
        milestoneId: "script.char-600",
        status: "passed",
        at,
        source: "character-drill",
        measurement: `${base}${caveat}`,
      });
    } else if (decompose.rate < CHAR_DECOMPOSE_FAIL) {
      records.push({
        milestoneId: "script.char-600",
        status: "failed",
        at,
        source: "character-drill",
        measurement: `${base} The parts are being read as a picture, not as parts, so more characters will not help yet.${caveat}`,
      });
    }
  }

  // --- script.write-300: 300 characters recalled by hand --------------------
  //
  // The writing canvas grades shape, not stroke order, and the character is on
  // screen as the prompt while it is drawn. A character counts as learned once
  // it has passed twice on separate attempts, which is the curriculum's own
  // rule. So this is the recall half of the milestone and the record says so:
  // dictation and correct stroke order are not measured anywhere in the app.
  const learnedWriting = Object.values(writing).filter(isLearned).length;
  if (learnedWriting >= HANDWRITING_CHARACTERS) {
    records.push({
      milestoneId: "script.write-300",
      status: "passed",
      at,
      source: "handwriting",
      measurement: `${learnedWriting} characters passed the handwriting canvas on ${PASSES_TO_LEARN} separate passes each. Shape match against the prompt character — writing from dictation and correct stroke order are not measured by this app.`,
    });
  }

  // --- lexicon.500: 90% of the first 500 words recognised in reading --------
  //
  // This is the one lexicon milestone whose own evidence is a recognition
  // percentage, so it is the one a recognition test can record. The other half
  // of its bar — producing forty of them unprompted — is not tested here and
  // the measurement says so.
  const words = vocabEstimate(attempts, 500);
  if (words.judged) {
    const base = `Recognised ${words.correct} of ${words.items} sampled words from the first 500 by their sense, ${Math.round(
      words.raw * 100,
    )}% raw and ${Math.round(words.rate * 100)}% after correcting for four-option guessing. Estimated ${Math.round(
      words.known,
    )} of 500 known (${Math.round(words.low)}–${Math.round(words.high)}, 95%).`;
    const caveat =
      " Forty words is a sample, not the list, and producing the words unprompted was not tested.";
    if (words.rate >= VOCAB_PASS) {
      records.push({
        milestoneId: "lexicon.500",
        status: "passed",
        at,
        source: "vocabulary-drill",
        measurement: `${base}${caveat}`,
      });
    } else if (words.rate < VOCAB_FAIL) {
      records.push({
        milestoneId: "lexicon.500",
        status: "failed",
        at,
        source: "vocabulary-drill",
        measurement: `${base} The first five hundred are where the rest of the language is built, so this is the place to repeat rather than read wider.${caveat}`,
      });
    }
  }

  // --- lexicon.1500 / 4000 / 9000 / 20000: ruled out, never confirmed --------
  //
  // None of their bars is a word count: a three-minute conversation, coverage of
  // a news article, sixty chengyu in context, an essay's allusions sourced. A
  // recognition test cannot see any of that, so it records a failure only when
  // the estimate cannot even reach the count — that is a real falsification, and
  // it is the diagnosis worth having.
  //
  // The list comes from `VOCAB_LEVELS` rather than a literal so that a level
  // the corpus gains the words for cannot be left unmeasured by an oversight —
  // and so that one it loses cannot be measured by a silent clamp to 1,500.
  for (const level of VOCAB_LEVELS.filter((entry) => entry !== 500)) {
    const estimate = vocabEstimate(attempts, level);
    if (!estimate.judged) continue;
    if (estimate.high >= level) continue;
    records.push({
      milestoneId: `lexicon.${level}`,
      status: "failed",
      at,
      source: "vocabulary-drill",
      measurement: `Recognised ${estimate.correct} of ${estimate.items} sampled words from the first ${level.toLocaleString(
        "en",
      )}, which puts the estimate at about ${Math.round(estimate.known)} words (${Math.round(
        estimate.low,
      )}–${Math.round(estimate.high)}, 95%). That cannot reach ${level.toLocaleString("en")}, so the milestone is out of reach whatever else is true. Recognition is what was measured; the milestone's own bar is ${
        LEXICON_BAR[level]
      }.`,
    });
  }

  // --- speaking.survival: conversation loop can pass, read-aloud can fail ----
  //
  // Two sources of truth. The conversation loop asks the learner to answer an
  // authored prompt they cannot see printed, and records the first answer per
  // distinct prompt; at twelve prompts and 90%+ understood it passes. The
  // measurement says plainly that this is a proxy, not the milestone's
  // eight-minute unscripted roleplay.
  //
  // The read-aloud drill stays fail-only: half its lines failing to transcribe
  // means a stranger will not follow, so the milestone is still out of reach.
  // But when the conversation path has spoken it is the source of record, and a
  // learner who can answer unseen prompts is not failed for skipping the reading
  // drill afterwards.
  const conversation = speakingConversationProgress(attempts);
  let speakingRecorded = false;

  if (
    conversation.items >= SPEAKING_CONVERSATION_LINES &&
    conversation.rate >= SPEAKING_CONVERSATION_PASS
  ) {
    records.push({
      milestoneId: "speaking.survival",
      status: "passed",
      at,
      source: "speaking-drill",
      measurement: `${conversation.understood} of ${SPEAKING_CONVERSATION_LINES} distinct prompts understood on the first attempt (${percent(
        conversation.rate,
      )}%). Three scripted four-exchange scenes, not an eight-minute unscripted roleplay; tones, grammar and fluency are not graded, and the prompts are authored.`,
    });
    speakingRecorded = true;
  } else if (
    conversation.items >= SPEAKING_CONVERSATION_FAIL_LINES &&
    conversation.rate < SPEAKING_CONVERSATION_FAIL
  ) {
    records.push({
      milestoneId: "speaking.survival",
      status: "failed",
      at,
      source: "speaking-drill",
      measurement: `${conversation.understood} of ${conversation.items} distinct conversation prompts understood on the first attempt (${percent(
        conversation.rate,
      )}%). Across at least two scripted loops; the prompts are authored, but a recogniser resolving fewer than half of them is intelligibility, not a microphone artefact.`,
    });
    speakingRecorded = true;
  }

  const spoken = distinctProgress(attempts, "speaking", SPEAKING_POINT, SPEAKING_LINES);
  if (!speakingRecorded && spoken.items >= SPEAKING_LINES && spoken.rate < SPEAKING_FAIL) {
    records.push({
      milestoneId: "speaking.survival",
      status: "failed",
      at,
      source: "speaking-drill",
      measurement: `Passing needs the conversation loop. ${spoken.correct} of ${spoken.items} distinct lines read aloud were transcribed back as the right characters (${percent(
        spoken.rate,
      )}%). Half the line failing to land means a stranger will not follow, so an eight-minute unscripted exchange is out of reach for now. This measures read-aloud intelligibility, not spontaneous speech, and a silent attempt counts as unintelligible here — which understates you if the microphone was the problem.`,
    });
  }

  // --- grammar.bei: ruled out by near-chance transformation choices ----------
  const bei = grammar.find((row) => row.point === BEI_POINT);
  if (bei && bei.items >= BEI_ITEMS && bei.rate < BEI_FAIL) {
    records.push({
      milestoneId: "grammar.bei",
      status: "failed",
      at,
      source: "grammar-drill",
      measurement: `${bei.correct} of ${bei.items} 把/被 transformation items, picking one grammatical rendering from four with a different failure behind each distractor (${percent(
        bei.rate,
      )}%). That is closer to guessing than to knowing where the marker and the endpoint go, so the construction is not available yet. Choosing a rendering is not converting a sentence, and the milestone's explain-when-preferred half is shown rather than asked; this records the failure and not a pass.`,
    });
  }

  // --- listening.dialogue: ten questions on a three-minute conversation -----
  {
    const conversations = new Map<string, Map<string, boolean>>();
    for (const attempt of attempts) {
      if (attempt.kind !== "listening" || attempt.point !== PODCAST_POINT) continue;
      const exerciseId = attempt.exerciseId;
      if (!exerciseId) continue;
      const match = /^([a-z]+-\d+)\.q\.(\d+)$/.exec(exerciseId);
      if (!match) continue;
      const held = conversations.get(match[1]!) ?? new Map<string, boolean>();
      if (!held.has(exerciseId)) held.set(exerciseId, attempt.correct);
      conversations.set(match[1]!, held);
    }
    for (const [conversationId, answers] of conversations) {
      if (answers.size < PODCAST_QUESTIONS) continue;
      const correct = [...answers.values()].filter(Boolean).length;
      if (correct >= PODCAST_PASS) {
        records.push({
          milestoneId: "listening.dialogue",
          status: "passed",
          at,
          source: "listening-drill",
          measurement: `${correct} of ${PODCAST_QUESTIONS} questions right on an unseen three-and-a-half-minute conversation between two speakers (${conversationId}) at natural speed, no transcript, questions in English with four options each. The conversation is scripted and read by two synthesised voices, so this is evidence about following fast two-person speech, not about live audio with crosstalk and background noise.`,
        });
      } else if (correct <= PODCAST_FAIL) {
        records.push({
          milestoneId: "listening.dialogue",
          status: "failed",
          at,
          source: "listening-drill",
          measurement: `${correct} of ${PODCAST_QUESTIONS} questions right on an unseen three-and-a-half-minute conversation (${conversationId}) with no transcript. The questions name facts stated outright in the recording, and with four options chance alone is two or three, so this is not a matter of missing nuance: the conversation was not followed.`,
        });
      }
    }
  }

  // --- listening.news: six questions on an unseen bulletin -------------------
  {
    const bulletin = new Map<string, Map<string, boolean>>();
    for (const attempt of attempts) {
      if (attempt.kind !== "listening" || attempt.point !== NEWS_LISTEN_POINT) continue;
      const exerciseId = attempt.exerciseId;
      if (!exerciseId) continue;
      const match = /^([a-z]+-\d+)\.q\.(\d+)$/.exec(exerciseId);
      if (!match) continue;
      const held = bulletin.get(match[1]!) ?? new Map<string, boolean>();
      if (!held.has(exerciseId)) held.set(exerciseId, attempt.correct);
      bulletin.set(match[1]!, held);
    }
    for (const [bulletinId, answers] of bulletin) {
      if (answers.size < NEWS_LISTEN_TOTAL) continue;
      const correct = [...answers.values()].filter(Boolean).length;
      if (correct >= NEWS_LISTEN_PASSED) {
        records.push({
          milestoneId: "listening.news",
          status: "passed",
          at,
          source: "listening-drill",
          measurement: `${correct} of ${NEWS_LISTEN_TOTAL} questions right on an unseen two-minute bulletin (${bulletinId}) heard once through with no transcript, questions in English and four options each. The bulletin is authored for the drill and read by a synthesised voice, so this is evidence about following fast news content, not about live radio with accents and background noise.`,
        });
      } else if (correct <= NEWS_LISTEN_FAILED) {
        records.push({
          milestoneId: "listening.news",
          status: "failed",
          at,
          source: "listening-drill",
          measurement: `${correct} of ${NEWS_LISTEN_TOTAL} questions right on an unseen two-minute bulletin (${bulletinId}) with no transcript. The questions name facts stated outright, so this is not a matter of missing nuance — the bulletin was not followed.`,
        });
      }
    }
  }

  // --- sound.fast-speech: syllable counts on fast speech --------------------
  {
    // Summed absolute error over the item, not per-segment hits: six segments each
    // 15% out is a different failure from one 90% out and five exact, and the
    // milestone's number is a tolerance on the whole clip.
    const clips = new Map<string, Map<string, { true: number; counted: number }>>();
    for (const attempt of attempts) {
      if (attempt.kind !== "listening" || attempt.point !== FAST_POINT) continue;
      const exerciseId = attempt.exerciseId;
      if (!exerciseId) continue;
      if (typeof attempt.syllables !== "number" || typeof attempt.syllablesCounted !== "number") continue;
      const match = /^([a-z]+-\d+)-(\d+)$/.exec(exerciseId);
      if (!match) continue;
      const held = clips.get(match[1]!) ?? new Map<string, { true: number; counted: number }>();
      if (!held.has(exerciseId)) {
        held.set(exerciseId, { true: attempt.syllables, counted: attempt.syllablesCounted });
      }
      clips.set(match[1]!, held);
    }
    for (const [clipId, segments] of clips) {
      if (segments.size < FAST_SEGMENTS) continue;
      let truth = 0;
      let error = 0;
      for (const segment of segments.values()) {
        truth += segment.true;
        error += Math.abs(segment.counted - segment.true);
      }
      const ratio = truth > 0 ? error / truth : Number.NaN;
      const rounded = Math.round(ratio * 100);
      if (ratio <= FAST_PASS_RATIO) {
        records.push({
          milestoneId: "sound.fast-speech",
          status: "passed",
          at,
          source: "listening-drill",
          measurement: `Syllable counts on ${FAST_SEGMENTS} segments of natural-speed speech (${clipId}, ${truth} syllables in all) summed to ${error} out, ${rounded}% — within the milestone's 10%. Shadowing itself was not recorded, so this is the counting half of the evidence: the syllable boundaries were heard at speed.`,
        });
      } else if (ratio >= FAST_FAIL_RATIO) {
        records.push({
          milestoneId: "sound.fast-speech",
          status: "failed",
          at,
          source: "listening-drill",
          measurement: `Syllable counts on ${FAST_SEGMENTS} segments of natural-speed speech (${clipId}, ${truth} syllables in all) summed to ${error} out, ${rounded}% — past the milestone's 30% floor. That is not a slow reader's error but a listener estimating from the length of the clip; the boundaries were not heard.`,
        });
      }
    }
  }

  // --- grammar.formal: classical patterns read inside a modern essay --------
  {
    const essays = new Map<string, Map<string, boolean>>();
    for (const attempt of attempts) {
      if (attempt.kind !== "reading" || attempt.point !== ESSAY_POINT) continue;
      const exerciseId = attempt.exerciseId;
      if (!exerciseId) continue;
      const match = /^([a-z]+-\d+)\.q\.(\d+)$/.exec(exerciseId);
      if (!match) continue;
      const held = essays.get(match[1]!) ?? new Map<string, boolean>();
      if (!held.has(exerciseId)) held.set(exerciseId, attempt.correct);
      essays.set(match[1]!, held);
    }
    for (const [essayId, answers] of essays) {
      if (answers.size < ESSAY_QUESTIONS) continue;
      const correct = [...answers.values()].filter(Boolean).length;
      if (correct >= ESSAY_PASS) {
        records.push({
          milestoneId: "grammar.formal",
          status: "passed",
          at,
          source: "reading-drill",
          measurement: `${correct} of ${ESSAY_QUESTIONS} classical constructions in a modern essay (${essayId}) annotated correctly with the essay off the screen. Every wrong option was the modern reading of the character, so ${correct} answers means those patterns were read as 文言 rather than as their modern homographs. Writing classical prose was not tested.`,
        });
      } else if (correct <= ESSAY_FAIL) {
        records.push({
          milestoneId: "grammar.formal",
          status: "failed",
          at,
          source: "reading-drill",
          measurement: `${correct} of ${ESSAY_QUESTIONS} classical constructions in a modern essay (${essayId}) annotated correctly. The wrong options were the modern readings — 未尝 as 'never', 但 as 'but', 至于 as 'up to' — so this is the milestone's own failure: the formal patterns were read as modern characters.`,
        });
      }
    }
  }

  // --- culture.chengyu-50: fifty idioms placed in their sentences -----------
  {
    // Fail-only, and deliberately so. Placing an idiom in a gap shows it was
    // recognised; the milestone is about using it and knowing where it came from,
    // neither of which a browser can see. So the only record this can produce is a
    // failure, and a good sitting leaves the milestone exactly where it was.
    const idioms = new Map<string, boolean>();
    for (const attempt of attempts) {
      if (attempt.kind !== "reading" || attempt.point !== IDIOM_POINT) continue;
      const exerciseId = attempt.exerciseId;
      if (!exerciseId) continue;
      if (!idioms.has(exerciseId)) idioms.set(exerciseId, attempt.correct);
    }
    if (idioms.size >= IDIOM_ITEMS) {
      const correct = [...idioms.values()].filter(Boolean).length;
      if (correct <= IDIOM_FAIL) {
        records.push({
          milestoneId: "culture.chengyu-50",
          status: "failed",
          at,
          source: "reading-drill",
          measurement: `${correct} of ${IDIOM_ITEMS} four-character idioms placed in their sentences, at or below the ${IDIOM_FAIL} that guessing four options would produce. Every wrong option was a real idiom from the same meaning neighbourhood, so this is not a trick missed: the idioms were not recognised. Using them, and telling where they come from, was not tested and is not claimed.`,
        });
      }
    }
  }

  // --- reading.news: ten facts from an unseen report ------------------------
  {
    const reports = new Map<string, Map<string, boolean>>();
    for (const attempt of attempts) {
      if (attempt.kind !== "reading" || attempt.point !== REPORT_POINT) continue;
      const exerciseId = attempt.exerciseId;
      if (!exerciseId) continue;
      const match = /^([a-z]+-\d+)\.q\.(\d+)$/.exec(exerciseId);
      if (!match) continue;
      const held = reports.get(match[1]!) ?? new Map<string, boolean>();
      if (!held.has(exerciseId)) held.set(exerciseId, attempt.correct);
      reports.set(match[1]!, held);
    }
    for (const [reportId, answers] of reports) {
      if (answers.size < REPORT_QUESTIONS) continue;
      const correct = [...answers.values()].filter(Boolean).length;
      if (correct >= REPORT_PASS) {
        records.push({
          milestoneId: "reading.news",
          status: "passed",
          at,
          source: "reading-drill",
          measurement: `${correct} of ${REPORT_QUESTIONS} questions right on a 400-character news report (${reportId}) read once with the text taken off the screen, questions in English and four options each. The milestone asks for a summary with 85% of the key facts; a summary cannot be graded in a browser, so the facts are asked directly. This shows the report was understood, not that a well-made five-sentence summary follows from it.`,
        });
      } else if (correct <= REPORT_FAIL) {
        records.push({
          milestoneId: "reading.news",
          status: "failed",
          at,
          source: "reading-drill",
          measurement: `${correct} of ${REPORT_QUESTIONS} questions right on a 400-character news report (${reportId}) with the text hidden for the questions. The questions name facts stated outright, and with four options chance is two or three, so this is not a matter of missing nuance: the report was not read.`,
        });
      }
    }
  }

  // --- script.char-3500: a page of prose read to 3% unknown ----------------
  {
    // Grouped by page: two pages are two tests of one claim, not one test with 68
    // questions. Taking the first answer per exercise keeps a re-read from
    // improving the score with answers already on screen.
    const pages = new Map<string, { chars: Map<string, boolean>; words: Map<string, boolean> }>();
    for (const attempt of attempts) {
      if (attempt.kind !== "reading" || attempt.point !== PROSE_POINT) continue;
      const exerciseId = attempt.exerciseId;
      if (!exerciseId) continue;
      const match = /^([a-z]+-\d+)\.([cw])\.(\d+)$/.exec(exerciseId);
      if (!match) continue;
      const page = pages.get(match[1]!) ?? { chars: new Map(), words: new Map() };
      const held = match[2] === "c" ? page.chars : page.words;
      const key = `${match[2]}.${match[3]}`;
      if (!held.has(key)) held.set(key, attempt.correct);
      pages.set(match[1]!, page);
    }

    for (const [pageId, page] of pages) {
      if (page.chars.size < PROSE_CHAR_QUESTIONS || page.words.size < PROSE_WORD_QUESTIONS) continue;
      const charCorrect = [...page.chars.values()].filter(Boolean).length;
      const wordCorrect = [...page.words.values()].filter(Boolean).length;
      const unknown = ((page.chars.size - charCorrect) / page.chars.size) * 19.7;

      if (charCorrect >= PROSE_CHAR_PASS && wordCorrect >= PROSE_WORD_PASS) {
        records.push({
          milestoneId: "script.char-3500",
          status: "passed",
          at,
          source: "reading-drill",
          measurement: `${charCorrect} of ${page.chars.size} tail characters (band 6-7) pronounced and ${wordCorrect} of ${page.words.size} compounds glossed on an unseen page of literary prose (${pageId}). At that rate about ${unknown.toFixed(1)}% of the page's characters are unknown, inside the milestone's 3%. The page was written for the drill rather than taken from a published novel, and one page is one observation.`,
        });
      } else if (charCorrect <= PROSE_CHAR_FAIL || wordCorrect <= PROSE_WORD_FAIL) {
        records.push({
          milestoneId: "script.char-3500",
          status: "failed",
          at,
          source: "reading-drill",
          measurement: `${charCorrect} of ${page.chars.size} tail characters and ${wordCorrect} of ${page.words.size} compounds on an unseen page of literary prose (${pageId}). At that rate about ${unknown.toFixed(1)}% of the page's characters are unknown, past the milestone's 3%: the page was not read to the 3,500 standard, and the tail after 1,800 characters is where it shows.`,
        });
      }
    }
  }

  // --- sound.connected-speech: ruled out by tone mistranscription ------------
  {
    const heard = new Map<string, boolean>();
    for (const attempt of attempts) {
      if (attempt.kind !== "listening" || attempt.point !== SANDHI_POINT) continue;
      if (!attempt.exerciseId) continue;
      if (!heard.has(attempt.exerciseId)) heard.set(attempt.exerciseId, attempt.correct);
    }
    if (heard.size >= SANDHI_ITEMS) {
      const exact = [...heard.values()].filter(Boolean).length;
      const rate = exact / heard.size;
      if (rate < SANDHI_FAIL) {
        records.push({
          milestoneId: "sound.connected-speech",
          status: "failed",
          at,
          source: "tone-drill",
          measurement: `${exact} of ${heard.size} eight-syllable phrases transcribed exactly (${percent(
            rate,
          )}%), against the milestone's 75% bar. Each option differed from the truth in one syllable, so this is not a lucky-unlucky spread — tone sequences are not being tracked at natural speed. Nothing above the bar is recorded: the set deliberately omits third-tone sandhi and the 一/不 shifts, which the milestone also names.`,
        });
      }
    }
  }

  // --- script.char-1800: an unseen news item, sampled ------------------------
  //
  // Grouped by item, keeping the first answer to each exercise id. A sitting is
  // complete when all twenty character and ten compound questions are present;
  // anything less is a partial sitting and says nothing.
  const newsChars = new Map<string, Map<string, boolean>>();
  const newsWords = new Map<string, Map<string, boolean>>();
  for (const attempt of attempts) {
    if (attempt.kind !== "reading" || attempt.point !== NEWS_POINT) continue;
    const exerciseId = attempt.exerciseId;
    if (!exerciseId) continue;
    const match = /^(nw-\d+)\.([cw])\.(\d+)$/.exec(exerciseId);
    if (!match) continue;
    const itemId = match[1]!;
    const book = match[2] === "c" ? newsChars : newsWords;
    const held = book.get(itemId) ?? new Map<string, boolean>();
    if (!held.has(exerciseId)) held.set(exerciseId, attempt.correct);
    book.set(itemId, held);
  }

  for (const [itemId, charBook] of newsChars) {
    if (charBook.size < NEWS_CHAR_QUESTIONS) continue;
    const wordBook = newsWords.get(itemId);
    // A character-only sitting is not the milestone: half of it is compound
    // glossing, and an item that never asked the words has not been read.
    if (!wordBook || wordBook.size < NEWS_WORD_QUESTIONS) continue;
    const chars = [...charBook.values()].filter(Boolean).length;
    const words = [...wordBook.values()].filter(Boolean).length;
    const verdict = newsVerdict(chars, words);
    if (verdict === "unjudged") continue;
    const charRate = percent(chars / NEWS_CHAR_QUESTIONS);
    const wordRate = percent(words / NEWS_WORD_QUESTIONS);
    records.push({
      milestoneId: "script.char-1800",
      status: verdict === "pass" ? "passed" : "failed",
      at,
      source: "reading-drill",
      measurement:
        verdict === "pass"
          ? `${chars} of ${NEWS_CHAR_QUESTIONS} characters sampled from an unseen 150-character news item read correctly (${charRate}%, bar 95%), and ${words} of ${NEWS_WORD_QUESTIONS} of its compounds glossed (${wordRate}%, bar 80%). The sample is the test: it is not a count of every character in the text, and the gloss is the sense the author picked.`
          : `${chars} of ${NEWS_CHAR_QUESTIONS} characters (${charRate}%) and ${words} of ${NEWS_WORD_QUESTIONS} compounds (${wordRate}%) on an unseen news item — below 70% of characters or 50% of compounds, so the text was not read rather than narrowly missed.`,
    });
  }

  // --- grammar.complements: ruled out by near-chance rewrite choices ---------
  const complements = grammar.find((row) => row.point === COMPLEMENTS_POINT);
  if (complements && complements.items >= COMPLEMENTS_ITEMS && complements.rate < COMPLEMENTS_FAIL) {
    records.push({
      milestoneId: "grammar.complements",
      status: "failed",
      at,
      source: "grammar-drill",
      measurement: `${complements.correct} of ${complements.items} complement rewrites, picking one of four renderings where each distractor carries a different failure — a bare verb with no outcome, the wrong complement, 得/不 in the wrong slot, 来/去 from the wrong side, or 得 written as 的 (${percent(
        complements.rate,
      )}%). That is closer to guessing than to choosing, so the complement system is not available yet. Choosing a rewrite is not producing one, and the milestone's narrate-with-directionals half is not tested anywhere; this records the failure and never a pass.`,
    });
  }

  // --- reading.sentences: one graded passage, timed, then comprehended ------
  //
  // This is the milestone whose own bar is a behaviour the browser can watch:
  // 300 characters of graded text in four minutes at 90% comprehension. Both
  // halves are needed. A perfect score with no clock is a different, easier
  // claim, and a fast read with a near-chance score is not reading at all.
  //
  // Only the first sitting on a passage counts. The answers are shown when the
  // set is submitted, so a second attempt measures recall of the review screen;
  // the log cannot tell a first sitting from a third except by order, and order
  // is what is used.
  const reading = new Map<string, PracticeAttempt[]>();
  for (const attempt of attempts) {
    if (attempt.kind !== "reading" || attempt.point !== READING_POINT) continue;
    if (!attempt.exerciseId) continue;
    if (typeof attempt.passageChars !== "number" || attempt.passageChars < READING_MIN_CHARS) continue;
    if (typeof attempt.elapsedMs !== "number") continue;
    // A sitting that was too fast to be a sitting does not occupy the passage's
    // one slot: an accidental instant click must not poison the passage for the
    // real attempt that follows it.
    if (readingSittingTooFast(attempt.elapsedMs, attempt.passageChars)) continue;
    const held = reading.get(attempt.exerciseId) ?? [];
    if (held.length >= READING_QUESTIONS) continue;
    held.push(attempt);
    reading.set(attempt.exerciseId, held);
  }

  const sittings = [...reading.entries()]
    .filter(([, held]) => held.length >= READING_QUESTIONS)
    .map(([passageId, held]) => {
      const total = held.length;
      const correct = held.filter((attempt) => attempt.correct).length;
      const first = held[0]!;
      const characters = first.passageChars ?? 0;
      return {
        passageId,
        correct,
        total,
        characters,
        elapsedMs: first.elapsedMs ?? 0,
        allowanceMs: readingAllowanceMs(characters),
        band: first.band,
        at: first.at,
      };
    });

  // A sitting under the plausibility floor is not a pass and not a failure: the
  // clock says the passage was not read while it was running, so the score is
  // about the text on screen during the questions.
  const met = sittings.find(
    (sitting) =>
      !readingSittingTooFast(sitting.elapsedMs, sitting.characters) &&
      sitting.correct / sitting.total >= READING_PASS &&
      sitting.elapsedMs <= sitting.allowanceMs,
  );
  if (met) {
    records.push({
      milestoneId: "reading.sentences",
      status: "passed",
      at: met.at,
      source: "reading-drill",
      measurement: `${met.correct} of ${met.total} comprehension questions right on a ${met.characters}-character band-${met.band} passage, read in ${Math.round(
        met.elapsedMs / 1000,
      )}s of the ${Math.round(met.allowanceMs / 1000)}s its length allows (four options give a 25% guess rate, so ${Math.ceil(
        READING_PASS * met.total,
      )} of ${met.total} or better is far outside it). The passage stayed on screen, so this is comprehension of what was read, not a memory test; the milestone's own bar is exactly this, and one passage is a sitting rather than proof of the level.`,
    });
  } else {
    const worst = sittings
      .filter((sitting) => sitting.correct / sitting.total <= READING_FAIL)
      .sort((a, b) => a.correct / a.total - b.correct / b.total)[0];
    if (worst) {
      records.push({
        milestoneId: "reading.sentences",
        status: "failed",
        at: worst.at,
        source: "reading-drill",
        measurement: `${worst.correct} of ${worst.total} comprehension questions right on a ${worst.characters}-character band-${worst.band} passage. At four options a quarter of guesses land, and two of ten is inside that noise, so the passage was not followed even at graded length. This is not a verdict on the whole level: five passages exist precisely so one hard text is not the answer, and the record says what was read rather than what could not be.`,
      });
    }
  }

  return records;
}
