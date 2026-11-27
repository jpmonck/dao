# Quick Start Guide

Get your Mandarin learning app up and running in 5 minutes!

## Step 1: Get API Keys

### DeepSeek (Required for AI Chat)
1. Go to https://platform.deepseek.com
2. Sign up / Log in
3. Create API key
4. Copy to `.env.local` as `DEEPSEEK_API_KEY`

### TTS Provider (Choose One)

**Option A: ElevenLabs**
1. Go to https://elevenlabs.io
2. Sign up
3. Get API key → `ELEVENLABS_API_KEY`
4. Find Chinese voice IDs → `ELEVENLABS_VOICE_CASUAL`, etc.

**Option B: Azure Speech (Free tier available)**
1. Go to https://azure.microsoft.com/services/cognitive-services/speech-services/
2. Create resource
3. Get key → `AZURE_SPEECH_KEY`
4. Get region → `AZURE_SPEECH_REGION` (e.g., `eastus`)

### Pronunciation Analysis (Required for feedback)

**Azure Speech** (same as TTS Option B)
- Use the same `AZURE_SPEECH_KEY` and `AZURE_SPEECH_REGION`

## Step 2: Configure Environment

Create `.env.local` in project root:

```env
DEEPSEEK_API_KEY=sk-...
DEEPSEEK_REASONER_API_KEY=sk-...  # Can be same as above

# Choose one TTS option:
ELEVENLABS_API_KEY=...  # OR
AZURE_SPEECH_KEY=...
AZURE_SPEECH_REGION=eastus

# Optional: Voice IDs (if using ElevenLabs)
ELEVENLABS_VOICE_CASUAL=voice_id_here
```

## Step 3: Install & Run

```bash
pnpm install
pnpm dev
```

Visit http://localhost:3000

## Step 4: Test the Integration

### Test Chat
```bash
curl -X POST http://localhost:3000/api/ai/chat \
  -H "Content-Type: application/json" \
  -d '{
    "message": "你好",
    "context": {
      "userLevel": "beginner",
      "speakingStyle": "casual"
    }
  }'
```

### Test TTS
```bash
curl -X POST http://localhost:3000/api/voice/generate \
  -H "Content-Type: application/json" \
  -d '{
    "text": "你好，很高兴认识你",
    "speakingStyle": "casual"
  }'
```

## Troubleshooting

**"API key not found"**
- Make sure `.env.local` is in the root directory
- Restart dev server after adding keys

**"No TTS provider configured"**
- Add either `ELEVENLABS_API_KEY` or `AZURE_SPEECH_KEY`

**"Unauthorized"**
- Make sure you're logged in to the app
- Check Supabase authentication

## Next Steps

1. ✅ API keys configured
2. ✅ Test endpoints working
3. ⏳ Integrate with frontend conversation interface
4. ⏳ Add audio playback in UI
5. ⏳ Implement pronunciation feedback display

For detailed setup, see [SETUP_GUIDE.md](./SETUP_GUIDE.md)

