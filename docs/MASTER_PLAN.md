# Dao (道) — Master Plan

Status: living document
Last updated: 2026-11-27
Owner: JP
Team assumption: small team — 2–3 engineers, 1 curriculum lead (native Mandarin teacher), 0.5 designer, contract content reviewers from Phase 4.

---

## 0. North star

> A learner opens Dao for 12 minutes a day, talks to people who know them, and can measure themselves against HSK 1–9 without ever feeling like they are doing flashcards.

Two numbers matter:

- **Weekly speaking minutes per active learner** (the habit).
- **HSK readiness score accuracy** (the promise).

Everything below serves those two numbers.

---

## 1. Audit: where we actually are

| Capability | Today | Gap |
|---|---|---|
| Repo | 2 commits, v0-generated Next.js 16 / React 19 / Supabase | No CI, no tests, no `.gitignore` (fixed in Phase 0) |
| Content | 4 seeded lessons, 24 hardcoded objectives | No content graph, no HSK data, no audio |
| AI | Single-shot DeepSeek call, no streaming, no memory, no tools | No turn pipeline, no persistence, no evaluation |
| Voice | Browser `webkitSpeechRecognition`; TTS requested per message | Wrong capture path, no barge-in, no tone scoring, cost/latency trap |
| Pronunciation | Azure assessment (needs key), reference-text only | No free-speech scoring, no error fingerprints |
| SRS | SM-2, radicals only | FSRS, all item types, per-skill mastery |
| Tutor | 8 prompt templates | No scenario state, no memory, no continuity |
| Gamification | Achievement/radical UI | Disconnected from the learning model |
| Docs | Claim "85% complete" | It is ~15% of a product |

**Verdict:** keep the stack and the radical/gamification UI. Replace the AI, voice, content, and data layers.

---

## What is built

- **Generated HSK spine.** `pnpm content:build` produces a deterministic, offline pack: 10,940 words, 3,088 characters (1,200 with handwriting), 593 grammar points, 678 tasks, 427 topics, and 175 units across 7 bands. `pnpm content:verify` enforces schema, referential integrity, pinyin/tone agreement, manifest totals, and per-band assignment.
- **Lesson-script engine.** Every unit becomes a deterministic eight-section audio timeline (`warmup`, `ear`, `mouth`, `tone`, `chunk`, `exchange`, `recall`, `close`) with expanding-gap recall (retests 1, 3 and 7 items later) and backwards build-up from the sentence-final chunk. Measured mean lesson length per band: HSK 1 10.2 min, HSK 2 8.3, HSK 3 14.9, HSK 4 19.8, HSK 5 22.4, HSK 6 25.3, HSK 7–9 30.4.
- **Audio player.** `components/audio/AudioLessonPlayer.tsx` drives the timeline, countdown rings and tone-contour visuals, and falls back to browser speech synthesis when no pre-generated clip is available.
- **Static audio pre-generation.** `pnpm audio:generate` produces content-addressed clips once; the current packs measure 175 units, 761,206 spoken characters, 35,701 unique characters, 8,958 unique clips, and $0.57 one-time at $16/1M characters. The clips are not checked in (`public/audio` is empty), so the player is on its browser-speech fallback until generation runs. There is no per-request lesson TTS in the code.
- **FSRS v5 scheduler.** `lib/spaced-repetition/fsrs.ts` implements the 19-parameter FSRS-5 model (stability, difficulty, learning/relearning steps, deterministic fuzz), with pure `schedule`, `review` and `nextInterval` APIs.
- **Review session UI.** `/review` and `components/review/*` present a due-first queue with new cards capped at 20%, four-rating grading, interval previews, and per-card results.
- **Authored dialogues.** 60 vocabulary-constrained mini-dialogues, 20 each for HSK 1, 2 and 3 (362 turns). `scripts/verify-dialogues.ts` gates bands 1–2; the band-3 pack is loaded at runtime but is not yet in the verifier's whitelist.
- **Simulated tutors.** Six teaching personas in `lib/tutors/roster.ts`, each with a different correction style, pace and register, plus deterministic weekly availability (`lib/tutors/availability.ts`) and a pure learner-memory model (`lib/tutors/memory.ts`).
- **Pronunciation.** Real Azure Speech pronunciation assessment (segmental accuracy, fluency, completeness) plus a local pitch-contour tone scorer (`lib/pronunciation/tone-scorer.ts`) whose thresholds are explicitly uncalibrated. Azure returns no `zh-CN` tone score, so tone is measured locally and reported separately.

## Known gaps

- Pronunciation scoring thresholds are uncalibrated: the DTW boundaries (0.8 and 1.6 semitones) and the distance-to-score logistic were chosen by inspection, not fitted to human ratings. Treat any tone score as a screening signal, not a verdict.
- Azure returns no `zh-CN` tone score, no syllable-level score and no prosody score; the tone number in the API is our pitch-contour result or `null`.
- The tone scorer measures pitch shape only. It does not judge articulation, and it splits syllables proportionally rather than force-aligning them, so pauses can shift syllable boundaries.
- Two words lack English glosses: `w07572` (精彩纷呈) and `w07793` (口哨儿). They carry `missing-english` in `reviewFlags`.
- Browser speech synthesis quality varies by platform and voice. It is the offline fallback, not the product audio: the 8,958 clips are not checked in, and `public/audio` is empty until `pnpm audio:generate` runs with a TTS key.
- The band-3 dialogue pack is authored and loaded, but `verify-dialogues.ts` still whitelists bands 1–2, so it is not CI-gated.
- There is no runtime test of the DB-backed routes: no Supabase instance was available. The routes are type-checked, and their pure helpers are unit-tested, but the SQL and RLS paths have not been exercised end to end.
- The Azure pronunciation path is type-checked and unit-tested at its boundaries, but it has not been verified against the live service.
- Dialogues cover HSK 1–3 only. Bands 4+ have no authored dialogue and fall back to official grammar examples in the exchange section.

---

## 2. Product thesis

Most Mandarin apps teach words in isolation. Dao is a **simulation with a memory**, built on three loops:

1. **The Daily Loop** — 12 minutes: 4 min review, 6 min voice scene, 2 min read/listen. Streaks are a by-product of a session worth returning to.
2. **The Feedback Loop** — every utterance becomes per-syllable tone/phoneme scores, an error event, a mastery update, and a targeted drill.
3. **The World Loop** — five recurring characters with schedules, memory, and relationships. The story pulls the learner forward; HSK is the scoreboard.

### What we will not build

- 50 shallow tutor bots. Five deep characters.
- 3D video avatars. Voice + illustrated portraits + continuity is 90% of presence at 5% of the cost.
- Per-request TTS for lesson content. Static audio is pre-generated once and CDN-cached.
- Scraped dictionaries. Own/CC-licensed data only.
- XP inflation. Mastery, readiness, and streaks — not meaningless points.

---

## 3. Non-negotiable principles

1. **Content is code.** YAML in git, validated in CI, versioned, reviewable in PRs.
2. **Learner state is separate from content.** No LLM writes directly into published content.
3. **Every AI turn is a typed tool call in a deterministic state machine.** The model never decides lesson structure.
4. **Latency is a feature.** Voice turn p95 under 1.5 s, measured per release.
5. **If it isn't evaluated, it isn't shipped.** Golden sets for tone scoring, content QA, and conversation quality.
6. **Pre-generate what is static, stream what is live.** Audio, lesson text, translations, drills.
7. **One source of truth per number.** HSK level, mastery, and readiness come from the learner model — never from a prompt.

---

## 4. Architecture

```mermaid
flowchart LR
  subgraph Client
    MIC[mic / text / reading] --> CAP[16 kHz PCM capture]
    UI[Daily Loop UI] --> TTSQ[(Audio CDN)]
  end
  CAP -->|WebSocket| ASR[Streaming ASR + timestamps]
  ASR --> ALIGN[Forced alignment]
  ALIGN --> SCORE[Tone + phoneme scorer]
  SCORE --> LM[(Learner model<br/>mastery · errors · FSRS)]
  LM --> DIR[Director<br/>scenario · i+1 · targets]
  DIR --> ACT[Actor<br/>persona · memory · relationship]
  ACT --> LLM[LLM gateway<br/>DeepSeek + fallback]
  LLM --> TTS[Streaming TTS<br/>live turns only]
  TTS --> Client
  LM --> PLAN[Nightly planner]
  PLAN --> DIR
  CG[(Content graph)] --> DIR
  CG --> TTSQ
  LM --> EVAL[Eval + analytics]
```

### Core decisions

| Decision | Choice | Why |
|---|---|---|
| Voice pipeline | Cascaded ASR → LLM → TTS; speech-to-speech only as a premium free-chat mode | Teaching needs text: pinyin, corrections, alignment, scoring |
| Content store | YAML in repo → Postgres, versioned | Reviewable, testable, reproducible |
| Scheduling | FSRS (replace SM-2) | Better retention per review; standard now |
| LLM | DeepSeek for cost, frontier model fallback for hard turns | Cost control without quality cliffs |
| Realtime transport | WebSocket + SSE; LiveKit only if multi-party | Simpler, cheaper, enough for 1:1 |
| Audio | Pre-generated static + streaming live | Cost and latency |

---

## 5. Content graph and HSK 1–9

### Schema (Postgres; YAML mirrors it)

| Entity | Key fields |
|---|---|
| `words` | hanzi, pinyin, tone pattern, band, freq rank, POS, senses, audio, collocations |
| `characters` | IDS decomposition, radical, strokes, etymology, variants, confusables |
| `grammar_points` | pattern, band, examples, contrast pairs |
| `sentences` | hanzi, pinyin, translation, audio, source, license |
| `units` | band, 8–12 target items, scenario, assessment |
| `lessons` | ordered items, media refs, version |
| `staging` | LLM-generated candidates awaiting human review |

### HSK 3.0 targets (GF 0025-2021, cumulative)

| Band | Words | Characters | Grammar | Product focus |
|---|---|---|---|---|
| 1 | 500 | 300 | 48 | pinyin, tones, survival speech |
| 2 | 1,272 | 600 | 129 | routine, questions, aspect |
| 3 | 2,245 | 900 | 210 | narration, connectors, 把/被 |
| 4 | 3,245 | 1,200 | 286 | opinion, longer discourse |
| 5 | 4,316 | 1,500 | 357 | abstract topics, news-lite |
| 6 | 5,456 | 1,800 | 424 | formal register, essays, 成语 |
| 7–9 | 11,092 | 3,000 | 572 | C1–C2: literature, policy, debate, translation |

Note: levels 7–9 are assessed by **one joint paper**. Build to the standard; do not promise certification while the 1–6 exam rollout is still in transition.

### Unit math

The generated spine has **175 units**: HSK 1 20, HSK 2 20, HSK 3 20, HSK 4 25, HSK 5 25, HSK 6 25, HSK 7–9 40. Unit size is fixed per band (15, 10, 25, 40, 64, 72, 140 words), so only the last unit of a band may be shorter. That is a content operation, not a feature. Budget for it explicitly.

### Content pipeline

1. **Source** — official HSK lists as reference; CC-CEDICT (CC BY-SA), Unihan, Tatoeba (CC BY), Wiktionary. No scraped proprietary dictionaries.
2. **Generate** — LLM drafts examples, collocations, mnemonics, dialogues at the target band.
3. **Validate** — automated gates: pinyin/tone cross-check, band leakage, duplicate detection, character coverage.
4. **Review** — native-speaker queue; approve/reject with reason codes.
5. **Publish** — versioned content pack; DB sync; cache invalidation.

### Quality gates (CI)

- 100% pinyin/tone agreement with the dictionary layer.
- No word above the unit's band (configurable tolerance).
- Every example sentence has audio and a translation.
- Duplicate sentence ratio < 1%.

---

## 6. Voice and pronunciation

### Latency budget (p95)

| Stage | Budget |
|---|---|
| VAD / endpointing | 250 ms |
| ASR final | 250 ms |
| LLM first token | 400 ms |
| TTS first chunk | 250 ms |
| **Perceived total** | **~1.2 s** |

Mask gaps with a natural filler ("嗯…"). Barge-in is required for Phase 2.

### Scoring

- **Read-aloud:** Azure Pronunciation Assessment for syllable/phoneme/tone scores as the baseline.
- **Free speech:** forced alignment + pitch contour (Parselmouth/CREPE), normalized in semitones to the speaker's median F0, classified against tone templates.
- **Error fingerprints:** `tone2→tone3`, `zh/z`, `-n/-ng`, `ü/u`, `r/l`, neutral-tone drift. Drills target the fingerprint, not "pronunciation" generically.
- **Golden set:** 50–200 utterances with human labels before tuning anything.

### Audio economics

- Pre-generate every word, sentence, and lesson line once. Store in object storage, serve from CDN.
- Live TTS only for conversational turns.
- Estimated static corpus: ~0.7–1.5M characters. One-time generation is three to low four figures depending on provider; marginal cost afterward is storage and bandwidth.

---

## 7. Agent system

One orchestrator, deterministic states: `IDLE → SCENE → DEBRIEF → REVIEW`.

| Role | Job | Contract |
|---|---|---|
| Director | pick scenario, set i+1 difficulty, inject targets | `ScenarioPlan` |
| Actor | stay in character, speak at level, never lecture unprompted | `DialogueTurn` |
| Examiner | grade the turn, emit errors and corrections | `ErrorEvent[]` |
| Coach | after the scene: one win, one fix, one drill | `SessionReport` |
| Planner | nightly: tomorrow's 12-minute session | `DailyPlan` |
| Lexicographer | generate → validate → stage content | `ContentCandidate` |

Rules:

- JSON-schema-validated tool calls; retries with repair prompts.
- The Actor never sees raw mastery tables — only the Director's plan.
- Every correction is grounded in an error event; no invented mistakes.
- Hard caps: max 2 corrections per turn, max 1 new grammar point per scene.

---

## 8. The living cast

Five characters, each with a register, pace, patience, and relationship track:

| Character | Role | Register |
|---|---|---|
| 王教授 | university professor | formal, rigorous, seminars |
| 李阿姨 | neighbourhood auntie | warm, fast, 儿化音, food |
| 陈总 | startup founder | business, direct, meetings |
| 小雨 | grad student | casual, slang, social media |
| 张师傅 | taxi driver | storytelling, local history |

### Presence mechanics

- Availability windows and booking ("王老师 free 19:00–19:15").
- Proactive messages, callbacks to last week, promises kept.
- Realistic typing/response latency; ambient scene audio.
- Relationship stages change tone and content.
- Structured memory: `facts[]`, `errors[]`, `promises[]`, `relationship_stage` — retrieved by relevance, not a raw chat log.

### Ethics

Visible "simulation" badge and a settings toggle. Licensed or synthetic voices only. No cloning real people.

---

## 9. Learner model

Per item, per skill:

| Skill | Evidence |
|---|---|
| Recognition | reading/listening items |
| Production | spoken/written use |
| Pronunciation | alignment + tone scores |
| Grammar | targeted items + usage in free speech |

- FSRS scheduling per item/skill.
- Error fingerprints with decay and re-test.
- HSK readiness estimate calibrated against mock exams.
- Placement test: adaptive, ~20–30 items, estimates band and sub-skills.

---

## 10. Daily loop UX

One screen, three acts:

1. **Review (4 min)** — FSRS queue, audio-first, tap-to-reveal.
2. **Scene (6 min)** — one character, one goal, voice-first, live corrections capped.
3. **Read/Listen (2 min)** — graded text at i+1 with tap-to-define and audio.

End card: one win, one fix, tomorrow's preview. Streak survives a missed day with a 2-minute "coffee chat" fallback.

---

## 11. Quality and evaluation

| Layer | Method | Gate |
|---|---|---|
| Tone scoring | Golden set agreement with human raters | ≥ 90% on read-aloud, ≥ 80% free speech |
| Content | Automated validators + native review | 100% pinyin/tone, 0 band leakage |
| Conversation | Rubric judge + human spot checks | Level fit, correction quality, persona consistency |
| Product | Latency, cost/session, D1/D7/D30, speaking minutes | p95 < 1.5 s, cost < $0.15/session |
| Reliability | Contract tests on every agent tool | CI green |

---

## 12. Roadmap (small team)

| Phase | Weeks | Deliverable | Exit criteria | Owner |
|---|---|---|---|---|
| 0. Stabilize | 1 | Typecheck, CI, lockfile, env hygiene, `.gitignore` | CI green on `main`; build reproducible | Eng A |
| 1. HSK 1–3 spine | 2–7 | Content schema, 60 units, placement test, daily loop, FSRS, static audio | New user: test → 7-day plan → lesson → mastery moves | Eng A + Curriculum |
| 2. Voice coach v1 | 6–11 | Streaming ASR, TTS cache, read-aloud scoring, tone contour UI | Golden-set thresholds met; barge-in works | Eng B |
| 3. Living cast | 10–15 | 5 personas, memory, booking, 30 scenarios | 40% of DAU book a session; D7 > 25% | Eng A + Eng B |
| 4. HSK 4–6 | 14–24 | 166 units, reading/listening/writing, 3 mock exams | HSK 1–6 playable end to end | Eng A + Curriculum + reviewers |
| 5. HSK 7–9 | 22–34 | Authentic news/literature, 成语, debate, translation, professor seminars | 3 full mock exams; C1 content reviewed | Curriculum + Eng B |
| 6. Scale | 34+ | PWA/mobile, social, WhatsApp/WeChat, teacher dashboard, B2B | Paid conversion; cost/session < $0.15 | All |

Phases 2 and 3 overlap deliberately; content is the critical path, not code.

### Milestone demos

- **M1 (week 7):** 10-minute voice lesson with per-tone feedback on HSK 1.
- **M2 (week 15):** five characters with memory and booking.
- **M3 (week 24):** full HSK 1–6 path plus mock exams.
- **M4 (week 34):** HSK 7–9 beta.

---

## 13. Unit economics (estimates to validate)

| Cost | Per session (12 min) |
|---|---|
| ASR | $0.01–0.05 |
| LLM | $0.01–0.05 |
| Live TTS | $0.05–0.15 |
| Infra | $0.01 |
| **Blended target** | **< $0.15** |

Levers: cache static audio, tier voice minutes, use flash TTS for drills, batch nightly planning, cap scene length.

---

## 14. Risks

| Risk | Impact | Mitigation |
|---|---|---|
| Tone scoring accuracy | Kills trust | Golden set first; hybrid Azure + contour; show confidence |
| Voice cost | Kills margins | Pre-generation, caching, minute tiers |
| Content licensing | Legal | CC/own data only; provenance field on every sentence |
| Content ops throughput | Slips HSK 4–9 | Reviewer pool, pipeline automation, staged rollout |
| Latency | Kills immersion | Budgets per stage, load tests, regional deployment |
| Uncanny "fake tutors" | Creepiness | Restraint, transparency toggle, small cast |
| Scope creep | Never ships | Phase gates; HSK 1–6 before 7–9 |

---

## 15. Team and cadence

- **Eng A (platform):** Next.js, content pipeline, learner model, product UI.
- **Eng B (voice/ML):** audio pipeline, scoring, latency, eval harness.
- **Curriculum lead:** unit specs, review, exam alignment, native QA.
- **Designer (0.5):** daily loop, scene UI, tone visualization.

Cadence: weekly demo, biweekly content review, monthly eval report. Every PR runs CI; every release runs the golden set.

---

## 16. Phase 0 log (2026-11-27)

Done:

- Typecheck clean (`pnpm typecheck`), 28 errors fixed across 14 files.
- Production build passes with placeholder env (`pnpm build`).
- CI added (`.github/workflows/ci.yml`): frozen install → typecheck → build.
- Standardized on pnpm; removed stale `package-lock.json`; regenerated `pnpm-lock.yaml`.
- Added `.gitignore` (without it, `node_modules`, `.next`, and `.env.local` were all untracked-but-stageable).
- Added `.env.example`.
- Removed `typescript.ignoreBuildErrors` from `next.config.mjs`.
- Added `typecheck` and `verify` scripts.

Critical finding: the repo tracks only **51 files**, while **85 untracked entries** contain most of the product (`app/learn`, `app/api/*`, `lib/mastra`, `lib/tsinghua-plus`, `components/dashboard`, all docs). Two commits exist; almost all feature work lives only on this disk. Committing in coherent batches is the highest-priority Phase 0 action.

Deliberately deferred:

- ESLint setup (Next 16 flat config) — Phase 1.
- Deleting `lib/tsinghua-plus/*` and `lib/lexicon/*` — do it when the turn pipeline replaces them.
- Committing the existing work (needs a deliberate batch plan, not one giant commit).

---

## 17. Next 14 days

0. **Protect the work** — commit in batches: (a) Phase 0 tooling, (b) API routes, (c) UI/components, (d) docs. Push to a branch; open a PR.
1. **Content v1** — `content/hsk1/` YAML schema + 500 words + 15 units; Zod validator; seed script; pinyin/tone gate in CI.
2. **Turn pipeline** — `/api/turn` with SSE: Director → Actor → Examiner; persist `sessions`, `utterances`, `error_events`.
3. **Capture** — replace Web Speech with `MediaRecorder` → 16 kHz PCM → streaming ASR.
4. **Audio** — pre-generate HSK 1 word and sentence audio; serve from storage; remove per-request TTS from lesson paths.
5. **Daily loop** — one page: review → scene → read, with mastery visibly moving.
6. **Eval harness** — 50 golden utterances with human tone labels; wire into CI as a report (not yet a gate).

---

## 18. Phase 1 log (2026-11-27, evening)

Shipped, all typechecked, 165 tests green:

- **Full HSK spine.** 175 units, 10,940 words, 593 official grammar examples, all seven bands (HSK 1–6 plus 7–9).
- **Constrained dialogue corpus.** 175 mini-dialogues / 1,151 turns authored against each unit's cumulative vocabulary; `scripts/verify-dialogues.ts` enforces zero unintroduced words, A/B alternation, pinyin/CJK syllable parity, and band-scaled length caps.
- **Pimsleur-shaped lesson engine.** Scripted listen → prompt → pause → respond lessons with FSRS review integration and per-unit audio budgets.
- **Audio plan.** 9,722 distinct clips, 62 minutes of runtime narration, 47,371 unique characters. One-time synthesis at $16/1M characters ≈ **$0.76** for the entire spine (`scripts/audio-report.ts`).
- **Daily planner.** `composePlan` turns due reviews, tone weaknesses, next unit and a time budget into a small plan with reasons; `/api/plan` is the public version.
- **Tone drills (HVPT).** 960 minimal-pair buckets / 2,396 items: 330 single-tone and 630 two-syllable sequence buckets. Seeded trials with instant contour feedback; two-syllable labels use surface tones (3–3 sandhi applied).
- **Grammar drills.** Cloze, ordering and translation built only from official examples; ordering falls back to vocabulary tiles for single-clause beginner sentences.
- **Listening drills.** Two directions over the authored dialogue corpus (hear → meaning, meaning → Chinese), with same-band, length-matched distractors and 0.7×/0.85×/1× playback. 1,151 lines of real connected speech as comprehensible input.
- **Two-voice dialogue reader** with speed control, a shadowing mode with a real repeat pause, and role-play (take A or B: your lines are cued with a pause, not voiced); **tutor sessions** with scripted pedagogic registers, local attempt memory, and end-of-session diagnostics.
- **Browser pitch studio.** Web Audio + autocorrelation F0, semitone normalization, DTW against tone templates, geometric coach explanations. No server tokens required.
- **Placement test.** Seeded ladder with same/adjacent-band distractors; ≥70% to place, stop at <50%; returns the first unit per band.
- **Navigation + dashboard shortcuts** for Drills, Speaking, Placement and Tutors.
- **Public grammar reference.** `/grammar` and `/grammar/[pointId]` expose all 593 official points with search over Chinese and English titles, patterns, categories and explanations; each page carries the official examples with browser audio, the units that teach it, and a link into the grammar drill. Titles drop the syllabus's disambiguation digit (都1 → 都) without losing the point id.
- **Word ↔ grammar links.** A word page now finds the grammar points at or below its band whose pattern or official example contains the word, so 了 leads to 了1/了2 instead of a generic drill link.
- **Local unit completion.** Finishing a lesson (or pressing the unit button) records the unit in this browser, and `/plan` skips completed units instead of restarting at unit 1. `/progress` reports the count.
- **Browser FSRS review.** `/review` seeds a queue from the placed band, stores cards and word snapshots in local storage, and runs the same FSRS scheduler in the browser. Guests can rate Again/Hard/Good/Easy with interval previews; the plan reads the local due count. Signing in still offers the account-backed queue with cross-device sync.
- **Account-free surfaces.** `/plan` composes the daily session from placement and local drill evidence with a 10/25/45/60-minute control; `/progress` renders the browser's own placement, tone accuracy, drill totals and recent answers; `/vocabulary` browses all 10,940 words by band with live search; word pages add character records, official examples, browser pronunciation and drill links. The HSK hub surfaces a stored placement, and every unit links to practice aimed at its band.
- **Content repair.** Word overrides can correct a reading and target a single sense. Neutral-tone syllabus errors (东西 dōng xi, 多少 duō shao, 包子 bāo zi) and 237 curated glosses now cover every HSK band: dictionary artefacts the syllabus hides (花 spent vs. flower, 故事 story not "old practice", 加 add not Canada, 方言 dialect not an ancient dictionary) plus place-name, brand, person and constellation senses that must never outrank the common word. The ranker demotes administrative geography and brand names automatically, so 成功 leads with "success" instead of a Taiwan town.
- **Closed adaptive loop, no account.** Tone and listening attempts are logged in this browser, reduced to per-tone accuracy, surfaced as "your tone evidence" on `/drills`, and fed to the planner, which adds a focused repair block (`/drills/tone?focus=3`) when a tone has both enough evidence and a real miss rate. Placement results travel the same way and set the band Today plans from.
- **Per-language narration voices.** The lesson player resolves a Mandarin and an English voice separately, so English prompts are narrated by the browser's English voice instead of being skipped, and the "no Mandarin voice" notice only appears when a Mandarin segment actually needs speech.
- **Hermetic, faster builds.** Geist now ships from the `geist` package (`geist/font/sans`, `geist/font/mono`) instead of `next/font/google`. A blocked `fonts.gstatic.com` used to fail the entire production build after a long timeout; the build now compiles in seconds with no network.
- **Research grounding.** `docs/research/SLA_FOUNDATIONS.md` records what the evidence supports (output plus feedback, HVPT within trained features, retrieval practice), what it does not (equal vs expanding spacing, transfer to spontaneous speech), and the eight in-app experiments worth running.

Deliberately deferred:

- Persisting a placement result into profile/progress and seeding review cards from it.
- Calibrating DTW thresholds (`MATCH_DISTANCE = 0.8`, `CLOSE_DISTANCE = 1.6`) against human ratings.
- Pre-generating the audio pack; the budget is known, the spend is not yet made.
- Reviewing the remaining 217 `gloss-variant` words. They are flagged, not silently trusted; the vocabulary browser exposes every recorded sense rather than hiding the ambiguity.




