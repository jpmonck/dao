# Pronunciation and Tone Feedback: Acoustics, Scoring, and Product Rules

Research memo, 2026-11-27. Companion to `lib/pronunciation/azure-assessment.ts`, `app/api/pronunciation/analyze/route.ts`, `components/audio/ToneContour.tsx`, and `docs/research/SLA_FOUNDATIONS.md`.

**Evidence tags.** `[M]` meta-analysis; `[R]` controlled experiment; `[S]` small-N or quasi-experiment; `[B]` benchmark; `[C]` no direct peer-reviewed support; `[D]` engineering judgement. Untagged numbers are arithmetic or measurement parameters.

**Status warning.** The current Azure path is a **mock**. `analyzePronunciation` posts base64 audio as `Content-Type: audio/wav` to the conversation STT endpoint and returns hard-coded scores (75/80/70/75) with placeholder pinyin; the API route returns placeholder data in development. The SSML `<mstts:pronunciationassessment>` element is not a learner-audio assessment mechanism. None of this should reach a user. Everything below assumes it is replaced.

## Bottom line

1. Score **tones from F0 contours**, not from an ASR transcript. Normalise to the speaker, compare to a tone template, and keep duration as a separate feature.
2. Azure is good for segmental accuracy, fluency, and completeness in `zh-CN`; it has **no explicit tone score**, no syllable level, and no prosody score outside `en-US`.
3. Treat scored output as a **screening signal**, not a verdict: the best available 2026 benchmark has Azure catching 37% of teacher-marked tone errors with 16.8% false alarms.
4. Correct at most **one or two features per turn**, show the contour, and let the learner retry before explaining.
5. Publish agreement with human raters, per tone and per L1, including false alarms. "95% accurate" is indefensible.

## 1. The acoustics

**F0 and tone space.** Mandarin tone is carried mainly by the F0 contour over the syllable's voiced portion. Chao's five-level letters give the canonical shapes: T1 55 (high level), T2 35 (mid rising), T3 213/214 (low, often dipping), T4 51 (high falling), neutral 0 (context-dependent, short). Treat these as prototypes, not targets. `[B]`

**Semitone normalisation.** Convert Hz to semitones before comparing anything: `st = 12 * log2(F0 / Fref)`. Raw Hz fails because adult male median F0 is roughly 100–130 Hz and adult female 180–230 Hz — a gap of 7–12 semitones, larger than the whole T2–T3 contrast (about 3–5 semitones). A male T2 at 120→150 Hz and a female T3 at 200→180 Hz are incomparable in Hz and comparable in relative semitones.

Use **Fref = the speaker's median F0 over voiced frames in the utterance**, not a fixed 100 Hz. This removes pitch level while preserving range. If range differs markedly, apply a second step: divide by the speaker's interquartile F0 range with a floor, or z-score the contour. Z-scoring exaggerates noise in flat contours, so prefer median-relative semitones and use z-scores only as a feature. `[D]` Declination and local focus also shift F0 within a speaker, so normalise each syllable against a local baseline (e.g. the median of the preceding 200 ms of voicing) or subtract a fitted declination trend.

**Duration and amplitude.** Duration is a real secondary cue. T3 is the longest tone, often 1.5–2× T1; T4 is the shortest; neutral tone is roughly 50–60% of a full syllable and weaker. T3 often carries creaky voice at its low onset, a strong perceptual cue and a frequent failure point for F0 trackers. Amplitude is not a primary tone cue; use it for voice activity detection and SNR, not scoring. `[S/B]`

**Measurement.** Frame 25–40 ms, hop 5–10 ms, range 60–500 Hz (60–300 for low male voices), autocorrelation or `pyin`, with voicing confidence. Reject low-confidence frames, interpolate short gaps, and never score an unvoiced region. Resample the voiced portion to 5–11 points for comparison, but keep **absolute syllable duration** as a separate feature: time-normalising the contour destroys the duration cue. `[D]`

## 2. T3, sandhi, neutral tone, 儿化

**T3 has three surface forms.** In isolation or phrase-final focus, T3 is 213/214: low, often with a slight rise. Before another T3, it is realised as T2 (35). Before T1, T2, T4, and most neutral tones, it is **half-T3** (21): low and flat, no rise. Teaching T3 as "always dipping" makes learners insert a rise where natives have none.

**Sandhi domain.** Sandhi applies within a prosodic word or phrase, not across clause boundaries. For three T3s in a row the surface pattern depends on bracketing and rate: 展览馆 is usually 2-3-3 ([展览][馆]), while 我很好 is often 2-2-3 ([我 [很好]]) and sometimes 3-2-3. There is no context-free left-to-right rule. `applyToneSandhi`'s single pass returns 2-2-3 for both, which matches the common realisation of 我很好 but not of 展览馆. `[S]` For scoring, take surface tones from a **phrase-level pronunciation dictionary** where possible, and fall back to a bracketing-aware rule.

**一 and 不.** 一 is T1 in isolation, in ordinals, and utterance-finally; T2 before T4; T4 before T1/T2/T3; neutral in V-一-V. 不 is T4 before T1/T2/T3, T2 before T4, and neutral in potential complements. Both are lexicalised in frequent phrases, so dictionary lookup beats a rule.

**Neutral tone.** Not a fifth tone with fixed pitch: its pitch is conditioned by the preceding tone (roughly half-low after T1, mid after T2, half-high after T3, low after T4), and its defining property is **short duration plus reduced range**. Drilling it as a "tone" produces a full-length syllable at the wrong pitch. Score duration and range, not contour shape.

**儿化.** A suffix that fuses with the preceding syllable's coda; it is not a separate syllable and not a tone. It is regionally variable and, for HSK, largely receptive. Do not score it; do not penalise its absence. `[S]`

**What an app must get right:** T3 sandhi before T3; half-T3 before T1/T2/T4; 不 + T4; 一 + T4; neutral tone as reduction; the underlying-vs-surface distinction in the UI (show the dictionary tone, but score the surface tone). **What it can ignore:** full 214 in connected speech, 儿化, dialect variation, tone on unstressed grammatical particles, and the exact F0 of a neutral syllable.

**Encoding:** add `surfaceTones` to the scoring request, derived from the phrase dictionary plus sandhi, and keep `lexicalTones` for display. Score against `surfaceTones`; never mark a correct sandhi as an error.

## 3. Scoring architecture

**Pipeline.**

1. Capture 16 kHz mono PCM, trim silence, normalise loudness.
2. Build the expected syllable sequence with `surfaceTones` from the reference text.
3. **Forced-align** the audio to syllables/phones.
4. Extract F0 per syllable, convert to speaker-relative semitones, resample.
5. Compute **DTW distance** to the expected contour, plus duration and range ratios; map to a calibrated score with confidence.
6. (Optional, parallel) call Azure for segmental accuracy, fluency, completeness.

**Forced alignment tooling.**

| Tool | Level | Mandarin support | Notes |
|---|---|---|---|
| Montreal Forced Aligner (MFA 3) | Phone/syllable | `mandarin_mfa` acoustic model + dictionary | Best accuracy; needs a lexicon and G2P for OOV; ~1–3 s CPU for a 5 s clip `[D]` |
| WhisperX | Word/character | Via wav2vec2 alignment; Chinese tokenisation is fragile | Good for free speech and transcript; not phoneme-level |
| `torchaudio.functional.forced_align` + MMS_FA | Phone | Multilingual, but MMS_FA uses uroman, which **drops tone** | Useful as a fallback; never as the tone ground truth |
| Praat / Parselmouth | Manual or scripted | Any | Excellent F0 and formants; alignment is manual unless paired with a labeler |
| Azure | Word/phoneme | `zh-CN`, SAPI phoneme names | No syllable level; see §4 |

Do not use ASR text as pronunciation ground truth. A recogniser that corrects the learner's tone in its transcript tells you nothing about the tone that was produced.

**DTW.** For each syllable, take the expected template (5–11 points in relative semitones) and the learner's contour. Compute DTW with a Sakoe–Chiba band of ±20% of the length; distance is the mean absolute difference in semitones. DTW tolerates timing variation, and the band prevents degenerate warping. `[D]`

**Distance to score.** Use a logistic with two calibrated parameters, `score = 100 / (1 + exp(k * (d - d0)))`. Fit `k` and `d0` per tone on human-rated data: T4 is easy (large excursion), T3 is hard (the dip is often undershot), and neutral is dominated by duration. A single global mapping over-scores T3 and under-scores T4. `[D]` Do not report more precision than you have: 73 vs 76 is noise. Bucket into 3–5 bands and show the contour.

**Confidence.** Compute from alignment score, voicing coverage, SNR, and the margin between the best and second-best tone hypothesis. If voicing coverage is below ~40% or SNR below ~10 dB, return `scored: false` with "try again in a quieter place". A wrong low score is worse than no score.

**Two scores, never one.** Keep `toneScore` and `segmentalScore` separate. Blending them hides the diagnosis and produces a number that is not actionable.

## 4. Azure Speech Pronunciation Assessment

**What it returns.** At `Granularity=Phoneme`: `AccuracyScore`, `FluencyScore`, `CompletenessScore`, `PronScore`, and per-word and per-phoneme accuracy with `ErrorType` (`None`, `Mispronunciation`, `Omission`, `Insertion`, `UnexpectedBreak`, `MissingBreak`, and, with prosody, `Monotone`). `NBestPhonemes` gives alternatives for diagnosing substitutions. `[B]`

**What it does not return for `zh-CN`.**

- **No `ProsodyScore`.** Prosody assessment is `en-US` only; enabling it for `zh-CN` gives you nothing. `[B]`
- **No syllable-level score.** Syllable granularity is `en-US` only. `zh-CN` gives phoneme, word, and full-text scores.
- **No explicit tone label or tone score.** Tone is folded into phoneme accuracy; the service cannot say "you said T2 where T3 was expected."
- **Phoneme names** are available for `zh-CN` via SAPI, not IPA.

**How well it works for tones.** A November 2026 vendor-run benchmark on the OMPAL corpus — 600 sentences, 6,677 syllables, French-L1 learners, three teacher labels — reports Azure catching **37%** of teacher-marked wrong tones with a **16.8%** false-alarm rate (AUC 0.68); one teacher against the other two catches 65% with 4.8% false alarms. `[B/vendor]` The benchmark is not peer-reviewed and covers one L1 in quiet read speech; treat the numbers as an order of magnitude.

**Cost.** About **US$1 per audio hour** at East US list, billed per second. A 10-second turn is ~US$0.003; 10 turns/day is ~US$0.42 per user per month. `[B]`

**When to prefer it.** You need segmental feedback, fluency, completeness, or a fast path with no ML team; audio is clean, single-speaker, ≥16 kHz; the learner is reading a known text. **When not to.** Tone feedback is the primary product; the learner is speaking spontaneously; the audio is noisy; you need per-syllable contours.

**Recommendation: hybrid.** Azure for segmental, fluency, and completeness; our F0 pipeline for tone. Run both, show one combined "this turn" summary, but keep the underlying scores separate.

## 5. Error taxonomies for L1-English learners

| Feature | Target | Typical L1-English realisation | Likely cause | Detect with |
|---|---|---|---|---|
| T2 vs T3 | 35 vs 213/21 | T3 produced as low-falling 21, or T2 produced with an early rise | English has no lexical tone; pitch used for stress | Contour shape + duration; T3 longer, lower, often creaky |
| T4 | 51 | Too shallow; ends mid-range; sometimes rises | English falling contours are phrase-level, not syllable-level | F0 excursion < ~4 st; final slope ≥ 0 |
| T1 | 55 | Drifts down across the syllable | Declination transferred from English | Slope < −1 st per syllable |
| p/t/k | Aspirated [pʰ tʰ kʰ] | Under-aspirated in fast speech; English VOT substituted | VOT boundary is language-specific | VOT from aligned stop burst to voicing onset |
| b/d/g | Unaspirated [p t k] | Pre-voiced or over-aspirated | English voiced stops have negative VOT | VOT < 0 or > ~40 ms |
| z / zh | [ts] / [tʂ] | [z] / [ʒ] or [dʒ] | English /z/ is a voiced fricative; no retroflex | Frication voicing + spectral peak (retroflex lower) |
| c / ch | [tsʰ] / [tʂʰ] | [s] / [tʃ] | No aspirated affricates; no retroflex | Burst + aspiration noise; spectral peak |
| s / sh | [s] / [ʂ] | [s] / [ʃ] | English /ʃ/ is palatal and lip-rounded | Spectral centroid; lip rounding |
| r | [ʐ]~[ɻ] | [ɹ] (approximant) | English /r/ is an approximant, not fricated | Frication energy; formant transition |
| l | [l] | Dark [ɫ] | English syllable-final /l/ is velarised | F2 lowering |
| -n / -ng | [n] / [ŋ] | Merged; “g-dropping” | English -ing is [ɪŋ]; vowel differs | Nasal place: spectral peak, formant transition |
| ü / u | [y] / [u] | [u] for both | English has no front rounded vowel | F2 high + rounded; lip rounding |

Two rules. First, **diagnose by tone pair, not by tone in isolation**: T2/T3 is the dominant confusion, and T3+neutral is the hardest sequence. `[S]` Second, **do not score a feature you cannot measure**. VOT and nasal place need phone boundaries; if alignment confidence is low, report "unclear" rather than a substitution.

## 6. Feedback design

**How much.** Cap at **one or two features per turn**. Five red marks teach the learner that the app is arbitrary. Pick the error with the largest acoustic distance and the highest pedagogical value: tone before segment, T2/T3 before T4, a recurring error before a one-off.

**When.** Immediate, minimal feedback in the scene (a contour, the model, "try again"); explanation and the full breakdown in a delayed debrief. A 2023 review found immediate feedback favoured in 10 of 20 studies, no difference in 7, and delayed in 3 with design flaws. `[M]` For tones, implicit recasts produced larger tone-production gains than explicit feedback in a 14-week beginner study (d = 0.75). `[S]`

**What to show.** The learner's contour overlaid on the model, in the same semitone scale, with the expected tone label and one plain sentence ("T3 dips low, then rises slightly; yours stayed low"). Show duration as a bar, not a number. Never show a per-syllable red X on a syllable you could not align. Visual pitch feedback does work on trained material: 13 sessions of computerised contour display improved L2 French prosody and generalised to novel sentences in a 16-participant study. `[S]`

**How to avoid demotivating.** Score the feature, not the person. Use bands, not decimals. Frame the target as **intelligibility**, not native-likeness: pronunciation instruction reliably improves targeted features in controlled production (d = 0.68 between-group) but not demonstrated spontaneous global intelligibility. `[M]` Offer "listen, then try once more" before any explanation. Never compare the learner to a native median without also showing their own previous attempt.

**Routing.** Tones → recast + immediate imitation. Segmental substitutions → short explicit cue ("zh is retroflex; curl the tongue back") + minimal pair. Fluency → do not correct mid-turn; report rate and pause count afterwards. `[D]`

## 7. Evaluation

**Golden set.** 300–600 utterances, stratified by tone pair (12–16 pairs), syllable count, gender, L1 (at least English, plus one other), device, and SNR. Include 10–15% native controls and deliberate known-error items (T3→T2, T4→T1, zh→z, ü→u). Label per syllable: expected tone, produced tone (or "unclear"), segmental tags, and a 1–5 comprehensibility rating.

**Raters.** Three trained raters, blind to system output, independent. Report:

- **Agreement on tone labels**: Fleiss' κ or Krippendorff's α; expect roughly **0.4–0.6 κ** per syllable, because tone in connected speech is genuinely ambiguous. `[D]`
- **Agreement on sentence scores**: ICC(2,k) for continuous ratings; 0.7–0.8 is a realistic planning target. `[D]`
- **The ceiling**: one teacher against the other two catches 65% of wrong tones with 4.8% false alarms. `[B]` Do not claim a system above that ceiling.

**System metrics.** Per-tone recall and precision, a confusion matrix, AUC for "is this syllable's tone wrong?", calibration (ECE), and Pearson correlation with the human mean. Stratify by L1, tone pair, gender, and SNR. Report the **false-alarm rate** next to every recall figure; recall alone rewards a system that flags everything.

**How to report it honestly.** "Catches 45% of teacher-marked T2/T3 errors with a 12% false-alarm rate; agrees with the human mean at r = 0.55" is defensible. "95% accurate" is not: a learner who hits the 55% you miss stops believing every score. Re-label a stratified sample quarterly and publish drift.

## 8. Implementation plan

**Architecture.**

```
Browser (16 kHz PCM, AudioWorklet)
  → POST /api/pronunciation/score (Next.js route, auth, rate limit)
      ├─ Azure Speech SDK (server) → segmental/fluency/completeness
      └─ Python worker (FastAPI)   → MFA align + Parselmouth F0 + DTW
  ← JSON: per-syllable tone score, contour points, segmental scores, confidence
```

**Latency budget** (5-second turn, p50 / p95):

| Stage | p50 | p95 | Notes |
|---|---|---|---|
| Stop capture → PCM ready | 50 ms | 120 ms | trim silence |
| Upload | 120 ms | 350 ms | 16 kHz mono, ~160 KB |
| Azure (streaming, final) | 450 ms | 900 ms | stream early |
| Forced alignment (MFA) | 350 ms | 700 ms | warm model |
| F0 + DTW | 60 ms | 150 ms | 5–11 points per syllable |
| Serialise + render | 80 ms | 150 ms | |
| **Total** | **~1.1 s** | **~2.2 s** | |

Progressive UI: at ~300 ms show "heard you"; at ~700 ms show segmental bands; at ~1.2 s show the tone contour. If Azure lags the Python path, render tone first and fill segmental later.

**Concrete work.**

1. Replace the mock in `lib/pronunciation/azure-assessment.ts` with the Speech SDK or the REST short-audio endpoint plus the `Pronunciation-Assessment` header. Set `Granularity=Phoneme`, `EnableMiscue=true`, `NBestPhonemeCount=3`, and **do not** enable prosody for `zh-CN`.
2. Add `services/pronunciation/` (Python 3.11, FastAPI, `parselmouth`, `numpy`, `scipy`, `torch`, `torchaudio`, `montreal-forced-aligner`). `POST /score` takes audio, reference pinyin, and `surfaceTones`.
3. Cache reference alignments and model contours per `(text, voiceId, rate)`; align only the learner audio.
4. Store `pronunciation_scores` with per-syllable JSONB, `model_version`, `calibration_version`, `confidence`, and `scored: false` reasons. Never overwrite a score without a version.
5. Calibrate the logistic on the golden set and ship the coefficients, not a hard-coded map.
6. Fallbacks: Azure down → tone-only, labelled. Alignment fails → no score, one retry. Low SNR → "try again", never a zero.
7. Privacy: retain audio ≤24 h, opt in for training, disclose third-party processing.

## 9. References

Bryfonski, L., & Ma, X. (2020). Implicit versus explicit corrective feedback and Mandarin tone acquisition. *SSLA, 42*(1), 61–88. https://eric.ed.gov/?id=EJ1247279

Chao, Y. R. (1930). A system of tone letters. *Le Maître Phonétique, 45*, 24–27. https://github.com/jacksonllee/chao1930

Hardison, D. M. (2004). Generalization of computer-assisted prosody training. *Language Learning & Technology, 8*(1), 34–52. https://doi.org/10.64152/10125/25228

Li, S. (2010). The effectiveness of corrective feedback in SLA. *Language Learning, 60*(2), 309–365. https://doi.org/10.1111/j.1467-9922.2010.00561.x

Lyster, R., & Saito, K. (2010). Oral feedback in classroom SLA. *SSLA, 32*(2), 265–302. https://doi.org/10.1017/S0272263109990520

Microsoft. (2026). *Use pronunciation assessment*. https://learn.microsoft.com/en-us/azure/ai-services/speech-service/how-to-pronunciation-assessment

Microsoft. (2026). *Characteristics and limitations of pronunciation assessment*. https://learn.microsoft.com/en-us/azure/foundry/responsible-ai/speech-service/pronunciation-assessment/characteristics-and-limitations-pronunciation-assessment

Microsoft. (2026). *Azure Speech pricing*. https://azure.microsoft.com/en-us/pricing/details/speech/

Montreal Forced Aligner. (2026). *MFA documentation and Mandarin models*. https://montreal-forced-aligner.readthedocs.io/

Praat / Parselmouth. (2026). *Praat acoustic analysis*. https://www.fon.hum.uva.nl/praat/ · https://parselmouth.readthedocs.io/

Saito, K., & Plonsky, L. (2019). Effects of second language pronunciation teaching revisited. *Language Learning, 69*(3), 652–708. https://doi.org/10.1111/lang.12345

YuYin. (2026, November). *How YuYin scores Chinese pronunciation, and how accurate it is* [vendor benchmark, OMPAL corpus]. https://www.yuyin.io/guides/pronunciation-scoring
