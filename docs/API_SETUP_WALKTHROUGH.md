# Complete API Setup Walkthrough

Step-by-step guide to get all API keys for your Dao Mandarin Learning App.

---

## 🎯 Quick Overview

You need 3 types of services:
1. **DeepSeek** - For AI conversations (REQUIRED)
2. **TTS Provider** - ElevenLabs OR Azure Speech (REQUIRED)
3. **Pronunciation Analysis** - Azure Speech (REQUIRED)

**Recommended:** Use Azure Speech for both TTS and pronunciation (covers 2 needs with 1 service!)

---

## Step 1: DeepSeek API Setup

### Why You Need It
- Powers the conversational AI
- Provides Beijing-accent focused Mandarin teaching
- Handles progress analysis

### Setup Steps

1. **Visit DeepSeek Platform**
   - Go to: https://platform.deepseek.com
   - Click "Sign Up" or "Log In"

2. **Create Account**
   - Use email or social login
   - Verify your email if required

3. **Navigate to API Keys**
   - Once logged in, look for "API Keys" or "API" in the menu
   - Or go directly to: https://platform.deepseek.com/api_keys

4. **Create API Key**
   - Click "Create API Key" or "New Key"
   - Give it a name (e.g., "Dao Mandarin App")
   - Copy the key immediately (starts with `sk-`)
   - ⚠️ **You won't be able to see it again!**

5. **Add to `.env.local`**
   ```env
   DEEPSEEK_API_KEY=sk-your_actual_key_here
   DEEPSEEK_REASONER_API_KEY=sk-your_actual_key_here
   ```
   (You can use the same key for both, or create separate keys)

6. **Check Pricing**
   - DeepSeek is very affordable
   - Check current rates at: https://platform.deepseek.com/pricing
   - Usually much cheaper than OpenAI

**✅ Done!** Your AI chat will now work.

---

## Step 2: Azure Speech Services Setup

### Why You Need It
- **TTS (Text-to-Speech)**: Makes the AI speak Mandarin
- **Pronunciation Analysis**: Analyzes user's pronunciation and gives feedback
- **Free Tier Available**: 5 hours/month free!

### Setup Steps

1. **Create Azure Account** (if you don't have one)
   - Go to: https://azure.microsoft.com/free/
   - Click "Start free"
   - Sign up with email or Microsoft account
   - You'll need a credit card (won't be charged for free tier)

2. **Create Speech Services Resource**
   - Go to Azure Portal: https://portal.azure.com
   - Click "Create a resource" (top left)
   - Search for "Speech Services"
   - Click "Create"

3. **Configure Resource**
   - **Subscription**: Choose your subscription (free tier available)
   - **Resource Group**: Create new or use existing
   - **Region**: Choose closest to you (e.g., `East US`, `West Europe`)
     - ⚠️ **Remember this region name!** (e.g., `eastus`)
   - **Name**: Give it a name (e.g., "dao-speech-services")
   - **Pricing Tier**: Choose "Free F0" (5 hours/month free)
   - Click "Review + create"
   - Click "Create"

4. **Get Your Keys**
   - Wait for deployment (takes ~1 minute)
   - Click "Go to resource"
   - In the left menu, click "Keys and Endpoint"
   - You'll see:
     - **Key 1**: Copy this → `AZURE_SPEECH_KEY`
     - **Key 2**: Backup key (optional)
     - **Location/Region**: Copy this → `AZURE_SPEECH_REGION`
       - Format: `eastus`, `westeurope`, etc. (no spaces, lowercase)

5. **Add to `.env.local`**
   ```env
   AZURE_SPEECH_KEY=your_azure_key_1_here
   AZURE_SPEECH_REGION=eastus
   ```
   (Replace `eastus` with your actual region)

6. **Test Free Tier Limits**
   - Free tier: 5 hours TTS + 5 hours STT per month
   - Perfect for development!
   - Upgrade later if needed

**✅ Done!** You now have both TTS and pronunciation analysis!

---

## Step 3: ElevenLabs Setup (Optional - Alternative to Azure)

### Why You Might Want It
- Higher quality voices
- More voice options
- Better for production

### Setup Steps

1. **Create ElevenLabs Account**
   - Go to: https://elevenlabs.io
   - Click "Sign Up"
   - Use email or social login

2. **Get API Key**
   - Once logged in, click your profile icon (top right)
   - Go to "Profile" → "API Keys"
   - Click "Create API Key"
   - Give it a name (e.g., "Dao App")
   - Copy the key immediately

3. **Find Chinese Voice IDs**
   - Go to "Voice Library" in the menu
   - Filter by language: "Chinese" or "Mandarin"
   - Click on voices you like
   - Copy the Voice ID from the URL or settings
   - Example Voice IDs you might want:
     - Casual/Friendly voice
     - Formal/Business voice
     - Warm/Auntie voice
     - Male/Uncle voice

4. **Add to `.env.local`**
   ```env
   ELEVENLABS_API_KEY=your_elevenlabs_key_here
   ELEVENLABS_VOICE_CASUAL=voice_id_for_casual
   ELEVENLABS_VOICE_FORMAL=voice_id_for_formal
   ELEVENLABS_VOICE_AUNTIE=voice_id_for_auntie
   ELEVENLABS_VOICE_UNCLE=voice_id_for_uncle
   ELEVENLABS_VOICE_TEEN=voice_id_for_teen
   ELEVENLABS_VOICE_BUSINESS=voice_id_for_business
   ```

5. **Check Pricing**
   - Free tier: 10,000 characters/month
   - Paid: Starts at $5/month
   - See: https://elevenlabs.io/pricing

**✅ Done!** You now have ElevenLabs as an alternative TTS option.

---

## Step 4: Create Your `.env.local` File

1. **Create the file**
   - In your project root (`/Users/jp/dao/`)
   - Create a file named `.env.local`
   - ⚠️ Make sure it starts with a dot!

2. **Add all your keys**

   **Minimum Setup (Recommended):**
   ```env
   # DeepSeek - Required for AI chat
   DEEPSEEK_API_KEY=sk-your_actual_deepseek_key
   DEEPSEEK_REASONER_API_KEY=sk-your_actual_deepseek_key

   # Azure Speech - Covers both TTS and pronunciation
   AZURE_SPEECH_KEY=your_actual_azure_key
   AZURE_SPEECH_REGION=eastus
   ```

   **Full Setup (With ElevenLabs):**
   ```env
   # DeepSeek - Required for AI chat
   DEEPSEEK_API_KEY=sk-your_actual_deepseek_key
   DEEPSEEK_REASONER_API_KEY=sk-your_actual_deepseek_key

   # Azure Speech - For pronunciation analysis
   AZURE_SPEECH_KEY=your_actual_azure_key
   AZURE_SPEECH_REGION=eastus

   # ElevenLabs - Alternative TTS (optional)
   ELEVENLABS_API_KEY=your_actual_elevenlabs_key
   ELEVENLABS_VOICE_CASUAL=voice_id_here
   ELEVENLABS_VOICE_FORMAL=voice_id_here
   ELEVENLABS_VOICE_AUNTIE=voice_id_here
   ELEVENLABS_VOICE_UNCLE=voice_id_here
   ELEVENLABS_VOICE_TEEN=voice_id_here
   ELEVENLABS_VOICE_BUSINESS=voice_id_here

   # Optional: Provider selection
   TTS_PROVIDER=elevenlabs
   PRONUNCIATION_PROVIDER=azure
   ```

3. **Save the file**
   - Make sure it's saved as `.env.local` (not `.env.local.txt`)

4. **Verify it's ignored by git**
   - Check that `.env.local` is in `.gitignore`
   - Never commit this file!

---

## Step 5: Test Your Setup

### Test DeepSeek

1. **Start your dev server** (if not running):
   ```bash
   pnpm dev
   ```

2. **Test the chat endpoint**:
   ```bash
   curl -X POST http://localhost:3000/api/ai/chat \
     -H "Content-Type: application/json" \
     -H "Cookie: your_auth_cookie" \
     -d '{
       "message": "你好",
       "context": {
         "userLevel": "beginner",
         "speakingStyle": "casual"
       }
     }'
   ```

   Or test from your browser's console (if logged in):
   ```javascript
   fetch('/api/ai/chat', {
     method: 'POST',
     headers: { 'Content-Type': 'application/json' },
     body: JSON.stringify({
       message: '你好',
       context: { userLevel: 'beginner', speakingStyle: 'casual' }
     })
   }).then(r => r.json()).then(console.log)
   ```

3. **Expected Response**:
   ```json
   {
     "success": true,
     "data": {
       "message": "你好！...",
       "translation": "Hello!...",
       ...
     }
   }
   ```

### Test TTS

```bash
curl -X POST http://localhost:3000/api/voice/generate \
  -H "Content-Type: application/json" \
  -H "Cookie: your_auth_cookie" \
  -d '{
    "text": "你好，很高兴认识你",
    "speakingStyle": "casual"
  }'
```

**Expected**: Returns audio as base64 data URL

### Test Pronunciation Analysis

```bash
curl -X POST http://localhost:3000/api/pronunciation/analyze \
  -H "Content-Type: application/json" \
  -H "Cookie: your_auth_cookie" \
  -d '{
    "audioData": "base64_encoded_audio_here",
    "referenceText": "你好"
  }'
```

---

## Troubleshooting

### "API key not found" Error

**Problem**: App says API key is missing

**Solutions**:
1. Check `.env.local` is in project root (not in a subfolder)
2. Make sure file name is exactly `.env.local` (not `.env.local.txt`)
3. Restart your dev server after adding keys
4. Check for typos in variable names (case-sensitive!)
5. Make sure there are no spaces around the `=` sign

### "Unauthorized" Error

**Problem**: API returns 401 Unauthorized

**Solutions**:
1. Check your API key is correct (no extra spaces)
2. For DeepSeek: Make sure key starts with `sk-`
3. For Azure: Verify you copied Key 1 correctly
4. Check if your API key has expired or been revoked
5. Verify you're using the correct region for Azure

### "No TTS provider configured"

**Problem**: TTS endpoint fails

**Solutions**:
1. Make sure you have either `ELEVENLABS_API_KEY` OR `AZURE_SPEECH_KEY`
2. For Azure: Make sure `AZURE_SPEECH_REGION` is set
3. Check for typos in variable names
4. Restart dev server

### Azure Region Format

**Problem**: Azure region not working

**Solutions**:
- Use lowercase, no spaces: `eastus`, `westeurope`, `southeastasia`
- Find correct format in Azure Portal → Keys and Endpoint → Location
- Common regions:
  - `eastus` (East US)
  - `westus2` (West US 2)
  - `westeurope` (West Europe)
  - `southeastasia` (Southeast Asia)

### DeepSeek Key Format

**Problem**: DeepSeek key not working

**Solutions**:
- Should start with `sk-`
- Usually 40+ characters long
- No spaces or line breaks
- Make sure you copied the full key

---

## Cost Summary

### Development (Free Tier)

- **DeepSeek**: Pay-as-you-go (very cheap, ~$0.14 per 1M tokens)
- **Azure Speech**: FREE (5 hours/month)
- **Total**: ~$0-5/month for development

### Production Estimates

- **DeepSeek**: ~$10-50/month (depending on usage)
- **Azure Speech**: ~$1 per 1M characters (or free tier)
- **ElevenLabs**: $5-22/month (depending on plan)
- **Total**: ~$15-75/month for moderate usage

---

## Security Checklist

- ✅ `.env.local` is in `.gitignore`
- ✅ Never commit API keys to git
- ✅ Use different keys for dev/prod
- ✅ Rotate keys periodically
- ✅ Don't share keys publicly
- ✅ Use environment variables in production (Vercel, etc.)

---

## Next Steps After Setup

1. ✅ All API keys configured
2. ✅ Test endpoints working
3. ⏳ Integrate with frontend
4. ⏳ Add audio playback UI
5. ⏳ Implement pronunciation feedback display
6. ⏳ Add error handling in UI
7. ⏳ Set up production environment variables

---

## Need More Help?

- **DeepSeek Docs**: https://platform.deepseek.com/docs
- **Azure Speech Docs**: https://learn.microsoft.com/azure/cognitive-services/speech-service/
- **ElevenLabs Docs**: https://elevenlabs.io/docs
- **App Setup Guide**: See [SETUP_GUIDE.md](./SETUP_GUIDE.md)

---

## Quick Reference Card

**Minimum Required:**
```env
DEEPSEEK_API_KEY=sk-...
AZURE_SPEECH_KEY=...
AZURE_SPEECH_REGION=eastus
```

**All Services:**
```env
DEEPSEEK_API_KEY=sk-...
DEEPSEEK_REASONER_API_KEY=sk-...
AZURE_SPEECH_KEY=...
AZURE_SPEECH_REGION=eastus
ELEVENLABS_API_KEY=...
ELEVENLABS_VOICE_CASUAL=...
# ... more voice IDs
```

**File Location:** `/Users/jp/dao/.env.local`

---

Good luck! 🚀 Your Mandarin learning app is ready to go!

