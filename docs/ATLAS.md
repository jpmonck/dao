# The atlas: why the curriculum is a graph

This document explains the design in `lib/atlas/`, and answers two objections
that any honest curriculum has to face:

1. *"Why is the path only a few thousand hours when mastery is tens of thousands?"*
2. *"Why isn't a well-sequenced syllabus enough?"*

## 1. A linear spine is an administrative artefact

The HSK spine exists because an exam needs an order. It is 175 units, 54.8 hours
of lesson content, and it sits inside a single line. Nobody learns that way.

Three things a line cannot represent, all of which are normal:

- **Domains advance at different rates.** Reading typically runs one to two tiers
  ahead of speaking. A learner at HSK 4 reading and HSK 2 speaking is not broken;
  they are typical. A lockstep syllabus forces the slow domain to hold back the
  fast one.
- **Failure is usually caused elsewhere.** A learner who cannot follow the news
  does not need more news. They need connected-speech perception, or 500
  news-register words. Repeating the failed exercise louder is the single most
  common teaching error, and it is the one a syllabus makes inevitable, because
  the syllabus has nowhere else to go.
- **Interest is a route, not a detour.** Watching ninety hours of drama is not a
  deviation from learning Chinese. It is the input phase with a different
  aesthetic, and it works better than the graded material the learner was
  avoiding.

## 2. The model

```
Milestone   a capability a stranger could test
requires    hard prerequisites, forming a DAG
remediate   failure edges, which point backwards by design
hooks       why a learner is drawn to this milestone
```

`requires` is a DAG so that a plan can be ordered. `remediate` is deliberately
allowed to point backwards; those back-edges are the loops, and they are what
make the atlas non-linear in the useful sense.

Validation enforces four things, and it runs in the test suite, so bad data fails
CI rather than reaching a learner:

1. No duplicate ids, no dangling references.
2. No prerequisite runs backwards in tier.
3. No listening or speaking milestone lacks a sound milestone anywhere upstream.
   Tone perception is not an optional module.
4. No `requires` cycle. Remediation cycles are permitted and expected.

## 3. Why the guided path is thousands and the library is tens of thousands

These are two different numbers and conflating them is the usual mistake.

**The guided path** is what the learner spends: focused study plus the input each
milestone consumes. Across all 42 milestones it is about 12,500 hours — more
than HSK 6 by a wide margin, because the destination is the classics rather than
the exam.

**The library** is what has to exist so that at every level there are enough
hours of material at 95%+ coverage. Coverage, not corpus size, is the binding
constraint:

| Vocabulary | Coverage of native text | Usable share of the native corpus |
| --- | --- | --- |
| 500 | 62% | none |
| 1,500 | 78% | none |
| 4,000 | 90.5% | ~20% |
| 9,000 | 96.2% | 95% |
| 20,000 | 98.8% | 95% |

So a 100,000-hour library is almost *zero* usable hours for a beginner. That is
why graded content must be authored below 3,000 words, and why above that the
work changes character entirely.

Applying redundancy (items must re-encounter in new contexts) and variety (a
learner needs parallel options, not a single playlist) gives:

- **~1,500 hours authored.** At roughly six hours of production per finished
  hour, about 9,000 hours of work. Large, finite, and the only part that is
  genuinely ours to create.
- **~37,000 hours indexed.** Existing broadcast, podcast and drama, levelled and
  annotated. At ~0.15 hours of review per media hour, about 5,500 hours of work,
  most of it automatable.

Annual Chinese media production is roughly 245,000 hours, or about 6.6 times the
entire indexed requirement. **The tens of thousands of hours already exist. The
scarce resource is the difficulty index, not the content.**

That is the strategic conclusion: author the bottom of the ladder, index the top.

## 4. Trails

A trail is a goal, the loops a learner will actually travel, the branches that
still arrive, and an explicit shortcut with its cost. There are seven:

| Trail | Hours |
| --- | --- |
| Survive a fortnight | ~220 |
| Talk to my partner's family | ~1,100 |
| HSK 6 in a year | ~1,900 |
| Read the news every morning | ~2,300 |
| Read a novel for pleasure | ~3,400 |
| Write like an educated adult | ~4,750 |
| Read the classics | ~8,500 |

Hours are derived from the graph at composition time. They are never typed in,
because a hand-written total drifts from the model the first time anyone edits a
milestone.

## 5. Relationship to study shapes

`lib/planner/shapes.ts` answers *how much per day*. The atlas answers *what next*.
They compose: a shape fixes the daily volume, the atlas supplies the ordering and
the failure edges.

`lib/planner/atlas-plan.ts` does that walking. It schedules retrieval first, then
a repair if the learner reported a failure, then up to three milestones — capped
at 35 minutes each so a long day does not become massed practice on one drill,
and spread across domains so none starves. Every block carries the evidence that
clears it. `/plan` renders it and is where the two planners sit side by side.

Three rules the implementation enforces, each with a test:

1. Nothing is scheduled before its prerequisites, including a repair. When the
   diagnosed cause is several steps away, the day starts at the deepest reachable
   step on the way back and names the chain, rather than dropping the repair.
2. A failed milestone is never simply repeated. The schedule goes to its
   remediation edge; if that is already cleared, the planner says the evidence is
   probably stale rather than inventing a cause.
3. "Perception first" is a claim, so the ranking honours it: with no sound
   milestone in evidence, hearing outranks everything. The preference switches
   off once one is cleared, so it is a floor and not a permanent bias.

### Evidence

`lib/atlas/evidence.ts` is what lets a milestone clear. Records say whether the
evidence was **measured** or **self-reported**, and the latest record wins: a
pass followed by a failure is a regression, not a completed milestone. Four areas
of the planner follow from that — passed milestones leave the remaining path,
failed ones drive the repair block, dependants unlock only when their
prerequisites are passed, and `/progress` reports tier position.

Twenty-six of the forty-two milestones are measured today. The rest are the
learner's own report, labelled as such, because a fabricated number would make the
graph look alive while making its verdicts worthless.

| Milestone | Recorded from | What the record says it cannot test |
| --- | --- | --- |
| `sound.tones-isolated` | tone drill accuracy | one voice |
| `sound.tones-talkers` | tone trials across six voices | isolated syllables, not phrases |
| `sound.connected-speech` | 12 phrase transcriptions, fail-only | production; TTS, not spontaneous speech |
| `sound.fast-speech` | summed syllable-count error over six segments | shadowing; counting is not comprehension |
| `listening.slow` | dialogue-line accuracy | authored corpus, single lines |
| `listening.dialogue` | 10 questions on a 220-second two-voice conversation | scripted, clean audio, no crosstalk |
| `listening.news` | 6 questions on a two-minute bulletin | synthesised voice, authored script |
| `script.char-100` / `600` | character-pinyin items | recognition only |
| `script.char-1800` | 20 characters + 10 glosses on a 150-character item | one text, sampled |
| `script.char-3500` | 34 tail characters + 8 glosses on a 409-character page | pinyin, not meaning, for the characters |
| `lexicon.*` | guessing-corrected estimate with a confidence interval | an estimate, with the interval shown |
| `reading.sentences` | timed reading accuracy | 90% of the questions asked |
| `reading.news` | 10 facts from a 400-character report | a summary was not written |
| `grammar.core` | band 1–2 sentence-ordering items | arranging given pieces |
| `grammar.aspect` | 了/过/着 items | recognition, not free production |
| `grammar.bei` / `complements` | transformation items, fail-only | production of the structure |
| `grammar.formal` | 10 classical patterns annotated in a modern essay | writing classical prose |
| `writing.type` | dictation alignment | handwriting, stroke order |
| `speaking.survival` | intelligibility-drill records | nothing beyond the drills' own lines |
| `culture.chengyu-50` | fifty idioms placed in their sentences, fail-only | use, and where each idiom came from |

Two rules keep those numbers honest. Items are counted, not attempts: the same
cloze answered five times is one item, so a milestone cannot be cleared by
grinding one sentence, and a retry replaces an earlier miss. And every record
states what it did not test — "recognition, not free production", "arranging
given pieces" — rather than implying the milestone's full evidence text.

A near miss writes nothing; a threshold is not evidence until it is decisive. The
other seventeen are self-reported: handwriting and cursive (`script.write-300`,
`script.cursive`), the long-form and literary reading milestones, unscripted and
accented listening, the four speaking milestones that need a recorded voice, three
of the four writing milestones, and the culture milestones from chengyu onwards. A
fail-only rule could detect their absence, and for most of them nothing short of a
human marker could confirm their presence.

## 6. What is modelled vs measured

Stated plainly, because a curriculum that hides its uncertainty is a sales pitch:

- **Modelled:** coverage percentages, usable-fraction curve, library hours,
  production and indexing ratios. These come from the lexical-coverage literature
  and are calibrated, not measured against a labelled corpus.
- **Measured:** milestone counts, per-milestone hours (estimates with a stated
  method), trail hours (derived), and the lesson-spine total of 54.8 hours, which
  is computed directly from `content/generated/units.json`.

The numbers are meant to be argued with. `lib/atlas/atlas.test.ts` pins the
claims that matter — that the library is in the tens of thousands, that authored
content stays under 3,000 hours, that every loop goes backwards, and that every
listening goal traces back to tone perception — so that a change which quietly
breaks the thesis fails the build.
