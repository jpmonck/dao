# 🚀 Database Seeding Guide

Complete guide to seeding all database tables.

## ⚠️ Important Setup

**Before seeding, run this SQL script in Supabase SQL Editor:**
```sql
-- Fix RLS policies to allow seeding
\i scripts/009_fix_lexicon_rls_for_seeding.sql
```

**Or add to your `.env.local`:**
```bash
# Recommended: Use service role key for seeding (bypasses RLS)
SUPABASE_SERVICE_ROLE_KEY=your_service_role_key_here
```

**Get your service role key from:** Supabase Dashboard → Settings → API → `service_role` key (secret)

---

## 📚 Dictionary Seeding (Vocabulary)

### HSK Vocabulary

Seed official HSK word lists:

```bash
# All HSK levels (1-6)
npm run seed:dictionary hsk --levels=1,2,3,4,5,6

# Specific levels
npm run seed:dictionary hsk --levels=1,2,3

# With word limit
npm run seed:dictionary hsk --levels=1,2,3 --max=1000
```

**Time**: ~2-4 hours for all levels  
**Result**: ~5,000 words

---

### Frequency-Based Vocabulary

Seed top N most frequent words:

```bash
# Top 10,000 words
npm run seed:dictionary frequency --max=10000

# Top 5,000 words
npm run seed:dictionary frequency --max=5000
```

**Time**: ~6-8 hours for 10K words  
**Result**: Modern corpus vocabulary

---

### Comprehensive Seeding

Seed from all sources (HSK + frequency + AI):

```bash
# Comprehensive dictionary
npm run seed:dictionary all --max=20000
```

**Time**: ~12-24 hours  
**Result**: Complete vocabulary coverage

---

### CC-CEDICT Dictionary

Seed from CC-CEDICT file (100K+ words):

```bash
# First, download CC-CEDICT:
# https://www.mdbg.net/chinese/dictionary?page=cc-cedict
# Save to data/cc-cedict.txt

npm run seed:dictionary cc-cedict
```

**Time**: ~24-48 hours  
**Result**: ~100,000+ entries

---

## 📖 Lexicon Seeding (Small Batches)

### Survival Vocabulary

Quick seed of essential words:

```bash
npm run seed:lexicon survival
```

**Result**: ~30 essential survival words

---

### Tier-Based Vocabulary

Seed by learning tier:

```bash
# Tier 1 (Survival Core)
npm run seed:lexicon tier --tier=1 --count=500

# Tier 2 (Fluency Accelerator)
npm run seed:lexicon tier --tier=2 --count=1500

# Tier 3 (Mastery Layer)
npm run seed:lexicon tier --tier=3 --count=3000
```

**Options**:
- `--tier=1|2|3` - Vocabulary tier
- `--count=N` - Number of words
- `--batch-size=N` - Batch size (default: 50)

---

## 🔤 Radical Seeding (SQL)

Seed 50 essential radicals:

```sql
-- In Supabase SQL Editor
\i scripts/007_seed_initial_radicals.sql
```

**Result**: 50 radicals with stories and variants

---

## 📝 Lesson Seeding (SQL)

Seed initial lessons:

```sql
-- In Supabase SQL Editor
\i scripts/002_seed_initial_lessons.sql
```

**Result**: Sample lessons for testing

---

## 🎯 Recommended Seeding Order

### Phase 1: Foundation (Start Here)

```bash
# 1. Survival vocabulary
npm run seed:lexicon survival

# 2. HSK 1-2 (basic)
npm run seed:dictionary hsk --levels=1,2

# 3. Radicals (SQL)
# Run: \i scripts/007_seed_initial_radicals.sql
```

**Time**: ~1-2 hours

---

### Phase 2: Expansion

```bash
# 1. HSK 3-4 (intermediate)
npm run seed:dictionary hsk --levels=3,4

# 2. Frequency top 5K
npm run seed:dictionary frequency --max=5000
```

**Time**: ~4-6 hours

---

### Phase 3: Comprehensive

```bash
# 1. HSK 5-6 (advanced)
npm run seed:dictionary hsk --levels=5,6

# 2. Comprehensive dictionary
npm run seed:dictionary all --max=20000
```

**Time**: ~12-24 hours

---

## ⚙️ Seeding Options

### Skip Existing Words

All seeding commands automatically skip words that already exist (by default).

### Resume From Checkpoint

For large seeding operations, you can resume:

```typescript
// In code (for advanced users)
await seeder.seedDictionary({
  source: 'hsk',
  resumeFrom: 5000, // Start from word 5000
});
```

### Batch Size

Control processing batch size:

```bash
# Smaller batches = slower but more reliable
npm run seed:dictionary hsk --batch-size=25

# Larger batches = faster but more API calls
npm run seed:dictionary hsk --batch-size=100
```

---

## 📊 Progress Tracking

All seeding commands show real-time progress:

```
📦 Processing batch 10/100 (50 words)...
   ✅ Inserted 50 words
✅ Progress: 500/5000 (10.0%)
   Success: 495 | Failed: 5
   Rate: 25.3 words/min | ETA: 178 min
```

---

## 🔧 Troubleshooting

### API Rate Limits

If you hit rate limits:
- Reduce batch size: `--batch-size=25`
- Add delays between batches
- Seed in smaller chunks

### Memory Issues

For very large dictionaries:
- Process in phases
- Use resumeFrom to continue
- Monitor database size

### Duplicate Words

The system handles duplicates automatically:
- Uses `(simplified, pinyin)` unique constraint
- Skips existing words automatically

---

## 📈 Expected Results

| Source | Words | Time | API Calls |
|--------|-------|------|-----------|
| Survival | ~30 | 1 min | 1 |
| HSK 1-2 | ~300 | 30 min | ~6 |
| HSK 1-6 | ~5,000 | 2-4 hours | ~100 |
| Frequency 10K | ~10,000 | 6-8 hours | ~200 |
| Comprehensive | ~20,000 | 12-24 hours | ~400 |
| CC-CEDICT | ~100,000+ | 24-48 hours | ~2,000 |

---

## 🎯 Quick Reference

```bash
# Quick start (survival + basics)
npm run seed:lexicon survival
npm run seed:dictionary hsk --levels=1,2

# Full dictionary (comprehensive)
npm run seed:dictionary all --max=20000

# Radicals (SQL)
\i scripts/007_seed_initial_radicals.sql
```

---

**Ready to populate your database!** 🔥

