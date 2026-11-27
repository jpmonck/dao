# Setup Guide - Dao Mandarin Learning App

This guide will help you set up the complete AI-powered Mandarin learning platform with DeepSeek, TTS, and pronunciation analysis.

## Prerequisites

- Node.js 18+ and pnpm (or npm/yarn)
- Supabase account (already configured)
- API keys for:
  - DeepSeek (required for AI chat)
  - ElevenLabs OR Azure Speech Services (for TTS)
  - Azure Speech Services (for pronunciation analysis)

## Installation

1. **Install dependencies:**
   ```bash
   pnpm install
   ```

2. **Set up environment variables:**
   
   Create a `.env.local` file in the root directory with the following:

   ```env
   # DeepSeek API Configuration
   DEEPSEEK_API_KEY=your_deepseek_api_key_here
   DEEPSEEK_REASONER_API_KEY=your_deepseek_reasoner_api_key_here

   # ElevenLabs TTS Configuration (Optional - can use Azure instead)
   ELEVENLABS_API_KEY=your_elevenlabs_api_key_here
   ELEVENLABS_VOICE_FORMAL=voice_id_for_formal_style
   ELEVENLABS_VOICE_CASUAL=voice_id_for_casual_style
   ELEVENLABS_VOICE_AUNTIE=voice_id_for_auntie_style
   ELEVENLABS_VOICE_UNCLE=voice_id_for_uncle_style
   ELEVENLABS_VOICE_TEEN=voice_id_for_teen_style
   ELEVENLABS_VOICE_BUSINESS=voice_id_for_business_style

   # Azure Speech Services Configuration
   AZURE_SPEECH_KEY=your_azure_speech_key_here
   AZURE_SPEECH_REGION=eastus

   # Provider Selection (optional)
   TTS_PROVIDER=elevenlabs  # or 'azure'
   PRONUNCIATION_PROVIDER=azure  # or 'speechsuper'
   ```

## Getting API Keys

### DeepSeek API

1. Visit https://platform.deepseek.com
2. Sign up or log in
3. Navigate to API Keys section
4. Create a new API key
5. Copy the key to `DEEPSEEK_API_KEY`
6. For reasoning agent, you can use the same key or create a separate one

### ElevenLabs TTS

1. Visit https://elevenlabs.io
2. Sign up for an account
3. Go to your profile → API Keys
4. Create a new API key
5. Copy to `ELEVENLABS_API_KEY`
6. To get voice IDs:
   - Go to Voice Library
   - Select a Chinese/Mandarin voice
   - Copy the Voice ID from the URL or settings
   - Assign to the appropriate `ELEVENLABS_VOICE_*` variable

### Azure Speech Services

1. Visit https://azure.microsoft.com/services/cognitive-services/speech-services/
2. Create an Azure account (free tier available)
3. Create a Speech Services resource
4. Go to Keys and Endpoint
5. Copy Key 1 to `AZURE_SPEECH_KEY`
6. Copy the region (e.g., `eastus`) to `AZURE_SPEECH_REGION`

## Architecture Overview

### Mastra Agent Framework

The custom Mastra framework (`lib/mastra/`) provides:

- **Base Agent**: Abstract agent class for extensibility
- **DeepSeek Agent**: Implementation for DeepSeek API
- **Chat Agent**: Factory for conversational AI agents
- **Reasoning Agent**: Factory for progress analysis agents

### TTS Providers

Two TTS providers are supported:

1. **ElevenLabs**: High-quality, natural-sounding voices
2. **Azure Speech**: Excellent Mandarin support with neural voices

The system automatically falls back if one provider fails.

### Pronunciation Analysis

Currently supports:
- **Azure Speech Services**: Comprehensive pronunciation assessment with tone accuracy

Future support:
- **SpeechSuper**: Specialized Mandarin pronunciation analysis

## API Endpoints

### `/api/ai/chat`

Conversational AI endpoint using DeepSeek-chat.

**Request:**
```json
{
  "message": "你好",
  "context": {
    "userLevel": "beginner",
    "speakingStyle": "casual",
    "conversationHistory": []
  }
}
```

**Response:**
```json
{
  "success": true,
  "data": {
    "message": "你好！今天学什么？(Nǐ hǎo! Jīntiān xué shénme?)",
    "translation": "Hello! What are we learning today?",
    "audioKey": null,
    "feedback": {
      "suggestions": [],
      "corrections": []
    }
  }
}
```

### `/api/ai/analyze`

Progress analysis using DeepSeek-reasoner.

**Request:**
```json
{
  "analysisType": "progress"
}
```

### `/api/voice/generate`

Generate speech from Chinese text.

**Request:**
```json
{
  "text": "你好，很高兴认识你",
  "speakingStyle": "casual",
  "voiceId": "optional_voice_id"
}
```

**Response:**
```json
{
  "success": true,
  "data": {
    "audioUrl": "data:audio/mpeg;base64,...",
    "text": "你好，很高兴认识你",
    "speakingStyle": "casual",
    "duration": 2.5,
    "provider": "elevenlabs"
  }
}
```

### `/api/pronunciation/analyze`

Analyze user pronunciation.

**Request:**
```json
{
  "audioData": "base64_encoded_audio",
  "referenceText": "你好",
  "analysisType": "overall"
}
```

## Development

1. **Start development server:**
   ```bash
   pnpm dev
   ```

2. **Test endpoints:**
   - Use Postman, curl, or the frontend interface
   - Check console logs for debugging information

3. **Common Issues:**
   - **API key not found**: Make sure `.env.local` is in the root directory
   - **CORS errors**: Ensure you're testing from the same origin
   - **Audio generation fails**: Check that at least one TTS provider is configured

## Production Deployment

### Vercel

1. Add environment variables in Vercel dashboard
2. Deploy from GitHub
3. Ensure all API keys are set in production environment

### Storage for Audio Files

Currently, audio is returned as base64 data URLs. For production, implement storage:

**Options:**
- Vercel Blob Storage
- Supabase Storage
- AWS S3
- Cloudflare R2

Update `lib/tts/elevenlabs.ts` and `lib/tts/azure-speech.ts` to upload audio files.

## Next Steps

1. ✅ Set up API keys
2. ✅ Test chat endpoint
3. ✅ Test TTS generation
4. ✅ Test pronunciation analysis
5. ⏳ Implement audio storage
6. ⏳ Add Azure Speech SDK for better pronunciation assessment
7. ⏳ Integrate Tsinghua content
8. ⏳ Add real-time streaming support

## Support

For issues or questions:
- Check API documentation in `/docs/API_REFERENCE.md`
- Review Mastra integration guide in `/docs/MASTRA_INTEGRATION.md`
- Check voice conversation guide in `/docs/VOICE_CONVERSATION_GUIDE.md`

