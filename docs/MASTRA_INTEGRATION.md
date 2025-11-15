# Mastra + DeepSeek Integration Guide

This document outlines how to integrate Mastra agents with DeepSeek models for Dao's AI-powered Mandarin learning features.

## Prerequisites

- Mastra package installed locally (via Cursor or your IDE)
- DeepSeek API access (chat and reasoner models)
- Environment variables configured

## Installation

### 1. Install Mastra

\`\`\`bash
npm install @mastra/core
# or if Mastra has a different package name, adjust accordingly
\`\`\`

### 2. Set Environment Variables

Add these to your Vercel project or `.env.local`:

\`\`\`env
# DeepSeek API
DEEPSEEK_API_KEY=your_deepseek_chat_api_key
DEEPSEEK_REASONER_API_KEY=your_deepseek_reasoner_api_key

# ElevenLabs
ELEVENLABS_API_KEY=your_elevenlabs_api_key

# SpeechSuper
SPEECHSUPER_API_KEY=your_speechsuper_api_key

# Optional: Specific voice IDs for different styles
ELEVENLABS_VOICE_FORMAL=voice_id_here
ELEVENLABS_VOICE_CASUAL=voice_id_here
ELEVENLABS_VOICE_AUNTIE=voice_id_here
\`\`\`

## Mastra Agent Configuration

### Chat Agent (DeepSeek-chat)

Create a Mastra agent for conversational AI:

\`\`\`typescript
// lib/mastra/chat-agent.ts
import { MastraAgent } from '@mastra/core'; // adjust import based on actual package

export function createChatAgent(userLevel: string, speakingStyle: string) {
  return new MastraAgent({
    model: 'deepseek-chat',
    apiKey: process.env.DEEPSEEK_API_KEY,
    systemPrompt: `你是一位专业的中文老师，专门教授北京口音的普通话。

Teaching Context:
- Student Level: ${userLevel}
- Speaking Style: ${speakingStyle}
- Accent Focus: Beijing (标准普通话 with 儿化音)

Guidelines:
1. Always respond in Mandarin Chinese with pinyin annotations
2. Adapt your language complexity to the student's level
3. Use the specified speaking style (formal, casual, auntie, uncle, teen, business)
4. Correct pronunciation mistakes gently with examples
5. Provide cultural context when appropriate
6. Encourage natural, authentic Beijing speech patterns
7. Use 儿化音 (erhua) appropriately based on speaking style

Response Format:
- Chinese text with pinyin
- English translation
- Cultural notes if relevant
- Pronunciation tips if needed`,
    temperature: 0.7,
    maxTokens: 500,
  });
}
\`\`\`

### Reasoning Agent (DeepSeek-reasoner)

Create a reasoning agent for progress analysis:

\`\`\`typescript
// lib/mastra/reasoning-agent.ts
import { MastraAgent } from '@mastra/core';

export function createReasoningAgent() {
  return new MastraAgent({
    model: 'deepseek-reasoner',
    apiKey: process.env.DEEPSEEK_REASONER_API_KEY,
    systemPrompt: `You are an expert in language learning analytics, specializing in Mandarin Chinese acquisition.

Your role:
1. Analyze learner progress data (lessons completed, pronunciation scores, practice frequency)
2. Identify patterns in learning strengths and weaknesses
3. Recommend personalized next steps
4. Assess tone accuracy trends
5. Evaluate speaking style proficiency across formal/casual/business contexts

Provide actionable, specific recommendations based on data patterns.`,
    temperature: 0.3, // Lower temperature for more consistent analysis
    maxTokens: 1000,
  });
}
\`\`\`

## Usage in API Routes

### Chat Endpoint

Replace the TODO in `app/api/ai/chat/route.ts`:

\`\`\`typescript
import { createChatAgent } from '@/lib/mastra/chat-agent';

// Inside POST handler:
const agent = createChatAgent(context.userLevel, context.speakingStyle);
const response = await agent.chat(message, {
  conversationHistory: context.conversationHistory,
});

return NextResponse.json({
  success: true,
  data: {
    message: response.text,
    translation: response.metadata.translation,
    audioKey: null, // Generate via ElevenLabs
    feedback: response.metadata.feedback,
  },
});
\`\`\`

### Analysis Endpoint

Replace the TODO in `app/api/ai/analyze/route.ts`:

\`\`\`typescript
import { createReasoningAgent } from '@/lib/mastra/reasoning-agent';

// Inside POST handler:
const reasoner = createReasoningAgent();
const analysis = await reasoner.analyze({
  userData: {
    profile,
    progressData,
    recentSessions,
  },
  analysisType,
});

return NextResponse.json({
  success: true,
  data: analysis,
});
\`\`\`

## ElevenLabs Voice Selection

For authentic Beijing accents, choose ElevenLabs voices with these characteristics:
- Language: Chinese (Mandarin)
- Accent: Northern/Beijing if available
- Voice characteristics: Clear, standard pronunciation

Create different voice profiles for speaking styles:
- **Formal/Business**: Professional, measured tone
- **Casual**: Friendly, relaxed
- **Auntie/Uncle**: Warm, slightly older voice
- **Teen**: Young, energetic

## Testing

1. Test chat endpoint: `POST /api/ai/chat`
2. Test analysis endpoint: `POST /api/ai/analyze`
3. Test voice generation: `POST /api/voice/generate`
4. Test pronunciation analysis: `POST /api/pronunciation/analyze`

## Mastra Agent Workflows

For advanced features, create Mastra workflows:

1. **Adaptive Conversation Flow**
   - User speaks → Transcribe → Analyze tone → Generate response → Synthesize audio
   
2. **Progress Assessment Flow**
   - Fetch user data → Analyze patterns → Generate recommendations → Update user level

3. **Real-time Correction Flow**
   - Detect mistake → Provide correction → Offer alternative expressions → Track improvement

## Next Steps

1. Install Mastra package in your development environment
2. Configure API keys in Vercel project settings
3. Implement the chat and reasoning agents
4. Test with real conversations
5. Fine-tune system prompts based on user feedback
6. Set up monitoring for API usage and costs

## Resources

- Mastra documentation: [Add link when available]
- DeepSeek API docs: https://platform.deepseek.com/docs
- ElevenLabs API docs: https://elevenlabs.io/docs
- SpeechSuper API docs: https://docs.speechsuper.com
