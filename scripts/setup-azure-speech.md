# Azure Speech Services Quick Setup

## Why Azure Speech?
- ✅ **FREE tier**: 5 hours/month TTS + 5 hours/month STT
- ✅ Covers both TTS (text-to-speech) AND pronunciation analysis
- ✅ Excellent Mandarin support with neural voices
- ✅ Perfect for development and testing

## Step-by-Step Setup

### 1. Create Azure Account (if needed)
- Go to: https://azure.microsoft.com/free/
- Click "Start free"
- Sign up (requires credit card, but won't charge for free tier)

### 2. Create Speech Services Resource
1. Go to Azure Portal: https://portal.azure.com
2. Click **"Create a resource"** (top left, big green button)
3. Search for **"Speech Services"**
4. Click **"Create"**

### 3. Configure the Resource
Fill in the form:
- **Subscription**: Choose your subscription (free tier available)
- **Resource Group**: 
  - Click "Create new"
  - Name: `dao-mandarin-app` (or any name)
- **Region**: Choose closest to you
  - **Important**: Remember this! (e.g., `East US` = `eastus`)
  - Common options: `East US`, `West Europe`, `Southeast Asia`
- **Name**: `dao-speech-services` (or any name)
- **Pricing Tier**: 
  - **Select "Free F0"** (5 hours/month free!)
  - Or "Standard S0" if you need more
- Click **"Review + create"**
- Click **"Create"**

### 4. Get Your Keys
Wait ~1 minute for deployment, then:
1. Click **"Go to resource"** (or find it in "All resources")
2. In left menu, click **"Keys and Endpoint"**
3. Copy these values:
   - **Key 1** → This is your `AZURE_SPEECH_KEY`
   - **Location/Region** → This is your `AZURE_SPEECH_REGION`
     - Format: `eastus`, `westeurope`, etc. (lowercase, no spaces)

### 5. Add to `.env.local`
Add these lines to your `.env.local` file:

```env
AZURE_SPEECH_KEY=your_key_1_here
AZURE_SPEECH_REGION=eastus
```

Replace:
- `your_key_1_here` with the actual Key 1 from Azure
- `eastus` with your actual region (lowercase)

### 6. Test It!
Run the test script:
```bash
node scripts/test-azure-speech.js
```

## Common Regions
- `eastus` - East US
- `westus2` - West US 2
- `westeurope` - West Europe
- `southeastasia` - Southeast Asia
- `japaneast` - Japan East

## Free Tier Limits
- **5 hours** of Text-to-Speech per month
- **5 hours** of Speech-to-Text per month
- Perfect for development!

## Troubleshooting

**"Invalid subscription key"**
- Make sure you copied Key 1 correctly
- No extra spaces before/after the key
- Check you're using the right resource

**"Region not found"**
- Use lowercase, no spaces: `eastus` not `East US`
- Check the exact format in Azure Portal → Keys and Endpoint → Location

**"Resource not found"**
- Make sure the resource is deployed (check Azure Portal)
- Wait a minute after creating if it's new

## Next Steps
After Azure is set up, you'll have:
- ✅ AI Chat (DeepSeek) - Working!
- ✅ Text-to-Speech (Azure)
- ✅ Pronunciation Analysis (Azure)

Then we can test the full integration!

