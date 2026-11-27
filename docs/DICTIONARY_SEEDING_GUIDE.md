# 🔥 Comprehensive Dictionary Seeding Guide

## Overview

Seed the entire Chinese dictionary from multiple sources: HSK word lists, frequency corpora, CC-CEDICT, and AI-generated vocabulary.

---

## 🚀 Quick Start

### Seed HSK Vocabulary

```bash
npm run seed:dictionary hsk --levels=1,2,3,4,5,6
```

### Seed Top 10,000 Most Frequent Words

```bash
npm run seed:dictionary frequency --max=10000
```

### Seed Everything (Comprehensive)

```bash
npm run seed:dictionary all --max=20000
```

### Seed from CC-CEDICT

```bash
# First, download CC-CEDICT:
# https://www.mdbg.net/chinese/dictionary?page=cc-cedict
# Save to data/cc-cedict.txt

npm run seed:dictionary cc-cedict
```

---

## 📊 Seeding Sources

### 1. HSK Word Lists

**Coverage**: ~5,000 words across HSK 1-9

```bash
# All HSK levels
npm run seed:dictionary hsk

# Specific levels
npm run seed:dictionary hsk --levels=1,2,3

# Limit words
npm run seed:dictionary hsk --levels=1,2,3 --max=1000
```

**Includes**:
- HSK 1: 150 words (basic greetings, numbers, common nouns)
- HSK 2: 150 words (daily life, time, basic verbs)
- HSK 3: 300 words (intermediate vocabulary)
- HSK 4: 600 words (advanced intermediate)
- HSK 5: 1300 words (upper intermediate)
- HSK 6: 2500 words (advanced)

---

### 2. Frequency-Based Vocabulary

**Coverage**: Top N most frequent words from modern corpora

```bash
npm run seed:dictionary frequency --max=10000
```

**Uses**: AI-generated frequency lists covering:
- Daily conversation
- Work and professional terms
- Academic vocabulary
- Media and news
- Social media

---

### 3. CC-CEDICT Dictionary

**Coverage**: ~100,000+ entries (free Chinese-English dictionary)

**Setup**:
1. Download CC-CEDICT from: https://www.mdbg.net/chinese/dictionary?page=cc-cedict
2. Save to `data/cc-cedict.txt`
3. Or set `CC_CEDICT_PATH` environment variable

```bash
npm run seed:dictionary cc-cedict
```

**Format**: Traditional Simplified [pinyin] /definition/

---

### 4. AI-Generated Comprehensive

**Coverage**: Thematically organized vocabulary

**Categories**:
- 日常生活 (Daily Life)
- 工作职业 (Work & Careers)
- 学习教育 (Education)
- 健康医疗 (Health & Medicine)
- 交通出行 (Transportation)
- 饮食烹饪 (Food & Cooking)
- 购物消费 (Shopping)
- 娱乐休闲 (Entertainment)
- 体育运动 (Sports)
- 自然环境 (Nature)
- 科技数码 (Technology)
- 文化艺术 (Culture & Arts)
- 社会关系 (Social Relations)
- 情感表达 (Emotions)
- 时间空间 (Time & Space)

---

## ⚙️ Configuration Options

### Batch Size

Controls how many words are processed per API call:

```bash
# Default: 50 words per batch
# Larger batches = faster but more API calls
```

### Skip Existing

Skip words that already exist in database:

```bash
# Enabled by default
# Prevents duplicates
```

### Resume From

Resume seeding from a specific word index:

```typescript
// In code:
await seeder.seedDictionary({
  resumeFrom: 5000, // Start from word 5000
});
```

---

## 📈 Progress Tracking

The seeder provides real-time progress:

```
📦 Processing batch 10/100 (50 words)...
   ✅ Inserted 50 words
✅ Progress: 500/5000 (10.0%)
   Success: 495 | Failed: 5
   Rate: 25.3 words/min | ETA: 178 min
```

**Metrics**:
- Total words to process
- Current batch number
- Success/failure counts
- Processing rate (words/minute)
- Estimated time to completion

---

## 🎯 Seeding Strategy

### Recommended Approach

1. **Start with HSK** (foundation)
   ```bash
   npm run seed:dictionary hsk --levels=1,2,3,4,5,6
   ```
   **Time**: ~2-4 hours for all HSK levels
   **Result**: ~5,000 core words

2. **Add Frequency Words** (expansion)
   ```bash
   npm run seed:dictionary frequency --max=10000
   ```
   **Time**: ~6-8 hours
   **Result**: Top 10,000 most frequent words

3. **Add CC-CEDICT** (comprehensive)
   ```bash
   npm run seed:dictionary cc-cedict
   ```
   **Time**: ~24-48 hours (100K+ words)
   **Result**: Complete dictionary coverage

### Phased Seeding

Seed in phases to manage API costs:

```bash
# Phase 1: Essential (HSK 1-3)
npm run seed:dictionary hsk --levels=1,2,3

# Phase 2: Intermediate (HSK 4-5)
npm run seed:dictionary hsk --levels=4,5

# Phase 3: Advanced (HSK 6 + frequency)
npm run seed:dictionary hsk --levels=6
npm run seed:dictionary frequency --max=5000
```

---

## 💾 Database Storage

### Table: `chinese_lexicon`

Each word entry includes:
- Simplified & Traditional forms
- Pinyin (with and without tones)
- English definitions (array)
- HSK level
- Frequency rank
- Word type (noun, verb, etc.)
- Radical & stroke count
- Character components
- Example sentences
- Cultural notes
- Tier (1=survival, 2=fluency, 3=mastery)

### Unique Constraint

Words are uniquely identified by `(simplified, pinyin)` to handle:
- Multiple pronunciations (e.g., 行: háng/xíng)
- Variant forms

---

## 🔧 Advanced Usage

### Custom Word Lists

Create a file with your word list:

```typescript
// custom-words.txt
你好
谢谢
学习
工作
...

// Then use the batch API:
const words = fs.readFileSync('custom-words.txt', 'utf-8')
  .split('\n')
  .filter(Boolean);

await seeder.seedDictionary({
  source: 'ai-generated',
  // Process custom words
});
```

### Rate Limiting

The seeder includes automatic rate limiting:
- 2 second delay between batches
- 1 second delay for AI generation
- Respects API limits

### Error Handling

- Failed batches are logged but don't stop the process
- Duplicate words are skipped automatically
- Progress is tracked even if some batches fail

---

## 📊 Expected Results

### HSK 1-6
- **Words**: ~5,000
- **Time**: 2-4 hours
- **API Calls**: ~100 batches

### Frequency Top 10K
- **Words**: ~10,000
- **Time**: 6-8 hours
- **API Calls**: ~200 batches

### CC-CEDICT Full
- **Words**: ~100,000+
- **Time**: 24-48 hours
- **API Calls**: ~2,000 batches

### Comprehensive (All Sources)
- **Words**: ~20,000-50,000
- **Time**: 12-24 hours
- **API Calls**: ~400-1000 batches

---

## 🎯 Best Practices

1. **Start Small**: Test with HSK 1-2 first
2. **Monitor Progress**: Watch for errors and adjust batch size
3. **Resume Capability**: Use resumeFrom if process is interrupted
4. **Skip Existing**: Always use skipExisting to avoid duplicates
5. **Backup First**: Backup database before large seeding operations

---

## 🚨 Troubleshooting

### API Rate Limits

If you hit rate limits:
- Reduce batch size (e.g., `batchSize: 25`)
- Increase delay between batches
- Seed in smaller chunks

### Memory Issues

For very large dictionaries:
- Process in phases
- Use resumeFrom to continue
- Monitor database size

### Duplicate Words

The system handles duplicates automatically:
- Uses `(simplified, pinyin)` unique constraint
- Skips existing words if `skipExisting: true`

---

## 📝 Example Output

```
🚀 Starting comprehensive dictionary seeding...
Source: hsk
📖 Loading HSK word lists for levels: 1, 2, 3, 4, 5, 6...
📚 Total words to seed: 5000
📦 Batches: 100

📦 Processing batch 1/100 (50 words)...
   📝 Processing 50 new words
   ✅ Inserted 50 words
✅ Progress: 50/5000 (1.0%)
   Success: 50 | Failed: 0
   Rate: 25.0 words/min | ETA: 198 min

...

✅ Dictionary seeding complete!
   Total processed: 5000
   Successful: 4985
   Failed: 15
```

---

**Ready to build the ultimate Chinese dictionary!** 🔥

