# 🎯 Dual-Track System: Radical Foundations + Gamification

## Overview

Integrated system combining radical-first learning with RPG-style gamification for addictive Mandarin learning.

---

## 🚀 Quick Start

### Step 1: Run Database Migrations

```sql
-- In Supabase SQL Editor
\i scripts/006_create_radical_game_schema.sql
\i scripts/007_seed_initial_radicals.sql
```

### Step 2: Start Development Server

```bash
npm run dev
```

### Step 3: Visit Learning Page

```
http://localhost:3000/learn
```

---

## 📊 Database Schema

### Core Tables

1. **`learning_radicals`** - 50 essential radicals
   - Radical character, meaning, story mnemonic
   - Position variants (left, top, bottom)
   - Common characters using the radical
   - Difficulty level and unlock level

2. **`user_radical_progress`** - Individual progress
   - Mastery level (0-100%)
   - Practice statistics (correct/incorrect)
   - Strength score (spaced repetition)
   - Last practiced timestamp

3. **`user_game_progress`** - Game state
   - Current level (1-10)
   - Total XP
   - Daily streak
   - Unlocked features
   - Achievement history

4. **`user_achievements`** - Achievement tracking
   - Achievement type and tier
   - Unlock timestamp
   - Progress data

5. **`practice_sessions`** - Session history
   - Session type
   - Performance metrics
   - XP earned

---

## 🎮 Game Progression System

### Level Structure

| Level | XP Required | Unlocks |
|-------|-------------|---------|
| 1 | 0 | Basic radicals |
| 2 | 100 | Radical variants, character builder |
| 3 | 300 | Intermediate radicals, tone training |
| 4 | 600 | Advanced radicals, story creator |
| 5 | 1000 | Expert radicals, daily challenges |
| 6 | 1500 | Character combinations, writing practice |
| 7 | 2200 | Complex characters, speed mode |
| 8 | 3000 | Story sharing, social features |
| 9 | 4000 | Advanced writing, custom challenges |
| 10 | 5000 | All features, mastery mode |

### XP Rewards

- **Correct radical recognition**: 10 XP
- **Incorrect attempt**: 2 XP (learning reward)
- **Radical mastered (100%)**: 50 XP
- **Character built**: 15 XP
- **Daily streak maintained**: 20 XP
- **Daily challenge completed**: 100 XP
- **Achievement unlocked**: 25 XP
- **Perfect session (100%)**: 30 XP

### Streak Bonuses

- +5 XP per 5-day streak
- +10 XP bonus at 10-day streak

---

## 🏆 Achievement System

### Consistency Achievements

- **Week Warrior** (Bronze): 7-day streak
- **Monthly Master** (Silver): 30-day streak
- **Centurion** (Gold): 100-day streak
- **Year Champion** (Platinum): 365-day streak

### Mastery Achievements

- **Radical Rookie** (Bronze): Master 10 radicals
- **Radical Adept** (Silver): Master 25 radicals
- **Radical Master** (Gold): Master all 50 radicals
- **Radical Perfectionist** (Platinum): 100% accuracy on all

### Accuracy Achievements

- **Consistent Learner** (Bronze): 80% accuracy over 50 practices
- **Precision Expert** (Silver): 90% accuracy over 100 practices
- **Master Precision** (Gold): 95% accuracy over 200 practices
- **Perfect Score** (Platinum): 100% in a session

---

## 🎨 UI Components

### RadicalCard

- Visual mastery indicator (0-100%)
- Lock/unlock status
- Difficulty dots
- Quick action buttons
- Story preview

### GameProgress

- Level badge
- XP progress bar
- Total XP counter
- Daily streak counter
- Recent achievements
- Level up button

### UnifiedLearningInterface

- Three-column layout:
  - Left: Radical deck (scrollable)
  - Center: Practice area
  - Right: Game progress sidebar

---

## 🔌 API Endpoints

### GET `/api/game/progress`

Get user's game progress.

**Response:**
```json
{
  "success": true,
  "progress": {
    "current_level": 1,
    "total_xp": 150,
    "daily_streak": 3,
    "xpProgress": {
      "current": 50,
      "required": 100,
      "percentage": 50
    }
  }
}
```

### POST `/api/game/progress`

Award XP and update progress.

**Body:**
```json
{
  "action": "radical_practice_correct",
  "isCorrect": true,
  "streakBonus": 5
}
```

**Response:**
```json
{
  "success": true,
  "xpEarned": 15,
  "levelUp": false,
  "progress": { ... }
}
```

### POST `/api/radicals/progress`

Update radical practice progress.

**Body:**
```json
{
  "radicalId": "uuid",
  "isCorrect": true
}
```

**Response:**
```json
{
  "success": true,
  "progress": {
    "mastery_level": 75,
    "times_practiced": 10,
    "times_correct": 8
  },
  "xpEarned": 10,
  "masteryScore": 75
}
```

---

## 📈 Mastery Calculation

Mastery score uses spaced repetition:

```typescript
accuracy = correct / total
baseScore = accuracy * 100
decayFactor = max(0, 1 - daysSincePractice * 0.05)
masteryScore = baseScore * decayFactor
```

- 5% decay per day without practice
- Encourages regular review
- Rewards consistency

---

## 🎯 Radical Unlocking System

Radicals unlock based on user level:

- **Level 1**: Basic radicals (人, 口, 手, 日, 月, etc.)
- **Level 2**: Common radicals (心, 目, 耳, 足, etc.)
- **Level 3**: Intermediate radicals (山, 石, 田, 车, etc.)
- **Level 4**: Advanced radicals (门, 户, 衣, 食, etc.)
- **Level 5**: Expert radicals (雨, 风, 电, 气, etc.)

---

## 🚀 Next Steps

### Practice Modes (To Build)

1. **Radical Recognition Game**
   - Match radical to meaning
   - Speed mode with timer
   - Streak bonuses

2. **Character Building Puzzle**
   - Drag radicals to form characters
   - Unlock new characters
   - Visual feedback

3. **Writing Practice**
   - Stroke order animation
   - Tracing practice
   - Perfect stroke bonuses

4. **Story Creator**
   - Create mnemonics
   - Share with community
   - Rate stories

### Social Features (To Build)

1. **Study Groups**
   - Collaborative learning
   - Group challenges
   - Shared progress

2. **Leaderboards**
   - Weekly rankings
   - XP races
   - Achievement comparisons

3. **Story Sharing**
   - Community mnemonics
   - Rating system
   - Featured stories

---

## 💡 Integration Points

### Radical Learning → Game Progression

- Practice radicals → Earn XP
- Master radicals → Unlock achievements
- Level up → Unlock new radical sets

### Game Progression → Radical Learning

- Level unlocks → New radicals available
- XP milestones → Feature unlocks
- Achievements → Motivation boost

---

## 🎨 Design Principles

1. **Immediate Gratification**: Instant XP feedback
2. **Progressive Revelation**: Unlock content gradually
3. **Visual Motivation**: Beautiful progress indicators
4. **Social Proof**: Achievements and streaks
5. **Spaced Repetition**: Mastery decay encourages review

---

## 📊 Analytics

Track:
- Practice frequency
- Accuracy trends
- Mastery distribution
- Level progression
- Achievement unlocks
- Feature usage

---

**Ready to make Mandarin learning addictive!** 🔥

