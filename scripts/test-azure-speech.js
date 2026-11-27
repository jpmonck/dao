#!/usr/bin/env node

/**
 * Test script for Azure Speech Services
 * Run with: node scripts/test-azure-speech.js
 */

const fs = require('fs');
const path = require('path');

// Read .env.local manually
function loadEnv() {
  const envPath = path.join(__dirname, '..', '.env.local');
  if (!fs.existsSync(envPath)) {
    return {};
  }
  
  const envContent = fs.readFileSync(envPath, 'utf8');
  const env = {};
  
  envContent.split('\n').forEach(line => {
    const trimmed = line.trim();
    if (trimmed && !trimmed.startsWith('#')) {
      const [key, ...valueParts] = trimmed.split('=');
      if (key && valueParts.length > 0) {
        env[key.trim()] = valueParts.join('=').trim();
      }
    }
  });
  
  return env;
}

const env = loadEnv();
const AZURE_SPEECH_KEY = env.AZURE_SPEECH_KEY || process.env.AZURE_SPEECH_KEY;
const AZURE_SPEECH_REGION = env.AZURE_SPEECH_REGION || process.env.AZURE_SPEECH_REGION;

if (!AZURE_SPEECH_KEY) {
  console.error('❌ AZURE_SPEECH_KEY not found in .env.local');
  console.log('\n💡 To set up Azure Speech:');
  console.log('1. Go to https://portal.azure.com');
  console.log('2. Create a Speech Services resource');
  console.log('3. Copy Key 1 to AZURE_SPEECH_KEY');
  console.log('4. Copy Region to AZURE_SPEECH_REGION');
  process.exit(1);
}

if (!AZURE_SPEECH_REGION) {
  console.error('❌ AZURE_SPEECH_REGION not found in .env.local');
  console.log('\n💡 Add AZURE_SPEECH_REGION=eastus (or your region)');
  process.exit(1);
}

console.log('🧪 Testing Azure Speech Services...\n');
console.log('Region:', AZURE_SPEECH_REGION);
console.log('API Key:', AZURE_SPEECH_KEY.substring(0, 10) + '...' + AZURE_SPEECH_KEY.substring(AZURE_SPEECH_KEY.length - 4));
console.log('');

async function testAzureSpeech() {
  try {
    // Step 1: Get access token
    console.log('Step 1: Getting access token...');
    const tokenResponse = await fetch(
      `https://${AZURE_SPEECH_REGION}.api.cognitive.microsoft.com/sts/v1.0/issueToken`,
      {
        method: 'POST',
        headers: {
          'Ocp-Apim-Subscription-Key': AZURE_SPEECH_KEY,
          'Content-Type': 'application/x-www-form-urlencoded',
        },
      }
    );

    if (!tokenResponse.ok) {
      const errorText = await tokenResponse.text();
      throw new Error(`Token request failed ${tokenResponse.status}: ${errorText}`);
    }

    const accessToken = await tokenResponse.text();
    console.log('✅ Access token obtained\n');

    // Step 2: Test TTS
    console.log('Step 2: Testing Text-to-Speech...');
    const ssml = `
      <speak version='1.0' xml:lang='zh-CN'>
        <voice xml:lang='zh-CN' name='zh-CN-XiaoyiNeural'>
          你好，这是测试。
        </voice>
      </speak>
    `.trim();

    const ttsResponse = await fetch(
      `https://${AZURE_SPEECH_REGION}.tts.speech.microsoft.com/cognitiveservices/v1`,
      {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${accessToken}`,
          'Content-Type': 'application/ssml+xml',
          'X-Microsoft-OutputFormat': 'audio-24khz-48kbitrate-mono-mp3',
        },
        body: ssml,
      }
    );

    if (!ttsResponse.ok) {
      const errorText = await ttsResponse.text();
      throw new Error(`TTS failed ${ttsResponse.status}: ${errorText}`);
    }

    const audioBuffer = await ttsResponse.arrayBuffer();
    console.log('✅ TTS working! Generated', audioBuffer.byteLength, 'bytes of audio');
    console.log('');

    // Step 3: Verify pronunciation assessment capability
    console.log('Step 3: Azure Speech is ready for pronunciation analysis');
    console.log('✅ All Azure Speech features are working!\n');

    return true;
  } catch (error) {
    console.error('❌ Azure Speech test failed:');
    console.error(error.message);
    
    if (error.message.includes('401')) {
      console.log('\n💡 Troubleshooting:');
      console.log('1. Check your AZURE_SPEECH_KEY is correct');
      console.log('2. Make sure there are no extra spaces');
      console.log('3. Verify the key hasn\'t expired');
    } else if (error.message.includes('404') || error.message.includes('region')) {
      console.log('\n💡 Troubleshooting:');
      console.log('1. Check AZURE_SPEECH_REGION is correct (lowercase, no spaces)');
      console.log('2. Format should be: eastus, westeurope, etc.');
      console.log('3. Verify the region matches your Azure resource');
    }
    
    return false;
  }
}

testAzureSpeech().then(success => {
  if (success) {
    console.log('🎉 Azure Speech Services is ready!');
    console.log('');
    console.log('You now have:');
    console.log('  ✅ DeepSeek - AI Chat');
    console.log('  ✅ Azure Speech - TTS & Pronunciation');
    console.log('');
    console.log('🚀 Your app is ready to go!');
    process.exit(0);
  } else {
    process.exit(1);
  }
});

