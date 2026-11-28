> **Superseded (2026-11-28).** Kept for history. The current plan is
> [`MASTER_PLAN.md`](MASTER_PLAN.md).

# Next Steps - Building on DeepSeek Setup

Great! You have DeepSeek configured. Let's build on that and get everything working.

## ✅ What You Have

- ✅ DeepSeek API configured
- ✅ AI chat endpoint ready
- ✅ Conversation interface ready

## 🎯 What's Next

### Step 1: Test DeepSeek Integration

1. **Start your dev server** (if not running):
   ```bash
   pnpm dev
   ```

2. **Test the chat endpoint**:
   - Go to http://localhost:3000
   - Log in
   - Navigate to the conversation page
   - Try speaking or typing "你好"
   - You should get a response from DeepSeek!

3. **Or test via script**:
   ```bash
   ./scripts/test-api.sh
   ```

### Step 2: Add TTS (Text-to-Speech)

You need TTS so the AI can **speak** Mandarin to users. Choose one:

#### Option A: Azure Speech (Recommended - Free Tier!)

**Why Azure?**
- ✅ Free tier: 5 hours/month
- ✅ Works for both TTS AND pronunciation
- ✅ Excellent Mandarin support
- ✅ Easy setup

**Quick Setup:**
1. Go to: https://portal.azure.com
2. Create a Speech Services resource (Free F0 tier)
3. Copy Key 1 → `AZURE_SPEECH_KEY`
4. Copy Region (e.g., `eastus`) → `AZURE_SPEECH_REGION`

Add to `.env.local`:
```env
AZURE_SPEECH_KEY=your_azure_key_here
AZURE_SPEECH_REGION=eastus
```

#### Option B: ElevenLabs (Higher Quality)

**Why ElevenLabs?**
- ✅ Higher quality voices
- ✅ More voice options
- ⚠️ Paid (free tier: 10k characters/month)

**Quick Setup:**
1. Go to: https://elevenlabs.io
2. Sign up → Get API key
3. Find Chinese voice IDs in Voice Library

Add to `.env.local`:
```env
ELEVENLABS_API_KEY=your_key_here
ELEVENLABS_VOICE_CASUAL=voice_id_here
# ... more voice IDs
```

### Step 3: Add Pronunciation Analysis

**Required for:** Giving users feedback on their pronunciation

**Use Azure Speech** (same as TTS Option A above):
- Same keys work for both!
- Just add the keys from Step 2

### Step 4: Enhance the Conversation Interface

Once TTS is set up, we can add:

1. **Audio Playback**
   - Play AI responses as audio
   - Button to replay
   - Visual waveform

2. **Pronunciation Feedback**
   - Show scores after user speaks
   - Character-level feedback
   - Tone accuracy visualization

3. **Better Error Handling**
   - Show helpful messages if APIs fail
   - Retry buttons
   - Fallback modes

## 🚀 Quick Start Commands

```bash
# 1. Check your current setup
./scripts/test-api.sh

# 2. Add Azure Speech keys to .env.local
# (Edit manually or use the interactive script)

# 3. Test TTS endpoint
curl -X POST http://localhost:3000/api/voice/generate \
  -H "Content-Type: application/json" \
  -d '{"text":"你好","speakingStyle":"casual"}'

# 4. Start using the app!
pnpm dev
```

## 📋 Checklist

- [x] DeepSeek API configured
- [ ] Test DeepSeek chat endpoint
- [ ] Add Azure Speech (or ElevenLabs) for TTS
- [ ] Test TTS generation
- [ ] Add pronunciation analysis
- [ ] Enhance conversation UI with audio playback
- [ ] Add pronunciation feedback display

## 💡 Recommended Path

**Fastest way to get everything working:**

1. ✅ DeepSeek (you have this!)
2. ⏳ Add Azure Speech (5 minutes, free tier)
3. ⏳ Test chat + TTS together
4. ⏳ Add audio playback to UI
5. ⏳ Add pronunciation feedback

**Total time: ~15 minutes to full functionality!**

## 🆘 Need Help?

- **Azure Setup**: See `docs/API_SETUP_WALKTHROUGH.md`
- **Testing**: Run `./scripts/test-api.sh`
- **Troubleshooting**: Check console logs in browser dev tools

---

Ready to add Azure Speech? Let me know and I'll help you set it up! 🎯

