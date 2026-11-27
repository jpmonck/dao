/**
 * Learner memory carried by a simulated tutor.
 *
 * Pure data and pure functions: no persistence, no network, no clock. Every
 * update returns a new LearnerMemory and leaves the input untouched.
 */

export type Tone = 0 | 1 | 2 | 3 | 4;

export interface WeakWord {
  hanzi: string;
  pinyin: string;
  misses: number;
}

export interface MistakeRecord {
  hanzi: string;
  pinyin: string;
  tones: Tone[];
}

export interface LearnerMemory {
  learnerId: string;
  /** HSK band, 1–9. */
  level: number;
  unitsCompleted: number;
  weakTones: Record<Tone, number>;
  /** [expected tone, produced tone, count] */
  toneConfusions: Array<[number, number, number]>;
  weakWords: WeakWord[];
  recentMistakes: MistakeRecord[];
  interests: string[];
  notesByTutor: Record<string, string[]>;
}

export interface AttemptInput {
  hanzi: string;
  pinyin: string;
  tones: Tone[];
  correct: boolean;
}

const TONES: readonly Tone[] = [0, 1, 2, 3, 4];
const MAX_WEAK_WORDS = 25;
const MAX_RECENT_MISTAKES = 12;

const TONE_NAME: Record<Tone, string> = {
  0: 'neutral tone',
  1: 'first tone',
  2: 'second tone',
  3: 'third tone',
  4: 'fourth tone',
};

const TONE_HABIT: Record<Tone, string> = {
  0: 'letting the neutral tone carry too much weight',
  1: 'drifting off the high level of first tone',
  2: 'letting second tone fall instead of rise',
  3: 'flattening third tone',
  4: 'clipping fourth tone short',
};

const TUTOR_OPENER: Record<string, string> = {
  'shen-yin': "We'll isolate the syllable before we try a sentence.",
  'lu-chen': "We'll stay in Chinese from the first line; I won't translate.",
  'zhao-jingsheng':
    "We'll retell it the Beijing way and see which 儿化 stick.",
  'lin-jiarong':
    "We'll compare your neutral tones with Taiwan 国语 before adding more 儿化.",
  'gu-zhiyuan':
    "Bring one 成语 about it and we'll build the session around that.",
  'he-rui':
    "I'll score your next answer against the HSK descriptors and tell you what it costs.",
};

function isTone(value: number): value is Tone {
  return value === 0 || value === 1 || value === 2 || value === 3 || value === 4;
}

function toneName(value: number): string {
  return isTone(value) ? TONE_NAME[value] : 'an unknown tone';
}

function countLabel(count: number, singular: string, plural: string): string {
  return `${count} ${count === 1 ? singular : plural}`;
}

function truncate(value: string, limit: number): string {
  if (value.length <= limit) return value;
  return `${value.slice(0, limit - 1).trimEnd()}…`;
}

export function emptyMemory(learnerId = 'local-learner'): LearnerMemory {
  return {
    learnerId,
    level: 1,
    unitsCompleted: 0,
    weakTones: { 0: 0, 1: 0, 2: 0, 3: 0, 4: 0 },
    toneConfusions: [],
    weakWords: [],
    recentMistakes: [],
    interests: [],
    notesByTutor: {},
  };
}

/**
 * Fold one attempt into a fresh memory. Incorrect attempts add a miss for each
 * tone in the word and for the word itself. Correct attempts take one back,
 * with a floor of zero, so the model can recover as the learner improves.
 */
export function recordAttempt(
  memory: LearnerMemory,
  attempt: AttemptInput,
): LearnerMemory {
  const tones = attempt.tones.filter(isTone);

  const weakTones: Record<Tone, number> = { ...memory.weakTones };
  for (const tone of tones) {
    weakTones[tone] = attempt.correct
      ? Math.max(0, weakTones[tone] - 1)
      : weakTones[tone] + 1;
  }

  const weakWords: WeakWord[] = memory.weakWords.map((word) => ({ ...word }));
  const wordIndex = weakWords.findIndex(
    (word) => word.hanzi === attempt.hanzi,
  );

  if (attempt.correct) {
    if (wordIndex >= 0) {
      const misses = weakWords[wordIndex].misses - 1;
      if (misses <= 0) {
        weakWords.splice(wordIndex, 1);
      } else {
        weakWords[wordIndex] = {
          ...weakWords[wordIndex],
          pinyin: attempt.pinyin,
          misses,
        };
      }
    }
  } else if (wordIndex >= 0) {
    weakWords[wordIndex] = {
      ...weakWords[wordIndex],
      pinyin: attempt.pinyin,
      misses: weakWords[wordIndex].misses + 1,
    };
  } else {
    weakWords.push({
      hanzi: attempt.hanzi,
      pinyin: attempt.pinyin,
      misses: 1,
    });
  }

  weakWords.sort(
    (left, right) =>
      right.misses - left.misses ||
      (left.hanzi < right.hanzi ? -1 : left.hanzi > right.hanzi ? 1 : 0),
  );

  const previousMistakes = memory.recentMistakes.map((mistake) => ({
    ...mistake,
    tones: [...mistake.tones],
  }));

  const recentMistakes: MistakeRecord[] = attempt.correct
    ? previousMistakes
    : [
        {
          hanzi: attempt.hanzi,
          pinyin: attempt.pinyin,
          tones: [...tones],
        },
        ...previousMistakes,
      ].slice(0, MAX_RECENT_MISTAKES);

  const toneConfusions = memory.toneConfusions.map(
    (entry) => [entry[0], entry[1], entry[2]] as [number, number, number],
  );

  const notesByTutor: Record<string, string[]> = {};
  for (const [tutorId, notes] of Object.entries(memory.notesByTutor)) {
    notesByTutor[tutorId] = [...notes];
  }

  return {
    learnerId: memory.learnerId,
    level: memory.level,
    unitsCompleted: memory.unitsCompleted,
    weakTones,
    toneConfusions,
    weakWords: weakWords.slice(0, MAX_WEAK_WORDS),
    recentMistakes,
    interests: [...memory.interests],
    notesByTutor,
  };
}

/**
 * Tones with the most logged misses, highest first. Ties are broken by tone
 * number so the order is stable. Tones with no misses are omitted.
 */
export function weakestTones(memory: LearnerMemory, n: number): Tone[] {
  const limit = Math.max(0, Math.floor(n));

  return TONES.filter((tone) => memory.weakTones[tone] > 0)
    .sort(
      (left, right) =>
        memory.weakTones[right] - memory.weakTones[left] || left - right,
    )
    .slice(0, limit);
}

/**
 * A short English brief in the tutor's voice. Three to five sentences: level,
 * the dominant tone habit, a word or confusion, and the tutor's opening move.
 */
export function summaryForTutor(
  memory: LearnerMemory,
  tutorId: string,
): string {
  const sentences: string[] = [];
  const units =
    memory.unitsCompleted === 0
      ? 'no units completed yet'
      : countLabel(memory.unitsCompleted, 'unit', 'units') + ' completed';

  sentences.push(`HSK ${memory.level}, ${units}.`);

  const weakest = weakestTones(memory, 1)[0];
  const topWord =
    memory.weakWords.length > 0
      ? [...memory.weakWords].sort(
          (left, right) =>
            right.misses - left.misses ||
            (left.hanzi < right.hanzi ? -1 : left.hanzi > right.hanzi ? 1 : 0),
        )[0]
      : undefined;
  const syllableCount = topWord
    ? topWord.pinyin.trim().split(/\s+/).filter(Boolean).length
    : 0;

  if (weakest !== undefined) {
    const count = memory.weakTones[weakest];
    const place = syllableCount === 2 ? ' on two-syllable words' : '';
    sentences.push(
      `You keep ${TONE_HABIT[weakest]}${place} (${countLabel(
        count,
        'logged miss',
        'logged misses',
      )}).`,
    );
  } else {
    sentences.push(
      'No tone misses are logged yet, so we will start with a short diagnostic.',
    );
  }

  if (topWord) {
    sentences.push(
      `The biggest repeat offender is ${topWord.hanzi} (${topWord.pinyin}) with ${countLabel(
        topWord.misses,
        'miss',
        'misses',
      )}.`,
    );
  } else {
    const confusion = [...memory.toneConfusions].sort(
      (left, right) =>
        right[2] - left[2] || left[0] - right[0] || left[1] - right[1],
    )[0];

    if (confusion) {
      sentences.push(
        `Your clearest confusion is ${toneName(confusion[0])} heard as ${toneName(
          confusion[1],
        )} (${countLabel(confusion[2], 'time', 'times')}).`,
      );
    }
  }

  sentences.push(
    TUTOR_OPENER[tutorId] ?? "We'll pick up where your last session stopped.",
  );

  const notes = memory.notesByTutor[tutorId];
  if (notes && notes.length > 0) {
    const lastNote = notes[notes.length - 1].trim();
    if (lastNote) {
      sentences.push(`Last time you noted: "${truncate(lastNote, 120)}".`);
    }
  } else if (memory.interests.length > 0) {
    sentences.push(
      `We can keep the examples on ${memory.interests.slice(0, 2).join(' and ')}.`,
    );
  }

  return sentences.join(' ');
}
