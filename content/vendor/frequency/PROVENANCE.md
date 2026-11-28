# Word frequency list (zh-CN)

`zh_cn_50k.txt` is the 50,000-entry Simplified Chinese frequency list from
[Hermit Dave's FrequencyWords](https://github.com/hermitdave/FrequencyWords),
derived from the OpenSubtitles corpus.

- **File:** `content/vendor/frequency/zh_cn_50k.txt`
- **Source:** `https://raw.githubusercontent.com/hermitdave/FrequencyWords/master/content/2018/zh_cn/zh_cn_50k.txt`
- **Fetched:** 2026-11-29
- **SHA-256:** `25599e00347b893e55c3058a748819b3fe19403291cd12f7c03af128e7f3fe45`
- **Licence:** MIT, © 2016 Hermit Dave. Full text in `LICENSE` beside this file.
- **Format:** one entry per line, `word<space>count`, ordered by count descending.

## Why this list

`lexicon.20000` needs an order twenty thousand words deep. The HSK vocabulary
spellings the course already ships end at 10,068 ranked words, so the last two
fifths of that range do not exist and a test over it would be arithmetic on
nothing.

Two alternatives were rejected:

- **SUBTLEX-CH** is the standard Chinese word-frequency norm and is also
  subtitle-based, but its licence is research-only. Vendoring it into a
  repository that ships a product is not a call this file can make.
- **BCC / BLCU** corpora are likewise research-licensed.

The FrequencyWords list is MIT, which permits redistribution with the notice
above, and it is subtitle-derived in the same way SUBTLEX is — the same trade-off
the field itself makes.

## What it is not

Subtitles are dialogue: the counts over-weight spoken interjections, forms of
address, and film-specific proper nouns (比尔, 青瓦台), and under-weight written
and literary vocabulary relative to a balanced corpus. The list is also tokenised
from subtitles rather than word-segmented, so it contains phrases (这是, 我要)
that a dictionary does not have; `scripts/build-vocab-order.ts` keeps only tokens
that CC-CEDICT can gloss, which drops those.

The caveat is stated in the drill's copy and in `docs/MASTER_PLAN.md` rather than
hidden here.
