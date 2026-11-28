> **Superseded (2026-11-28).** This document describes the v0 app and is kept for
> history only. The current plan is [`docs/MASTER_PLAN.md`](docs/MASTER_PLAN.md).

# Dao (道) - Development Roadmap

## Vision
Create an ultra-deluxe Mandarin learning platform that specializes in Beijing accents, using Mastra agents with DeepSeek models and ElevenLabs for voice generation. The ultimate goal is real-time voice conversations with adaptive feedback on pronunciation, tone, and native speaking styles.

---

## MVP (Current Phase)
- [x] Landing page with feature showcase
- [x] Authentication system (email/password via Supabase)
- [x] Database schema for users, lessons, progress tracking, and conversation sessions
- [x] User dashboard with progress overview
- [x] Lesson structure with multiple speaking styles (formal, casual, auntie, uncle, teen, business)
- [x] Basic lesson viewing interface
- [ ] Run SQL scripts to create database tables

---

## Phase 2: Core Learning Features
- [ ] ElevenLabs integration for phrase audio playback
  - Generate high-quality Beijing accent audio for lesson phrases
  - Multiple voice profiles for different speaking styles
  - Store audio URLs in lesson content
- [ ] Speaking style selector
  - UI component to filter lessons by style
  - Style-specific lesson recommendations
- [ ] User progress tracking
  - Mark lessons as complete
  - Track attempts and scores
  - Update user stats (streak, total lessons)

---

## Phase 3: Backend AI Integration
- [ ] Mastra agent architecture setup
  - Install Mastra package in Cursor/local dev
  - Design agent workflows for conversation and assessment
- [ ] DeepSeek-chat integration
  - Context-aware conversation generation
  - Adaptive responses based on user level
  - Natural dialogue flow
- [ ] DeepSeek-reasoner integration
  - Analyze user performance patterns
  - Generate personalized learning recommendations
  - Identify weak areas and suggest practice
- [ ] API routes for AI interactions
  - Conversation endpoints
  - Assessment endpoints
  - Feedback generation

---

## Phase 4: Pronunciation & Accent Analysis
- [ ] SpeechSuper API integration
  - Mandarin tone analysis
  - Character-level pronunciation scoring
  - Initial sound, onset sound, and tone accuracy
- [ ] Speech-to-text transcription
  - Real-time or asynchronous processing
  - Support for streaming audio
- [ ] Feedback visualization
  - Tone graphs and accuracy charts
  - Detailed per-character breakdown
  - Comparison with native speaker patterns
- [ ] Practice mode
  - Record user speech
  - Provide instant feedback
  - Track improvement over time

---

## Phase 5: Real-Time Voice Conversations
- [ ] Voice conversation UI
  - Real-time audio streaming
  - Visual indicators for speaking/listening
  - Conversation transcript display
- [ ] WebRTC or real-time audio integration
  - Low-latency voice communication
  - Browser-based audio capture
- [ ] Adaptive conversation engine
  - AI adjusts difficulty based on responses
  - Provides hints and corrections in real-time
  - Switches speaking styles based on context
- [ ] Conversation recording and playback
  - Save full conversation logs to database
  - Allow users to review and learn from past sessions
- [ ] Detailed post-conversation feedback
  - Overall score (pronunciation, fluency, tone)
  - Highlight mistakes and alternatives
  - Suggest native-style expressions
  - Tips on tone patterns and rhythm

---

## Phase 6: Advanced Features
- [ ] Multi-turn conversation scenarios
  - Restaurant ordering, job interviews, casual chat, etc.
  - Role-play with different characters and personalities
- [ ] Gamification and achievements
  - Badges for milestones
  - Leaderboards (optional)
  - Daily challenges
- [ ] Community features
  - Share recordings (opt-in)
  - Peer feedback
  - Group practice sessions
- [ ] Curriculum expansion
  - More lessons across all levels
  - Specialized topics (business, travel, medical)
- [ ] Mobile app (React Native or PWA)
  - Push notifications for practice reminders
  - Offline lesson downloads

---

## Phase 7: External Messaging Integrations
- [ ] WhatsApp integration
  - Practice conversations via WhatsApp bot
  - Send lesson reminders and tips
- [ ] iMessage integration (if feasible)
  - Similar conversational practice via iMessage
- [ ] WeChat integration (optional)
  - Popular in China, great for native speakers

---

## Technical Considerations
- **Mastra Installation**: Done via Cursor after MVP, as it requires local package management
- **DeepSeek Models**: Access via API or self-hosted depending on availability
- **ElevenLabs**: Requires API key, may need to select specific Chinese voices
- **SpeechSuper**: API-based pronunciation assessment, supports Mandarin tones
- **Supabase RLS**: All user data protected with row-level security
- **Scalability**: Use serverless functions for AI/voice processing to handle scale

---

## Environment Variables Needed (Future)
- `ELEVENLABS_API_KEY`
- `DEEPSEEK_API_KEY` (or equivalent)
- `SPEECHSUPER_API_KEY`
- `MASTRA_CONFIG` (if applicable)
- `WHATSAPP_API_TOKEN` (Phase 7)
- `IMESSAGE_API_CONFIG` (Phase 7, if available)

---

## Notes
- Focus on **Beijing accent authenticity** throughout
- Ensure **adaptive learning** at every step - AI should constantly gauge user level
- Prioritize **feedback quality** over speed in early phases
- Design for **real conversations** - avoid canned responses
- Keep UI **clean and motivating** to encourage daily practice
