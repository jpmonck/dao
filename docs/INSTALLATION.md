# Complete Installation Guide

## Prerequisites

- Node.js 18+ (check with `node --version`)
- npm or pnpm (check with `npm --version` or `pnpm --version`)

## Step 1: Install Dependencies

### Using npm (default)
```bash
npm install
```

### Using pnpm (if you have it)
```bash
pnpm install
```

### Using yarn (if you have it)
```bash
yarn install
```

## Step 2: New Dependencies Added

The following new packages have been added:

1. **mastra** (`^0.1.48`)
   - Official Mastra AI agent framework
   - Can be used alongside our custom framework

2. **pinyin-pro** (`^3.15.0`)
   - Chinese pinyin conversion library
   - Used for pronunciation and text processing

## Step 3: Verify Installation

Check that packages installed correctly:

```bash
npm list mastra pinyin-pro
# or
pnpm list mastra pinyin-pro
```

## Step 4: Set Up Database Schema

Run the curriculum schema migration:

```sql
-- In your Supabase SQL editor, run:
\i scripts/003_create_curriculum_schema.sql
```

Or manually execute the SQL from `scripts/003_create_curriculum_schema.sql`

## Step 5: Seed Curriculum Data (Optional)

After creating the schema, you can seed initial curriculum data:

```bash
# This will be created next - for now the curriculum is defined in code
# lib/curriculum/structure.ts
```

## Step 6: Environment Variables

Make sure your `.env.local` has:

```env
DEEPSEEK_API_KEY=sk-...
DEEPSEEK_REASONER_API_KEY=sk-...
AZURE_SPEECH_KEY=...
AZURE_SPEECH_REGION=eastus
```

## Step 7: Start Development Server

```bash
npm run dev
# or
pnpm dev
```

Visit http://localhost:3000

## Troubleshooting

### "Cannot find module 'mastra'"
- Run `npm install` again
- Check `node_modules` folder exists
- Try deleting `node_modules` and `package-lock.json`, then `npm install`

### "Cannot find module 'pinyin-pro'"
- Same as above - reinstall dependencies

### Database errors
- Make sure you've run the schema migrations
- Check Supabase connection in `.env.local`
- Verify RLS policies are set correctly

## What's New

### Multi-Agent Personalities
- 8 different AI tutor personalities
- Each with unique teaching style
- Selectable in conversation interface

### Comprehensive Curriculum
- Complete learning path from zero to fluency
- 8 proficiency levels
- 24+ learning objectives
- Estimated 1000+ hours of content

### Learning Path System
- Tracks user progress
- Recommends next steps
- Calculates progress to fluency
- Manages prerequisites

## Next Steps

1. ✅ Install dependencies
2. ✅ Run database migrations
3. ⏳ Test agent personalities
4. ⏳ Explore curriculum structure
5. ⏳ Build curriculum UI

