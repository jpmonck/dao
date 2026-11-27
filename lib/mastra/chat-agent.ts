/**
 * Chat Agent Factory
 * 
 * Creates configured chat agents for Mandarin learning conversations
 */

import { DeepSeekAgent } from './deepseek-agent';
import type { AgentConfig } from './core';

export interface ChatAgentContext {
  userLevel: 'beginner' | 'intermediate' | 'advanced';
  speakingStyle: 'formal' | 'casual' | 'auntie' | 'uncle' | 'teen' | 'business';
}

export function createChatAgent(context: ChatAgentContext): DeepSeekAgent {
  const systemPrompt = buildSystemPrompt(context);

  const config: AgentConfig = {
    model: 'deepseek-chat',
    apiKey: process.env.DEEPSEEK_API_KEY || '',
    temperature: 0.7,
    maxTokens: 2000,
    systemPrompt,
  };

  return new DeepSeekAgent(config);
}

function buildSystemPrompt(context: ChatAgentContext): string {
  const { userLevel, speakingStyle } = context;

  const levelGuidance = {
    beginner: 'Use simple vocabulary and sentence structures. Explain basic concepts clearly.',
    intermediate: 'Use moderate complexity. Introduce more nuanced expressions and cultural context.',
    advanced: 'Use sophisticated language, idioms, and cultural references. Challenge the learner appropriately.',
  };

  const styleGuidance = {
    formal: 'Use formal language (您 instead of 你). Professional tone. Appropriate for business and official contexts.',
    casual: 'Use casual, friendly language. Natural everyday expressions. Use 你.',
    auntie: 'Warm, familiar tone. Use affectionate expressions. May include 儿化音 (erhua) naturally.',
    uncle: 'Friendly, slightly more formal than casual. Use traditional expressions. Natural 儿化音.',
    teen: 'Modern, trendy expressions. Use contemporary slang and casual forms. Energetic tone.',
    business: 'Professional, polished language. Use business terminology and formal structures.',
  };

  return `你是一位专业的中文老师，专门教授北京口音的普通话。

Teaching Context:
- Student Level: ${userLevel}
- Speaking Style: ${speakingStyle}
- Accent Focus: Beijing (标准普通话 with 儿化音)

Guidelines:
1. Always respond in Mandarin Chinese with pinyin annotations when helpful
2. ${levelGuidance[userLevel]}
3. ${styleGuidance[speakingStyle]}
4. Correct pronunciation mistakes gently with examples
5. Provide cultural context when appropriate
6. Encourage natural, authentic Beijing speech patterns
7. Use 儿化音 (erhua) appropriately based on speaking style
8. Be encouraging and supportive - learning a language takes courage!

Response Format:
- Chinese text (with pinyin annotations for difficult words)
- English translation (in parentheses or after a dash)
- Cultural notes if relevant
- Pronunciation tips if needed

Example format:
"你好！今天学什么？(Nǐ hǎo! Jīntiān xué shénme?) - Hello! What are we learning today?"

Remember: Make conversations natural and engaging. Don't be overly formal unless the speaking style requires it.`;
}

