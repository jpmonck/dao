#!/bin/bash

# Setup script for Dao Mandarin Learning App
# This script helps you create your .env.local file

echo "🎯 Dao Mandarin Learning App - Environment Setup"
echo "=================================================="
echo ""

# Check if .env.local already exists
if [ -f ".env.local" ]; then
    echo "⚠️  .env.local already exists!"
    read -p "Do you want to overwrite it? (y/N): " overwrite
    if [ "$overwrite" != "y" ] && [ "$overwrite" != "Y" ]; then
        echo "Cancelled. Exiting..."
        exit 0
    fi
fi

echo "Let's set up your environment variables!"
echo ""

# DeepSeek API Key
echo "📝 Step 1: DeepSeek API"
echo "Get your key from: https://platform.deepseek.com"
read -p "Enter your DEEPSEEK_API_KEY (starts with sk-): " deepseek_key
read -p "Enter your DEEPSEEK_REASONER_API_KEY (or press Enter to use same): " deepseek_reasoner_key

if [ -z "$deepseek_reasoner_key" ]; then
    deepseek_reasoner_key=$deepseek_key
fi

# TTS Provider Selection
echo ""
echo "📝 Step 2: TTS Provider"
echo "Choose your TTS provider:"
echo "1) Azure Speech Services (Free tier available, recommended)"
echo "2) ElevenLabs (Higher quality, paid)"
echo "3) Both"
read -p "Enter choice (1/2/3): " tts_choice

azure_key=""
azure_region=""
elevenlabs_key=""

case $tts_choice in
    1)
        echo ""
        echo "Azure Speech Services Setup"
        echo "Get your key from: https://portal.azure.com"
        read -p "Enter AZURE_SPEECH_KEY: " azure_key
        read -p "Enter AZURE_SPEECH_REGION (e.g., eastus): " azure_region
        ;;
    2)
        echo ""
        echo "ElevenLabs Setup"
        echo "Get your key from: https://elevenlabs.io"
        read -p "Enter ELEVENLABS_API_KEY: " elevenlabs_key
        echo ""
        echo "Voice IDs (optional, press Enter to skip):"
        read -p "ELEVENLABS_VOICE_CASUAL: " voice_casual
        read -p "ELEVENLABS_VOICE_FORMAL: " voice_formal
        read -p "ELEVENLABS_VOICE_AUNTIE: " voice_auntie
        read -p "ELEVENLABS_VOICE_UNCLE: " voice_uncle
        read -p "ELEVENLABS_VOICE_TEEN: " voice_teen
        read -p "ELEVENLABS_VOICE_BUSINESS: " voice_business
        ;;
    3)
        echo ""
        echo "Azure Speech Services Setup"
        read -p "Enter AZURE_SPEECH_KEY: " azure_key
        read -p "Enter AZURE_SPEECH_REGION (e.g., eastus): " azure_region
        echo ""
        echo "ElevenLabs Setup"
        read -p "Enter ELEVENLABS_API_KEY: " elevenlabs_key
        echo ""
        echo "Voice IDs (optional, press Enter to skip):"
        read -p "ELEVENLABS_VOICE_CASUAL: " voice_casual
        read -p "ELEVENLABS_VOICE_FORMAL: " voice_formal
        read -p "ELEVENLABS_VOICE_AUNTIE: " voice_auntie
        read -p "ELEVENLABS_VOICE_UNCLE: " voice_uncle
        read -p "ELEVENLABS_VOICE_TEEN: " voice_teen
        read -p "ELEVENLABS_VOICE_BUSINESS: " voice_business
        ;;
    *)
        echo "Invalid choice. Using Azure as default."
        read -p "Enter AZURE_SPEECH_KEY: " azure_key
        read -p "Enter AZURE_SPEECH_REGION (e.g., eastus): " azure_region
        ;;
esac

# Pronunciation Provider
echo ""
echo "📝 Step 3: Pronunciation Analysis"
if [ -n "$azure_key" ]; then
    echo "Using Azure Speech for pronunciation (same as TTS)"
    pronunciation_provider="azure"
else
    echo "Azure Speech is recommended for pronunciation analysis"
    read -p "Enter AZURE_SPEECH_KEY for pronunciation: " azure_key
    read -p "Enter AZURE_SPEECH_REGION: " azure_region
    pronunciation_provider="azure"
fi

# Create .env.local file
echo ""
echo "Creating .env.local file..."

cat > .env.local << EOF
# DeepSeek API Configuration
# Get from: https://platform.deepseek.com
DEEPSEEK_API_KEY=$deepseek_key
DEEPSEEK_REASONER_API_KEY=$deepseek_reasoner_key

EOF

if [ -n "$azure_key" ]; then
    cat >> .env.local << EOF
# Azure Speech Services Configuration
# Get from: https://portal.azure.com
AZURE_SPEECH_KEY=$azure_key
AZURE_SPEECH_REGION=$azure_region

EOF
fi

if [ -n "$elevenlabs_key" ]; then
    cat >> .env.local << EOF
# ElevenLabs TTS Configuration
# Get from: https://elevenlabs.io
ELEVENLABS_API_KEY=$elevenlabs_key
EOF

    if [ -n "$voice_casual" ]; then
        echo "ELEVENLABS_VOICE_CASUAL=$voice_casual" >> .env.local
    fi
    if [ -n "$voice_formal" ]; then
        echo "ELEVENLABS_VOICE_FORMAL=$voice_formal" >> .env.local
    fi
    if [ -n "$voice_auntie" ]; then
        echo "ELEVENLABS_VOICE_AUNTIE=$voice_auntie" >> .env.local
    fi
    if [ -n "$voice_uncle" ]; then
        echo "ELEVENLABS_VOICE_UNCLE=$voice_uncle" >> .env.local
    fi
    if [ -n "$voice_teen" ]; then
        echo "ELEVENLABS_VOICE_TEEN=$voice_teen" >> .env.local
    fi
    if [ -n "$voice_business" ]; then
        echo "ELEVENLABS_VOICE_BUSINESS=$voice_business" >> .env.local
    fi
    echo "" >> .env.local
fi

cat >> .env.local << EOF
# Provider Selection (optional)
TTS_PROVIDER=${tts_choice:-elevenlabs}
PRONUNCIATION_PROVIDER=$pronunciation_provider
EOF

echo ""
echo "✅ .env.local file created successfully!"
echo ""
echo "📋 Summary:"
echo "  - DeepSeek API: ✅ Configured"
if [ -n "$azure_key" ]; then
    echo "  - Azure Speech: ✅ Configured"
fi
if [ -n "$elevenlabs_key" ]; then
    echo "  - ElevenLabs: ✅ Configured"
fi
echo ""
echo "🚀 Next steps:"
echo "  1. Review .env.local to make sure everything looks correct"
echo "  2. Run 'pnpm dev' to start your development server"
echo "  3. Test the endpoints (see docs/API_SETUP_WALKTHROUGH.md)"
echo ""
echo "⚠️  Remember: Never commit .env.local to git!"

