# Audio Method: Pimsleur Mechanics, the Evidence, and What to Encode

Research memo, 2026-11-27. Companion to `lib/audio/build-lesson.ts`, `lib/audio/types.ts`, and `docs/research/SLA_FOUNDATIONS.md`.

**Evidence tags.** `[M]` meta-analysis; `[R]` controlled experiment; `[S]` small-N or quasi-experiment; `[B]` benchmark; `[C]` no direct peer-reviewed support; `[est]` our estimate; `[D]` design judgement made here. Untagged numbers are arithmetic on cited figures.

**Scope.** Lessons are deterministic timelines in eight sections (`warmup`, `ear`, `mouth`, `tone`, `chunk`, `exchange`, `recall`, `close`). Segments carry `speak`, `expect`, `display`, and `toneTemplate`. This document sets those fields and says why. Where evidence is thin the recommendation is `[D]` and paired with a measurement.

## Bottom line

1. Pimsleur's ladder is a **within-session priming schedule**, not a validated retention mechanism. The first four intervals fit inside one lesson; the rest cross days and belong to FSRS.
2. The one direct comparison of uniform vs graduated cross-day spacing favoured **uniform** (83.8% vs 59.7% at nine months), with caveats that matter (`[S]`, N = 25).
3. Graduated recall is still worth keeping for **fluency, prosody, and production under time pressure** — performance, not retention.
4. Gaps must come from **measured model audio** and learner level, and the countdown must start after the prompt.
5. On-screen text is not "dual coding" for a beginner; it is a second verbal code competing with the audio. Show it when it is the target; hide it when the audio is the test.

## 1. What Pimsleur actually did

Pimsleur (1967) proposed graduated interval recall: 5 s, 25 s, 2 min, 10 min, 1 h, 5 h, 1 day, 5 days, 25 days, 4 months, 2 years, each interval roughly five times the last. `[C]` The paper runs to three pages and contains no experiment. It says the elaboration of such a schedule "would properly be the subject of a full-scale experimental investigation." What it offers is a rationale from experimental psychology plus Pimsleur's experience programming three courses. That matters, because the method is marketed as if the schedule were a finding.

Five mechanics travel with it.

**Anticipation.** English cue → silent gap → native model. The learner commits before hearing the answer. This is retrieval, not repetition, and it is the best-supported part of the method: retrieval beats restudy, and for foreign vocabulary it beats imitation. `[M]`

**Backwards build-up.** Long utterances are assembled from the final constituent leftwards: "…to the station" → "…go to the station" → "I want to go to the station." Every step ends on the sentence-final contour.

**Core-vocabulary constraint.** Courses recycle a few hundred high-frequency items over 30 lessons, adding on the order of a dozen per lesson. `[est]` This is a load constraint, not a memory trick.

**One lesson per day.** One 30-minute lesson daily, no replays. The day boundary is where priming hands off to sleep-dependent consolidation — and where Pimsleur stops modelling anything, because a fixed ladder cannot know which item the learner forgot.

**Audio-only.** No text, no pause. The absence of orthography forces phonological encoding; it also makes the method useless for characters, which is why we add a visual channel rather than copying the format.

Pimsleur built a **production-pressure engine** with a plausible ladder attached. The engine is the valuable part.

## 2. What the evidence supports

The direct test is Schuetze and Weimer-Stuckmann (2011): first-year German, 86 students in fall and 69 in spring, 40 words per chapter, four rehearsals on either a uniform (days 2, 4, 6, 8) or graduated (day 1 twice, then days 3 and 6) schedule. Chapter tests showed no reliable difference. Nine months after the first course, uniform retained **83.83%** and graduated **59.69%**. `[S]`

Four caveats: the long-term sample was **25 students**; the arms were tested at **different delays** (9 vs 5 months); the graduated arm had **fewer distinct study days**, so less distributed practice; and it was **front-loaded** (twice on day 1), a form of massing inside the arm meant to test expansion. One study, one language, written vocabulary.

None of that rescues the ladder. Kim and Webb (48 experiments) found spaced vs massed g = 0.58 immediate and 0.80 delayed, with **equal and expanding spacing statistically equivalent**. `[M]` Nakata's review found no L2 vocabulary study showing an expanding advantage. `[M]`

So graduated recall is good for:

- **Within-session priming** — keeping an item retrievable for the twelve minutes in which it must be used. Real, measurable, gone tomorrow. This is why the 1/3/7-item retest queue works: it lands near 25 s, 2 min, and 4 min.
- **Proceduralisation** — repeated production of one articulatory sequence lowers formulation and articulation cost. Fluency at the trained item, not retention. `[M/D]`
- **Prosody and final particles** — many clean productions of the sentence-final contour.
- **Diagnosis** — a short interval separates encoding failure from decay.

Everything cross-day goes to FSRS: first interval, stability, difficulty, lapses, retention target. The close should say so in plain language; it already does.

**The marketing overstatement.** "Graduated interval recall" is sold as the reason Pimsleur learners remember. The evidence says the schedule was never validated as a whole, the one direct comparison favours uniform spacing, and the defensible advantages are anticipation, audio-only production pressure, and prosody work. Claim those; let FSRS own retention.

**Encoding:** no `pimsleurSchedule` constant and no cross-day 5 s/25 s ladder. Keep the queue as `withinSessionRetests`; route survivors into FSRS with `source: "audio-lesson"`.

## 3. Response-gap timing

The current build conflates three durations: prompt, learner need, and segment. `Timeline.add` sets `durationMs = max(expect.responseMs, speechMs(speak))`, while `AudioLessonPlayer` counts down from `atMs + responseMs`. When a prompt segment also speaks English, the countdown runs **while the prompt is still playing**; effective thinking time is `responseMs − promptMs`. "Say: to drink tea" (~1.0 s) with `responseMs: 4200` gives ~3.2 s, not 4.2 s, and the error grows with prompt length.

Fix the structure first.

**Encoding:** split into `leadInMs`, `promptMs` (measured), and `gapMs`; `durationMs = leadInMs + promptMs + gapMs`. The player counts down from `atMs + leadInMs + promptMs` and advances at `atMs + durationMs`. Add `AudioSegment.gap = { gapMs, floorMs, ceilingMs, level }`.

Gap size should scale with production cost: retrieval (~0.8–1.5 s for a familiar L2 item), articulation (model duration), and monitoring (~0.3 s).

```
gapMs = clamp(round(a * modelMs + b), floorMs, ceilingMs)
```

| Level | a | b (ms) | floor | ceiling |
|---|---|---|---|---|
| Novice (HSK 1, first 30 days) | 2.2 | 1000 | 1500 | 9000 |
| Elementary (HSK 2–3) | 1.8 | 750 | 1300 | 8000 |
| Intermediate (HSK 4–5) | 1.5 | 550 | 1100 | 7000 |
| Advanced (HSK 6+) | 1.25 | 400 | 900 | 6000 |

`modelMs` must be the **measured duration of the cached audio**, not `speechMs()`. The estimate is fine for pre-synthesis budgeting; it drifts with voice and rate. `[D]`

Sanity checks: a 250 ms syllable gives 1.55 s at novice, enough for retrieval plus one syllable. A 900 ms four-syllable phrase gives 3.0 s against a budget of ~1.2 s retrieval + ~1.0 s articulation + 0.3 s monitoring. The brief's 1.6× + 600 ms anchor gives 2.04 s for that phrase, **below** budget: a reasonable intermediate value, not a beginner one.

An English cue costs ~500 ms more, so add `+500` to `b` when `speak.lang === "en"` and the answer is Mandarin. `[D]` Adapt at runtime: three consecutive early taps reduce `a` by 0.1 (floor 1.1); three consecutive expired gaps raise it by 0.1 (ceiling 2.6). Store a per-user multiplier, not per-segment edits.

**Encoding:** log `gapOutcome ∈ {completed, skipped, timeout}`, `responseLatencyMs`, and `effectiveGapMs` for every `expect` segment. They are the only way to tune `a` and `b` from data.

If `sum(gapMs) / totalMs > 0.55`, the lesson is a test, not a lesson: cut prompts rather than lengthening the lesson.

## 4. Backwards build-up

**What it is.** Teach the last chunk first, then prepend until the sentence is whole. Each cycle: model chunk → learner repeats → model extended string → learner repeats. The last production is always complete.

**Why it works.** Sentence-final position is prosodically marked: final lengthening, a boundary tone, and in Mandarin the final particle (了, 吗, 呢, 吧) carrying tone and modality. Building left-to-right produces the tail last, under maximum working-memory load, where it degrades. Backwards rehearses the tail while it is easy, then carries it into the whole. Each step adds one known chunk to a known frame. `[D]` The prosody rationale is solid; the effect size is not established.

**When it hurts.** Idioms and fixed expressions (对不起, 不好意思, 的时候) — splitting teaches a compositional parse of a non-compositional string. Lexicalised compounds where the final "chunk" is not a constituent. Bare particles: isolating 了 produces a tone with no host; attach it to the preceding verb. Sentences under ~5 syllables. Formulaic sequences you want stored whole (谢谢, 麻烦你).

**Splitting algorithm.** The current `backwardChunks` divides by character count, which cuts through words and isolates particles. Replace it:

1. Segment into **words** with a dictionary or segmenter, not characters.
2. Mark predicate, object, and final particle. Candidate boundaries: subject | time | manner | verb | object | particle.
3. Choose 2–3 chunks of 2–5 syllables, never splitting a word, never ending on a bare particle.
4. The rightmost chunk must end at the sentence end.
5. Emit rightmost first; fall back to one whole-string chunk if the sentence is an idiom, under 5 syllables, or segmentation fails.

**Encoding:** `planBuildUp(sentence): { strategy: "backward" | "whole"; chunks: string[] }`; add `chunkIndex` and `chunkCount` so the player can show "3 of 3". Use `strategy: "whole"` when `isIdiom(sentence) || syllables(sentence) < 5`.

One more rule: the **last** production in `mouth` must be the whole sentence at natural rate with no model, then the model. Otherwise the learner's final memory is the slow, chunked version.

## 5. Audio-only vs audio + visual

"Dual coding" is usually misapplied here. Paivio's principle pairs verbal material with **imagery**, not with a written copy of the same words. Text plus speech is **verbal redundancy**, and Mayer's redundancy principle finds it harmful in his corpus (median d ≈ 0.7), because eye and ear compete for the same phonological loop. `[M]` The decisive caveat: those studies use native-language narration with graphics that already carry the meaning. A beginner cannot derive meaning from the audio alone, so text is not redundant — it is scaffolding.

L2 captioning is more permissive and more mixed: captions reliably improve comprehension and vocabulary recognition, while effects on listening skill are inconsistent and proficiency-dependent. `[M]` For Chinese, pinyin is a transparent phonological code while hanzi are opaque, and beginners over-fixate pinyin, including above characters they know. `[S]`

Rules, in priority order:

1. **Audio is the test → hide everything.** In `ear`, `display.showAnswer = false` and **no pinyin**: pinyin encodes the tone diacritic and gives the answer away.
2. **First exposure → audio, then hanzi, then pinyin on tap.** Do not show pinyin simultaneously; it lets the learner read the tone instead of hearing it.
3. **Reveal → hanzi + tone label + contour; pinyin after.** The contour is the feedback; pinyin is notation.
4. **Recall and exchange → nothing until the reveal.** `display.kind = "none"` on the prompt side.
5. **Build-up → assembled hanzi, no pinyin.** The learner is copying prosody, not decoding.

**Pinyin fading.** Treat pinyin as a per-item scaffold: stage 0 always → 1 after a 1.5 s delay → 2 on tap → 3 never. Advance on two correct productions with pinyin hidden, at least a day apart (stage 2), then three days apart (stage 3). Regress one stage after two consecutive failures with pinyin hidden. Store `pinyinStage` on the item, not the lesson.

**Encoding:** add `display.pinyinMode: "always" | "delayed" | "tap" | "never"`, defaulted from the item's `pinyinStage`. The player's global `showPinyin` toggle becomes an override, not the source of truth.

## 6. Voice and talker variability

HVPT — multiple talkers, multiple contexts, trial-by-trial feedback — is the best-supported perceptual method: g = 0.92 within-participant, 0.67 between-group, with retention and partial generalisation. `[M]` Talker variability **alone** is much weaker: g = 0.46 immediately, ≈0 after bias correction. `[M]` The active ingredients are contrast plus feedback, not the raw count.

How many: 3–5 is conventional, but more is not monotonically better. Low pitch-identification learners did better with one talker; multi-talker training helped only high-ability learners. `[S]` Start with 2, ramp to 4 at ~75% identification, and test on a voice the learner has not heard.

How different: at least a 1.5× median-F0 span, both sexes, rates 0.8–1.2, plus one "hard" talker (fast, reduced) past 80%. Do not vary dialect and pitch at the same time.

Roles. `narrator` is the metacognitive frame: one stable voice, low variability — changing it costs working memory for no perceptual gain. `tutor` is the model: 2–3 voices across a course, **constant within a lesson**. `learner` is the learner's own recording, plus a clearly non-native peer voice in perception tasks only; never as the production model.

TTS caveat: neural voices are hyper-articulate and under-reduce — excellent for first exposure, poor as the only exposure. Pair each model with one natural-rate pass, and never use the same voice for model and test in `ear`.

**Encoding:** add `voiceId` to `SpeakSpec` and make `audioKey = ${voiceId}|${rate}|${text}`. The current sentence key (`s:${zh}`) collides across voices. Add `tutorVoices: string[]`, pick by `unit.index % tutorVoices.length`, and assert one tutor voice per lesson.

## 7. Session length and dosage

There is no RCT comparing 10, 20, and 30 minutes of daily audio lessons. Anyone quoting one is quoting marketing. The usable evidence is indirect: distributed beats massed at equal total time, so two 10-minute sessions beat one 20-minute session `[M]`; sustained attention degrades over a single novel, high-load listening task, with a practical ceiling near 20–25 minutes for adults, earlier for beginners `[D]`; habit formation takes a median of 66 days to asymptote (range 18–254), and one missed day does not disrupt it `[S]`; and adherence binds — a 30-minute lesson completed 40% of the time beats a 12-minute lesson completed 70% only if it is ≥1.75× more effective per minute, which nothing supports.

| Mode | Duration | Use |
|---|---|---|
| Minimum day | 2–3 min | 5 `recall` + 3 `ear`; preserves habit and streak |
| Core lesson | 10–15 min | The eight-section loop; default |
| Boost | 20–25 min | Exam prep or a second pass; cap at 25 |
| Micro-drill | 2–4 min | `ear` or `tone` only |

Beginners sit at 10–12 minutes because tone perception plus new lexis is high-load; intermediate learners can take 15–20. Do not scale beyond ~20 minutes; add sessions instead.

**Streak failure mode.** A streak converts a missed day into a **loss**, and losses loom larger than equivalent gains. `[R]` The damage is not the missed day but the churn after the first break, when the accumulated record has no value. Mitigations by expected effect: one free repair per week; a genuine 2-minute minimum day that counts; counting **retrieval days**, not opens; no full-screen streak-loss animation; pause instead of reset after 3+ inactive days. `[D]`

**Encoding:** log `sessionStarted`, `sessionCompleted`, `abandonedAtSection`, `abandonedAtMs`, and `effectivePracticeRatio = responded expect segments / all expect segments`. Do not report completion alone; a learner can complete by listening.

**Encoding:** derive the teach budget from length, not band alone. At ~30 s per word a 12-minute lesson affords ~24 words; `TEACH_BUDGET` allows 62 at HSK 6, a 31-minute block. Use `min(TEACH_BUDGET[band], floor(targetMinutes * 60 / 30))`.

## 8. Segment-type playbook

| Section | Goal | Pattern | Failure mode | Signal |
|---|---|---|---|---|
| `warmup` | Activate scene; retrieve 3–6 prior items | `scene` → `narrate` → 2–4 `recall` | Too much English; cold start | `warmupRecallAccuracy`, `skipRate` |
| `ear` | Discriminate tones before producing | 3–5 `toneTrial` (audio only, 4 choices) → `reveal` → `repeat` | Guessing from pinyin; 5-way choices inflate guessing; one voice | `toneTrialAccuracy`, `toneConfusionMatrix`, `responseLatencyMs` |
| `mouth` | Articulation and prosody | `narrate` → backward `model`/`chunk` → whole sentence at natural rate | Choppy chunks; final contour lost; mid-word cuts | `buildUpCompletion`, `chunkRetryCount` |
| `tone` | Tone pairs in context, incl. sandhi | `contrast` + sandhi note → gap → `repeat` | Metalanguage overload; T3 taught as 214 always | `pairAccuracy`, `sandhiErrorRate` |
| `chunk` | Encode new lexis; retrievable today | `model` → `prompt` → gap → `repeat`; retest at 1, 3, 7 items | Massed-repetition illusion; too many words | `firstAttemptAccuracy`, `retestAccuracy`, `lapseRate` |
| `exchange` | Spontaneous use under pressure | Tutor question → learner gap → model; 2–3 turns | Switching to English; silence; tutor monologue | `responseLatencyMs`, `answeredInEnglish`, `turnCompletion` |
| `recall` | Retrieval without context | English cue → gap → `reveal` | Recognition posing as recall; early reveal | `recallAccuracy`, `hintUsage` |
| `close` | Consolidate; hand off to FSRS | `summary` with counts and next-day promise | Overload; false promise | `completion`, `nextDayReturn` |

Two cross-cutting rules. Feedback is **immediate and minimal**: correct/incorrect plus the model, no explanation inside the trial; explanation belongs in the close. `[M]` And a **new item never gets an `expect` gap on first exposure**: model first, then gap. Demanding production before perception is the fastest way to make a lesson aversive.

## 9. Encoding decisions

| # | Field / rule | Decision | Rationale | Confidence |
|---|---|---|---|---|
| 1 | Cross-day scheduling | FSRS only; no ladder in the script | Direct comparison favours uniform spacing | High |
| 2 | `expect.responseMs` | `clamp(a*modelMs + b, floor, ceiling)` by level | Production cost scales with length | Medium |
| 3 | `modelMs` source | Measured audio duration | TTS rate varies; estimates drift | High |
| 4 | Segment timing | `leadIn + prompt + gap`; countdown after prompt | Current countdown overlaps the prompt | High |
| 5 | `gapOutcome` logging | completed/skipped/timeout + latency | Only way to calibrate gaps | High |
| 6 | Build-up split | Word-boundary, 2–3 chunks, no bare particle | Character-count split cuts words | High |
| 7 | Build-up fallback | `strategy:"whole"` for idioms, <5 syllables, failed segmentation | Splitting fixed expressions teaches a false parse | Medium |
| 8 | `ear` display | No pinyin, `showAnswer:false`, 4 choices | Pinyin encodes the answer | High |
| 9 | `pinyinMode` | Hanzi first; per-item stage 0–3 by hidden-pinyin accuracy | Fading follows mastery, not calendar | Medium |
| 10 | Talker count / `audioKey` | 2 → 4 at ~75%; key on `${voiceId}|${rate}|${text}` | HVPT needs contrast; current keys collide across voices | Medium |
| 11 | Teach budget | `min(bandBudget, targetMinutes*60/30)` | 62 words is a 31-minute block | High |
| 12 | Session length | 12 min default; 2-min floor; 25-min cap | Adherence binds; distributed beats massed | Medium |
| 13 | Streak | Repair, minimum day, retrieval days | Loss aversion drives churn | Medium |
| 14 | Success metric | Delayed recall + response rate | Completion rewards passive listening | High |

## 10. References

Cepeda, N. J., Pashler, H., Vul, E., Wixted, J. T., & Rohrer, D. (2006). Distributed practice in verbal recall tasks. *Psychological Bulletin, 132*(3), 354–380. https://doi.org/10.1037/0033-2909.132.3.354

Kahneman, D., & Tversky, A. (1979). Prospect theory. *Econometrica, 47*(2), 263–291. https://doi.org/10.2307/1914185

Kim, S. K., & Webb, S. (2022). Spaced practice and second language learning. *Language Learning, 72*(1), 269–319. https://doi.org/10.1111/lang.12479

Lally, P., van Jaarsveld, C. H. M., Potts, H. W. W., & Wardle, J. (2010). How are habits formed. *European Journal of Social Psychology, 40*(6), 998–1009. https://doi.org/10.1002/ejsp.674

Lee, J., Perrachione, T. K., Dees, T. M., & Wong, P. C. M. (2007). Stimulus variability and pitch perception in lexical tone learning. *ICPhS XVI*. https://www.icphs2007.de/conference/Papers/1558/1558.pdf

Mayer, R. E., & Fiorella, L. (2021). *Multimedia learning* (3rd ed.). Cambridge University Press. https://doi.org/10.1017/9781316941355

Montero Perez, M., Van Den Noortgate, W., & Desmet, P. (2013). Captioned video for L2 listening and vocabulary learning. *System, 41*(3), 720–739. https://doi.org/10.1016/j.system.2013.07.013

Nakata, T. (2015). Expanding and equal spacing in L2 vocabulary learning. *SSLA, 37*(4), 677–711. https://doi.org/10.1017/S0272263114000825

Pimsleur, P. (1967). A memory schedule. *The Modern Language Journal, 51*(2), 73–75. https://doi.org/10.1111/j.1540-4781.1967.tb06700.x · https://bpb-us-w2.wpmucdn.com/u.osu.edu/dist/a/74984/files/2019/11/Pimsleur-Memory-Schedule.pdf

Rowland, C. A. (2014). Testing versus restudy on retention. *Psychological Bulletin, 140*(6), 1432–1463. https://doi.org/10.1037/a0037559

Schuetze, U., & Weimer-Stuckmann, G. (2011). Retention in SLA lexical processing. *CALICO Journal, 28*(2), 460–472. https://doi.org/10.11139/cj.28.2.460-472

Uchihara, T., Karas, M., & Thomson, R. I. (2025). HVPT: A meta-analysis of L2 perceptual training studies. *SSLA*. https://www.cambridge.org/core/journals/studies-in-second-language-acquisition/article/high-variability-phonetic-training-hvpt-a-metaanalysis-of-l2-perceptual-training-studies/6ABB8C1F32D88D53EA8D05A4565E76F6

Wong, P. C. M., & Perrachione, T. K. (2007). Learning pitch patterns in lexical identification. *Applied Psycholinguistics, 28*(4), 565–585. https://people.bu.edu/tkp/Wong_Perrachione_2007_Applied_Psycholinguistics.pdf
