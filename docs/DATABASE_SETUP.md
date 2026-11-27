# Database Setup Guide

## Running Migrations

All SQL scripts are now **idempotent** - safe to run multiple times!

### Option 1: Run All Migrations

```sql
-- In Supabase SQL Editor, run:
\i scripts/run-all-migrations.sql
```

Or copy-paste the contents of each script in order.

### Option 2: Run Individual Migrations

```sql
-- 1. Base schema (profiles, lessons, progress, conversations)
\i scripts/001_create_schema.sql

-- 2. Curriculum schema (learning path, objectives)
\i scripts/003_create_curriculum_schema.sql

-- 3. Lexicon schema (vocabulary, characters)
\i scripts/004_create_lexicon_schema.sql

-- 4. Seed initial lessons (optional)
\i scripts/002_seed_initial_lessons.sql
```

### Option 3: Copy-Paste Method

1. Open Supabase Dashboard → SQL Editor
2. Copy contents of `scripts/001_create_schema.sql`
3. Paste and run
4. Repeat for other scripts

---

## Migration Order

**Required (in order):**
1. ✅ `001_create_schema.sql` - Base tables
2. ✅ `003_create_curriculum_schema.sql` - Curriculum system
3. ✅ `004_create_lexicon_schema.sql` - Vocabulary system

**Optional:**
4. `002_seed_initial_lessons.sql` - Sample lessons

---

## Troubleshooting

### "Policy already exists" Error
✅ **Fixed!** All scripts now use `DROP POLICY IF EXISTS` before creating policies.

### "Table already exists" Error
✅ **Fixed!** All tables use `CREATE TABLE IF NOT EXISTS`.

### "Function already exists" Error
✅ **Fixed!** Functions use `CREATE OR REPLACE FUNCTION`.

---

## Verification

After running migrations, verify tables exist:

```sql
-- Check tables
SELECT table_name 
FROM information_schema.tables 
WHERE table_schema = 'public' 
ORDER BY table_name;

-- Should see:
-- - profiles
-- - lessons
-- - user_progress
-- - conversation_sessions
-- - curriculum_modules
-- - learning_objectives
-- - user_learning_path
-- - objective_completions
-- - curriculum_milestones
-- - chinese_lexicon
-- - character_decomposition
-- - grammar_patterns
-- - vocabulary_progress
-- - word_relationships
-- - pronunciation_patterns
```

---

## Next Steps

After migrations:
1. ✅ Verify tables created
2. ⏳ Seed initial lessons (optional)
3. ⏳ Seed vocabulary lexicon
4. ⏳ Test API endpoints

**All migrations are now safe to re-run!** 🎉

