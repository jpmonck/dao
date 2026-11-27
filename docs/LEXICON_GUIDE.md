# 🔥 Dictionary Nuclear Fission Engine Guide

## The Waiguoren Fluency Missile

Comprehensive Chinese lexicon system powered by DeepSeek.

---

## 🚀 Quick Start

### Seed Survival Vocabulary

```bash
npm run seed:lexicon survival
```

Generates ~30 essential survival words.

### Seed Tier Vocabulary

```bash
# Tier 1: Survival Core (500 words)
npm run seed:lexicon tier --tier=1 --count=500

# Tier 2: Fluency Accelerator (1500 words)
npm run seed:lexicon tier --tier=2 --count=1500

# Tier 3: Mastery Layer (3000 words)
npm run seed:lexicon tier --tier=3 --count=3000
```

---

## 📊 Vocabulary Tiers

### Tier 1: SURVIVAL CORE
- **500 most frequent words**
- **85% of daily conversations**
- **First 2 weeks intensive**
- Sources: Modern corpus, WeChat messages, daily essentials

### Tier 2: FLUENCY ACCELERATOR
- **Next 1500 high frequency**
- **95% of authentic materials**
- **Months 1-3 rapid expansion**
- Sources: News, drama, social media, professional core

### Tier 3: MASTERY LAYER
- **Specialized domain vocabulary**
- **Native-level competence**
- **Months 4-12 specialization**
- Sources: Business, technical, cultural, regional slang

---

## 🎯 Character Decomposition

### Decompose Character

```typescript
POST /api/lexicon/decompose

{
  "character": "清",
  "type": "decomposition"
}
```

Returns:
- Radical and components
- Semantic and pronunciation hints
- Etymology and evolution
- Mnemonic devices

### Find Phonetic Family

```typescript
POST /api/lexicon/decompose

{
  "phonetic_component": "青",
  "type": "family"
}
```

Returns characters like: 清, 晴, 情, 请 (all share 青 phonetic)

---

## 🔧 API Usage

### Seed Lexicon

```typescript
POST /api/lexicon/seed

{
  "type": "survival" | "tier" | "batch",
  "tier": 1 | 2 | 3,
  "count": 500,
  "words": ["你好", "谢谢"] // for batch type
}
```

### Decompose Character

```typescript
POST /api/lexicon/decompose

{
  "character": "字",
  "type": "decomposition" | "pronunciation" | "family" | "mnemonic",
  "meaning": "character" // for mnemonic
}
```

---

## 📈 Vocabulary Targets

### Week 1
- **300 most frequent words**
- Survival core complete
- Basic character recognition

### Month 1
- **1000 word survival threshold**
- Sentence mining from authentic materials
- WeChat message patterns

### Month 3
- **2500 fluency foundation**
- Domain immersion
- Spaced repetition mastery

---

## 🎨 Features

### Sound Guessing Accelerator
- **Phonetic component recognition** - Learn once, recognize many
- **Tone pair drills** - Minimal pairs contrast
- **Pattern recognition** - 青→清、晴、情、请

### Character Mastery
- **Radical-first approach** - Learn components systematically
- **Etymology stories** - Historical evolution
- **Mnemonic devices** - Visual and sound associations

### Spaced Repetition
- **Automatic scheduling** - Optimal review timing
- **Mastery tracking** - Progress monitoring
- **Difficulty rating** - User feedback integration

---

## 🛠️ Database Schema

### Tables Created
- `chinese_lexicon` - Core vocabulary
- `character_decomposition` - Character breakdown
- `vocabulary_progress` - User learning progress
- `word_relationships` - Synonyms, antonyms, related
- `pronunciation_patterns` - Phonetic component patterns
- `grammar_patterns` - Grammar structures

---

## 🚀 Implementation Timeline

### Phase 1: Emergency Survival (Today)
- ✅ Seed top 200 survival words
- ✅ Basic character decomposition
- ⏳ Pronunciation guides
- ⏳ Spaced repetition foundation

### Phase 2: Rapid Expansion (This Week)
- ⏳ Bulk vocabulary generation (HSK 1-4)
- ⏳ Sound-guessing practice system
- ⏳ Real-content vocabulary extraction
- ⏳ Learning path integration

### Phase 3: Mastery System (Next Week)
- ⏳ Domain-specific clusters
- ⏳ Advanced etymology
- ⏳ Professional terminology
- ⏳ Cultural literacy vocabulary

---

## 💡 Killer Features

### Pronunciation Patterns
- **Phonetic families** - 青→清、晴、情、请
- **Tone variations** - ma→mā, má, mǎ, mà
- **Reliability scores** - How predictable is this phonetic?

### Character Learning
- **Component breakdown** - Radical + phonetic
- **Stroke order** - Animated visualization
- **Etymology** - Historical evolution
- **Mnemonics** - Memory devices

### Vocabulary Acquisition
- **Frequency-based** - Learn most useful first
- **Thematic clustering** - Related words together
- **Contextual examples** - Real sentences
- **Spaced repetition** - Optimal review timing

---

## 🎯 The Vision

**After 6 months:**
- 5000+ words mastered
- Character recognition fluency
- Sound-guessing accuracy
- Native-like vocabulary range

**This is the Dictionary Nuclear Fission Engine.** 🔥

---

## 📚 Next Steps

1. ✅ Database schema created
2. ✅ Seeder system built
3. ⏳ Run survival vocabulary seed
4. ⏳ Build character decomposition UI
5. ⏳ Integrate with learning path

**Ready to launch?** Run `npm run seed:lexicon survival` and watch the lexicon populate! 🚀

