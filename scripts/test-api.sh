#!/bin/bash

# Test script for API endpoints
# Tests DeepSeek integration via the actual API routes

echo "🧪 Testing Dao API Endpoints..."
echo "================================"
echo ""

# Check if dev server is running
if ! curl -s http://localhost:3000 > /dev/null 2>&1; then
    echo "⚠️  Dev server doesn't seem to be running on port 3000"
    echo "   Start it with: pnpm dev"
    echo ""
    read -p "Continue anyway? (y/N): " continue
    if [ "$continue" != "y" ] && [ "$continue" != "Y" ]; then
        exit 1
    fi
fi

echo "1️⃣  Testing DeepSeek Chat Endpoint..."
echo "   POST /api/ai/chat"
echo ""

# Test chat endpoint (will fail auth but we can see if it's configured)
response=$(curl -s -w "\n%{http_code}" -X POST http://localhost:3000/api/ai/chat \
  -H "Content-Type: application/json" \
  -d '{
    "message": "你好",
    "context": {
      "userLevel": "beginner",
      "speakingStyle": "casual"
    }
  }')

http_code=$(echo "$response" | tail -n1)
body=$(echo "$response" | sed '$d')

if [ "$http_code" = "401" ]; then
    echo "   ⚠️  401 Unauthorized - This is expected if not logged in"
    echo "   ✅ Endpoint exists and is responding"
elif [ "$http_code" = "200" ]; then
    echo "   ✅ Success!"
    echo "$body" | jq '.' 2>/dev/null || echo "$body"
else
    echo "   ❌ Unexpected response: HTTP $http_code"
    echo "$body"
fi

echo ""
echo "2️⃣  Checking Environment Variables..."
echo ""

if grep -q "DEEPSEEK_API_KEY" .env.local 2>/dev/null; then
    echo "   ✅ DEEPSEEK_API_KEY is configured"
else
    echo "   ❌ DEEPSEEK_API_KEY not found in .env.local"
fi

if grep -q "AZURE_SPEECH_KEY" .env.local 2>/dev/null; then
    echo "   ✅ AZURE_SPEECH_KEY is configured"
else
    echo "   ⚠️  AZURE_SPEECH_KEY not configured (needed for TTS & pronunciation)"
fi

if grep -q "ELEVENLABS_API_KEY" .env.local 2>/dev/null; then
    echo "   ✅ ELEVENLABS_API_KEY is configured"
else
    echo "   ⚠️  ELEVENLABS_API_KEY not configured (optional, alternative to Azure)"
fi

echo ""
echo "✨ Test complete!"
echo ""
echo "💡 Next steps:"
echo "   1. Make sure you're logged in to test chat endpoint"
echo "   2. Set up Azure Speech for TTS and pronunciation"
echo "   3. Test voice generation endpoint"
echo ""

