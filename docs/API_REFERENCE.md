# Dao API Reference

## Authentication

All API endpoints require authentication via Supabase. Include the session token in requests.

---

## AI Chat

### `POST /api/ai/chat`

Start or continue a conversation with the AI tutor.

**Request Body:**
\`\`\`json
{
  "message": "你好老师",
  "context": {
    "userLevel": "beginner",
    "speakingStyle": "casual",
    "conversationHistory": [
      {
        "role": "user",
        "content": "你好"
      },
      {
        "role": "assistant",
        "content": "你好！今天过得怎么样？"
      }
    ]
  }
}
\`\`\`

**Response:**
\`\`\`json
{
  "success": true,
  "data": {
    "message": "你好！今天学什么？(Nǐ hǎo! Jīntiān xué shénme?)",
    "translation": "Hello! What are we learning today?",
    "audioKey": "audio_12345",
    "feedback": {
      "suggestions": ["Try using 您好 in formal situations"],
      "corrections": []
    }
  }
}
\`\`\`

---

## AI Analysis

### `POST /api/ai/analyze`

Get personalized learning recommendations and progress insights.

**Request Body:**
\`\`\`json
{
  "analysisType": "progress"
}
\`\`\`

**Response:**
\`\`\`json
{
  "success": true,
  "data": {
    "overallProgress": {
      "level": "beginner",
      "completionRate": 5,
      "strengths": ["Consistent practice", "Good tone recognition"],
      "weaknesses": ["Needs conversation practice"]
    },
    "recommendations": [
      {
        "type": "lesson",
        "title": "Business Mandarin Fundamentals",
        "reason": "To improve formal speaking skills",
        "priority": "high"
      }
    ],
    "nextSteps": [
      "Complete 2 more formal style lessons",
      "Practice pronunciation for 15 minutes daily"
    ]
  }
}
\`\`\`

---

## Voice Generation

### `POST /api/voice/generate`

Generate audio for Chinese text using ElevenLabs.

**Request Body:**
\`\`\`json
{
  "text": "你好，很高兴认识你",
  "speakingStyle": "formal",
  "voiceId": "optional_voice_id"
}
\`\`\`

**Response:**
\`\`\`json
{
  "success": true,
  "data": {
    "audioUrl": "https://...",
    "text": "你好，很高兴认识你",
    "speakingStyle": "formal",
    "duration": 2.5
  }
}
\`\`\`

---

## Pronunciation Analysis

### `POST /api/pronunciation/analyze`

Analyze user's pronunciation and provide feedback.

**Request Body:**
\`\`\`json
{
  "audioData": "base64_encoded_audio_data",
  "referenceText": "你好",
  "analysisType": "overall"
}
\`\`\`

**Response:**
\`\`\`json
{
  "success": true,
  "data": {
    "overallScore": 78,
    "pronunciationScore": 80,
    "toneAccuracy": 75,
    "fluencyScore": 80,
    "detailedFeedback": [
      {
        "character": "你",
        "pinyin": "nǐ",
        "toneScore": 85,
        "pronunciationScore": 90,
        "feedback": "Good pronunciation, tone slightly flat"
      }
    ],
    "suggestions": [
      "Practice the third tone with more emphasis on the low-rising pattern"
    ]
  }
}
\`\`\`

---

## Error Responses

All endpoints return errors in this format:

\`\`\`json
{
  "error": "Error message description"
}
\`\`\`

**HTTP Status Codes:**
- `200` - Success
- `400` - Bad Request (missing or invalid parameters)
- `401` - Unauthorized (not authenticated)
- `500` - Internal Server Error
