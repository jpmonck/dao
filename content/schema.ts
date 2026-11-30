import { z } from "zod";

/**
 * Content contracts for the HSK spine.
 *
 * Data flows one way:
 *   official syllabus CSVs + open enrichments  ->  build-spine.ts  ->  content/generated/*
 *   generated packs                            ->  runtime (app, api, audio builder)
 *
 * Nothing here fetches or mutates at runtime. These schemas are the single
 * source of truth and are enforced in CI by `pnpm content:verify`.
 */

export const HSK_BANDS = [1, 2, 3, 4, 5, 6, 7] as const;
export type HskBand = (typeof HSK_BANDS)[number];

/**
 * Band 7 covers the jointly assessed HSK 7-9 advanced paper.
 * Display levels 7, 8, 9 all map to band 7 for curriculum purposes.
 */
export const BAND_LABELS: Record<HskBand, string> = {
  1: "HSK 1",
  2: "HSK 2",
  3: "HSK 3",
  4: "HSK 4",
  5: "HSK 5",
  6: "HSK 6",
  7: "HSK 7-9",
};

export const BAND_SIZES: Record<HskBand, number> = {
  1: 300,
  2: 200,
  3: 500,
  4: 1000,
  5: 1600,
  6: 1800,
  7: 5600,
};

/** Words per unit. Denser at higher bands because items are more abstract. */
export const BAND_UNIT_SIZE: Record<HskBand, number> = {
  1: 15,
  2: 10,
  3: 25,
  4: 40,
  5: 64,
  6: 72,
  7: 140,
};

/** Target length of one audio lesson, in minutes. */
export const BAND_TARGET_MINUTES: Record<HskBand, number> = {
  1: 10,
  2: 12,
  3: 15,
  4: 18,
  5: 20,
  6: 24,
  7: 25,
};

export const bandCounts = (): Record<HskBand, number> => {
  const out = {} as Record<HskBand, number>;
  for (const band of HSK_BANDS) {
    out[band] = Math.ceil(BAND_SIZES[band] / BAND_UNIT_SIZE[band]);
  }
  return out;
};

const toneSchema = z.union([z.literal(0), z.literal(1), z.literal(2), z.literal(3), z.literal(4)]);
export type Tone = z.infer<typeof toneSchema>;

export const SourceRefSchema = z.object({
  name: z.string(),
  url: z.string(),
  license: z.string(),
});
export type SourceRef = z.infer<typeof SourceRefSchema>;

export const WordSchema = z.object({
  id: z.string().regex(/^w\d{5}$/),
  hanzi: z.string().min(1),
  /** Sense index from the syllabus (本 vs 本1 vs 本2). Defaults to 1. */
  sense: z.number().int().positive().default(1),
  pinyin: z.string().min(1),
  pinyinNumeric: z.string().min(1),
  tones: z.array(toneSchema).min(1),
  band: z.number().int().min(1).max(7),
  /** Official bands where this word is listed, e.g. [1, 4] for a re-entry. */
  bands: z.array(z.number().int().min(1).max(9)).min(1),
  pos: z.array(z.string()),
  /** English senses. Empty when the syllabus word has no open-data match. */
  meanings: z.array(z.string()),
  /** Reasons this row needs human review; empty means clean. */
  reviewFlags: z.array(z.string()),
  radical: z.string().nullable(),
  frequency: z.number().int().nullable(),
  chars: z.array(z.string()).min(1),
  unitId: z.string(),
  audioKey: z.string(),
  sources: z.array(z.string()),
});
export type Word = z.infer<typeof WordSchema>;

export const CharacterSchema = z.object({
  id: z.string(),
  hanzi: z.string().length(1),
  pinyin: z.string(),
  tones: z.array(toneSchema),
  radical: z.string().nullable(),
  strokes: z.number().int().positive().nullable(),
  band: z.number().int().min(1).max(7),
  /** True when the syllabus requires handwritten production. */
  writing: z.boolean(),
  /** Words in the spine that contain this character, capped for payload size. */
  words: z.array(z.string()),
  audioKey: z.string(),
});
export type CharacterEntry = z.infer<typeof CharacterSchema>;

/**
 * A radical-practice entry.
 *
 * `/learn` used to read these from `learning_radicals`, seeded by
 * `scripts/007_seed_initial_radicals.sql`. That made a signed-out learner's
 * practice depend on a network read of a table that is empty on the live
 * project. The same seed now ships as `content/practice/radicals.json`, typed
 * here and bundled with the page. The field names are the seed's column names
 * so a row can be compared with the SQL without a translation step.
 */
export const RadicalEntrySchema = z.object({
  /** Stable id: the radical character, which is what the seed is unique on. */
  id: z.string().regex(/^[\p{L}]{1,4}$/u),
  radical: z.string().min(1).max(4),
  meaning: z.string().min(1),
  pinyin: z.string().min(1),
  story_mnemonic: z.string().min(1),
  /** Drawn forms: standalone, left, right, top, bottom. */
  position_variants: z.record(z.string(), z.string()),
  common_characters: z.array(z.string().min(1)).min(1),
  stroke_count: z.number().int().positive(),
  difficulty_level: z.number().int().min(1).max(5),
  unlocked_at_level: z.number().int().min(1),
  radical_category: z.string().min(1),
  visual_description: z.string().min(1),
});
export type RadicalEntry = z.infer<typeof RadicalEntrySchema>;

export const GrammarPointSchema = z.object({
  id: z.string().regex(/^g\d{3}$/),
  band: z.number().int().min(1).max(7),
  order: z.number().int().positive(),
  category: z.string(),
  categoryEnglish: z.string(),
  subcategory: z.string().nullable(),
  detail: z.string().nullable(),
  title: z.string(),
  /** English name of the pattern, when one exists. */
  titleEnglish: z.string().nullable().optional(),
  pattern: z.string().nullable(),
  explanation: z.string().nullable(),
  /** Where the English came from. `auto-drafted` means it needs review. */
  explanationSource: z.enum(["official-en", "auto-drafted", "none"]).default("none"),
  examples: z
    .array(
      z.object({
        zh: z.string(),
        en: z.string().nullable(),
        /**
         * `syllabus` = the example printed in the official grammar list.
         * `glossary` = the example printed in the official English glossary.
         * Both are official; they are just different sentences.
         */
        source: z.enum(["syllabus", "glossary"]).optional(),
      }),
    )
    .min(1),
  audioKey: z.string(),
  sources: z.array(z.string()).default([]),
});
export type GrammarPoint = z.infer<typeof GrammarPointSchema>;

export const TaskSchema = z.object({
  id: z.string(),
  band: z.number().int().min(1).max(7),
  type: z.string(),
  text: z.string(),
});
export type Task = z.infer<typeof TaskSchema>;

export const TopicSchema = z.object({
  id: z.string(),
  band: z.number().int().min(1).max(7),
  topic: z.string(),
  subtopic: z.string(),
  items: z.string(),
});
export type Topic = z.infer<typeof TopicSchema>;

export const UnitSchema = z.object({
  id: z.string().regex(/^hsk\d-u\d{3}$/),
  band: z.number().int().min(1).max(7),
  index: z.number().int().positive(),
  title: z.string(),
  subtitle: z.string(),
  scenario: z.string(),
  canDo: z.array(z.string()).min(1),
  wordIds: z.array(z.string()).min(1),
  grammarIds: z.array(z.string()),
  topicIds: z.array(z.string()),
  /** Deterministic audio lesson length target. */
  targetMinutes: z.number().int().positive(),
  reviewStatus: z.enum(["auto", "reviewed"]),
});
export type Unit = z.infer<typeof UnitSchema>;

export const ExamSectionSchema = z.object({
  skill: z.enum(["listening", "speaking", "reading", "writing", "translation"]),
  itemCount: z.number().int().positive(),
  seconds: z.number().int().positive(),
  notes: z.string(),
});
export type ExamSection = z.infer<typeof ExamSectionSchema>;

export const ExamBlueprintSchema = z.object({
  band: z.number().int().min(1).max(7),
  label: z.string(),
  sections: z.array(ExamSectionSchema).min(1),
  passMark: z.number().min(0).max(1),
  notes: z.string(),
});
export type ExamBlueprint = z.infer<typeof ExamBlueprintSchema>;

export const SpineManifestSchema = z.object({
  generatedAt: z.string(),
  syllabus: z.string(),
  counts: z.object({
    words: z.number().int(),
    characters: z.number().int(),
    writingCharacters: z.number().int(),
    grammar: z.number().int(),
    tasks: z.number().int(),
    topics: z.number().int(),
    units: z.number().int(),
  }),
  byBand: z.record(z.string(), z.object({
    words: z.number().int(),
    characters: z.number().int(),
    grammar: z.number().int(),
    units: z.number().int(),
  })),
  sources: z.array(SourceRefSchema),
});
export type SpineManifest = z.infer<typeof SpineManifestSchema>;

export const CONTENT_SOURCES: SourceRef[] = [
  {
    name: "HSK 3.0 syllabus (2025), official vocabulary/characters/grammar/tasks/topics",
    url: "https://github.com/ofou/hsk",
    license: "Official standard data, mirrored; see repository",
  },
  {
    name: "Complete HSK Vocabulary (English senses, frequency, radicals)",
    url: "https://github.com/drkameleon/complete-hsk-vocabulary",
    license: "MIT",
  },
  {
    name: "HSK 3.0 grammar with English glosses",
    url: "https://gushichinese.com/hsk-3.0",
    license: "See site terms",
  },
  {
    name: "Unihan database (readings, radical-stroke, stroke counts)",
    url: "https://www.unicode.org/Public/UCD/latest/ucd/Unihan.zip",
    license: "Unicode License v3",
  },
  {
    name: "CC-CEDICT (fallback English glosses)",
    url: "https://www.mdbg.net/chinese/dictionary?page=cc-cedict",
    license: "CC BY-SA 4.0",
  },
];
