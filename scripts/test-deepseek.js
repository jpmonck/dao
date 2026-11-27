/**
 * Test script for DeepSeek API integration
 * Run with: node scripts/test-deepseek.js
 */

require('dotenv').config({ path: '.env.local' });

async function testDeepSeek() {
  console.log('🧪 Testing DeepSeek Integration...\n');

  // Check if API key is set
  if (!process.env.DEEPSEEK_API_KEY) {
    console.error('❌ DEEPSEEK_API_KEY not found in .env.local');
    process.exit(1);
  }

  console.log('✅ DEEPSEEK_API_KEY found');
  console.log(`   Key starts with: ${process.env.DEEPSEEK_API_KEY.substring(0, 7)}...\n`);

  // Test the API directly
  console.log('📡 Testing DeepSeek API directly...');
  
  try {
    const response = await fetch('https://api.deepseek.com/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${process.env.DEEPSEEK_API_KEY}`,
      },
      body: JSON.stringify({
        model: 'deepseek-chat',
        messages: [
          {
            role: 'user',
            content: '你好',
          },
        ],
        temperature: 0.7,
        max_tokens: 100,
      }),
    });

    if (!response.ok) {
      const error = await response.text();
      console.error(`❌ API Error: ${response.status}`);
      console.error(`   ${error}`);
      process.exit(1);
    }

    const data = await response.json();
    
    if (data.choices && data.choices.length > 0) {
      console.log('✅ DeepSeek API is working!');
      console.log(`\n📝 Response:`);
      console.log(`   ${data.choices[0].message.content}\n`);
      console.log(`📊 Usage:`);
      console.log(`   Tokens used: ${data.usage?.total_tokens || 'N/A'}`);
      console.log(`   Prompt: ${data.usage?.prompt_tokens || 'N/A'}`);
      console.log(`   Completion: ${data.usage?.completion_tokens || 'N/A'}\n`);
    } else {
      console.error('❌ No response from API');
      process.exit(1);
    }
  } catch (error) {
    console.error('❌ Error testing API:');
    console.error(`   ${error.message}`);
    process.exit(1);
  }

  // Test our chat agent
  console.log('🤖 Testing Mastra Chat Agent...');
  
  try {
    // Import the agent (using dynamic import for ES modules)
    const { createChatAgent } = await import('../lib/mastra/chat-agent.js');
    
    const agent = createChatAgent({
      userLevel: 'beginner',
      speakingStyle: 'casual',
    });

    const chatResponse = await agent.chat('你好，我是初学者', []);
    
    console.log('✅ Chat Agent is working!');
    console.log(`\n📝 Agent Response:`);
    console.log(`   ${chatResponse.text}`);
    if (chatResponse.metadata?.translation) {
      console.log(`\n🌐 Translation: ${chatResponse.metadata.translation}`);
    }
    console.log('');
  } catch (error) {
    console.error('❌ Error testing Chat Agent:');
    console.error(`   ${error.message}`);
    console.error(`   Stack: ${error.stack}`);
    console.log('\n💡 This might be a module import issue. The API test passed, so DeepSeek is working!');
  }

  console.log('✨ DeepSeek integration test complete!\n');
}

testDeepSeek().catch(console.error);
