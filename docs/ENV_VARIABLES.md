# Environment Variables Reference

Complete list of all environment variables needed for the Dao Mandarin Learning App.

## Required Variables

### DeepSeek API (Required for AI Chat)

```env
# Get from: https://platform.deepseek.com
# Required for conversational AI
DEEPSEEK_API_KEY=sk-your_deepseek_api_key_here

# Optional: Separate key for reasoning agent
# Can use the same as DEEPSEEK_API_KEY if you prefer
DEEPSEEK_REASONER_API_KEY=sk-your_deepseek_reasoner_key_here
```

**How to get:**
1. Visit https://platform.deepseek.com
2. Sign up or log in
3. Go to API Keys section
4. Create a new API key
5. Copy the key (starts with `sk-`)

---

## TTS (Text-to-Speech) - Choose ONE Provider

### Option 1: ElevenLabs (Recommended for Quality)

```env
# Get from: https://elevenlabs.io
ELEVENLABS_API_KEY=your_elevenlabs_api_key_here

# Optional: Voice IDs for different speaking styles
# Find these in your ElevenLabs dashboard → Voice Library
# Select Chinese/Mandarin voices and copy their Voice IDs
ELEVENLABS_VOICE_FORMAL=voice_id_for_formal_style
ELEVENLABS_VOICE_CASUAL=voice_id_for_casual_style
ELEVENLABS_VOICE_AUNTIE=voice_id_for_auntie_style
ELEVENLABS_VOICE_UNCLE=voice_id_for_uncle_style
ELEVENLABS_VOICE_TEEN=voice_id_for_teen_style
ELEVENLABS_VOICE_BUSINESS=voice_id_for_business_style
```

**How to get:**
1. Visit https://elevenlabs.io
2. Sign up for an account
3. Go to Profile → API Keys
4. Create a new API key
5. For voice IDs: Go to Voice Library → Select a Chinese voice → Copy the Voice ID

### Option 2: Azure Speech Services (Free Tier Available)

```env
# Get from: https://azure.microsoft.com/services/cognitive-services/speech-services/
AZURE_SPEECH_KEY=your_azure_speech_key_here
AZURE_SPEECH_REGION=eastus
```

**How to get:**
1. Visit https://azure.microsoft.com/services/cognitive-services/speech-services/
2. Create an Azure account (free tier available)
3. Create a Speech Services resource
4. Go to Keys and Endpoint
5. Copy Key 1 → `AZURE_SPEECH_KEY`
6. Copy Region (e.g., `eastus`) → `AZURE_SPEECH_REGION`

**Note:** Azure can be used for BOTH TTS and pronunciation analysis!

---

## Pronunciation Analysis (Required for Feedback)

### Azure Speech Services (Recommended)

```env
# Same as TTS Option 2 above
AZURE_SPEECH_KEY=your_azure_speech_key_here
AZURE_SPEECH_REGION=eastus
```

### Alternative: SpeechSuper (Future Support)

```env
# Get from: https://www.speechsuper.com
SPEECHSUPER_API_KEY=your_speechsuper_api_key_here
```

---

## Optional Configuration

### Provider Selection

```env
# Which TTS provider to use (if both are configured)
# Options: 'elevenlabs' or 'azure'
# Defaults to 'elevenlabs' if both are available
TTS_PROVIDER=elevenlabs

# Which pronunciation provider to use
# Options: 'azure' or 'speechsuper'
# Defaults to 'azure' if available
PRONUNCIATION_PROVIDER=azure
```

---

## Complete `.env.local` Template

Copy this template and fill in your keys:

```env
# ============================================
# DEEPSEEK API (REQUIRED)
# ============================================
# Get from: https://platform.deepseek.com
DEEPSEEK_API_KEY=sk-your_key_here
DEEPSEEK_REASONER_API_KEY=sk-your_key_here

# ============================================
# TTS PROVIDER (CHOOSE ONE)
# ============================================

# Option 1: ElevenLabs
ELEVENLABS_API_KEY=your_elevenlabs_key_here
ELEVENLABS_VOICE_CASUAL=voice_id_here
ELEVENLABS_VOICE_FORMAL=voice_id_here
ELEVENLABS_VOICE_AUNTIE=voice_id_here
ELEVENLABS_VOICE_UNCLE=voice_id_here
ELEVENLABS_VOICE_TEEN=voice_id_here
ELEVENLABS_VOICE_BUSINESS=voice_id_here

# Option 2: Azure Speech (can also be used for pronunciation)
AZURE_SPEECH_KEY=your_azure_key_here
AZURE_SPEECH_REGION=eastus

# ============================================
# PRONUNCIATION ANALYSIS (REQUIRED)
# ============================================
# Use Azure Speech (same as TTS Option 2) OR SpeechSuper
AZURE_SPEECH_KEY=your_azure_key_here
AZURE_SPEECH_REGION=eastus
# OR
# SPEECHSUPER_API_KEY=your_speechsuper_key_here

# ============================================
# OPTIONAL: PROVIDER SELECTION
# ============================================
TTS_PROVIDER=elevenlabs
PRONUNCIATION_PROVIDER=azure
```

---

## Minimum Required Setup

For the app to work, you need at minimum:

```env
# 1. DeepSeek for AI chat (REQUIRED)
DEEPSEEK_API_KEY=sk-...

# 2. One TTS provider (REQUIRED)
ELEVENLABS_API_KEY=...  # OR
AZURE_SPEECH_KEY=...
AZURE_SPEECH_REGION=eastus

# 3. Pronunciation provider (REQUIRED for feedback)
AZURE_SPEECH_KEY=...  # Same as TTS if using Azure
AZURE_SPEECH_REGION=eastus
```

**Recommended Minimum:**
- `DEEPSEEK_API_KEY` - For AI conversations
- `AZURE_SPEECH_KEY` + `AZURE_SPEECH_REGION` - For both TTS and pronunciation (covers everything!)

---

## Cost Estimates

### DeepSeek
- Pay-as-you-go pricing
- Very affordable compared to OpenAI
- Check current rates at https://platform.deepseek.com/pricing

### ElevenLabs
- Free tier: 10,000 characters/month
- Paid plans start at $5/month
- Check pricing at https://elevenlabs.io/pricing

### Azure Speech Services
- **Free tier**: 5 hours TTS + 5 hours STT per month
- Perfect for development and testing!
- Paid plans start at $1 per 1M characters
- Check pricing at Azure portal

**Recommendation:** Start with Azure Speech (free tier) for both TTS and pronunciation, then add ElevenLabs later if you want higher quality voices.

---

## Verification

After adding your keys, verify they work:

1. **Check DeepSeek:**
   ```bash
   curl -X POST http://localhost:3000/api/ai/chat \
     -H "Content-Type: application/json" \
     -d '{"message":"你好","context":{"userLevel":"beginner","speakingStyle":"casual"}}'
   ```

2. **Check TTS:**
   ```bash
   curl -X POST http://localhost:3000/api/voice/generate \
     -H "Content-Type: application/json" \
     -d '{"text":"你好","speakingStyle":"casual"}'
   ```

3. **Check Console:**
   - Look for any error messages
   - Check that API calls are successful

---

## Security Notes

⚠️ **Never commit `.env.local` to git!**
- It's already in `.gitignore`
- Keep your API keys secret
- Use different keys for development and production
- Rotate keys if compromised

---

## Need Help?

- **DeepSeek Issues:** Check https://platform.deepseek.com/docs
- **ElevenLabs Issues:** Check https://elevenlabs.io/docs
- **Azure Issues:** Check Azure Speech Services documentation
- **App Issues:** See [SETUP_GUIDE.md](./SETUP_GUIDE.md) or [QUICK_START.md](./QUICK_START.md)

