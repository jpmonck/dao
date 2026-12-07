# HSK Spine and Audio Pipeline: Operator's Manual

Run everything from the repository root. The pipeline is offline and deterministic: sources live in `content/vendor`, `scripts/build-spine.ts` writes `content/generated`, and every downstream consumer reads those packs.

## 1. What the spine is

| Entity | Count | Where it comes from |
|---|---|---|
| Words | 10,940 | Distinct `Word` values in `vocabulary.csv` (11,000 rows); first occurrence wins across bands, and the raw 11,000 rows are checked against `WordsCumulative`. |
| Characters | 3,088 | Distinct `Character` values with a parseable `Level` in `characters.csv`; checked against `CharactersCumulative` and the raw row count. |
| Handwriting characters | 1,200 | Glyphs present in `handwriting.csv`, stored as `writing: true`. |
| Grammar points | 593 | Rows in `grammar.csv`, checked against `GrammarCumulative`. |
| Tasks | 678 | Rows in `tasks.csv`. |
| Topics | 427 | Rows in `topics.csv`. |
| Units | 175 | `ceil(band words / BAND_UNIT_SIZE[band])`; sizes 15, 10, 25, 40, 64, 72, 140. |

Per band, in the same order (words · characters · grammar · units): HSK 1 300 · 246 · 70 · 20; HSK 2 199 · 125 · 78 · 20; HSK 3 494 · 284 · 96 · 20; HSK 4 994 · 441 · 95 · 25; HSK 5 1,589 · 431 · 70 · 25; HSK 6 1,786 · 413 · 50 · 25; HSK 7-9 5,578 · 1,148 · 134 · 40.

Band 7 is the jointly assessed HSK 7–9 paper; levels 7, 8 and 9 all map to band 7.

## 2. Source licences and attribution

`content/schema.ts` exports `CONTENT_SOURCES`, and `manifest.sources` embeds the same list in every build. Keep it as the provenance record.

- **ofou/hsk** (official 2025 syllabus mirror). Licence string: "Official standard data, mirrored; see repository". Attribute the standard, link the repository, do not imply exam-authority endorsement.
- **complete-hsk-vocabulary** (MIT). Include the MIT copyright and permission notice when redistributing a substantial portion.
- **CC-CEDICT** (CC BY-SA 4.0). The fallback gloss source, and share-alike. Rows that used it carry `cc-cedict` in `sources`. Redistribution of the derived gloss data must credit CC-CEDICT and link its licence, indicate modification, and license the adaptation under CC BY-SA 4.0 or a compatible licence. Because the glossary mixes MIT and CC BY-SA rows, treat it as containing CC BY-SA material: do not relicense it as proprietary or strip attribution from an exported pack. Keep the CC BY-SA material separable and attributed; get legal review before selling a bulk export.
- **Unihan** (Unicode License v3). Keep the Unicode copyright notice in redistributed character metadata.
- **grammar-en** (gushichinese.com). Schema notes "See site terms"; this is the source of the 330 `official-en` explanations. Confirm the terms before republishing that text outside the app.
- **grammar-enrichment** (local, machine-drafted). Not third-party data; entries are `auto-drafted` with a review obligation (section 7).

## 3. Rebuilding

```bash
pnpm content:build
```

The script reads the CSVs in `content/vendor/hsk/`, `complete-hsk-vocabulary.json`, `cedict.u8`, `unihan/chars.json` and `grammar-enrichment.json`. It writes `content/generated/{words,characters,grammar,tasks,topics,units,manifest}.json` plus `review-queue.csv` (words with non-empty `reviewFlags`).

Before writing, it verifies:

1. Vocabulary row count equals the final `WordsCumulative` value in `syllabus.csv`.
2. Character count equals `CharactersCumulative` and the raw `characters.csv` row count.
3. Grammar count equals `GrammarCumulative`.
4. Per-band assignment: words assigned to units in a band equal first-occurrence vocabulary rows for that band.

Any failure prints `Spine verification failed:` and exits 1 without writing. The build is deterministic because it is offline, uses no RNG, fixes `generatedAt` to `2026-11-27T00:00:00.000Z`, iterates in file order, sorts characters by band then glyph, and writes compact JSON. Same inputs produce byte-identical packs, so CI can diff `content/generated`.

## 4. The two data traps

### Sense suffixes: 本 vs 本1 vs 本2

The syllabus disambiguates homograph senses with a trailing digit on `Word`. The digit is metadata, never part of the written form. `build-spine.ts` matches `/^(.*?)(\d+)$/`, strips the digits into `hanzi`, and stores the integer in `sense` (default 1). 本 and 本1 both become hanzi 本 with sense 1; 本2 becomes hanzi 本 with sense 2.

Do not deduplicate by hanzi alone (that drops 本2 and every later sense); do not display or store the suffix (`validateSpine` hard-errors any digit in `hanzi`); do not hash ids from the hanzi — ids are `w` plus the zero-padded source row index, so sense rows stay distinct. A `hanzi "本1" contains a digit` error means a suffix leaked, usually because a caller re-read the CSV instead of the generated pack.

### Hyphens and apostrophes in pinyin

Source pinyin may contain hyphens, en/em dashes and apostrophes. The build replaces `-`, `–`, `—` with spaces. `splitSyllables` splits on `/[\s\-'’]+/`, so apostrophes are boundaries: `Xī'ān` is two syllables. `toNumeric` joins syllables with spaces, maps `ü` to `v`, and writes an unmarked syllable as tone 0.

Do not delete apostrophes (this merges syllables and breaks the tone-count check), leave a hyphen inside a syllable, or write `u` for `ü`. Never re-derive tones from hanzi: polyphonic characters disagree with the official syllabus. `validateSpine` hard-errors when `pinyinNumeric` differs from `toNumeric(pinyin)` or the tone count differs from the syllable count, and warns on mixed `ü`/`v` spellings.

## 5. Validation

```bash
pnpm content:verify
pnpm content:verify --strict
pnpm content:verify --json
```

`--strict` makes warnings fatal. `--json` prints one object (`ok`, `strict`, `syllabus`, `generatedAt`, `counts`, `byBand`, `errors`, `warnings`) and exits 1 on failure.

Hard errors: a pack fails its Zod schema; a word id is not `^w\d{5}$` or is duplicated; a unit id is not `^hsk[1-7]-u\d{3}$` or is duplicated; a grammar id is not `^g\d{3}$`; a unit references a missing word or grammar point; a word has an empty `unitId`, references a missing unit, is listed by more than one unit, is not listed by its assigned unit, or has a `unitId` that disagrees with the unit listing it; unit indices are not contiguous from 1 within a band; pinyin is empty or `pinyinNumeric` disagrees with `toNumeric(pinyin)`; tone count differs from syllable count; word band is outside 1–7 or differs from its unit's band; a grammar point has no example with non-empty `zh`; a `hanzi` contains a digit; or the manifest disagrees with the packs (words, characters, grammar, tasks, topics, units, `writingCharacters`, or a `byBand` sum).

Warnings (fatal only with `--strict`): empty `meanings` (ids listed, up to 10); non-empty `reviewFlags`; mixed `ü`/`v` spellings; a non-final unit not exactly `BAND_UNIT_SIZE` words, or a final unit longer than the band size; characters missing `strokes` or `radical`; grammar points missing an English explanation.

Today the spine passes with two warnings, both for `w07572` (精彩纷呈) and `w07793` (口哨儿): no English gloss, flagged `missing-english`.

## 6. Dialogues

Dialogues live in `content/dialogues/*.json`, loaded at runtime by `lib/content/dialogues.ts` and keyed by `unitId`. Every content word must come from the unit itself or an earlier unit in the same or a lower band; grammar-example vocabulary from those units also counts as known.

`scripts/verify-dialogues.ts` enforces: exactly one dialogue for every band-1 and band-2 unit (40 units); 4–6 turns, first speaker A, strictly alternating; non-empty hanzi/pinyin/English; no ASCII digits in pinyin; one pinyin syllable per hanzi; every hanzi run segmentable using allowed vocabulary; `targetWords` non-empty, unique, from the unit, and present in the dialogue; at least one turn that is not a question-answer pair; at most 70 hanzi.

Current coverage: **60 dialogues, 362 turns, bands 1–3** (20 per band). `verify-dialogues.ts` still hardcodes `hsk1.json` and `hsk2.json` and its band guard accepts only 1–2, so `hsk3.json` is loaded at runtime but is not yet CI-gated. The runtime loader loads every `.json`, so a new pack reaches the lesson builder without a code change.

## 7. Grammar English

Two sources feed `GrammarPoint.explanationSource`:

- `official-en` (330 points): matched from `content/vendor/hsk/grammar-en.csv` by the point's `Content`/`Subcategory`.
- `auto-drafted` (263 points): machine-drafted entries in `content/vendor/grammar-enrichment.json`, keyed by grammar id (`g001`…). Each entry must supply non-empty `title_en`, `pattern`, `explanation` and `example_en`.
- `none` (0 today): no English at all.

Every `auto-drafted` point is unreviewed. It is marked in the pack and in `sources` (`grammar-enrichment (auto)`), and must not be presented as official. A native-speaker reviewer should check the pattern, explanation and example translation before the point is publishable; after review, move the text into an official source or add a reviewed marker rather than silently relabelling it.

```bash
pnpm tsx scripts/check-grammar-enrichment.ts
pnpm tsx scripts/check-grammar-enrichment.ts --verbose
```

The guard reports total points, points still needing coverage, missing ids, explanations over 160 characters, `[gloss]` entries, and `pattern: "-"`; it exits 1 if an unglossed point has no complete entry. Today it reports `Needing coverage: 0` because the build applied all 263 drafts — its real job is catching a newly added grammar row with no draft.

## 8. Audio

```bash
pnpm audio:report
```

Measured on the current packs: **175 units, 60,340 timeline segments, 9,001 distinct `audioKey`s, 761,206 spoken characters, 35,701 unique (language, text) characters, 3,572.6 audio minutes, and $0.5712 one-time at $16 per 1M characters.** Generation deduplicates by `lang|text`: `pnpm audio:generate --dry-run` reports **8,958 unique files**, all currently missing. `public/audio` is empty, so the player uses browser speech until generation runs.

Counting rules mirror the generator: spoken characters count every `speak.text`; new characters and cost are distinct `(lang, text)` pairs allocated to the first band needing them; audio minutes include response gaps.

```bash
pnpm audio:generate [--band N] [--unit hsk1-u001] [--limit N]
                    [--dry-run] [--concurrency 4] [--force] [--words-only] [-h]
```

`--band N` restricts to one band; `--unit ID` to one unit; `--limit N` caps unique files; `--dry-run` reports files, characters and cost with no network or writes; `--concurrency N` defaults to 4; `--force` re-synthesises existing files; `--words-only` skips lesson sentences and records only the word list.

The plan is not limited to lesson segments. Every word in the syllabus gets a clip even when no lesson drills it, because the unit page, the vocabulary pages and the review deck show the whole list: a lesson presents ten words in Band 2 and about sixty-six in Band 7, while the list is 139. Those extra words are recorded in the tutor voice, which is the voice a lesson uses to reveal a word, so a flashcard and its unit agree. `lib/audio/manifest.test.ts` fails if a word's key has no entry. Today that is 10,896 distinct word texts and 13,706 manifest entries.

Providers: Azure first (`AZURE_SPEECH_KEY` + `AZURE_SPEECH_REGION`), ElevenLabs second (`ELEVENLABS_API_KEY`), otherwise a null provider that errors. The script loads `.env.local` then `.env`; each synthesis is retried up to three times (500 ms, then 1 s backoff). Files go to `public/audio/<lang>/<sha1>.mp3`; existing files are skipped unless `--force`.

Manifest format (`content/generated/audio-manifest.json`):

```json
{
  "generatedAt": "2026-11-27T12:00:00.000Z",
  "provider": "azure",
  "entries": {
    "w00001": {
      "lang": "zh",
      "text": "爱",
      "file": "/audio/zh/<sha1>.mp3",
      "bytes": 9120,
      "voice": "zh-CN-XiaoxiaoNeural"
    }
  }
}
```

Keys are content-addressed on `lang|text` only; voice and rate are excluded, so one clip serves every rate and voice hint, and the player slows playback locally.

Why per-request TTS is a cost trap: one pass over all 175 lessons is 761,206 spoken characters, or **$12.18** at $16/1M, every time it is synthesised. The unique corpus is only 35,701 characters, or **$0.57 once**. Pre-generation turns a recurring per-learner, per-play cost into a one-time bill plus storage.

## 9. Database

Apply the schema once per Supabase project:

```bash
psql "$SUPABASE_DB_URL" -f scripts/011_hsk_spine_schema.sql
# or paste the file into the Supabase SQL editor
```

The script is idempotent; it creates the content mirror (`hsk_words`, `hsk_characters`, `hsk_grammar_points`, `hsk_tasks`, `hsk_topics`, `hsk_units`, `hsk_unit_words`, `hsk_unit_grammar`, `hsk_content_versions`) and the learner tables (`hsk_item_progress`, `hsk_lesson_sessions`). Content tables are select-only under RLS for authenticated users; the sync writes with the service role, which bypasses RLS.

```bash
pnpm db:sync-spine --dry-run
pnpm db:sync-spine
pnpm db:sync-spine --force
```

Requires `NEXT_PUBLIC_SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY`. The script computes a SHA-256 over each pack name and its raw JSON bytes in fixed order (`words`, `characters`, `grammar`, `tasks`, `topics`, `units`) and compares it with the newest `hsk_content_versions.hash`. If they match it prints "Content hash already synced" and exits; `--force` overrides. Rows are upserted in batches of 500; the two join tables are cleared and re-inserted so removed links do not linger. `--dry-run` still requires env vars because it checks the version table, but writes nothing.

Read path: `lib/content/load.ts` reads the JSON packs synchronously, memoised per process — use it in builds, development, tests, audio generation, and routes that must not do per-request I/O (the current `/api/hsk/*` routes do). `lib/content/db.ts` is async and server-only — use it when instances must share content without shipping JSON, or when rows change independently of a deploy; it returns `[]`/`null` instead of throwing when Supabase is unconfigured.

## 10. Troubleshooting

| Symptom | Cause | Fix |
|---|---|---|
| `No units found for the spine.` | `audio:generate` found no units: `units.json` is empty, or the `--band`/`--unit` filter matched nothing. | `pnpm content:build`; check the filter against `units.json`. |
| `word "..." has N tone(s) but pinyin "..." has M syllable(s)` | Hyphen/apostrophe handling broke syllable splitting, or pinyin was hand-edited. | Rebuild; keep apostrophes as boundaries and hyphens as separators; fix the vendor row if the source is wrong. |
| `pinyinNumeric "..." does not match toNumeric("...")` | Numeric pinyin was edited independently, or `ü` became `u`. | Rebuild; never hand-write the numeric form. |
| CI says `content/generated` is out of date | A source CSV changed, or a pack was hand-edited. | `pnpm content:build` and commit the regenerated packs; the deterministic diff is the change. |
| `word "w..." hanzi "本1" contains a digit` | Sense suffix leaked into the written form. | Read the generated pack, not the raw CSV; strip trailing digits into `sense`. |
| `appears in multiple units`, or unit indices not contiguous | `units.json` was hand-edited. | Rebuild; never edit unit membership by hand. |
| `db:sync-spine` says "Content hash already synced" | Newest stored hash equals the packs on disk. | Confirm the rebuild changed a pack; otherwise use `--force` deliberately. |
| `Could not read hsk_content_versions` | Migration 011 not applied. | Run `scripts/011_hsk_spine_schema.sql` in the SQL editor or with `psql`. |
| Pronunciation returns 503, `configured: false` | `AZURE_SPEECH_KEY` or `AZURE_SPEECH_REGION` missing. | Set both. |
| Pronunciation returns 422, or 413 | 422: `RecognitionStatus` was not `Success`. 413: audio over 10 MB. | Re-record closer to the mic; send a shorter 16 kHz mono WAV. |
| `verify-dialogues` reports an `unmatched run` | The line uses a word not yet introduced. | Rewrite with vocabulary from the unit or earlier units. |
| Routes return 503 "Supabase is not configured" | Missing `NEXT_PUBLIC_SUPABASE_URL` / `ANON_KEY`. | Add them to `.env.local`. Review routes lack a missing-table detector, so a missing `hsk_item_progress` there is 500, not 503. |
| Lesson routes return 503 with the migration hint | `hsk_lesson_sessions` does not exist (`42P01`). | Apply migration 011. |

## 11. Adding a band 4 dialogue

1. Run `pnpm content:build` so `content/generated` reflects the current spine; the verifier reads `words.json`, `units.json` and `grammar.json`.
2. Create `content/dialogues/hsk4.json` (`{ "band": 4, "dialogues": [...] }`), one per band-4 unit, in the `Dialogue` shape (`unitId`, `title`, `setting`, `turns[]`, `targetWords[]`, `notes`).
3. Obey the contract: 4–6 turns, first speaker A, alternating, every field non-empty, pinyin without ASCII digits and with exactly one syllable per hanzi, at most 70 hanzi, at least one non-question turn, and `targetWords` drawn from that unit's list. Every content word must already exist in that unit or an earlier unit; the max-match segmenter rejects anything newer.
4. Extend `scripts/verify-dialogues.ts`: add `hsk4.json` to the hardcoded file list, allow band 4 in the band guard, and include band-4 units in `expectedUnits`. (`hsk3.json` needs the same whitelist/guard entries; it is loaded today but not yet gated.)
5. Run `pnpm tsx scripts/verify-dialogues.ts`; fix every violation. The runtime loads the pack automatically, but an unverified dialogue is unreviewed content.
6. Run `pnpm content:verify` and `pnpm audio:report`; dialogues change lesson scripts, so regenerate audio only after it passes.
