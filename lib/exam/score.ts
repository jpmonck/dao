/**
 * Scoring a practice paper.
 *
 * Client-safe and pure, so the report can be tested without a browser and the
 * arithmetic is the same everywhere.
 *
 * The pass mark is a share, not a point total: 120/200 and 180/300 are both
 * exactly 60%, which is the only piece of the real exam's arithmetic this app
 * reproduces. Everything else about the paper is an approximation and the UI
 * says so.
 */
export type SectionKind = "listening" | "reading" | "writing";

export interface ScorableSection {
  kind: SectionKind;
  label: string;
  items: ReadonlyArray<{ id: string }>;
}

export interface ScorablePaper {
  sections: ReadonlyArray<ScorableSection>;
  /** Points per item. Kept in the model so a future paper can weight sections. */
  pointsPerItem: number;
  passShare: number;
}

/** Item id to whether the learner got it right. */
export type ItemResults = ReadonlyMap<string, boolean>;

export interface SectionScore {
  kind: SectionKind;
  label: string;
  correct: number;
  total: number;
  /** 0–1. Zero for a section with no items, which is then excluded from the mean. */
  share: number;
}

export interface PaperScore {
  sections: SectionScore[];
  points: number;
  maxPoints: number;
  /** 0–1 across every item in the paper. */
  share: number;
  passShare: number;
  passed: boolean;
  /** Lowest-scoring section with items, or null for an empty paper. */
  weakest: SectionScore | null;
  strongest: SectionScore | null;
}

export function scorePaper(paper: ScorablePaper, results: ItemResults): PaperScore {
  const sections: SectionScore[] = paper.sections.map((section) => {
    const total = section.items.length;
    const correct = section.items.filter((item) => results.get(item.id) === true).length;
    return {
      kind: section.kind,
      label: section.label,
      correct,
      total,
      share: total === 0 ? 0 : correct / total,
    };
  });

  const scored = sections.filter((section) => section.total > 0);
  const correct = scored.reduce((sum, section) => sum + section.correct, 0);
  const total = scored.reduce((sum, section) => sum + section.total, 0);
  const share = total === 0 ? 0 : correct / total;

  // A section with no items is not a strength or a weakness; it is absent.
  // Sorting by share alone would make a 0-item writing section look like the
  // worst thing in the paper.
  const ranked = [...scored].sort((a, b) => a.share - b.share || a.kind.localeCompare(b.kind));

  return {
    sections,
    points: correct * paper.pointsPerItem,
    maxPoints: total * paper.pointsPerItem,
    share,
    passShare: paper.passShare,
    passed: total > 0 && share >= paper.passShare,
    weakest: ranked[0] ?? null,
    strongest: ranked.length > 0 ? ranked[ranked.length - 1]! : null,
  };
}

/**
 * Where to send the learner next, from the paper's own result.
 *
 * The mapping is by skill because that is what the evidence supports: a low
 * listening score is evidence about listening, not about the specific item.
 */
export const SECTION_REMEDY: Record<SectionKind, { drill: string; label: string; why: string }> = {
  listening: {
    drill: "/drills/listening",
    label: "Listening drill",
    why: "Not catching a spoken line is usually about turning sound into words, not about a missing word.",
  },
  reading: {
    drill: "/read",
    label: "Graded reader",
    why: "When more than one word in twenty is new, reading turns into translation. Easier texts, read often, build speed.",
  },
  writing: {
    drill: "/drills/dictation",
    label: "Dictation",
    why: "A character you cannot write from hearing is one you only recognise, not one you know.",
  },
};
