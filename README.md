# Dao · 道

[![CI](https://img.shields.io/github/actions/workflow/status/jpmonck/dao/ci.yml?branch=main&label=CI)](https://github.com/jpmonck/dao/actions/workflows/ci.yml)

A Mandarin learning app that goes from the first tone to HSK 7–9. Not a chat
wrapper: the content, the drills and the plan are all built on one corpus, and
every Chinese prompt comes from that corpus rather than from a language model.

## What is shipped

**Content.** 175 units across HSK 1, 2, 3, 4, 5, 6 and 7–9, with 10,940 words
(pinyin, tone numbers, English senses, frequency, character breakdown), 3,088
characters and 593 official grammar points with their example sentences.

**Lessons.** A scripted, Pimsleur-shaped lesson per unit: listen, respond into a
pause, recall at graduated intervals. Review scheduling is FSRS. Each unit also
has a two-voice dialogue written under that unit's cumulative vocabulary, so it
is comprehensible input rather than decoration.

**Drills.**

- Tone minimal pairs (HVPT): 960 buckets / 2,396 items. One-syllable contrasts
  (wǎn vs wán) and two-syllable tone sequences (老师 vs 老实), with 3–3 sandhi
  applied to the labels so they match what is spoken.
- Grammar: cloze, sentence ordering (clause or word tiles), and translation,
  all quoting official example sentences. Distractors are official spans from
  the same band.
- Listening: hear a real dialogue line and choose its meaning, or read the
  meaning and choose the Chinese. Same-band, length-matched distractors.
- Placement: a seeded ladder from HSK 1 up to two bands above the learner's
  guess; a band is only recommended with ≥70% demonstrated accuracy.

**Speaking.**

- Two-voice dialogue reader with speed control, shadowing (line hidden while you
  repeat it) and role-play (take A or B; your lines are cued with a pause).
- Scripted tutor sessions with distinct registers, scaffolding and a memory of
  your attempts in this browser.
- Browser pitch studio: microphone → F0 contour → semitone normalization → DTW
  against tone templates, with a coach that names the geometric defect.

**Browsing.** Every one of the 10,940 words is browsable by band at
`/vocabulary`, with search across hanzi, marked pinyin, numeric pinyin and
English, and every word has a page with character breakdown, an official
example and links into the drills. All 593 grammar points are browsable at
`/grammar` with search across Chinese and English, the official pattern and
every example sentence; each point links to the units that teach it.
`/progress` shows the evidence this browser has collected — placement, per-tone
accuracy, drill and review totals, completed units and recent answers — without
an account.

**Planning.** A rule-based planner turns due reviews, tone weaknesses, the next
unit and your available minutes into a small plan where every block says why it
is there. `/plan` renders it without an account, reading placement, completed
units, local drill evidence and the browser's FSRS due count. Signed-in learners
get account-backed due counts and cross-device sync instead.

**Today.** `/today` turns that plan into a runnable session: retrieval, a lesson,
the day's scene, tone repair, immersion, speaking — in that order, ending when
the last stage is cleared. State lives in this browser, so closing the tab
resumes where you left off rather than restarting the day. A two-minute fallback
keeps a busy day from costing the streak, and the streak reports days it bridged
instead of pretending they were consecutive. The end card gives one win, one fix
drawn from evidence, and tomorrow's first move.

The exit gate is a seven-day simulation in `lib/session/session.test.ts`: each
day composes from that day's evidence, reloads storage before and mid-session,
and must finish with no dead ends.

## Quick start

```bash
pnpm install
cp .env.example .env.local   # fill in Supabase; Azure is optional
pnpm dev
```

No account is needed to use `/hsk`, `/plan`, `/review`, `/drills`, `/pronounce`,
`/placement`, `/vocabulary`, `/grammar` or `/progress`. Review runs FSRS in this browser and
seeds its queue from your placement band; signing in adds cross-device sync. The
dashboard still uses Supabase, so without it `/dashboard` asks you to sign in
while the public content keeps working.

Content is already generated into `content/generated/`. To rebuild it from the
vendor sources:

```bash
pnpm content:build
pnpm content:verify
pnpm content:dialogues
```

## Deploying

Two variables make accounts work, and both are optional: without them the product
runs signed out, with progress in the browser.

```
NEXT_PUBLIC_SUPABASE_URL=      # project URL
NEXT_PUBLIC_SUPABASE_ANON_KEY= # public key; RLS is what protects rows
DEEPSEEK_API_KEY=              # speaking loop's reply; absent is a normal state
```

The schema is applied with one command, and it is the only supported way:

```bash
DAO_DATABASE_URL="postgres://…direct connection string…" pnpm db:migrate
pnpm db:migrate --dry-run      # what would be applied
```

It is idempotent, it runs each migration in one transaction, and it records what
it applied in `public._dao_migrations`. Details, including why the direct
connection string rather than the pooler, are in
[`docs/DATABASE_SETUP.md`](docs/DATABASE_SETUP.md).

## Verification

```bash
pnpm typecheck          # tsc --noEmit
pnpm test               # 1,497 node:test cases
pnpm test:db            # the schema: RLS, isolation, the merge rule, every column the code names
pnpm content:verify     # spine integrity, pinyin/tone gates, provenance
pnpm content:dialogues  # zero unintroduced words, A/B parity, syllable counts
pnpm tone:eval          # tone-scorer agreement against the golden set
pnpm build              # production build
```

`pnpm verify` runs all of the above in order. Tests cover the pure engines:
FSRS, the planner, tone-pair generation, grammar exercise generation and
grading, listening generation, the local evidence log, tutor sessions, tone
scoring, the pronunciation coach, placement, and content verification.

## Layout

```
app/                 Next.js App Router routes
  api/               public content + drill + review + pronunciation routes
  hsk/               spine browser and unit pages (lesson, dialogue)
  grammar/           public grammar reference, all 593 official points
  drills/            tone, grammar, listening
  pronounce/         pitch studio
  tutors/            tutor catalogue and scripted sessions
  placement/         placement test
components/          UI; client components import types only, never node:fs
content/
  vendor/            HSK lists, grammar, CEDICT-derived data (provenance kept)
  generated/         compiled pack the app reads
  dialogues/         authored dialogues, one file per band
lib/
  content/           loaders and the dialogue reader's data model
  grammar/           display-only title normalisation for official points
  drills/            pure drill engines (server) + browser-safe halves
  planner/           rule-based daily plan
  tutors/            session composer, grading, local memory
  pronunciation/     pitch math, DTW, coach
  placement/         ladder test and local result store
scripts/             content build/verify, audio budget, DB sync
docs/                API contracts, master plan, guides
  research/          what the SLA evidence says, and what it does not
```

The plan — what ships next, in dependency order, with the exit gate for each ship —
is [`docs/MASTER_PLAN.md`](docs/MASTER_PLAN.md). It is the only roadmap; the older
`ROADMAP.md` and `docs/BUILD_PROGRESS.md` are marked superseded.

The design rationale behind the lesson format, drill design and spacing is in
[`docs/research/SLA_FOUNDATIONS.md`](docs/research/SLA_FOUNDATIONS.md): named
studies, effect sizes, the 28 design implications we actually follow, and the
claims we refuse to make.

## Audio

Narration is generated from the lesson scripts rather than recorded per request.
All 175 lessons are generated and committed: 11,279 Azure clips, 165 MB in
`public/audio/zh`, covering 10,571 required clip uses across HSK 1–9 — 175/175
lessons complete in every band as of 2026-11-30, so no lesson falls back to
browser speech. `pnpm audio:verify` rebuilds the required key set from every
lesson script and fails if any required clip has no manifest entry or no file,
printing per-band counts; `pnpm audio:check` tests the provider credentials with
one two-character request.

`pnpm audio:report` reports the whole-spine budget without network access (9,775
keys, 48,210 unique characters, 3,688 audio minutes, roughly $0.77 at
$16/1M characters).

## Honest limits

- Automatic pitch scoring is a **screening signal measured at 86.7% agreement**
  on 60 synthetic canonical syllables and **21.3% on 47 two-syllable words**
  with the v1 scorer (`pnpm tone:eval`, target 85% for both). The v2 scorer
  (`pnpm tone:eval:v2`) also clears citation at 86.7% and reaches **40.4%** on
  words. Per tone, citation: T1 100% · T2 87% · T3 60% · T4 100%. At the current
  thresholds, 19 of 107 correctly produced tones are called wrong (17.8%; the
  gate is under 10%).
  It is not a human accent rating and word-level scoring is not yet good enough
  to grade an attempt — treat a red verdict as a prompt to listen again, not as
  a fact.
  The number is a CI ratchet: it can only go up.
  The limit is the material and the model: a single isolated syllable carries
  only 3–6 semitones of pitch movement, while the lesson audio in
  `public/audio/zh` spans 8–24. Keeping pitch level (v2) roughly doubles word
  agreement, but phrase-final reduction and within-class register noise still
  leave whole words far below the 85% bar. Tone scoring is therefore offered for
  single syllables only, which is the case with the least to measure.
- Placement writes nothing to the account and does not seed review cards; the
  result lives in this browser.
- The session runner watches recorded work rather than asking: a graded review
  card, a completed unit, answered drill items and graded tutor responses each
  check their own stage off. Immersion has no local record, so that one is still
  self-reported — and the end card says which stages were verified and which
  were not.
- Milestone evidence lives in this browser too. Twenty-two of the forty-two
  capabilities are measured from recorded work — tone perception (isolated and
  four-way), connected speech, slow / dialogue / news / fast listening, aspect
  markers, core word order, 把/被, complements, formal grammar, typing,
  character recognition at four thresholds, the 500-word estimate, sentence and
  news reading, chengyu, and survival speaking; the other twenty are
  self-reported, and the UI says which. Several of the measured checks can only
  rule a capability out, never clear it, and each record says what it did not
  test.
- Listening and tone drills use the browser's speech synthesis. Every lesson in
  every band plays generated audio; the drills still speak through an installed
  Mandarin voice, and say so when there is none.
- HSK band names describe the vocabulary and grammar a unit uses. They are not
  an official HSK score.
- Some grammar explanations are marked `auto-drafted` and have not been
  reviewed by a teacher; the UI says so on every such item.
