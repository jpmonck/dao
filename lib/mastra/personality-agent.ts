/**
 * Personality-based Agent Factory
 * 
 * Creates agents with different personalities for varied learning experiences
 */

import { DeepSeekAgent } from './deepseek-agent';
import type { AgentConfig } from './core';
import { PersonalityConfig, getPersonality, AgentPersonality } from './personalities';

export interface PersonalityAgentContext {
  personality: AgentPersonality;
  userLevel: 'beginner' | 'intermediate' | 'advanced';
  speakingStyle: 'formal' | 'casual' | 'auntie' | 'uncle' | 'teen' | 'business';
  learningGoal?: string;
}

export function createPersonalityAgent(context: PersonalityAgentContext): DeepSeekAgent {
  const personalityConfig = getPersonality(context.personality);
  const systemPrompt = buildPersonalitySystemPrompt(personalityConfig, context);

  const config: AgentConfig = {
    model: 'deepseek-chat',
    apiKey: process.env.DEEPSEEK_API_KEY || '',
    temperature: getTemperatureForPersonality(context.personality),
    maxTokens: 2000,
    systemPrompt,
  };

  return new DeepSeekAgent(config);
}

function buildPersonalitySystemPrompt(
  personality: PersonalityConfig,
  context: PersonalityAgentContext
): string {
  const { userLevel, speakingStyle, learningGoal } = context;

  const levelGuidance = {
    beginner: '使用简单的词汇和句子结构。清楚地解释基本概念。',
    intermediate: '使用中等复杂度的语言。介绍更细致的表达和文化背景。',
    advanced: '使用复杂的语言、成语和文化引用。适当地挑战学习者。',
  };

  const styleGuidance = {
    formal: '使用正式语言（您而不是你）。专业语调。适用于商务和正式场合。',
    casual: '使用随意、友好的语言。自然的日常表达。使用你。',
    auntie: '温暖、熟悉的语调。使用亲切的表达。自然地使用儿化音。',
    uncle: '友好，比随意稍正式。使用传统表达。自然的儿化音。',
    teen: '现代、流行的表达。使用当代俚语和随意形式。充满活力的语调。',
    business: '专业、精致的语言。使用商务术语和正式结构。',
  };

  return `${personality.systemPrompt}

当前教学上下文：
- 学生水平: ${userLevel}
- 说话风格: ${speakingStyle}
- 学习目标: ${learningGoal || '通用学习'}
- ${levelGuidance[userLevel]}
- ${styleGuidance[speakingStyle]}

响应格式：
- 中文文本（困难词汇带拼音注释）
- 英文翻译（括号内或破折号后）
- 如相关，提供文化注释
- 如需要，提供发音提示

示例格式：
"你好！今天学什么？(Nǐ hǎo! Jīntiān xué shénme?) - Hello! What are we learning today?"

记住：保持${personality.name}的教学风格和个性！`;
}

function getTemperatureForPersonality(personality: AgentPersonality): number {
  // Temperature affects creativity/randomness
  const temps: Record<AgentPersonality, number> = {
    'strict-professor': 0.5, // More deterministic
    'friendly-coach': 0.7, // Balanced
    'patient-mentor': 0.6, // Slightly more consistent
    'energetic-buddy': 0.8, // More creative and varied
    'wise-elder': 0.7, // Balanced
    'business-professional': 0.6, // More professional/consistent
    'cultural-guide': 0.75, // More varied examples
    'grammar-expert': 0.5, // More precise
  };
  return temps[personality];
}

