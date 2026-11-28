# What the best Mandarin pedagogy actually is

This answers two questions: *what is the world's best method*, and *do we need to
research and build our own*. It is written to be checkable — every claim that
matters carries a citation, and the places where the evidence is weak say so.

## The short answer

**There is no single best method, and nobody sells the best combination.** The
best outcomes come from a specific *stack* of techniques, each supported by a
different literature, none of which is implemented end-to-end by any existing
product. That is the opening.

The stack:

1. Separate recognition from handwriting (认写分流).
2. Teach characters by component, but tell the truth about phonetic reliability.
3. Train tone *perception* with high talker variability, separately from speaking.
4. Schedule retrieval with spaced repetition.
5. Feed comprehensible input, matched to known vocabulary.
6. Require output with feedback — but do not expect output to fix listening.

## The evidence, claim by claim

### 1. Recognition before writing — 认写分流

An experiment with two matched groups of foreign learners, three months, found
that "recognise many, write few" (认写分流、多认少写) beat simultaneous
recognition-and-writing instruction **on both recognition and writing**
(江新, 《世界汉语教学》, 2007). The reasoning is that recognition and writing are
distinct skills with different processing demands, and recognition should lead.

This inverts the folk model ("write each character twenty times"). Handwriting is
a slow, deliberate skill to be scheduled later; it should not gate reading.

### 2. Components work — with a hard ceiling on the phonetic half

The systematic review of orthography-teaching approaches (2026) summarises:

- **Phonetic components predict the sound only 38% of the time** if tone is
  ignored, and **26%** if tone must match (Perfetti, Zhang & Berent 1992;
  Wong 2013).
- **Grouping characters by shared radical** helped beginners on form, sound and
  meaning, and the advantage **persisted at two weeks** (Xu, Chang & Perfetti
  2014) — but the same manipulation gave **no significant gain for intermediate
  learners**.
- In a time-tight classroom, **visual chunking** (an exploded diagram of the
  parts) beat handwriting, passive reading and stroke-reporting for delayed
  production (Chang, Xu, Perfetti et al.). The authors attribute the usual
  handwriting advantage to lab studies giving minutes per character; real
  classrooms give about 30 seconds.

Our own measurement on the HSK corpus landed in the same range: **29.1%** of HSK
characters give a strong syllable clue, **17.4%** an exact tone match. Two
independent methods agreeing matters more than either number.

The design consequence: teach components, but **never imply that the sound part
is a rule**. It is a lead that is wrong three times out of four about tone.

### 3. Tone perception is trainable, and it is the bottleneck

Meta-analysis of 79 high-variability phonetic training (HVPT) studies
(*Studies in Second Language Acquisition*, 2025):

- pre/post perception gain **g = 0.92**; treatment vs control **g = 0.67**
- **tone targets: g = 1.00** — the largest target effect in the dataset
- gains retained long-term, and generalise to new items and new talkers
- talker variability is one of the variables that matters

And critically: **production training transfers only marginally to perception,
while perception training generalises** (review, *Mathematics* 2026). Speaking
drills do not teach you to hear. If a learner cannot distinguish tone 2 from
tone 3 by ear, more repetition of their own wrong production will not fix it.

Caveat worth stating: in one study, higher variability *helped* high-aptitude
perceivers and *hindered* low-aptitude ones (Sadakata & McQueen 2014). So
variability should ramp, not start maximal.

### 4. Reading needs coverage, but "98%" is a guideline, not a law

The classic target is **98% known words** for unassisted extensive reading
(optimal), with **95%** as the minimum for comprehension (Laufer 1989; Hu &
Nation 2000; Schmitt et al. 2011). But the replication literature is honest that
the relationship is **roughly linear with no sharp threshold** (Schmitt et al.
2011), and one replication found no significant difference between 90%, 95% and
98% (2024).

Design consequence: use 98% as the *selection rule* for what we recommend, while
knowing that "you will suddenly understand at 98%" is a myth. Below ~90%, reading
stops being reading and becomes dictionary work.

### 5. What the elite programmes actually do

Not mysterious, and mostly not about materials:

- **Middlebury**: a strictly enforced language pledge plus local roommates.
  Reports 7–8 weeks producing gains **equivalent to at least a year of rigorous
  undergraduate study**, and accuracy **better than equal-length study abroad**.
- **IUP at Tsinghua**: 160 hours per 8-week module (120 three-on-one, 40
  one-on-one), with a **closed-book classroom** — no dictionary, no notes in
  class, so preparation is forced.
- **Princeton in Beijing / CET**: rigour plus a pledge, in Beijing.

The pattern is **time-on-task × accountability × output pressure**, not a magic
syllabus. Tsinghua, PKU and Zhejiang are excellent *institutions*; the intensive
Western-run programmes in Beijing are not better scholarship, they are better
*dosage*. That distinction matters: we cannot beat IUP on dosage, but we can beat
everything on availability and on the 23 hours a day nobody is teaching.

## So: do we need to research more, and build our own?

**Yes to building our own. Research more only in three specific places.**

Building our own is justified because no product implements the stack. Apps
either (a) sell SRS drills with no reading, (b) sell graded readers with no tone
training, or (c) sell conversation practice with no coverage model. The
combination is the moat, and we already own the two hardest assets: a frequency-
ranked character graph and the full HSK word corpus.

The research gaps that actually block us:

1. **Tone perception training in-browser with talker variability.** HVPT needs
   many talkers and adaptive difficulty. We have one TTS voice. This is the
   highest-evidence, lowest-implementation item on the list.
2. **Coverage measurement.** To recommend a text we must compute its % of known
   words against *this learner's* vocabulary. We have the corpus; we do not have
   the instrument. This is what turns "here is a newspaper" into "here is a
   newspaper you can read 96% of".
3. **Handwriting feedback.** Recognition-first does not mean never writing. It
   means writing is scheduled deliberately and assessed on structure, not on
   pixel fidelity. Photo-to-feedback is the plan already sketched.

## The laws this gives us

1. Recognition first; handwriting is a separate, later track.
2. Components are the unit — with calibrated honesty about the 26%.
3. Frequency and family decide order, not chapter numbers.
4. Tones are trained as perception before production.
5. Retrieval is spaced, and every item carries its own schedule.
6. Input is selected by coverage, not by level labels.
7. Output is required and corrected, but never used as a substitute for input.

## Sources

- 江新 (2007). “认写分流、多认少写”汉字教学方法的实验研究. 《世界汉语教学》.
- The Effects of Different Approaches to Teaching Chinese Orthography on
  Character Acquisition and Reading Performance in CFL Learners: A Systematic
  Review (2026), doi:10.1080/29984475.2026.2716738.
- Perfetti, Zhang & Berent (1992); Wong (2013) — phonetic reliability, as
  summarised in the review above.
- Xu, Chang & Perfetti (2014), *Applied Psycholinguistics* — radical grouping.
- Shen & Ke (2007) — keys vs perceptual chunks.
- High variability phonetic training: a meta-analysis of L2 perceptual training
  studies (2025), *SSLA*, doi:10.1017/S027226312510059X.
- Sadakata & McQueen (2014), *Frontiers in Psychology* 5:1318 — aptitude ×
  variability interaction.
- Laufer (1989); Hu & Nation (2000); Schmitt, Jiang & Grabe (2011);
  replication (2024), doi:10.64152/10125/67517 — lexical coverage.
- Middlebury Language Schools, Proficiency Gains; IUP Chinese Center at Tsinghua,
  FAQ; Princeton in Beijing; CET Beijing.
