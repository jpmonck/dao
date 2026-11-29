-- Run All Migrations
-- Safe to run multiple times - all scripts are idempotent

-- Migration 1: Base Schema
\i scripts/001_create_schema.sql

-- Migration 2: Curriculum Schema  
\i scripts/003_create_curriculum_schema.sql

-- Migration 3: Lexicon Schema
\i scripts/004_create_lexicon_schema.sql

-- Migration 4: Character Database Schema
\i scripts/005_create_character_schema.sql

-- Migration 5: Radical Learning + Gamification Schema
\i scripts/006_create_radical_game_schema.sql

-- Migration 7: HSK spine
\i scripts/011_hsk_spine_schema.sql

-- Migration 8: Lessons readable without an account
\i scripts/012_lessons_public_read.sql

-- Note: Run seed scripts separately:
-- \i scripts/002_seed_initial_lessons.sql
-- \i scripts/007_seed_initial_radicals.sql

