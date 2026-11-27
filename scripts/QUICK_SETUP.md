# Quick Database Setup

## ✅ You Need to Run These (I Haven't Run Them)

The SQL scripts are ready, but **you need to execute them in Supabase**.

---

## 🚀 Step-by-Step Instructions

### 1. Open Supabase SQL Editor

1. Go to your Supabase Dashboard
2. Click **SQL Editor** in the left sidebar
3. Click **New Query**

### 2. Run Migrations (In Order)

**Option A: Copy-Paste Each Script**

1. Open `scripts/001_create_schema.sql` in your editor
2. Copy ALL contents
3. Paste into Supabase SQL Editor
4. Click **Run** (or press Cmd/Ctrl + Enter)
5. Repeat for:
   - `scripts/003_create_curriculum_schema.sql`
   - `scripts/004_create_lexicon_schema.sql`

**Option B: Use the Combined Script**

1. Open `scripts/run-all-migrations.sql`
2. Copy contents
3. Paste into Supabase SQL Editor
4. Click **Run**

### 3. Verify It Worked

Run this in Supabase SQL Editor:

```sql
SELECT table_name 
FROM information_schema.tables 
WHERE table_schema = 'public' 
ORDER BY table_name;
```

You should see these tables:
- ✅ profiles
- ✅ lessons
- ✅ user_progress
- ✅ conversation_sessions
- ✅ curriculum_modules
- ✅ learning_objectives
- ✅ user_learning_path
- ✅ objective_completions
- ✅ curriculum_milestones
- ✅ chinese_lexicon
- ✅ character_decomposition
- ✅ grammar_patterns
- ✅ vocabulary_progress
- ✅ word_relationships
- ✅ pronunciation_patterns

### 4. (Optional) Seed Initial Lessons

```sql
-- Copy-paste contents of scripts/002_seed_initial_lessons.sql
-- This adds sample lessons to get started
```

---

## ⚠️ Important Notes

- **All scripts are now idempotent** - safe to run multiple times
- **No data loss** - uses `IF NOT EXISTS` and `DROP IF EXISTS`
- **Run in order** - 001 → 003 → 004
- **You need Supabase access** - I can't run these for you

---

## 🎯 After Running Migrations

Once tables are created, you can:

1. **Seed vocabulary:**
   ```bash
   npm run seed:lexicon survival
   ```

2. **Generate content:**
   ```bash
   npm run generate-content foundation
   ```

3. **Start using the app:**
   ```bash
   npm run dev
   ```

---

## ❓ Troubleshooting

**"Policy already exists"** - ✅ Fixed! Scripts now drop policies first.

**"Table already exists"** - ✅ Safe! Uses `IF NOT EXISTS`.

**"Permission denied"** - Make sure you're using the SQL Editor with proper permissions.

---

**Ready?** Open Supabase SQL Editor and run the scripts! 🚀

