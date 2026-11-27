# API Reference

Routes under `app/api/hsk`, `app/api/review`, `app/api/lessons` and `app/api/pronunciation`. All paths are relative to the app origin. JSON is UTF-8.

## Conventions

- **Auth.** `/api/hsk/*` is public. Every `/api/review`, `/api/lessons` and `/api/pronunciation` handler calls `supabase.auth.getUser()` and returns `401` when there is no session. Review and lesson handlers pre-check the Supabase env vars and return `503` when they are absent.
- **Error envelope.** `{ "error": string }`, sometimes with `configured`, `hint`, `detail` or `recognitionStatus`. Validation errors never echo the request body.
- **Cache.** Public content routes set `Cache-Control: public, s-maxage=3600, stale-while-revalidate=86400` and `export const revalidate = 3600`. Learner routes set `private, no-store` (review) or `no-store` (lessons, pronunciation) and are `force-dynamic`.
- **Content is server-side.** `lib/content/load.ts` uses `node:fs` and `lib/content/db.ts` is marked `server-only`. Never import either from a client component. Read content through these routes or from a server component, and pass only the rendered data to the client. The same applies to `lib/audio/tts.ts`, which reads provider secrets.

## GET /api/hsk/stats

Public. No parameters.

`200` — spine totals plus a per-band array. `targetMinutes` is the first unit's target for that band.

```json
{
  "words": 10940,
  "characters": 3088,
  "writingCharacters": 1200,
  "grammar": 593,
  "tasks": 678,
  "topics": 427,
  "units": 175,
  "bands": [
    {
      "band": 1,
      "label": "HSK 1",
      "words": 300,
      "characters": 246,
      "grammar": 70,
      "units": 20,
      "targetMinutes": 10
    }
  ]
}
```

`bands` has seven entries; band 7 is labelled `HSK 7-9`. Errors: `500` only if a generated pack cannot be read (unexpected; the loader throws).

## GET /api/hsk/units

Public.

| Param | Type | Notes |
|---|---|---|
| `band` | string, optional | Strips non-digits and keeps the first digit. `3` and `HSK 3` both select band 3; `7-9` selects band 7. |

`200` — array of unit summaries, 175 entries when `band` is omitted. Word payloads are deliberately excluded.

```json
[
  {
    "id": "hsk1-u001",
    "band": 1,
    "index": 1,
    "title": "First words 1",
    "subtitle": "基本信息 · 个人信息",
    "scenario": "Meeting someone for the first time",
    "wordCount": 15,
    "grammarCount": 3,
    "targetMinutes": 10,
    "sampleWords": [
      { "hanzi": "爱", "pinyin": "ài", "gloss": "to love; to be fond of; to like" }
    ]
  }
]
```

`400` — `{ "error": "Unknown band '…'. Use 1-7, or 7-9 for the advanced band." }` when the parsed value is not 1–7 (for example `band=abc`, `band=0`, `band=8`).

## GET /api/hsk/units/[unitId]

Public. `unitId` is a path segment such as `hsk1-u001`.

`200` — `{ unit, words, grammar }`. `words` is the unit's full word objects; `grammar` is its grammar points in syllabus order.

```json
{
  "unit": {
    "id": "hsk1-u001",
    "band": 1,
    "index": 1,
    "title": "First words 1",
    "subtitle": "基本信息 · 个人信息",
    "scenario": "Meeting someone for the first time",
    "canDo": ["问答个人基本信息", "Recognise and produce 15 new words", "Use 3 new grammar pattern(s)"],
    "wordIds": ["w00001"],
    "grammarIds": ["g001", "g002", "g003"],
    "topicIds": ["p0001"],
    "targetMinutes": 10,
    "reviewStatus": "auto"
  },
  "words": [
    {
      "id": "w00001",
      "hanzi": "爱",
      "sense": 1,
      "pinyin": "ài",
      "pinyinNumeric": "ai4",
      "tones": [4],
      "band": 1,
      "bands": [1],
      "pos": ["动"],
      "meanings": ["to love; to be fond of; to like", "affection", "to be inclined (to do sth); to tend to (happen)"],
      "reviewFlags": [],
      "radical": "爫",
      "frequency": 130,
      "chars": ["爱"],
      "unitId": "hsk1-u001",
      "audioKey": "w00001",
      "sources": ["ofou/hsk", "complete-hsk-vocabulary"]
    }
  ],
  "grammar": [
    {
      "id": "g001",
      "band": 1,
      "order": 1,
      "category": "语素",
      "categoryEnglish": "Word parts",
      "subcategory": "前缀",
      "detail": null,
      "title": "小—、第—",
      "titleEnglish": "Prefixes 小- and 第-",
      "pattern": "小- + surname; 第- + number",
      "explanation": "小- before a surname makes a friendly name, and 第- before a number makes an ordinal.",
      "explanationSource": "auto-drafted",
      "examples": [
        { "zh": "小高去哪儿了？", "en": "Where did Xiao Gao go?" },
        { "zh": "今天我们学习第一课。", "en": null }
      ],
      "audioKey": "g001",
      "sources": ["ofou/hsk", "grammar-enrichment (auto)"]
    }
  ]
}
```

`404` — `{ "error": "Unknown unit '…'" }`.

## GET /api/hsk/lesson/[unitId]

Public. Optional `meta=1` query.

`200` — the full `LessonScript` by default: `id`, `unitId`, `band`, `title`, `subtitle`, `scenario`, `goal`, `canDo`, `totalMs`, `sections`, `segments`, `targets`, `grammar`. Segments are absolute-millisecond addressed and carry `speak`, `display`, `expect`, `toneTemplate` and `audioKey`.

```json
{
  "id": "lesson-hsk1-u001",
  "unitId": "hsk1-u001",
  "band": 1,
  "title": "First words 1",
  "totalMs": 559834,
  "sections": [
    { "id": "warmup", "label": "Warm up", "startMs": 0, "endMs": 23433 }
  ],
  "segments": [
    {
      "kind": "scene",
      "speaker": "narrator",
      "speak": { "text": "Unit 1. Meeting someone for the first time.", "lang": "en", "role": "narrator" },
      "display": {
        "kind": "scene",
        "scene": "Meeting someone for the first time",
        "hanzi": "基本信息 · 个人信息",
        "gloss": "问答个人基本信息"
      },
      "id": "hsk1-u001-0",
      "section": "warmup",
      "atMs": 0,
      "durationMs": 5200
    }
  ],
  "targets": [
    { "wordId": "w00001", "hanzi": "爱", "pinyin": "ài", "gloss": "to love; to be fond of; to like", "tone": 4 }
  ]
}
```

With `?meta=1` the response is counts only:

```json
{
  "unitId": "hsk1-u001",
  "totalMs": 559834,
  "segments": 163,
  "audioKeys": 25,
  "characterCount": 2116,
  "targets": 15
}
```

`404` — `{ "error": "Unknown unit '…'" }`.

## GET /api/hsk/search

Public.

| Param | Type | Notes |
|---|---|---|
| `q` | string | Required for results. Matched against hanzi, tone-marked pinyin, numeric pinyin and English glosses. |
| `limit` | number, optional | Default 20; clamped to 1–100; non-numeric falls back to 20. |

`200` — `{ query, count, results }`; `results` are `WordSearchHit` objects.

```json
{
  "query": "可爱",
  "count": 1,
  "results": [
    { "id": "w00732", "hanzi": "可爱", "pinyin": "kě’ài", "band": 3, "gloss": "adorable", "unitId": "hsk3-u010" }
  ]
}
```

An empty `q` returns `{ "query": "", "count": 0, "results": [] }` with no explicit cache header. Errors: none by design (only an unexpected `500`).

## GET /api/hsk/words

Public. A shallow word slice for browser-only features (the local FSRS queue).

| Param | Type | Notes |
|---|---|---|
| `band` | number, optional | 1–7; anything else falls back to 1. |
| `limit` | number, optional | Default 40; clamped to 1–200. |
| `offset` | number, optional | Default 0; used to seed additional words in batches. |

`200` — `{ band, offset, count, words }`; each word is `{ id, hanzi, pinyin, tones, band, gloss, unitId }` and `gloss` is the first recorded sense. Cached for an hour at the edge.

```json
{
  "band": 1,
  "offset": 0,
  "count": 1,
  "words": [
    { "id": "w00001", "hanzi": "爱", "pinyin": "ài", "tones": [4], "band": 1, "gloss": "to love; to be fond of; to like", "unitId": "hsk1-u001" }
  ]
}
```

## GET /api/review/queue

Auth required.

| Param | Type | Notes |
|---|---|---|
| `seed` | number, optional | Deterministic ordering seed; non-finite values use 1. |

`200` — `{ items, summary }`, `private, no-store`. Due cards come first, new cards are capped at 20% of the queue, and the same unit is not repeated back-to-back. `estimatedMinutes` assumes 12 seconds per card.

```json
{
  "items": [
    {
      "id": "w00001",
      "kind": "word",
      "unitId": "hsk1-u001",
      "hanzi": "爱",
      "pinyin": "ài",
      "gloss": "to love; to be fond of; to like",
      "band": 1,
      "state": "new",
      "due": "2026-11-28T00:00:00.000Z",
      "lastReview": null,
      "stability": 0,
      "difficulty": 0,
      "reps": 0,
      "lapses": 0
    }
  ],
  "summary": {
    "total": 1,
    "counts": { "new": 1, "learning": 0, "review": 0, "relearning": 0 },
    "estimatedMinutes": 1
  }
}
```

- `503` — `{ "error": "Supabase is not configured." }`
- `401` — `{ "error": "Sign in to review." }`
- `500` — `{ "error": "Could not load review progress." }` on a progress read or count failure.
- `500` — `{ "error": "Could not start the review queue." }` when seeding the first HSK 1 unit's 12 words fails.

## POST /api/review/answer

Auth required. Body:

```json
{ "itemKind": "word", "itemId": "w00001", "rating": 3 }
```

`itemKind` is `word` or `character`; `itemId` is a trimmed string of 1–128 characters; `rating` is 1 (Again) to 4 (Easy). No other fields are accepted — client-supplied stability, difficulty or due dates are rejected, not trusted.

`200` — the new scheduling state plus previews for all four ratings:

```json
{
  "next": { "due": "2026-11-29T00:00:00.000Z", "intervalDays": 1, "state": "review" },
  "preview": {
    "1": { "rating": 1, "label": "Again", "intervalDays": 0.000694, "intervalMinutes": 1, "due": "2026-11-28T00:01:00.000Z", "state": "learning" },
    "2": { "rating": 2, "label": "Hard", "intervalDays": 0.006944, "intervalMinutes": 10, "due": "2026-11-28T00:10:00.000Z", "state": "learning" },
    "3": { "rating": 3, "label": "Good", "intervalDays": 1, "intervalMinutes": 1440, "due": "2026-11-29T00:00:00.000Z", "state": "review" },
    "4": { "rating": 4, "label": "Easy", "intervalDays": 16, "intervalMinutes": 23040, "due": "2026-12-14T00:00:00.000Z", "state": "review" }
  }
}
```

Errors:

- `503` — Supabase not configured.
- `401` — not signed in.
- `400` — malformed JSON; body not an object; an unexpected field; `itemKind` not `word`/`character`; `itemId` not a string or outside 1–128 characters; `rating` not 1–4.
- `500` — could not load the card.
- `404` — `{ "error": "No progress found for that item." }`
- `500` — could not save the answer.

## POST /api/lessons/session

Auth required. Body `{ "unitId": "hsk1-u001" }`, no other fields.

`200` — `{ "sessionId": "<uuid>" }`. `no-store`.

Errors:

- `503` — Supabase not configured.
- `401` — not signed in.
- `400` — malformed JSON; non-object body; unexpected field; `unitId` not a string or outside 1–128 characters.
- `404` — `{ "error": "Unknown unit '…'." }`
- `503` — `{ "error": "hsk_lesson_sessions is not available in this database.", "hint": "Apply scripts/011_hsk_spine_schema.sql…" }` when the table is missing (`42P01` / schema cache).
- `500` — insert failed.

## GET /api/lessons/session

Auth required. `200` — the user's 20 most recent sessions, newest first. Unit titles resolve from the generated spine at read time.

```json
{
  "sessions": [
    {
      "id": "0e3c7a54-6f3e-4f0e-9b4c-1b2f3a4d5e6f",
      "unitId": "hsk1-u001",
      "unitTitle": "First words 1",
      "band": 1,
      "startedAt": "2026-11-28T00:00:00.000Z",
      "endedAt": null,
      "durationSeconds": null,
      "segmentsCompleted": 0,
      "eventCount": 0,
      "ended": false
    }
  ]
}
```

Errors: `503` (env), `401`, `503` (missing table), `500` (`{ "error": "Could not load lesson sessions." }`).

## PATCH /api/lessons/session/[sessionId]

Auth required. `sessionId` must be a UUID. Body accepts only:

```json
{
  "events": [
    { "type": "start", "at": 1764288000000 },
    { "type": "answer", "at": 1764288012000, "segmentId": "hsk1-u001-42", "correct": true }
  ],
  "complete": true
}
```

Events append to the stored list; `complete: true` writes FSRS cards for the words actually tested. Event rules: known `type` (`start`, `segment`, `answer`, `abandon`, `complete`); finite non-negative `at`; `at` never decreases; optional `segmentId` (1–128 chars), `correct` (boolean), `payload` (object); at most 5,000 events.

`200` — `{ ok: true, summary, updatedCards }`:

```json
{
  "ok": true,
  "summary": {
    "unitId": "hsk1-u001",
    "startedAt": "2026-11-28T00:00:00.000Z",
    "listenedMs": 420000,
    "completionRatio": 0.62,
    "sectionsReached": ["warmup", "ear", "mouth"],
    "answered": 24,
    "correct": 18,
    "accuracy": 0.75,
    "droppedOffAtSection": null
  },
  "updatedCards": 12
}
```

Errors:

- `503` — env missing.
- `400` — `sessionId` is not a UUID.
- `401` — not signed in.
- `400` — malformed JSON; non-object body; unexpected field; `complete` not boolean; any `validateEvents` failure (unknown type, bad `at`, decreasing `at`, bad `segmentId`/`correct`/`payload`, or more than 5,000 events).
- `404` — session not found for this user; or the stored `unit_id` no longer resolves in the generated spine.
- `503` — missing `hsk_lesson_sessions` or `hsk_item_progress`.
- `500` — could not load the session, read progress, update the review queue, or save the session.

## POST /api/pronunciation/analyze

Auth required. Accepts either `multipart/form-data` with `audio` (WAV file), `referenceText` and optional `tones` (for example `"3,3,4"`), or JSON `{ audioData, referenceText, analysisType?, tones? }` where `audioData` is base64 (a `data:` prefix is tolerated). Audio limit 10 MB; pitch analysis is capped at the first 30 seconds.

`200` — Azure segmental scores plus the locally computed tone assessment:

```json
{
  "ok": true,
  "provider": "azure",
  "accuracy": 82,
  "fluency": 77,
  "completeness": 100,
  "pron": 84,
  "toneAccuracy": 61,
  "tone": {
    "overall": 61,
    "source": "pitch-contour",
    "perSyllable": [
      { "index": 0, "expectedTone": 3, "score": 58, "distance": 1.42, "verdict": "close" }
    ],
    "note": "Pitch-shape score from 2 syllable slice(s), relative to this speaker's median F0. … Thresholds are provisional and uncalibrated against human ratings; treat this as a screening signal, not a verdict."
  },
  "words": [
    {
      "word": "你好",
      "accuracyScore": 88,
      "errorType": "None",
      "offsetMs": 120,
      "durationMs": 640,
      "phonemes": [{ "phoneme": "n", "accuracyScore": 91, "offsetMs": 120, "durationMs": 90 }]
    }
  ],
  "suggestions": ["…"]
}
```

`tone.overall` and top-level `toneAccuracy` are `null` when tone scoring could not run; `tone.source` is then `"unavailable"` and `tone.note` says why. Azure never supplies a `zh-CN` tone score, so `toneAccuracy` is never an Azure value.

Errors:

- `401` — `{ "error": "Unauthorized" }`
- `413` — declared `Content-Length` far above the limit, or decoded audio over 10 MB.
- `400` — malformed multipart/JSON; missing `audio` part or `audioData`; empty audio; missing/empty `referenceText`; a tone that is not a digit 0–4.
- `503` — `{ "error": "Azure Speech is not configured: AZURE_SPEECH_KEY is missing.", "configured": false, "hint": "…" }` (also for a missing region).
- `422` — Azure recognised no speech (`RecognitionStatus` not `Success`); no scores are invented.
- `502` — Azure HTTP failure, timeout, unreachable region, or an invalid JSON response.
- `500` — unexpected error. Because this route does not pre-check Supabase env vars, a missing Supabase configuration also surfaces here rather than as `503`.

## GET /api/plan

Today's plan for an anonymous caller. The server dashboard page uses
`composePlan` directly with the learner's real backlog; this route is the
public, honest version: review nothing, teach the next unit.

Query:

| Param | Type | Default | Notes |
|---|---|---|---|
| `minutes` | number | `20` | Time budget; non-numeric falls back to 20. |
| `band` | integer 1–7 | `1` | Band to pull the next unit from. `7` means HSK 7–9. |

```json
{
  "date": "2026-11-27",
  "blocks": [
    {
      "id": "lesson",
      "kind": "lesson",
      "title": "First words 1",
      "reason": "Next unit in HSK 1. 10 minutes covers the whole lesson.",
      "minutes": 10,
      "href": "/hsk/unit/hsk1-u001",
      "required": false
    },
    {
      "id": "tutor",
      "kind": "tutor",
      "title": "Tutor session",
      "reason": "Production is the step most learners skip. Use it on the words you just met.",
      "minutes": 10,
      "href": "/tutors",
      "required": false
    }
  ],
  "totalMinutes": 20,
  "budgetMinutes": 20,
  "summary": "one lesson, speak in 20 of 20 minutes. New cards available today: 8.",
  "warning": null
}
```

`required` is true only for blocks that cost retention when skipped (due
reviews). `warning` is a sentence when the budget cannot cover the required
blocks, otherwise `null`. Response is `Cache-Control: no-store`.

## GET /api/drills/tone

Tone minimal-pair trials (HVPT). Public corpus data with no user state.

Query:

| Param | Type | Default | Notes |
|---|---|---|---|
| `count` | integer 1–40 | `10` | Number of trials. |
| `seed` | integer | `1` | Same seed → same set. |
| `band` | integer 1–7 | all bands | Restrict items to one band. |
| `syllables` | `1` or `2` | all | `2` draws tone-*sequence* contrasts from two-syllable words. |
| `focus` | tones, e.g. `3` or `2,3` | none | Only prompts whose pattern contains one of these tones. Used by the planner's weakness repair. |

Each trial groups items with the same syllable structure that differ only in
their tone pattern. With `syllables=2` the labels are surface tones: 3–3 sandhi
is already applied, so 可以 is labelled 2–3 because that is what is spoken.
Bucket keys are `plain` for one syllable and `plain|2` for two, so 西安
(`xian|2`) never competes with 先 (`xian`).

```json
{
  "trials": [
    {
      "id": "mp-1-0-qi-3",
      "prompt": { "hanzi": "起", "pinyin": "qǐ", "tones": [3], "gloss": "to rise" },
      "options": [
        { "hanzi": "起", "pinyin": "qǐ", "plain": "qi", "key": "qi", "tones": [3], "band": 1, "gloss": "to rise" },
        { "hanzi": "气", "pinyin": "qì", "plain": "qi", "key": "qi", "tones": [4], "band": 1, "gloss": "gas; air" },
        { "hanzi": "七", "pinyin": "qī", "plain": "qi", "key": "qi", "tones": [1], "band": 1, "gloss": "seven" }
      ],
      "correctIndex": 0,
      "contrast": "same-syllable"
    }
  ],
  "stats": {
    "bucketCount": 960,
    "itemCount": 2396,
    "byBand": { "1": { "buckets": 42, "items": 220 }, "2": { "buckets": 8, "items": 102 } },
    "bySyllables": {
      "1": { "buckets": 330, "items": 1008 },
      "2": { "buckets": 630, "items": 1388 }
    }
  }
}
```

Trials carry 2–4 options; graders read `correctIndex`. A trial's `tones` array
has one entry per syllable, and `formatTonePattern` renders it as `2–3` for the
UI. Cached for an hour at the edge (`s-maxage=3600`,
`stale-while-revalidate=86400`). A non-integer or out-of-range `count`, `seed`,
`band`, `syllables` or `focus` is a `400`; it is never silently clamped. A
`focus` that no bucket can satisfy yields an empty `trials` array rather than
ignoring the filter.

## GET /api/drills/grammar

Grammar exercises derived only from official HSK example sentences.

Query:

| Param | Type | Required | Notes |
|---|---|---|---|
| `band` | integer 1–7 | yes | Band to drill. |
| `count` | integer 1–50 | no (10) | Items returned; may be fewer if the band cannot support more. |
| `seed` | integer | no (1) | Deterministic selection, kind rotation and shuffling. |
| `grammar` | `g012,g013` | no | Restrict to these points; each must belong to `band`. |

Three kinds, never invented Chinese:

- `cloze` — official sentence with one blanked span and four options from the
  same band's examples.
- `order` — shuffled pieces that concatenate back to the official sentence.
  `granularity: "clause"` for multi-clause examples; short single-clause
  examples use `granularity: "word"` vocabulary tiles instead, and tiles are
  limited to words (or single characters) the learner has already met.
- `translate` — open-ended: write the official sentence; punctuation and
  whitespace are not graded.

```json
{
  "exercises": [
    {
      "id": "g016:e00:translate",
      "kind": "translate",
      "grammarId": "g016",
      "grammarTitle": "都1",
      "grammarPattern": "Plural subject + 都 + Verb",
      "band": 1,
      "exampleIndex": 0,
      "exampleZh": "我们都学习汉语。",
      "prompt": "We all study Chinese.",
      "explanation": "The adverb 都 before the verb means 'all' …",
      "explanationSource": "auto-drafted",
      "openEnded": true,
      "answer": "我们都学习汉语。"
    },
    {
      "id": "g048:e00:cloze",
      "kind": "cloze",
      "grammarId": "g048",
      "grammarTitle": "特指问句",
      "grammarPattern": "Question word in the answer slot",
      "band": 1,
      "exampleIndex": 0,
      "exampleZh": "他是哪国人？",
      "prompt": "What country is he from?",
      "explanation": "A wh-question uses a question word such as 谁 or 哪 …",
      "explanationSource": "auto-drafted",
      "openEnded": false,
      "text": "他是哪＿＿？",
      "answer": "国人",
      "options": ["休息", "书包", "今天", "国人"]
    }
  ],
  "coverage": {
    "band": 1,
    "grammarPoints": 70,
    "pointsWithUsableExamples": 68,
    "examples": 221,
    "usableExamples": 68,
    "maxExercises": 68,
    "capable": { "cloze": 64, "order": 23, "translate": 68 }
  }
}
```

`coverage.capable` counts examples that can support each kind; one example can
support several kinds, so the counts are not a partition. `explanationSource:
"auto-drafted"` means the explanation has not been reviewed by a human and is
surfaced as such in the UI.

Errors: `400` for missing/non-integer `band`, out-of-range `count`, bad `seed`,
malformed `grammar`, an unknown point, or a point from another band. `404` when
the band has no usable examples, or the requested points cannot build an item.
Cached for an hour (`s-maxage=3600`).

## GET /api/drills/listening

Listening comprehension items from the authored dialogue corpus. Two
directions: hear a line and choose its meaning, or read the meaning and choose
the Chinese line.

Query:

| Param | Type | Default | Notes |
|---|---|---|---|
| `band` | integer 1–7 | required | Band whose dialogue lines supply prompts. |
| `count` | integer 1–30 | `8` | Items requested; may be fewer if the band cannot fill the set. |
| `seed` | integer | `1` | Deterministic selection and option order. |
| `kind` | `audio` or `meaning` | `audio` | Direction of the drill. |

```json
{
  "items": [
    {
      "id": "ls-audio-3-1-0",
      "kind": "audio",
      "band": 3,
      "unitId": "hsk3-u010",
      "speaker": "A",
      "hanzi": "你昨天看的那个电影怎么样？",
      "pinyin": "nǐ zuó tiān kàn de nà ge diàn yǐng zěn me yàng？",
      "en": "How was that film you saw yesterday?",
      "options": [
        "Not bad. Characters are fairly hard.",
        "How was that film you saw yesterday?",
        "And, well, it shrank after one wash."
      ],
      "answerIndex": 1
    }
  ],
  "coverage": { "band": 3, "lines": 140, "maxItems": 140 }
}
```

Prompts and distractors are all authored dialogue lines from the same band;
nothing is generated. Distractors prefer similar length, so option length is
not a clue, and each item carries three or four options. `coverage.lines` is
the honest ceiling for the band.

Errors: `400` for a missing or non-integer `band`, out-of-range `count`, bad
`seed`, or an unknown `kind`. `404` when the band has fewer than three usable
dialogue lines. Cached for an hour at the edge.

## GET /api/placement

Seeded HSK placement items. `band` is the learner's best guess; the ladder
always starts at HSK 1 and probes up to two bands above the guess.

Query:

| Param | Type | Default | Notes |
|---|---|---|---|
| `band` | integer 1–7 | `1` | Best-guess band, shapes the ladder ceiling. |
| `count` | integer | `20` | Item count (`PLACEMENT_MIN_ITEMS`–`PLACEMENT_MAX_ITEMS`). |
| `seed` | integer | `1` | Same seed → same test. |

```json
{
  "startBand": 1,
  "maxItems": 20,
  "seed": 1,
  "bands": [1, 2, 3],
  "items": [
    {
      "id": "pl-w00096",
      "wordId": "w00096",
      "hanzi": "觉得",
      "pinyin": "jué de",
      "band": 1,
      "options": [
        { "id": "pl-w00096:o0", "gloss": "to think that ...; to feel that ..." },
        { "id": "pl-w00096:o1", "gloss": "dumpling" },
        { "id": "pl-w00096:o2", "gloss": "older brother" },
        { "id": "pl-w00096:o3", "gloss": "you're welcome" }
      ],
      "answerId": "pl-w00096:o0"
    }
  ],
  "startUnits": [
    { "band": 1, "unitId": "hsk1-u001", "title": "First words 1" },
    { "band": 2, "unitId": "hsk2-u001", "title": "Everyday exchanges 1" }
  ]
}
```

Options carry no `correct` flag: grading compares `answerId`, which ships
because grading runs client-side in the exported pure `gradePlacement`.
`startUnits` gives the first unit of every band so the result screen can jump
straight to a lesson. Cached for an hour. Non-integer or out-of-range `band`
or `count`, or a non-integer `seed`, is a `400`.

## Known limits

- **Pronunciation is unavailable without Azure.** No `AZURE_SPEECH_KEY` + `AZURE_SPEECH_REGION` means `503` with `configured: false`; there is no synthetic fallback. If Azure responds but did not recognise speech, the route returns `422`.
- **Tone scoring needs decodable PCM WAV.** MP3/WebM uploads still get Azure scores but `tone.source` is `"unavailable"`. It also needs at least 8 voiced frames, 40% voiced coverage, a clip of at least 300 ms, and either a `tones` parameter or Han characters in `referenceText` to derive labels. Labels come from `pinyin-pro` (一/不 sandhi applied; third-tone sandhi is not).
- **Review routes have no missing-table detector.** Without migration 011 they return `500` ("Could not load review progress" / "Could not start the review queue"), not `503`. Lesson routes detect `42P01` and return `503` with a hint.
- **Search is a linear scan.** It iterates all 10,940 words per request and stops at `limit`; there is no index. Fine at this size, but it is O(n) per call.
- **Public content routes read JSON from disk.** They use `lib/content/load.ts`, memoised per process, not the Postgres mirror. Content changes require a deploy or a rebuilt pack, even after `db:sync-spine`.
- **Review seeding is fixed.** A learner with no `hsk_item_progress` rows is seeded with the first 12 words of HSK 1 unit 1; there is no placement-based seed in this API.
- **Lesson completion is inferred.** `PATCH` maps expectation results to FSRS ratings (first-try correct = Good, recovered = Hard, never correct = Again); Easy is never inferred. It refuses to re-sync a session already marked `progressSyncedAt`.
- **Placement does not rewrite progress.** Placement items are graded on the client and `/api/placement` is anonymous; nothing writes a band or seeds review cards. A placed learner still starts with the fixed review seed until the result is persisted by a caller.
- **Listening drills depend on authored dialogues.** Every prompt is a line from `content/dialogues`; if a band has fewer than three usable lines the route returns `404` rather than reusing lines from another band.
- **Drills never invent Chinese.** Every prompt, answer, distractor and ordering tile is a slice of an official example (or, for word tiles, a corpus word the learner has met). A band that cannot support a kind returns fewer items: `coverage.capable` is the honest ceiling, not a promise.
- **Content payloads must stay server-side.** Do not import `lib/content/load.ts`, `lib/content/db.ts` or `lib/audio/tts.ts` into client components. Fetch these routes or render on the server; ship only the data a view needs.
