# 🚀 Shoulder Angel - Real-Time Life Augmentation

## Vision

**Always-on cultural bridge for Chinese language and culture** - helping you navigate real Chinese social media and communication seamlessly.

---

## 🎯 What It Does

### Real-Time Assistance
- **Composition Assistant** - Suggests improvements as you type
- **Message Analysis** - Explains incoming messages' cultural context
- **Cultural Translator** - Decodes slang, idioms, and hidden meanings
- **Tone Adjuster** - Helps you match the right formality level

### Platform Support
- ✅ **WeChat Web** - Message composition and analysis
- ✅ **Weibo** - Post drafting and hot search explanation
- ✅ **Douyin** - Caption comprehension
- ✅ **Xiaohongshu** - Lifestyle vocabulary
- ✅ **General Web** - Any Chinese text

---

## 🛠️ Installation

### Browser Extension (Phase 1)

1. **Build the extension:**
   ```bash
   cd extension
   # Extension files are ready
   ```

2. **Load in Chrome:**
   - Open `chrome://extensions/`
   - Enable "Developer mode"
   - Click "Load unpacked"
   - Select the `extension` folder

3. **Configure:**
   - Set your API endpoint (default: `http://localhost:3000`)
   - Choose your mode (discreet/intensive/cultural/emergency)

---

## 🎮 Usage

### Composition Assistant

1. **Open WeChat Web** (or other supported platform)
2. **Start typing** a message in Chinese
3. **See suggestions** appear automatically
4. **Click suggestion** to apply it

### Message Analysis

1. **Receive a message** in Chinese
2. **Hover over highlighted text** for explanations
3. **See cultural context** and slang meanings
4. **Understand urgency** and formality level

---

## 🔧 API Endpoints

### `/api/shoulder-angel/compose`

**Request:**
```json
{
  "text": "你好",
  "platform": "wechat",
  "context": {
    "relationship": "friend",
    "goal": "greet"
  }
}
```

**Response:**
```json
{
  "success": true,
  "suggestions": [
    {
      "improved": "你好！最近怎么样？",
      "reason": "更友好，开启对话",
      "type": "relationship"
    }
  ]
}
```

### `/api/shoulder-angel/analyze`

**Request:**
```json
{
  "text": "太绝了！",
  "platform": "weibo"
}
```

**Response:**
```json
{
  "success": true,
  "analysis": {
    "sentiment": "positive",
    "culturalSubtext": ["年轻人表达强烈赞赏"],
    "slangTerms": [{
      "term": "绝了",
      "meaning": "太棒了，太厉害了",
      "context": "网络流行语"
    }],
    "urgency": "low",
    "formalityLevel": "very_casual"
  }
}
```

---

## 🎨 Features

### Modes

1. **Discreet Coach** - Subtle suggestions, minimal UI
2. **Intensive Tutor** - Detailed explanations, rich overlays
3. **Cultural Translator** - Deep cultural context
4. **Emergency Lifeline** - Immediate intervention mode

### Privacy

- **Local Processing** - Text stays on device when possible
- **Optional Cloud** - Advanced features use API
- **User Control** - Granular permissions

---

## 🚀 Roadmap

### Phase 1: Browser Extension ✅
- [x] Core architecture
- [x] WeChat Web support
- [x] Basic composition assistant
- [ ] Full UI polish
- [ ] More platforms

### Phase 2: Mobile Keyboard (Next)
- [ ] iOS keyboard extension
- [ ] Android keyboard
- [ ] System-wide support

### Phase 3: Voice Integration (Future)
- [ ] Real-time voice analysis
- [ ] Earpiece suggestions
- [ ] Background listening

---

## 💡 Use Cases

### Business Communication
- **WeChat Work Chat** - Professional phrasing help
- **Email Drafting** - Formal Chinese assistance
- **Meeting Prep** - Vocabulary preparation

### Social Interaction
- **Friend Groups** - Slang explanation
- **Dating Apps** - Cultural nuance help
- **Family Chats** - Respectful phrasing

### Daily Life
- **Shopping** - Negotiation help
- **Restaurants** - Menu decoding
- **Directions** - Location clarification

---

## 🔒 Privacy & Security

- **No Data Storage** - Messages analyzed in real-time only
- **Local First** - Processing happens on device when possible
- **Explicit Consent** - User controls all features
- **Transparent** - See what's being analyzed

---

## 🎯 The Ultimate Vision

**Imagine:** You're chatting with a Chinese friend on WeChat. As you type, gentle suggestions appear: "Try '最近怎么样？' to sound more natural." When they reply with slang, it's automatically explained. You never feel awkward or lost.

**This is the Shoulder Angel.** 🎉

---

## 📚 Next Steps

1. ✅ Core system built
2. ⏳ Test browser extension
3. ⏳ Add more platforms
4. ⏳ Build mobile keyboard
5. ⏳ Voice integration

**Ready to try it?** Load the extension and start chatting! 🚀

