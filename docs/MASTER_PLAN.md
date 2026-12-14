# Dao (道) — Master Plan

Status: living document
Last updated: 2026-12-02
Owner: JP

This document is the only roadmap. `ROADMAP.md`, `docs/BUILD_PROGRESS.md` and
`docs/NEXT_STEPS.md` are superseded and carry a banner saying so; they describe a
v0 app that no longer exists.

---

## 0. North star

> A learner opens Dao for 12 minutes a day, talks to someone who remembers them,
> and can measure themselves against HSK 1–9 without ever feeling like they are
> doing flashcards.

Two numbers matter:

- **Weekly speaking minutes per active learner** — the habit.
- **HSK readiness accuracy** — the promise.

Everything below serves those two numbers, in that order.

---

## 1. Where the code actually is

Audited 2026-11-28, from the repo rather than from memory; figures re-measured
2026-11-30.

| Thing | State | Consequence |
|---|---|---|
| Code | 206 commits, ~111,700 lines in `app`/`lib`/`components`/`scripts` | Real system, not a prototype |
| Surfaces | 63 pages, 28 API routes | Breadth is done; depth is not |
| Tests | 1,484 passing, 224 suites (unit tests in `lib/` and `scripts/`) | Pure logic is well covered; route behaviour is still untested |
| CI | Green on `main`; runs `pnpm verify:ci` | The full gate can fail a push |
| Deploy | Vercel, `v0-mandarin-learning-app-steel.vercel.app` | Live site can regress unnoticed |
| Content | 175 units, 10,940 words, 3,088 characters, 593 grammar points | HSK 1–9 spine complete and verified |
| Input corpus | 350 graded readings (50 per band 1–7), 2,709 recorded sentences, 18 mock papers | Extensive reading and timed exams are both real, and both gated |
| Dialogues | 175 dialogues / 1,162 turns, all seven bands | Verified by `pnpm content:dialogues` |
| Audio | **11,279 clips committed, 165 MB; 175/175 lessons complete in every band** (measured 2026-11-30) | Every lesson plays static audio; no `speechSynthesis` on the lesson path |
| Pronunciation | Local pitch-contour scorer + Azure wrapper; synthetic golden set, no human tier | Citation 86.7% in v1 and v2; words 21.3% (v1) / 40.4% (v2), so word scoring must not grade a learner |
| Database | Supabase URL and keys set. Since 2026-12-02 the real migration set is applied to Postgres in CI (`pnpm test:db`, 97 assertions), so the schema and its RLS are exercised — but no DB-backed route has been run end to end | Auth and sync are half-proven: the schema, not the handlers |
| Atlas | 42 milestones, 9 domains, 7 trails, 40 remediation edges | The model is the best thing in the repo |
| Planner | Reads the graph and the evidence store (`lib/planner/atlas-plan.ts`, `lib/atlas/evidence.ts`) | Milestones clear and failures repair (S1); server-side persistence is still S7 |
| Glosses | 0 words flagged `gloss-variant` (measured 2026-11-30) | Curated glosses resolved the review queue |

### The three facts this table hides

1. **Most of the loops close; the speaking one does not.** Content, drills,
   planning and the graph all exist, a session reaches real audio in every band,
   measured evidence clears and fails milestones (S1), and `/today` composes
   from the atlas plan (S4). The far end is still open: the speaking loop's
   examiner error events do not yet write evidence (S5), and none of it lives
   on the server yet (S7).
2. **The gate is real, but narrow.** CI runs `pnpm verify:ci` on `main` and a
   broken push is refused. It still has zero route tests and zero end-to-end
   tests, so the server routes are gated by typecheck and build rather than by
   behaviour.
3. **The audio purchase is made.** All 9,775 budgeted keys are generated and
   committed — 48,210 unique characters — for about **$0.77** at $16 per million
   characters (`pnpm audio:report`).
   The remaining quality jumps are engineering, not purchases.

---

## 2. The rule, and where it holds

> Nothing counts until it runs where the code runs.

`pnpm verify:ci` (typecheck → rebuild spine → vocab order → spine drift →
validate → dialogues → **audio coverage** → tone calibration → the full suite →
build) is the gate. `.github/workflows/ci.yml` calls that exact script, and
`.githooks/pre-push` calls it too, so local and CI cannot drift. It first ran
green on 2026-11-28, after the repo was made public.

Two more gates run as separate CI jobs, both added since this section was first
written:

- **`pnpm test:db`** applies the real migration set to a real `postgres:16` and
  asserts what the routes assume — every named table and column exists, RLS is on
  with a policy per table, content reads signed out, one learner cannot see
  another's rows, and every public table's grants match the stated model. It is a
  separate job so the unit gate stays runnable without a database.
- **`pnpm audio:report`** fails if the lesson-generation bill moves past its
  threshold.

What it still does not cover: a browser, and therefore end-to-end flows. Route
handlers are called directly as functions in `lib/api/routes.test.ts`, which pins
their promises (bounded `limit`, a 400 rather than a silent default,
deterministic payloads, cache headers) but cannot catch a client that never calls
them, a redirect loop, or a hydration mismatch in a real session. Those are found
by loading the page, which is what the screenshots in this document are for.

---

## 3. The coding journey

Each ship is a **closed loop**, not a feature list. They are ordered by what
unblocks the most, the same rule the atlas planner applies to the learner.

### S0 — Make the gates real

**Why now:** every other ship's exit criterion assumes CI can fail a build. Half
a day of work protects all of it.

**Write**
- Resolve Actions billing (public repo, spending limit, or another runner).
- `pnpm verify` as a `pre-push` hook in `.githooks/`, installed by `pnpm hooks`.
- A README badge that is honest: it must be possible to see red.
- Delete or banner the three legacy roadmaps.

**Exit gate:** a green run on `main`, and a deliberately broken push is refused.

**Size:** S. **Depends on:** nothing.

**Shipped 2026-11-28.** The repo is public, so Actions minutes are free. First
green run: [run 46091768003](https://github.com/jpmonck/dao/actions/runs/46091768003),
both jobs green. `pnpm verify:ci` is now the single definition of the gate and CI
calls it, so the two cannot drift. `.githooks/pre-push` runs it on every push;
`git config core.hooksPath .githooks` was applied, and `pnpm hooks` re-applies it
on a fresh clone. The three legacy roadmaps are marked superseded.

---

### S1 — Close the evidence loop

**Why now:** the graph is the differentiator and it cannot move. `/plan` renders a
42-milestone atlas and then passes an empty passed-set, so the plan is
permanently day one. A curriculum that never advances is a diagram.

**Write**
- `lib/atlas/evidence.ts`: a local evidence store keyed by milestone id, recording
  pass/fail, a timestamp, and the measurement that justified it.
- Each activity emits evidence it already computes: tone-drill accuracy, listening
  accuracy, lesson completion, review retention, tutor end-of-session diagnostics.
- `AtlasDay` reads it instead of `new Set()`, and each milestone block gets
  *mark passed* / *mark failed* controls, with the failure feeding the existing
  remediation path.
- `/progress` shows tier and domain position, and what is now unlocked.

**Exit gate:** tests prove that (a) a pass clears a milestone and unlocks its
dependants, (b) a recorded failure changes tomorrow's plan to the repair path,
(c) replaying forty simulated days of real activity outputs advances at least ten
milestones, and (d) evidence survives a reload.

**Size:** M (3–5 days). **Depends on:** S0.

**Shipped 2026-11-28, with one honest gap.** `lib/atlas/evidence.ts` stores
measured and self-reported records, latest-wins, and `/plan` reads it: each
milestone block now has *I can do this* / *Not yet*, and a *Not yet* routes
tomorrow to the cause. `/progress` shows tier position and the available
frontier. 21 new tests cover parsing, regression-after-pass, unknown ids, quota
failure, the measured thresholds, and the loop closing (a pass moves the plan on;
a failure produces a repair).

**Extended 2026-11-28: ten milestones are now measured, not two. By 2026-11-30
the count is twenty-two.**
`sound.tones-isolated` (single-voice proxy, labelled) and `listening.slow` come
from accuracy. Two more came from the grammar drill once it started recording
*which* point and *which* item an answer came from: `grammar.aspect` (the eight
syllabus points under 动作的态 — 了1, 了2, 在/正在, 呢, 着, 过) and
`grammar.core` (band 1–2 sentence-ordering items only, because cloze and
translation do not isolate word order).

Items are counted, not attempts: the same cloze answered five times is one item,
so a milestone cannot be cleared by grinding one sentence, and a retry replaces
an earlier miss. Each record says what it did not test — "recognition, not free
production", "arranging given pieces". A test asserts the eight aspect ids still
carry the category 动作的态 in the content pack, so a rebuild that renumbers them
fails loudly instead of measuring the wrong structures.

**Extended again, 2026-11-28: five more, and three of them can only fail.**
`sound.tones-talkers` is the real four-option test — one syllable, all four tones
on offer, six recorded voices rotating so a 24-trial set shows each voice four
times. Chance is 25%, so 80% means something and 45% means the contrast is
unheard; a pass also requires six *distinct* voices in the log, because 24
perfect answers from one talker is a different claim. The single-voice
`sound.tones-isolated` stays, excluded from these trials by point id and still
labelled a proxy.

The vocabulary size test measures `lexicon.500` on its stated recognition half
and can only *rule out* the four above it: the estimator corrects for a 25%
guessing floor and widens with an Agresti–Coull interval, and a milestone is
never confirmed by an upper bound that cannot reach it.

**The order changed on 2026-11-29, and 20,000 became measurable with it.** The
test used to sample the syllabus word list, which ends at 10,068 ranked words, so
a 20,000-word test had two of its five slices past the end of the list. The order
is now built from a 50,000-entry subtitle corpus (FrequencyWords, MIT) by
`scripts/build-vocab-order.ts`: Chinese tokens only, traditional folded onto
simplified through CC-CEDICT, kept only where a sense exists, rare-glyph results
dropped. 22,000 words survive, which is 4,000 of headroom above the largest
milestone.

Three things follow, and all three are stated in the drill rather than filed
away:

* The population is general frequency, not the syllabus. `lexicon.500` now means
  "the 500 most frequent words", which is what the milestone says, rather than
  "the first 500 the course happens to teach".
* Subtitles are dialogue, so spoken vocabulary is over-weighted against written.
  This is the same trade-off SUBTLEX-CH makes; its licence is research-only, and
  the MIT list is what can be vendored. `scripts/build-vocab-order.ts` records the
  source, licence and SHA-256 in the generated file, and a test asserts they are
  there.
* Answers recorded under the old order no longer count. `vocabPoint` is versioned
  (`vocab.v2.500`), because ranks from two different corpora are two different
  rulers and an estimate that mixed them would slice answers from one scale as if
  they came from the other.

Of 42,894 Chinese tokens in the source, 10,012 are phrases no dictionary glosses
(这是, 我要) and are dropped before ranking rather than asked with invented
meanings. `vocabFeasibility(level)` still runs on every level — a level is
feasible when each slice can supply two disjoint sets of four — so a shorter list
turns a level off instead of quietly asking a fifth of nothing.

An earlier version of this note recorded a source-data bug in the HSK list: 33
entries carry a frequency of exactly 1,000,000, which is not a rank (面条儿,
公交车, 男孩儿 among them), and sorting on the number alone filed them with a
literary essay's vocabulary. That list is no longer what the test samples, but the
lesson stands: a sentinel is not a measurement.

`grammar.bei` and `speaking.survival` can only fail. Choosing among four
renderings of a 把/被 sentence is not converting one, and reading lines to a
recogniser is not an eight-minute roleplay — but near-chance choices on fifteen
items, or half of twelve distinct lines coming back as the wrong sentence, is a
real falsification.

**Extended 2026-11-29: `reading.sentences`, the first milestone measured against
its own sentence.** Every other measured milestone is a proxy for a capability:
recognising tones from four options is not hearing them in a conversation. This
one is not, because its evidence line is a behaviour a browser can watch — *300
characters of graded text in four minutes, 90% comprehension*. Five passages were
authored for it, each over 300 characters with ten four-option questions, and the
drill (`/drills/reading`) counts characters, times reading, and then asks.

Four content rules do most of the work, and each one caught a real problem:

* **Characters mean Chinese characters.** The reading library's `length` counts
  `，` and `。` as well, which is right for sizing a text and wrong for this bar:
  a passage could reach 300 with 250 characters of prose. Counting only hanzi sent
  three of the five passages back to be lengthened.
* **The band is computed, not declared.** It is the lowest band at which the
  passage clears 95% coverage under the reader's own tokeniser. All five landed at
  band 3, which is where they honestly sit; none is labelled by intention.
* **Every question's answer has to be readable at that band.** Questions declare
  the words their answer turns on, and a test fails if one is above the band — a
  question that hinges on an unreadable word is answerable only by guessing, and
  the 90% it feeds would not be comprehension. This forced the spiciness out of
  one passage (辣 is above band 3; 甜 is not), the cake decorations out of another,
  and turned 三点十分 into 三点半.
* **The clock stops when the reading stops.** The questions appear afterwards, so
  the number is reading time rather than answer time.

The passage stays on screen while the questions are answered, which is a
deliberate choice — this measures comprehension of what was read, not memory of
it — and it opens a hole: start the clock, stop it at once, read during the
questions, score ten. So a sitting under a floor of 60 seconds per 300 characters
is not evidence. It is not a failure either; it is recorded as unjudged, and it
does not occupy the passage's one slot, so the real attempt that follows still
counts. A browser run at automated speed produced exactly this case before the
floor existed: 10 of 10, "read in 0:00".

Only the first sitting on a passage counts, because the answers are shown when the
set is submitted and a second run measures this page. A pass needs 9 of 10 inside
the scaled clock; a failure needs 2 of 10 or worse, which is inside the noise a
25% guess rate produces. Five of ten is neither, and is left unjudged.

What it does not test: ten questions sample a passage rather than summarise it,
and one passage is a sitting, not a level. The record says both.

**Extended 2026-11-29: `grammar.complements`, fail-only, and a shared drill.**
The milestone asks for fifteen sentences rewritten with the right result,
directional or potential complement, and a narrated sequence using directionals.
The drill (`/drills/complements`) does the first half and says it does not do the
second, so it can rule the milestone out and never clear it — the same rule as
把/被, for the same reason.

Three design points did the work:

* **The English gloss is part of the item.** 我看完那本书 and 我看好那本书 are both
  grammatical; only a gloss that pins "to the end" versus "properly, ready" makes
  the question answerable at all. Without it the drill would ask for a
  preference, not a complement.
* **Bank balance is a test, not a hope.** Five items per class, asserted, because
  a bank that drifted to eight result items and three potential ones would be
  measuring a third of a milestone named after three things.
* **The distractors are the errors, not shuffles.** A bare verb with no outcome,
  the wrong complement (完 for 好), 得/不 in the wrong slot (我不看懂), 来/去 from
  the wrong side, and 得 written as 的. Each is labelled after answering, so a
  miss names the misconception instead of only scoring it.

The bank is authored rather than corpus-sourced, and the page says so: the
syllabus ships no complement transformation set, and inventing provenance would
be worse than admitting the authorship.

Both grammar transformation drills now share `TransformationDrill`, a shell that
takes a variant, a point id and a failure-label map. Duplicating the component
would have meant two copies of the keyboard order, the saved-count read-back and
the failure badges drifting apart — and the next transformation drill (着/了,
degree complements) then costs a bank rather than a component.

**Extended 2026-11-29: `script.char-1800`, the first script measurement that can
pass.** The milestone asks for an unseen 150-character news item read at 95%
character recognition with 80% of compounds glossed. `/drills/news` asks twenty
character questions and ten compound questions sampled from the item the reader
has just read.

Three things made it honest rather than plausible:

* **The sample frame is the text.** Characters are sampled evenly through the
  item rather than from the opening sentence, so the estimate is of *this text*,
  which is what the milestone measures. Twenty is the smallest sample that can
  express 95%: nineteen of twenty.
* **The pinyin source had to change.** The frequency order gives single
  characters corpus readings — 个 as *gě*, 约 as *yāo* — so a fair test was
  impossible from it. The character spine (`characters.json`) gives gè and yuē.
  Characters with a second common reading are excluded, because the spine carries
  one reading each and asking 长 could mark the right answer wrong.
* **The compounds are declared, not discovered.** Automatic segmentation produced
  三条 glossed "three of a kind" for 三条地铁线. Each item now names its ten words,
  which is the only way to know the sense asked for is the sense the text uses.

Near misses are unjudged, not failed: 18 of 20 and 7 of 10 met neither bar and
crossed no floor, and a failed record is a claim that the capability is absent.
Only the first answer to each question counts, because the correct pinyin and
glosses have been on screen after that.

**Extended 2026-11-29: `sound.connected-speech`, fail-only, with the reason
stated.** The milestone names three things — third-tone sandhi, the 一/不 shifts,
and neutral-tone reduction. `/drills/tones-connected` records twelve
eight-syllable phrases at natural rate and asks for the tone sequence; each
distractor differs by exactly one syllable. Neutral-tone reduction and fast
delivery are in the set. Sandhi is not, and the page says why: the phrases are
synthesised, and nothing here can verify what the synthesizer does with 3+3 or
一/不. A question whose right answer nobody has checked is worse than no
question, so the drill can only rule the milestone out.

One defect the browser run caught: with a plain shuffle, seven of twelve answers
sat in the first slot, and clicking the first option scored 58% without any
listening. Answer positions are now balanced by construction — three per slot,
assigned in a seeded permutation — so a fixed click is exactly 25%. Re-checked:
the same blind run scored 3 of 12 and wrote the expected failed record.

The other twenty milestones are self-reported until a purpose-built check
exists — twenty-two of the forty-two are measured as of 2026-11-30. That is
deliberate: inventing a number for "can hold an argument" would
make the graph look alive while teaching the learner that its verdicts mean
nothing.

---

### S2 — Ship the audio

**Why now:** it costs $0.77 and one day, and it removes browser speech synthesis
from the core lesson path. Nothing else on this list has that ratio.

**Write**
- Run `pnpm audio:generate` with a TTS key; publish the clips (object storage +
  CDN, or committed for HSK 1–2 if size allows).
- `AudioLessonPlayer` prefers a clip and only falls back when one is genuinely
  missing; report the missing count instead of silently synthesising.
- CI asserts the committed manifest matches the generated set.

**Exit gate:** the first HSK 1 lesson plays end to end with **zero**
`speechSynthesis` segments, and the missing-clip count is zero for bands 1–3.

**Size:** S (1 day + a TTS key). **Depends on:** S0.

**Half shipped 2026-11-28: the seam was missing, not just the files.** The
generator wrote `content/generated/audio-manifest.json`, but nothing read it, so
generated clips would have been ignored and the player would still have fallen
back to browser speech. `lib/audio/manifest.ts` now parses the manifest with a
path whitelist (relative, `zh|en/`, `.mp3` only), and `getLessonScript` attaches
the subset each lesson needs. A missing manifest stays a valid state.

Verified end to end with one synthetic clip: the loader attached 1 of 25 keys,
`/hsk/unit/hsk1-u001` carried the `/audio/zh/…mp3` URL, and the file served 200.
The artifact was then removed; `public/audio` is still 0 bytes.

**Shipped 2026-11-28: 1,530 clips, $0.27.** Every turn of every authored
dialogue is rendered in the voice of its speaker — 175 dialogues, 1,151 turns,
1,146 unique MP3s across 12 zh-CN neural voices, deduplicated by (text, voice).
The listening drill now resolves the clip for each item and plays it; browser
synthesis survives only as a named fallback, and the attempt logs which of the
two it used. Evidence counts recorded attempts once there are twenty of them and
says plainly when it had to borrow synthesised ones, because a pass on the
operating system's voice is not a pass on the course's recordings.

The tone set is 384 clips ($0.006): sixteen syllables whose four tones are all
taught, each in all four tones, every one in six voices. Four tones per syllable
is what keeps the four options equally likely — a corpus that never speaks one
of them would let a learner eliminate it without listening.

**Generated 2026-11-28 with Azure.** Bands 1–3 are complete and committed:
1,684 clips, 22 MB, 100% key coverage on all 60 lessons
(`pnpm audio:verify`). Generation took 104 s + 89 s + 177 s and cost, at the
free-tier list price, nothing: the unique-character count was well under the
500k monthly allowance.

Two bugs were found only by generating for real, which is why the dry run is not
the test:
- Nothing read the manifest (see above).
- The path whitelist rejected the `/audio/zh/…` form the generator actually
  writes, so every entry was silently dropped — coverage read 0/655 until the
  normalisation was fixed and covered by a test.

**Completed 2026-11-29: all seven bands, committed rather than uploaded.** The
remaining 8,177 files were generated band by band (HSK 4: 1,307; HSK 5: 1,591;
HSK 6: 1,759; HSK 7–9: 3,365; plus 155 that the reworked lesson builder and
dialogue rewrites added afterwards). `pnpm audio:verify` reports 175/175
lessons complete and 10,571/10,571 required clip uses, across 11,279 files and
165 MB in `public/audio/zh` (re-measured 2026-11-30 after the content rebuilds).
The pruning pass found zero files unreferenced by the manifest. Committing the binaries was the deliberate choice: it keeps the
free, anonymous lesson path working from the repo alone. It also means a future
voice change adds another large binary set to history, so object storage remains
the right move before a model swap; the `base` machinery below is still the path.

The object-storage path is in place and tested, ready if the binaries move out of
the repository:
- the manifest gains an optional `base` (a bare https origin, validated);
- the runtime prefixes it when resolving a clip, so there is no second
  configuration source and a stale env var cannot point at the wrong store;
- `pnpm audio:upload` uploads idempotently (the path is the content hash), writes
  `base` only after every file lands, and refuses to run if a key the lessons
  need has no file on disk;
- `audio:verify` checks 5 sampled URLs when a base is set, and every file on
  disk when it is not;
- in development, a clip that exists locally is preferred over the remote one,
  so working offline still plays the lesson.

To move the clips, add `BLOB_READ_WRITE_TOKEN` to `.env.local`, run
`pnpm audio:upload`, and commit the manifest. The committed mp3s then become
redundant and can be removed in a follow-up.

---

### S3 — Make the tone score trustworthy

**Status: harness shipped 2026-11-28; citation now clears the 85% bar, words do
not.**

The measurement exists, and the number is published rather than assumed. It is
also the number that the scorer failed at first: the opening measurement below
was taken on the original Yunxi clips, and the tutor-voice swap documented in
S3b re-measured the same code much higher.

**Shipped**
- `content/eval/tone-golden.json` — 60 single-syllable items, 15 per tone, across
  varied onsets and rhymes, with tier (`synthetic` / `human`) and consent fields.
- `content/eval/audio/*.wav` — 60 committed 16 kHz mono clips (3.0 MB), so the
  evaluation is hermetic: no network, no Azure key, no ffmpeg in CI.
- `scripts/build-tone-golden.ts` — regenerates the synthetic tier via Azure TTS.
- `scripts/eval-tone.ts` + `lib/eval/tone-eval.ts` — agreement, per-tone recall,
  confusion matrix, distance margins, and an optional threshold fit.
- Pitch tracker: the difference function is now normalised from lag 1 (it was
  starting at `minLag`, which left `d'(τ) = τ` and made the first lag unusable),
  and `stabiliseOctaves` repairs single-frame octave slips from creak and
  breathy onsets. A test now runs a synthetic glide through the WAV decoder and
  asserts the trajectory survives, which the old tests never checked.
- CI runs `pnpm tone:eval` as a **ratchet**: it fails on a regression below the
  measured baseline, and prints the gap to the target.

**The number as of 2026-11-30: 86.7% agreement on the citation tier** (52/60)
and **21.3% on the 47 two-syllable words** (`pnpm tone:eval`). Target 85% for
both. Per tone, citation: T1 100% · T2 87% · T3 60% · T4 100%.
At the current thresholds 19 of 107 correctly produced tones are called wrong
(17.8%; the gate is under 10%).

Before the 2026-11-28 voice swap the same scorer measured **65.0% citation**
(39/60; T1 53% · T2 87% · T3 33% · T4 87%) and **12.8% words** on the Yunxi
clips, with a median distance margin of 0.21 semitones between the best and
second-best template. The diagnosis below was measured on that material and is
kept as the record of why the model, not just the tuning, had to change.

**Diagnosis** (each point measured, not assumed)
1. The tracker is not the main culprit. It recovers a 250→130 Hz glide to
   within 1 Hz per frame, and steady tones exactly. It also locks onto the
   second harmonic of male TTS output, which is harmless: a uniform octave
   shift is invisible to a median-referenced contour.
2. **The calibration material is the problem, and it is specific to isolated
   syllables.** Measured on the shipped lesson audio in `public/audio/zh`,
   sentences span 8–24 semitones of pitch movement. The 60 single-character
   golden clips span 3–6. The templates were drawn for sentence-scale contours;
   the golden set was built from the one audio type that has none of them. A
   lone character is read by both Azure and the macOS voices in a slow, flat,
   citation style — the clips are 1.7 s long for one syllable, which is the
   tell.
3. T3 fails because its shape (dip ~3 st, recover ~4 st) is the closest of the
   four to a plain falling declination, and it is the shortest and most
   creak-prone tone. It is the first thing to break when the margin is near zero.
   Its dip also sits right at the octave-repair threshold: setting that
   threshold to 8 semitones instead of 12 clips legitimate T3 dips and costs
   13 points of T3 recall, which is why the repair is anchored at exactly one
   octave.

**What the representation work ruled out.** Each of these was measured against
the same 60 Yunxi clips, before the 2026-11-28 voice swap, so none of them is a
hunch. The shipped row re-measures at 86.7% after the swap (S3b).

| Representation | Agreement |
|---|---|
| 20-point median-referenced contour, DTW vs templates (shipped) | 65.0% |
| Leave-one-out nearest centroid over range-normalised contours | 53.3% (T3 0/15) |
| Chao 3-digit letters, referenced to the syllable's own range | 50.0% |
| Chao 3-digit letters, referenced to the whole utterance | 40.0% |
| Carrier clips (syllable repeated), same scorer | 60.0% (T3 6.7%) |

Two findings from that table matter beyond the numbers. First, referencing the
contour to the utterance rather than to the syllable *loses* information here,
because a T3 sits low in the speaker's range and a T4 starts high — centring
each syllable on its own median deletes the one cue that separates them in
citation form. Second, the carrier clips made T3 *worse*, from 33% to 6.7%: the
first of two third tones undergoes **T3 sandhi** and is spoken as a rising T2.
A carrier is not a free fix; it has to avoid the sandhi contexts it creates.

Verifying the carrier hypothesis also produced the useful control: in the
four-item list 「妈 麻 马 骂」 the same voice produces textbook contours — T1
flat, T2 rising ten semitones, T3 dipping eight, T4 falling twelve. The TTS is
capable; a single-character prompt is what it flattens.

**Conclusion.** A single isolated syllable does not carry enough measurable pitch
movement for any representation to separate four tones at 85%, and four
independent pitch estimators (autocorrelation, YIN, harmonic product spectrum,
spectral peak) disagree about individual single-syllable clips. This is a
material limit, not a modelling one — so the fix is not a cleverer classifier
over the same clips. Tone scoring should calibrate and operate **on words and
phrases in context**, where the shipped audio already shows 8–24 semitones of
movement and where a learner's own recording has the same richness. Scoring one
citation syllable in isolation was the case the app shipped at the time.
**Superseded by the voice swap in S3b:** on the tutor voice the same scorer
reaches 86.7% citation (52/60), so the limit was the recording rather than the
information in a citation syllable. Whole words still do not clear the bar.

**In context, measured.** The set now also holds 47 two-syllable words drawn
from the HSK vocabulary (`content/vendor/hsk/vocabulary.csv`), chosen to cover
14 of the 16 tone pairs with every tone full and no sandhi context: no 一 or 不,
no T3+T3. The label is a tone *sequence*, the scorer wins an item when the right
sequence has the lowest total distance, and each word is split into two slices
of equal duration. These are the Yunxi baseline; after the voice swap the same
v1 scorer measures 86.7% citation and 21.3% words (v2: 86.7% / 40.4%), and the
per-position numbers move to 71.0% / 44.7%.

| Case | Items | Agreement | Chance |
|---|---|---|---|
| One citation syllable | 60 | 65.0% | 25% |
| Two-syllable word, whole sequence right | 47 | 12.8% | 6.25% |
| First syllable position | 47 | 63.6% | 25% |
| Second syllable position | 47 | 23.4% | 25% |

The first position scores like a citation syllable; the second collapses. That
is not an alignment artefact — an alignment failure would hurt both positions
equally. It is the same disease as T3/T4 in one syllable: the second syllable of
a word carries phrase-final declination, the scorer median-centres each slice
and so reads that fall as the tone itself, and everything final looks like T4.
The cue that separates tones is the *shape relative to the speaker's level*;
centring on the slice's own median deletes the level.

So the in-context path is not a re-calibration. It needs a scorer that models
pitch level and declination — speaker-referenced contours with declination
removed — and a syllable aligner better than "split the duration in half".
Until then word-level tone scoring must not be offered in the UI, and the
ratchet holds both numbers where they are.

**Still required:** the human tier. A synthetic-only set calibrates one voice
reading canonical tones; it cannot tell you whether a learner's attempt was
understood. Record 50+ human utterances with consent before calling this done.

**Exit gate:** a published agreement number in the README, a CI report that shows
it moving, and no threshold change without the number attached. *The README
number exists; as of 2026-11-30 it is 86.7% citation (v1 and v2) and 21.3% (v1)
/ 40.4% (v2) words.*

---

### S3b — Pitch scoring v2

**Why its own ship:** S3 built the instrument and the instrument convicted the
model. The scorer cannot be repaired by tuning, and the repairs span the pitch
representation, the alignment, and the calibration set. Squeezing that into S3
would hide it inside a measurement task.

**What is actually wrong**, in the order the evidence points at it:

1. **Pitch level is deleted.** `scoreTone` centres every slice on its own median,
   so a T3 that sits low in the speaker's range and a T4 that starts high become
   the same falling shape. That is why citation T3 measured 33% (60% after the
   voice swap) and why the *second* syllable of a word measured 23% on the
   Yunxi clips (44.7% for v1 after the swap): the final syllable's declination is
   read as the tone. Any fix that keeps per-slice centring fails the same way.
2. **There is no aligner.** Words are split by dividing duration by syllable
   count, so a boundary can land mid-vowel. `scoreSequence` says so and nobody
   measures the cost; S3's per-position numbers show it.
3. **The templates are five hand-drawn points** scaled by a constant, compared
   by DTW against contours whose measured range is 3–6 semitones for citation
   and 8–24 for sentences. The templates were drawn for the second and calibrated
   on the first.
4. **The calibration set is one voice.** Synthetic items can prove the scorer
   separates canonical shapes; they cannot say whether a learner was understood.

**Design**

- `speakerSpace(hz)` — map a contour into the Chao 1–5 space using the speaker's
  own floor and ceiling, with an explicit bootstrap (first seconds of speech, or
  a reference phrase) and a declared fallback. Level survives; shape is compared
  within the same space.
- `alignSyllables(samples, sampleRate, count)` — boundaries from energy valleys
  between voicing runs, even division only as a last resort, returning
  confidence so the UI can decline to score rather than guess.
- `scoreWord(contour, tones)` — per-syllable distance in Chao space combining
  level pattern and shape, with one fitted boundary for `match`/`close`/`wrong`.
- Calibration: human recordings with recorded consent, plus the existing
  synthetic tier as a regression control.

**What has already been tried, and failed**, so the next attempt does not
repeat it. Everything here was implemented against the 47 committed words:

- **Even-duration slicing versus real alignment.** An energy-valley aligner was
  written and measured: it placed sane, ordered boundaries on 107 of 107 clips,
  then produced 10.6% word agreement against 12.8% for even slicing, and cut
  position one from 63.2% to 36.2%. Better boundaries made the score worse,
  which means the boundary is not the binding constraint.
- **Declination removal.** Least-squares detrending of the whole word: 10.6%.
- **Shared-level scaling** (no per-slice centring, normalised by the word's own
  RMS): 6.4%, and position one fell to 29.8%.
- **Chao digit letters**, referenced to the syllable (50%) and to the utterance
  (40%) on citation items.
- **Leave-one-out nearest centroid** over range-normalised contours: 53.3%,
  with T3 at 0/15.

The pattern across all of them is that no rearrangement of these contours
recovers the tone, which points at the comparison itself: comparing a measured
contour to a five-point hand-drawn ideal, in a space where one of the two
dimensions (level) has been removed. S3b should begin by building the
speaker-space model and measuring on it, not by adjusting the current scorer.

#### First pass — built and measured 2026-11-28

`lib/pronunciation/speaker-space.ts` implements the representation above: a
speaker space bootstrapped from a reference (`speakerSpaceFromContours`), the
Chao mapping, a concatenated expected path per tone sequence, DTW over the whole
utterance, and `anchorOctaves` for a whole-clip octave offset. Ten tests.
`pnpm tone:eval:v2` scores it on the same 107 items as v1. These are the Yunxi
numbers; the voice swap below re-measures v1 at 86.7% / 21.3% and v2 at
86.7% / 40.4%.

| | v1 (citation / words) | v2 (citation / words) |
| --- | --- | --- |
| Agreement | 65.0% / 12.8% | **66.7% / 23.4%** |
| Word position #1 / #2 | 63.6% / 23.4% | 57.4% / 29.8% |

Word agreement nearly doubles, which is the direction the diagnosis predicted:
level is real information. It is still a quarter of the way to the gate, and the
measurement says why. Three findings, in order of size:

1. **Half the committed clips are an octave out.** The same voice renders /ma/
   at 250 Hz for T1 and 137 Hz for T2 — verified against the harmonic spacing in
   the spectrum, and reproducible by re-synthesising the same text with the same
   provider, so it is in the audio rather than in the corpus or the tracker.
   Anchoring each clip's median by whole octaves (`anchorOctaves`) cuts the
   within-tone spread of median level from 3.1–3.8 to 2.3–2.8 semitones, and it
   is what lets v2 edge out v1. It does not make the level trustworthy.
2. **Within-class register noise is the size of the signal.** After anchoring,
   the same tone still varies by about one Chao level across clips, and two
   recordings of the same tone pair differ by up to 5 semitones. A level
   classifier built on these 107 items is working at a signal-to-noise ratio of
   about one.
3. **Final syllables are neutralised.** In an isolated two-syllable word the
   final T2 does not rise (金额, 天鹅 fall monotonically end to end) and the
   final T3 falls flat instead of dipping. That is ordinary phrase-final
   Mandarin, and it means **citation templates cannot be the targets for the
   last syllable of a word, whatever the representation.** Position two is at
   29.8% because the target is wrong, not because the contour is.

A real energy-valley aligner was re-measured on the way through: it places
ordered boundaries on 107/107 clips with a mean valley depth of 0.64, and with
level-preserving landmarks scored by leave-one-out centroids it lifts word
agreement to 34% — the best number any variant produced, and still not a gate.
(That 34% is a different scorer, so it is evidence about alignment, not a v2
result.) Alignment helps once level is kept, which is the opposite of what it
did in S3, where centring had already thrown the level away.

#### Gate A — built, measured, falsified 2026-11-28

The diagnosis above said position two fails because the final syllable is
neutralised, so the fix is to record the word somewhere other than phrase-final.
`pnpm tone:golden:frames` synthesises all 47 words as `{word}这个词` and
`pnpm tone:eval:frames` scores the first `tones.length` syllables, taking
boundaries from the same energy aligner and the speaker space from the citation
tier only (the framed clips never calibrate their own measurement).

Measured on the Yunxi clips the set had at the time:

| | isolated (word final) | framed (word medial) |
| --- | --- | --- |
| Word agreement | 23.4% (11/47) | **13.0% (6/46)** |
| Position #1 | 57.4% (27/47) | 50.0% (23/46) |
| Position #2 | 29.8% (14/47) | 26.1% (12/46) |

Re-measured after the voice swap below: 31.9% framed against 40.4% isolated —
same direction, a third of the size.

Moving the word off the phrase end makes it **worse, at both positions**. The
per-tone breakdown says where:

- final T1 100% (7/7) — the one tone that survives reduction in any position;
- final T2 12.5% (2/16), final T4 20% (3/15);
- final T3 0% (0/8) — a half-T3 in a carrier is a plain level fall.

Reading the contours directly (`--dump`): 金额 still runs monotonically down
through 额, 因而 and 婴儿 the same, and the only clip that rises is 天鹅, whose
rise arrives a syllable late and is cut off by the boundary. So the tones are
not restored by the position change.

**The diagnosis was half right.** Phrase-final neutralisation is real, but it is
not the mechanism that dominates here. The dominant one is **prominence**: a
word inside a carrier is more deaccented than a word read alone, so it reduces
*more*, not less. That is why every step that added context — syllables into
words, words into carriers — lowered agreement. The variable that matters is not
where the syllable sits but whether the speaker was asked to accent it.

That inverts the remaining plan, and cheaply:

- The learner's production *is* the accented one, because a drill asks them to
  say a single word. So the isolated tier is the right material and does not
  need replacing; Gate B's positional targets have to describe *it*.
- The carrier recordings are not wasted: they are the calibration set for
  medial targets, which is the form reading and prosody work will need later.
- Sentence-level scoring is now explicitly out of scope for the tone score. It
  needs prominence and focus in the model, which is S3c's problem, and pretending
  otherwise would put a number on a target the audio never aimed at.

Practical notes for the next person: 这个词 is three syllables, not two, so a
five-syllable utterance must be aligned (a two-syllable assumption silently
placed the word end 25 ms into the clip); `f-xiai` has two syllables too quiet
for the pitch tracker and is reported as skipped rather than failing the run.

#### Gate B — built, measured, falsified 2026-11-28

Gate A removed the position excuse, so Gate B removed the target excuse: score
the *last syllable of a word* against the phrase-final realisation instead of
the citation one. `PHRASE_FINAL_HEIGHTS` declares the standard attested shapes
(44/34/21/51 — T1 loses its final step, T2 rises over a raised floor, T3 drops
its final rise, T4 is unchanged), `scoreInSpeakerSpace` takes
`finalPosition: 'final'`, and `pnpm tone:eval:v2` reports the same 47 words both
ways. Nothing was fitted to the set; the targets are a prior, so there is no
leave-one-out to report and the comparison is honest.

On the Yunxi clips:

| targets | words | position #1 | position #2 |
| --- | --- | --- | --- |
| citation (baseline) | 23.4% (11/47) | 27/47 | 14/47 |
| phrase-final | **10.6% (5/47)** | 29/47 | **5/47** |
| phrase-final, utterance-centred | 19.1% (9/47) | 27/47 | 12/47 |

On the tutor voice: 23.4% (11/47) against 40.4% (19/47), position two 19/47
against 26/47. The direction holds across both voices; only the size moved.

Final targets make it worse, and they make it worse exactly where they were
meant to help: position two falls from 14 to 5. Position one creeps up, which is
just the ranking reshuffling.

**Where it looked like the contrast was missing.** Splitting every two-syllable word at
its midpoint and measuring the net change across the second half gives, per
final tone (n = clips, sd = within-tone spread):

| final tone | net change | sd | n |
| --- | --- | --- | --- |
| T1 | +3.9 st | 5.8 | 7 |
| T2 | −1.1 st | 5.8 | 16 |
| T3 | −6.5 st | 3.8 | 8 |
| T4 | −2.2 st | 5.2 | 16 |

T2 and T4 — 32 of the 47 words — differ by **1.1 semitones against a within-class
spread of 5.8**, which reads as the two classes overlapping almost completely.

**That reading was too strong, and the next section is why.** The same proxy on
the tutor voice still puts T2 and T4 half a semitone apart, yet that voice scores
55% at position two, so a midpoint split is too coarse an instrument to decide
whether a tone is there. What the proxy does establish is that final syllables in
the Yunxi clips are close to a plain declination ramp; it does not establish that
no target could ever work.

What survives is the direct result, in both voices: **citation targets beat
phrase-final targets at both positions.** Whatever the last syllable is doing,
the citation template describes it better than the reduced one. Position two
falls every time the target is changed towards a shorter contour, so the
expected path should keep the full shape and let the distance absorb the
reduction.

#### The voice was the binding constraint — measured 2026-11-28

Gate A and Gate B both said "the audio", so the next question was whether it is
*this* voice or the provider. `pnpm tone:probe` synthesises the same 107 items
three ways into a temp directory and measures each: the committed voice as a
control, a second voice at normal rate, and that second voice slowed to 0.75.
Clips are cached, so re-running only measures.

| condition | words (v2) | position #1 | position #2 | final T2 / T4 |
| --- | --- | --- | --- | --- |
| yunxi @ 1.00 (control) | 23.4% (11/47) | 27/47 | 14/47 | −1.1 / −2.2 st |
| **xiaoxiao @ 1.00** | **40.4% (19/47)** | 31/47 | 26/47 | −4.5 / −4.7 st |
| xiaoxiao @ 0.75 | 4.3% (2/47) | 11/47 | 6/47 | −2.2 / −5.2 st |

The control reproduces the committed numbers exactly (11/47 on 107 clips that
were re-synthesised rather than read), which is what makes the other two rows
trustworthy. Two things follow.

**The voice, not the model, was the largest single term.** A different voice with
no code change nearly doubles word agreement and more than halves the register
problem. So all 154 clips were re-synthesised in the tutor voice
(`zh-CN-XiaoxiaoNeural`) — the voice a learner actually imitates — and the whole
measurement re-run:

| | yunxi (before) | xiaoxiao (after) |
| --- | --- | --- |
| v1 citation | 65.0% | **86.7%** |
| v1 words (in context) | 12.8% | 21.3% |
| v2 citation | 66.7% | **86.7%** |
| v2 words | 23.4% | **40.4%** |
| framed words (Gate A) | 13.0% | 31.9% |

**v1 moved too, and it was never touched.** That is the cleanest evidence in this
whole section that the constraint was the recording: the same code that scored
65.0% on one voice scores 86.7% on another. Citation now clears the 85% gate in
both scorers, so the ratchet in `scripts/eval-tone.ts` is raised from 65/12 to
**85% citation / 20% words** and the advisory now names only the word tier.

**The slow-rate branch is inconclusive, not negative.** At 0.75 the measured
speaker space spans −27.9 to 5.7 st — 34 semitones, i.e. `anchorOctaves` shifted
some clips by more than an octave — so that row is a pipeline failure and says
nothing about whether slow speech realises tones better. If slow audio is ever
wanted for beginners, the anchoring has to be fixed first.

Word agreement at 40.4% is still half the gate. The interesting shift is that the
two positions have converged — the framed set now scores 59.6% at position one
against 46.8% at position two, where it used to be 50.0% against 26.1% — so the
remaining loss is no longer concentrated in the last syllable, which is where
every diagnosis so far has pointed. The cheapest thing left is still human
recordings: every result in this section is bounded by what a synthesiser
chooses to realise.


**What this changes about the gates.** The 85% word gate is not reachable with
this audio and these targets, so it must be split before it can be passed:

- **Gate A — realised-tone audio.** *Measured and closed above: it does not
  work.* Framed audio is now a calibration set, not a scoring tier.
- **Gate B — positional targets.** *Measured and closed above: it makes things
  worse, because final T2 and T4 are indistinguishable in the recording.* The
  phrase-final targets are now declared in `speaker-space.ts` and stay usable if
  better audio arrives.
- **Gate C — the octave question.** *Partly answered the same day.* The
  harmonic spacing in the spectrum shows the audio's periodicity really is
  halved on the T2/T3 clips, and re-synthesising the same text reproduces it
  exactly, so this is neither the corpus nor a bad frame choice by the tracker.
  Still open: *why* the synthesis produces it — a second voice, or an explicit
  SSML pitch range, would say whether it is this voice's behaviour or the
  mp3 → 16 kHz conversion. `anchorOctaves` stays either way.
- Citation ≥85%, false negatives <10%, and the human tier as before.

#### Shipped — the citation drill grades, words do not — 2026-11-28

This is the first user-facing change in S3b, and it is deliberately narrow: the
drill now grades exactly what the golden set validates and shows shapes for
everything else.

- `lib/pronunciation/calibration.ts` — the 妈麻马骂 bootstrap. One take, split
  into four contours, reduced to `referenceHz`, `lowSt`, `highSt`: four numbers
  in `localStorage`, no audio. A take that is too short or moves fewer than six
  semitones is refused, because a stretched range turns noise into confident
  grades.
- `lib/pronunciation/grading.ts` — `gradeCitation` scores one syllable in the
  learner's own range, and `wordTierIsGradeable()` is the single switch for
  whole words. It returns `false` and cites the 40.4% measurement, so turning it
  on is a deliberate change with a number attached rather than a UI decision.
- The studio shows a **graded** chip and a score for a calibrated single
  syllable, **shape only** for every other attempt, and the practice set is
  sorted so single syllables come first. Attempt statistics count graded attempts
  only — averaging an ungraded attempt into an average would be the exact
  laundering the ladder is there to prevent.

#### Human recordings — tooling ready, audio pending — 2026-11-28

Every remaining number in S3b is bounded by what a synthesiser chooses to
realise, so the human tier is now a pipeline rather than an intention.

- **`pnpm tone:sheet`** writes `content/eval/recording-sheet.md`: 107 takes,
  numbered 1–107 in the order `pnpm tone:ingest` reads filenames, with the shape
  of each tone spelled out. It is generated from the manifest rather than typed,
  because a sheet that drifts from the labels is how a golden set silently
  acquires wrong ones.
- **Protocol, and the reason for each rule.** One item per take (two items in a
  file cannot be attributed). Two takes each, `007b.m4a` for the second (a bad
  first take should not cost a re-record of the whole set). No trimming,
  normalising or de-noising — the contour is the measurement, so a repaired take
  is a different take. Citation form, because that is what the drill asks a
  learner for. Session breaks, because a tired voice is a different speaker.
- **`pnpm tone:ingest <dir> --speaker <id> --kind native --consent`** converts to
  16 kHz mono, audits every take, and *refuses rather than repairs*: too short,
  too long, too quiet, clipped, no stable pitch, or a syllable boundary whose
  energy valley is too shallow to trust. Rejects are listed for re-recording and
  never appear in the manifest, so a half-recorded set is a smaller set rather
  than a wrong one. `--consent` is mandatory and the speaker block records it;
  `--speaker` must be pseudonymous.
- **A separate manifest** (`tone-golden-human.json`). The synthetic tier is
  deterministic and its agreement is ratcheted in CI; a human tier that quietly
  joined it would move the floor every time somebody recorded a word.
- **`pnpm tone:eval:human`** scores each tier in *its own* speaker space — a
  learner is calibrated on their own voice, so pooling two speakers into one
  range makes both wrong — and prints citation agreement, word agreement and the
  second-syllable contrast side by side. With no recordings it says so and exits
  0: it is a measurement waiting for data, not a gate, and it is not in CI.

**What success looks like.** In the synthetic tier the last syllable's net
change is −4.5 st for T2 and −4.7 st for T4 with an 8.2 st spread: overlapping
classes, 32 of the 47 words. Human audio that carries its tones should separate
them. If it does, the word gate becomes a target problem again and Gate B can be
re-opened on real data instead of on synthesiser artefacts. If it does not, the
problem is the scoring of connected speech itself, which is S3c's prominence
question and should be answered there.

**Status:** the representation is built, measured, and committed, and the
citation tier is wired into the drill. Gates A and B
are both closed as negative results, but the voice probe turned up the largest
single gain in the whole of S3b: **the golden set now uses the tutor voice
(Xiaoxiao)**, and citation clears the 85% gate in both scorers. Whole words are
at 40.4% (v2) and 21.3% (v1), so they still must not grade a learner. The
ratchet is raised to 85% citation / 20% words. Sentence-level tone scoring stays
parked until prominence is in the model.

**Exit gates** (all reported by `pnpm tone:eval`, all in CI)

- Alignment: aligned slicing beats even slicing on word agreement. Boundary
  sanity is not a gate — the aligner already clears that and scores worse.
- Citation agreement ≥85% over ≥60 items.
- Word sequence agreement ≥85% over ≥47 items.
- False negatives — correct productions called `wrong` — under 10%.
- The human tier exists, carries consent, and is reported separately.

**Size:** M–L. **Depends on:** human recordings for the final gate; the first
four gates can be built and measured immediately.

---

### S4 — Close the product loop

**Status: shipped 2026-11-28.**

`/today` is one screen with a beginning and an end. It composes the day from
both planners — `composePlan` (spine: review, lesson, tone repair, speaking) and
`composeAtlasPlan` (the day's scene) — then sequences them: retrieval, new
input, the scene, tone repair, immersion, speaking. A greedy allocator gives
each stage minutes in that order and **drops** a stage it cannot afford rather
than shrinking it below usefulness; a two-minute lesson is not a lesson.

Three details matter more than the UI:

- **The session is resumable by construction.** Cursor, completions and skips
  live in `dao.session.v1`, so closing the tab is not the same as giving up.
  A finished session stays "today's" until the date rolls over, which is what
  lets the end card survive a reload and stops the same day being started twice.
- **Dates are local calendar dates.** `toISOString().slice(0, 10)` shifts by the
  UTC offset and would reset the streak every morning for anyone east of
  Greenwich — including the entire Chinese audience.
- **The streak allows exactly one bridged day, and says so.** Two consecutive
  misses end it; one is closed by the two-minute fallback, and the UI prints
  "1 bridged" rather than presenting a gap as consecutive. A streak that lies is
  worse than no streak.

The end card is one win, one fix, tomorrow's first move. The fix comes from
evidence — a regressed milestone outranks a weak tone — because a card that only
says "great job" is a slot machine.

`/plan` is now the planning view: the spine plan, the atlas frontier and the
shape, each with its reason, and a button into the session. The homepage and the
nav both point at `/today`.

**Exit gate:** `lib/session/session.test.ts` walks seven consecutive simulated
days, composing each from that day's evidence, reloading storage before and
mid-session, finishing every stage, and asserting a clean seven-day streak. A
second test misses a day and proves the fallback bridges it and reports the
bridge. 26 tests in that file at the time; the suite has since grown to 1,167.

**Follow-up shipped 2026-11-28 — the runner watches instead of asking.**

A stage is done when its own evidence appeared after the stage became current:
`lastReview` on a graded card, the unit id in `dao.units.v1`, three answered
drill items in `dao.practice.v1`, two graded tutor responses. The window is the
session rather than the day, and a page view is never evidence — opening
`/review` and leaving clears nothing. Completed stages carry a `source`, so the
end card can print how many were confirmed by their own record and how many were
taken on the learner's word. Immersion reports `observable: false` and says so,
because no local record of watching something exists and pretending otherwise
would undo the point of the change.

---

### S5 — Close the speaking loop

**Why now:** `/conversation` is single-shot chat. The moat in the design is a
Director → Actor → Examiner state machine whose corrections are *grounded in
error events* and feed S1's evidence. This is the expensive ship, and it is worth
doing only once the loop it plugs into exists.

**Write**
- `/api/turn` over SSE with typed tool calls and Zod schemas.
- `lib/agents/director.ts`, `actor.ts`, `examiner.ts`; JSON-schema repair on
  invalid output; max two corrections per turn; one new grammar point per scene.
- A local session store: `sessions`, `utterances`, `error_events`.
- Examiner error events write into `lib/atlas/evidence.ts`.

**Exit gate:** a five-turn scene emits error events that demonstrably change the
next day's plan; persona consistency passes a fixed rubric on a replay script;
first-token p95 measured and reported.

**Size:** L (2–3 weeks). **Depends on:** S1, S4.

**Started 2026-12-01, and the exit gate is half met.** What exists is the script
with a branch, not the three-agent state machine: the Director and Examiner are
`lib/speaking/plan.ts` and `evaluate.ts`, and the Actor is either the authored
next line or, on a measured first try, a model reply validated against the
characters the scene's units taught.

- **Corrections are bounded and grounded.** `MAX_CORRECTIONS` is two per turn,
  and each one is numbered against the alignment cells the recogniser actually
  observed, never against the target line — a learner told to repair a character
  the recogniser never heard learns nothing. An empty transcript gets no
  correction list at all, because the answer there is a microphone result, not
  two characters of the line.
- **Sessions accumulate.** Every loop appends to a local session log, and a
  character that failed in two or more loops surfaces as a recurring flaw whose
  badge opens `/characters/[char]`: structure, components, stroke order. That is
  the multi-session half of the plan, and it is why the log is a log rather than
  a score.
- **Bounded vocabulary is stated, not implied.** A scene is only usable if every
  line is in-band for its own unit, and the plan now orders the band's scenes by
  nearness to the learner's position — near group first, the rest as a fallback,
  because unit 1 has sixteen words and a dialogue that names a person.
- **A stale plan cannot be graded.** The turn request carries the position and
  the exchange id, and the server recomputes the id from its own rebuild: a page
  and a server that disagree about what sits at `index` answer `409` and reload
  rather than marking the learner against another unit's sentence.

**Still open:** nothing in the exit gate. **Closed 2026-12-03:**

- **SSE streaming, and a measured first token.** `POST /api/speaking/turn` now
  answers `text/event-stream` when the client asks for it: the grade goes out
  first because it is local and synchronous, then the model's line arrives
  character by character, then a `final` frame carries the turn and its timing.
  The reply is extracted from the model's JSON as it arrives, so the learner
  never sees `{"reply":"`. A line that fails the met-vocabulary check mid-stream
  is retracted and replaced with the authored one, which is why the client has a
  `retract` path rather than pretending the prefix was never shown. Measured
  against a live model while building this: **811 ms to first token, 859 ms in
  full** locally, and **977 ms / 1,071 ms** on the production deployment with
  the network in the way — and that number is now kept on the learner's device
  (last 120 turns) and printed on the page as `First response p95: … across N
  turns`. The JSON shape still works for any client or proxy that does not take
  the stream.
- **A repeated speaking miss changes tomorrow's plan.** The scorecard's
  recurring-character list now carries the unit that produced the miss, and the
  planner uses it to retarget the speaking block at that scene instead of the
  next unit. It is a retarget, not an extra block: repairing production must not
  cost the learner the day's new vocabulary. One miss still changes nothing —
  the threshold is two separate loops.
- **A persona rubric, on a replay script.** `lib/speaking/persona.ts` holds
  eleven recorded replies the loop must accept or refuse (English aside, digit,
  emoji, empty, punctuation-only, over-length, unmet vocabulary, breaking
  character), asserted as an exact violation set on every build. The rubric is
  stricter than the transport on length — 20 characters against 30 — and the
  test fails if a rule is added without a replay case. It checks only what is
  checkable: Mandarin-only, short, readable, in character. Warmth, humour and
  whether a line *fits* a scene are not measured here and are not claimed to be.

**The one thing still not closed:** neither the recurring flaw nor the retarget
writes atlas evidence, and that is deliberate. "Failed the same character twice"
is a real observation but it is neither a measured pass nor a measured failure of
`speaking.survival`, and manufacturing evidence from it would corrupt the
planner's own input. The milestone still moves only on first-answer attempts that
the loop actually recorded.

---

### S6 — Close the input loop

**Why now:** the corpus math says ~37,000 hours of native material already exist
and only need indexing. `/immerse` is currently a curated link list; coverage is
computed but never used to select anything.

**Write**
- Index a starter corpus (200 graded items) with known-word coverage computed
  against the local lexicon and the learner's settled words.
- Score, rank, and only offer material at ≥95%; label 98%+ as extensive reading.
- Track completion and feed it back as evidence.

**Exit gate:** `/immerse` shows a real ranked queue whose items all clear the
threshold for the selected band, and no item below it is labelled extensive.

**Size:** M. **Depends on:** S1.

**Shipped 2026-11-30, past the gate.** 350 graded items, 50 for every band 1–7, in
`content/reading/library.json`. `/immerse` mounts the same ranked queue `/read`
uses, so there is one coverage number for both surfaces, and finishing an item
writes `reading.input` evidence idempotently.

| Band | Items | Coverage at declared band | Provenance |
|---|---|---|---|
| 1–2 | 100 | floor 95%; 95 at 100%, 5 between 95% and 98% | authored in two passes |
| 3–4 | 100 | floor 95%; 96 at 100%, 4 between 95% and 98% | authored in two passes |
| 5–7 | 150 | **all 150 at 100.00%** | authored at 100% |

Three choices worth recording. The corpus was first grown at bands 5–7, which was
the wrong place: the learner spends their first two months in bands 1–3, and low
bands held 3,063 hanzi against 34,590 at the top. They were brought to the same
50-per-band standard on 2026-11-30 — 12,305 hanzi at bands 1–4, every new item at
100%. High bands were held to 100% rather than 95% because the authoring showed
the material can be written in-band; nothing was misfiled downward to pass a gate.
And every item carries per-sentence recorded audio — 2,709 clips, 12 talkers,
content-addressed — because a reading loop without sound is half an input loop. A
missing clip is labelled as missing rather than substituted with a browser voice,
and `pnpm audio:verify` fails CI if one disappears.

Ten original low-band items sit at 96–98% and were deliberately left alone. That
is what the extensive-reading floor is for: three of those ten are the only ones
whose natural phrasing needed a word outside the band, and rewriting good prose to
move a percentage is worse than stating the number.

---

### S7 — Accounts, sync, and the DB paths that already exist

**Why now:** local-first is the right default until the habit exists. Once it does,
losing a device loses the learner. The 32 API routes include Supabase code that has
never been executed, which is worse than no code.

**Write**
- Schema + RLS migrations for the tables the routes assume.
- Integration tests against a branch database in CI (this is also what makes the
  route tests real).
- On sign-in, migrate local evidence and cards; conflict rule is max evidence,
  never last-write-wins.
- Delete the routes that the current product does not use rather than maintaining
  them (`game/*`, `content/*`, `lexicon/seed`, `tsinghua-plus` leftovers).

**Exit gate:** route tests run against real Postgres in CI; a local learner signs
in and keeps every card and milestone; a device switch loses nothing.

**Size:** L. **Depends on:** S4.

**Started 2026-12-02.** The first bullet is now executable, and the second is
half true: `pnpm test:db` applies the real migration set to a fresh Postgres and
asserts 97 things about it — every table the routes name exists, every column
they name exists, every table has RLS enabled and at least one policy, content
reads signed out, and a learner's rows are theirs alone. CI runs it as its own
job against `postgres:16`. The harness leaves the database behind after a run,
so a failing check can be inspected with `psql dao_schema_test`.

Building it found three bugs that no build step could see:

1. `008`, `009` and `010` — all three RLS fixes — were never in
   `run-all-migrations.sql`, and `013` was missing too. Following the documented
   path produced a database where content was unreadable to signed-out readers,
   the exact opposite of the product promise. `lib/build/migrations.test.ts` now
   holds the three lists together.
2. `009` granted INSERT on every content table to `auth.uid() IS NOT NULL` — any
   signed-in learner could write Chinese characters into the shared curriculum.
   `013` repaired it at the end of the sequence, so the hole only existed between
   the two migrations; it is now narrowed to the service role in `009` itself.
3. `012`'s lesson write policy was the same shape, with a comment claiming it
   stopped people rewriting the material. It stopped nobody: every learner has a
   session. It is now service-role-only, which is the only writer that exists.

**Still open:** no handler has been called over HTTP through PostgREST, because
that needs a PostgREST-compatible server (the Supabase CLI stack needs Docker,
which CI could have, but the local machine here does not).

**What was exercised, though, and where:** the SQL below the handlers was
rehearsed on a throwaway hosted branch before it reached production — the whole
migration set applied to real Postgres 17, then the merge rules and RLS checked
under `SET ROLE` with real JWT claims. That is what found the missing table
grants (`42501` on every signed-in write) before a learner could. Production now
carries `001`–`017` and reports zero security lints. The gap that remains is the
transport layer, not the schema or the policies.

**Shipped 2026-12-03, past the gate.** The merge rule is written, not just
written down. `/api/sync` carries three things in both directions, and each has
the conflict rule its shape deserves:

| Carried | Shape | Rule | Why |
|---|---|---|---|
| Milestones (`atlas_evidence`) | one row per milestone | max evidence, never last-write-wins, enforced by a trigger | a resolved position, not a history |
| Review deck (`hsk_item_progress`) | one row per word | the more recent review wins, `last_review` is the clock | a card is its latest answer |
| Practice log (`practice_attempts`) | append-only rows | set union, `ON CONFLICT DO NOTHING` | an answer is a fact that happened |

Two things fell out of building the second and third rows. The practice log had
never left the browser, so signing in on a second device restored milestones and
a deck but emptied the log — and the log is what aims tomorrow's tones and what
most milestones actually read, so the learner was shown a plan for a beginner
they had stopped being. And the sync ran once per document, because the route
group that owns it does not remount on client navigation: an hour of client-side
study was never pushed at all. It now also flushes on `visibilitychange` and
`pagehide`, from a payload bounded for `keepalive`'s 64 KiB ceiling — evidence,
the newest hundred attempts, and only the cards touched since the last confirmed
push — and skipped when the payload is byte-identical to the one already written.

The schema harness now also holds the deletion promise: `/settings` offers to
delete the account, `delete_own_account()` does `DELETE FROM auth.users`, so two
checks fail the build if any table references `auth.users` without
`ON DELETE CASCADE`, or keeps a `user_id` with nothing to delete it by.

---

### S8 — Content operations

Runs in parallel with all of the above; it is the only track that can slip without
blocking code.

- ~~Review the 65 flagged `gloss-variant` words; fix the two missing glosses.~~ —
  done 2026-11-30 (`ff7afc3`): `content:verify` reports 0 warnings and 0 flagged
  words.
- ~~Generate audio for bands 4–9~~ — done 2026-11-29, all seven bands are complete.
- Author dialogues only where the corpus is thin; all 175 units have one today.
- ~~Write the mistakes into the grammar pages~~ — done 2026-12-04:
  `content/grammar/notes.json` carries a teacher-written trap for 42 of the 70
  band-1 points and replaces one explanation outright. The replacement is the
  case that justified the file: the official English glossary files 也 and 还
  under a single row and explains only 也, so the 还 page printed a sentence
  marked "Official English" that never mentions 还. `lib/content/grammar-notes`
  now holds the floor at 42 band-1 traps and refuses an authored explanation
  that never names a character from its own title.
- Build the literary/chengyu corpus for HSK 7–9 after S6 proves selection.

**Exit gate:** zero `missing-english`, review flags under 20, audio coverage 100%
for bands 1–9.

**Measured 2026-11-30: the gate is met.** `pnpm content:verify` reports 0 errors
and 0 warnings; no word in `content/vendor/words.json` carries a `reviewFlag` or
an empty meaning; audio coverage is 100% for every band. The two open bullets are
volume, not correctness — the chengyu corpus is a decision, not a defect.

Two items that look like gate failures and are not. **263 of 593 grammar
explanations are `auto-drafted`** rather than `official-en`, including 52 of 70 at
band 1; the UI labels them as such. That is a labelling-honesty success and a
review backlog. And **18 grammar points have no example readable at the moment
they are introduced, 5 of them at band 1**, which the unit page already flags —
down from 110 and 42 on 2026-12-03, in two moves. First 23 examples were
authored outside the official list and appended rather than substituted, each
marked `source: "authored"` with its own gloss: 69.0% → 88.7%. Then the
measurement itself was wrong in a way worth naming. A point's examples must
contain the pattern it teaches — 比 in "A＋比＋B＋形容词", 着 in "动词＋着" — and
those characters are often not in any word the syllabus has taught yet, because
the point is where the learner meets them. Calling such a card unreadable
because it contains 比 was the metric failing, not the content: the character is
printed in the heading immediately above the sentence. The allowance is now
exactly the heading's hanzi and nothing else — not the pattern field, which is
full of 动词 and 名词, and not the compound, only the character — and it is the
same function the page calls, so the number a test asserts is the number a
learner sees. 88.7% → 97.0%, every band at 94% or better. Closed 2026-12-14:
the remaining 18 points now carry authored in-band examples using only the
characters already met at that unit (`content/vendor/grammar-examples-in-band.json`),
so 593/593 points have a readable example where they are introduced and the
ratchet in `grammar-readiness.test.ts` stands at 593.

---

### S9 — Exams, readiness, and the promise

**Write**
- Three full mock papers per band for 1–6, timed, with the real task mix.
- Readiness estimate calibrated against mock outcomes; report Brier score rather
  than a confident-looking level badge.

**Exit gate:** readiness calibrated on ≥100 completed mocks, with the error stated
in the UI.

**Size:** L. **Depends on:** S7 (needs persistence to calibrate).

**Shipped 2026-11-30, with the exit gate explicitly unmet.** 18 fixed papers,
three per band for 1–6, rebuildable byte-identically from a seeded selector —
there is no shuffle at serve time, and a test compares full payloads across two
independent calls. Each band's three papers share no source item. Every Chinese
string is measured against `vocabularyThroughBand`, so no paper asks for a word
its band has not taught.

Sections are wall-clock, lock permanently, and resume after a reload from
`dao.exam.session.v1` instead of restarting the clock. Grading moved server-side
to `POST /api/exam/[paperId]/grade`, because the previous client payload carried
`answerIndex`; a test now scans every key of all 18 payloads and a browser check
confirms the answer key is absent from the DOM. Attempts persist in
`dao.exam.attempts.v1`, idempotent by attempt id so a reloaded result is not a
second paper.

Readiness is \(P = (3 + \text{passes}) / (6 + n)\) — a Beta(3,3) prior at 50%
updated only by real outcomes at that band, each attempt predicted from the ones
before it. It reports a Brier score and reliability bins only at ≥10 attempts, and
below that says `uncalibrated: N of 100` with no badge. There is no "you are HSK 4
ready" state in the codebase.

**The gate is not met, by construction:** 100 completed mocks requires 100 mocks.
The UI states the count and the error instead of claiming calibration it does not
have. Closing this is a matter of learners sitting papers, not of writing more
code.

**The gate as written was unreachable by one device, and that is worth stating
plainly.** Progress is local, so 100 mocks had to arrive on a single browser —
roughly thirty hours of exam sitting by one learner. Pooling is therefore the only
real route, and the only acceptable way to pool is a file the learner chooses to
hand over: `lib/exam/pack.ts` writes, for each finished mock, the band, the date,
the probability shown *beforehand* and whether it was passed — no account, no
address, no answers, no attempt ids — and the exam page offers it as a download.
`pnpm exam:calibrate <packs…>` pools those files and reports the reliability table
and Brier score per band against the 100 target.

Pooling is valid rather than merely convenient, because each probability is
already out-of-sample: `onlinePredictions` derives every entry from that learner's
earlier attempts only. What it will not do is blend builds — a changed paper,
threshold or prior makes the probabilities incomparable — so a pack from another
build is held back and reported, and picking a "majority" build is refused because
that would make the result depend on argument order. The script exits non-zero
while the gate is unmet, so the honest state is the default state.

**Scaling is stated, not hidden.** HSK 1 is 18 items in 15 minutes against a real
20/20/0; HSK 6 is 32 items in 29 minutes against 30/40/10. The UI says the
proportions are the real exam's and the length is not, and that these are not
official papers.

---

### Sequence at a glance

| Ship | Loop it closes | Size | Blocked by |
|---|---|---|---|
| S0 | Verification | S | billing decision |
| S1 | Evidence | M | S0 |
| S2 | Audio | S | TTS key |
| S3 | Trust in pronunciation | M | labelled recordings |
| S3b | Pitch scoring v2 | M–L | S3, human recordings |
| S4 | The daily product | L | S1 |
| S5 | Speaking | L | S1, S4 |
| S6 | Input | M | S1 |
| S7 | Persistence | L | S4 |
| S8 | Content | ongoing | — |
| S9 | The HSK promise | L | S7 |

Recommended order: **S0 → S1 → S2 → S3 → S4 → S5 → S6 → S7 → S9**, with S6 able to
move earlier if S3 is waiting on recordings.

---

## 4. What we are still not building

- 50 shallow tutor bots. Five deep characters; today there are six scripted
  personas, which is enough until S5.
- 3D avatars. Voice, portraits and continuity.
- Per-request TTS for lesson content. Static audio, generated once.
- A mobile app before `/today` exists. Responsive web first.
- HSK 7–9 literary authoring before S6 can select what to read.
- Teacher dashboards, social features, B2B — not on the roadmap; the free core
  comes first.

---

## 5. Risks, updated

| Risk | Status | Mitigation |
|---|---|---|
| CI never runs | **Closed 2026-11-28** | S0; CI now calls `pnpm verify:ci` |
| Evidence loop never closes | **Closed 2026-12-03 for drills, lessons and the speaking loop** | S1 shipped: evidence clears and fails milestones, `/plan` reads it and `/today` composes from the atlas plan. S5's first-answer attempts are read by `speaking.survival`, so the loop now moves the milestone it names |
| Audio stays fake | **Closed 2026-11-29** | All 9,775 budgeted keys have committed files; `audio:verify` gates 10,571/10,571 required uses |
| Tone score is wrong | **Citation calibrated (86.7%); words not (21.3% v1 / 40.4% v2)** | S3 human tier before word-level scoring or any threshold change |
| Two maintainers, one calendar | Structural | Ships are ordered by dependency, not by appeal; S8 is the only parallel track |
| Content licensing | Open | CC/own data only; provenance per sentence |
| Uncanny simulated tutors | Open | Visible simulation badge, small cast |
| Scope creep | Chronic | This document; a new surface needs a ship number |

---

## 6. Next seven days

*Written 2026-11-29. Items 2 and 4 have since shipped; the list is kept as the
record of what was next at that date.*

1. Make the audio gate boring: the coverage gate and the generated clips are in;
   watch for lesson-builder changes that add a clip the manifest does not have,
   and re-run `pnpm audio:generate` when they land.
2. Add a measured evaluation for a third and fourth milestone. Candidates that
   already have data: grammar-drill accuracy against `grammar.core`, and review
   retention (reps ≥ 3) against the lexicon milestones — but only if the evidence
   text can be met honestly, not by redefining the milestone.
3. Book the golden-set session for S3. Recordings are the long lead item, and
   tone scoring should not grow another feature until they exist.
4. Start S4's skeleton: a `/today` route that sequences the existing review,
   lesson and tutor surfaces under one resumable session. Do not build new
   surfaces into it until S2 lands.

## 7. Change log

- **2026-11-30 (latest)** — Render determinism. A hydration warning reported in
  passing turned out to be the IDE browser annotating server HTML, but the sweep
  behind it found the real thing: the date on `/today` was computed in a `useState`
  initialiser, so the server evaluated it in its own timezone; `/characters`
  printed a count through a null-locale `toLocaleString()`; and the conversation
  greeting was stamped with `new Date()` and rendered to the second. Fixed, then
  swept to completion: **0** of 41 remaining `toLocale*` calls lack a locale, and
  a test now fails the build on the next one. The convention is written into
  `AGENTS.md` so it does not have to be rediscovered.
- **2026-12-03 (later)** — Password reset exists. Production has
  `mailer_autoconfirm` on, so sign-up needs no email and works without SMTP —
  which left reset as the only flow standing on delivery, and reset was not
  built: no page, no link, no call to `resetPasswordForEmail` anywhere. A
  forgotten password meant a permanently lost account, for an account whose only
  job is carrying progress between devices. `/auth/reset-password` and
  `/auth/reset-password/confirm` now use the `type=recovery` path the callback
  already supported, with the collection sentence identical for a registered and
  an unregistered address (the live endpoint answers `200 {}` for an unknown
  one, so there is nothing to leak), delivery promised conditionally, and the
  no-session state explained — a recovery link is PKCE-bound to the browser that
  asked for it, so opening it elsewhere is the usual cause. The probe also found
  a real leak: a malformed address surfaced the provider's
  `Unable to validate email address: invalid format` verbatim; it has an
  override now. The auth-copy rules finally have tests. 1,631 tests, 0 failures.
  **Not verified, not claimed:** that the mail arrives.
- **2026-12-03** — S5's exit gate closed. `/api/speaking/turn` streams: the local
  grade first, then the model's line character by character, then a `final` frame
  with the turn and its timing; a line that fails the met-vocabulary check
  mid-flight is retracted rather than left on screen. Measured first token on a
  live model: 811 ms locally, 977 ms on the production deployment (1,071 ms
  total), now kept per device and printed as a p95 on the page instead of being
  asserted here. A repeated speaking miss retargets the speaking block at the
  unit that produced it, so a five-loop pattern changes tomorrow without adding
  a block or manufacturing evidence. And the persona rubric is a replay: eleven
  fixed replies asserted against an exact violation set, stricter than the
  transport on length, and explicit about not measuring warmth or fit. The
  privilege model was also re-checked from outside, through the anon key the
  browser uses: all 27 content tables answer `200` signed out, and
  `practice_attempts`, `atlas_evidence` and `profiles` refuse with `42501`.
  1,621 tests, 0 failures.
- **2026-11-30 (later)** — The loop a day-one learner actually walks, fixed and
  measured rather than assumed. A read-only audit replayed the real planner and
  found four things worth recording. **The daily plan never left band 1:**
  `nextUnit` searched only the current band and fell back to `units[0]`, so day 21
  re-offered unit 1, and the lesson inference then marked it done with no `since`
  window, so the day could report complete with no work. Both fixed;
  `locateOnSpine` now walks bands in syllabus order and a test asserts a finished
  band 1 hands over to `hsk2-u001`. **The default 25-minute session had zero
  speaking minutes** (0 of 180 simulated unit-days) because immersion took the
  slack before the tutor; tutor now precedes immersion and the same simulation is
  9 of 9. Graded reading reached 50 items per band for all seven bands — 350
  items, 2,709 recorded sentences — after the first pass had grown bands 5–7 and
  left bands 1–4 with 3,063 hanzi. And two learner-facing loops shipped: a
  local-only capture control on every study surface that exports a paste-ready
  report with the surface, ids, prompt, answer, expected answer and build, and a
  `/tutors/review` sheet that hands one recorded speaking attempt to a human
  teacher and records their judgement back onto that attempt. Neither uploads
  anything; there is no feedback backend.
- **2026-11-30** — S9 shipped: 18 fixed mock papers, wall-clock sections that
  resume after a reload, server-side grading so the answer key never reaches the
  browser, idempotent local attempt history, and a Beta(3,3) readiness estimate
  that reports its own Brier score and window count instead of a badge. The exit
  gate is explicitly unmet — calibration on 100 mocks needs 100 mocks.
- **2026-11-30** — Documentation accuracy pass. Figures only: tests (888 → 1,043;
  131 → 156 suites), pages (35 → 60), commits (142 → 206), code lines
  (~100,400 → ~111,700), audio (10,103 files / 143 MB / 10,670 uses → 11,279
  files / 165 MB / 10,571 uses), budget keys (9,747 → 9,775), remediation edges
  (38 → 40), measured milestones (ten → 22 of 42), gloss flags (65 → 0), and the
  tone numbers (65.0% / 12.8% → 86.7% citation, 21.3% v1 / 40.4% v2 words;
  per-tone T1 53% / T3 33% → T1 100% / T3 60%). The Section 5 evidence risk is
  restated now that S1 has shipped, the S3 opening now agrees with S3b, resolved
  Appendix A items are marked rather than deleted, and the README carries an
  honest CI badge. No thesis, commitment, or code changed.
- **2026-11-29** — Full lesson audio: all 175 lessons, 10,670/10,670 required
  clips, 10,103 files committed. `audio:verify` now builds the required key set
  from every lesson script and fails on a missing entry or file, closing the hole
  that let a consistent-with-itself manifest pass at 16/60 complete lessons.
  README and `/exam` copy corrected to match.
- **2026-11-28** — S0 shipped (CI green for the first time; shared gate).
  S1 shipped (`lib/atlas/evidence.ts`; milestones can clear, failures repair).
  Master plan rewritten from an audit; three legacy roadmaps superseded.

---

## Appendix A — What has shipped

**Content and planning**

- Deterministic HSK spine: 175 units, 10,940 words, 3,088 characters (1,200 with
  handwriting), 593 grammar points, 175 dialogues / 1,162 turns across seven
  bands, all gated by `content:verify` and `content:dialogues`.
- Eight-section lesson timeline with expanding-gap recall; measured 8–30 minutes
  per unit by band.
- FSRS-5 scheduler, browser review queue, four-rating grading, interval previews.
- Atlas: 42 capability milestones, nine domains, five tiers, seven goal trails,
  40 remediation edges (22 of them backwards across tiers), DAG-validated.
- Atlas planner: retrieval → repair → up to three dependency-ordered milestones
  capped at 35 minutes, "perception first" as a ranking floor.
- Five study shapes from 10 minutes to 8 hours, with sitting splits and forced
  breaks.
- Corpus economics: coverage curves, usable-media fractions, ~12,600 guided hours
  vs ~38,500 library hours, and the proof that native supply exceeds demand 6.6×.

**Practice**

- HVPT tone drills (960 buckets / 2,396 items), grammar drills built only from
  official examples, listening drills over the authored corpus, browser pitch
  studio, placement ladder.
- Grammar reference over all 593 points; word ↔ grammar links.
- Character graph with phonetic cues and radical decomposition.

**Platform**

- Account-free surfaces for plan, progress, vocabulary, review, drills.
- Supabase auth, sync and the learner tables live on production; the migration
  set, the RLS policies and the three merge rules were exercised on a throwaway
  hosted branch before they were applied. Not yet exercised: a handler called
  over HTTP through PostgREST.
- Hermetic builds (no `next/font/google` network dependency); 1,621 unit tests
  across 122 test files, plus a schema job against real Postgres.

**Deliberately open**

- ~~Audio generation (budget known: $0.76).~~ Resolved 2026-11-29: all 175
  lessons have committed audio and `audio:verify` reports 10,571/10,571 required
  uses. The current budget (`pnpm audio:report`) is 9,775 keys / 48,210 unique
  characters / $0.77.
- Tone-threshold calibration. Citation clears the 85% bar; word-level scoring
  does not, and no threshold has been calibrated on human audio.
- ~~65 gloss flags.~~ Resolved 2026-11-30 (`ff7afc3`): `content:verify` reports
  0 warnings and 0 flagged words.
- ~~Milestone evidence persistence (S1).~~ Resolved 2026-11-28 (`9a2b674c`):
  evidence is stored locally, read by `/plan`, and composes `/today`.
