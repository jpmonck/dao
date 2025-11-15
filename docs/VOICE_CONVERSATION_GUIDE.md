# Voice Conversation System Guide

## Overview

The real-time voice conversation system allows users to practice speaking Mandarin with an AI tutor that provides adaptive feedback and natural conversation flow.

## Features

### 1. Real-Time Audio Recording
- Browser-based audio capture using MediaRecorder API
- Visual audio level indicator during recording
- WebRTC-compatible audio streaming
- Automatic microphone permission handling

### 2. Conversation Flow
- Turn-based conversation (user speaks, AI responds)
- Conversation history maintained throughout session
- Context-aware responses based on user level and speaking style
- Translation provided for all AI responses

### 3. Speaking Style Selection
- Formal / Business
- Casual / Friends
- Auntie Style (warm, familiar)
- Uncle Style
- Teen / Slang

### 4. Session Management
- Save conversations to database
- View conversation history
- Track session duration and message count
- Optional scoring for completed sessions

## Technical Architecture

### Frontend Components

**ConversationInterface** (`components/conversation-interface.tsx`)
- Main conversation UI
- Audio recording controls
- Real-time audio level visualization
- Message display and formatting
- Speaking style selection

**ConversationHistoryPage** (`app/conversation/history/page.tsx`)
- List of past conversation sessions
- Session metadata (date, duration, message count)
- Preview of conversation content

### Audio Processing Flow

1. **User clicks mic button** → Request microphone access
2. **Recording starts** → MediaRecorder captures audio chunks
3. **Audio visualization** → Web Audio API analyzes frequency data
4. **User stops recording** → Combine audio chunks into Blob
5. **Convert to base64** → Prepare for API transmission
6. **Send to backend** → Pronunciation analysis and transcription
7. **AI generates response** → Context-aware Mandarin reply
8. **Display in UI** → Show message with translation

### API Integration Points

#### `/api/ai/chat`
Handles conversational AI responses based on user input.

**Flow:**
1. Receive transcribed user message
2. Include conversation history (last 5 messages)
3. Send to Mastra agent with DeepSeek-chat
4. Return AI response with translation

#### `/api/pronunciation/analyze`
Analyzes user's pronunciation using SpeechSuper API.

**Flow:**
1. Receive audio data and reference text
2. Send to SpeechSuper for tone and pronunciation analysis
3. Return detailed feedback with scores
4. Store results in user_progress table

#### `/api/voice/generate`
Generates AI voice responses using ElevenLabs.

**Flow:**
1. Receive Chinese text from AI response
2. Select appropriate voice based on speaking style
3. Generate audio with ElevenLabs
4. Return audio URL for playback

### Database Schema

**conversation_sessions**
\`\`\`sql
id: UUID
user_id: UUID (foreign key to auth.users)
lesson_id: UUID (optional, if related to specific lesson)
speaking_style: TEXT
conversation_log: JSONB (full transcript)
overall_score: FLOAT (optional)
duration_seconds: INTEGER
created_at: TIMESTAMP
\`\`\`

## Implementation Roadmap

### Phase 1: Basic Turn-Based Conversation (✓ DONE)
- [x] Audio recording UI
- [x] Message display
- [x] Speaking style selection
- [x] Session saving
- [x] Conversation history

### Phase 2: Audio Processing Integration
- [ ] Connect to speech-to-text API (SpeechSuper or alternative)
- [ ] Implement pronunciation analysis
- [ ] Display pronunciation scores in real-time
- [ ] Add feedback visualization (tone graphs, accuracy indicators)

### Phase 3: Voice Synthesis
- [ ] Integrate ElevenLabs API
- [ ] Generate audio for AI responses
- [ ] Add audio playback controls
- [ ] Cache generated audio for repeated phrases

### Phase 4: Real-Time Streaming
- [ ] Implement WebRTC for bidirectional audio streaming
- [ ] Add real-time transcription during recording
- [ ] Enable streaming AI responses
- [ ] Reduce latency for more natural conversation flow

### Phase 5: Advanced Features
- [ ] Add scenario-based conversations (restaurant, interview, etc.)
- [ ] Implement adaptive difficulty based on user performance
- [ ] Add pronunciation correction suggestions
- [ ] Visual feedback for tone accuracy
- [ ] Detailed post-session analytics

## Browser Compatibility

**Supported:**
- Chrome/Edge 85+
- Firefox 80+
- Safari 14+
- Opera 71+

**Required APIs:**
- MediaRecorder API
- Web Audio API
- getUserMedia (for microphone access)

## Performance Considerations

### Audio File Sizes
- Recording format: WebM (browser default)
- Typical file size: ~1MB per minute
- Recommended max session length: 15 minutes

### API Rate Limits
- SpeechSuper: Check your plan limits
- ElevenLabs: Character limits apply
- DeepSeek: Token limits per request

### Optimization Tips
1. Compress audio before sending to API
2. Cache AI responses for common phrases
3. Batch pronunciation analysis requests
4. Use streaming where possible to reduce perceived latency

## User Experience Guidelines

### Recording Best Practices
- Clear, quiet environment
- Speak 6-12 inches from microphone
- Natural speaking pace
- Complete thoughts before stopping

### Feedback Timing
- Immediate visual feedback during recording
- Processing indicator while analyzing
- Quick display of AI response (<3 seconds ideal)
- Detailed feedback available on demand

### Error Handling
- Graceful microphone permission denial
- Network error recovery
- Audio processing failure fallbacks
- Clear error messages to user

## Future Enhancements

1. **Multi-Turn Scenarios**
   - Guided conversation paths
   - Role-playing exercises
   - Topic-specific dialogues

2. **Gamification**
   - Pronunciation accuracy challenges
   - Daily speaking goals
   - Achievement badges

3. **Social Features**
   - Share conversation highlights
   - Compare progress with friends
   - Community challenges

4. **Mobile App**
   - Native iOS/Android apps
   - Push notification reminders
   - Offline practice mode

5. **Advanced Analytics**
   - Progress tracking over time
   - Weak area identification
   - Personalized practice recommendations
