/**
 * Reasoning Agent Factory
 * 
 * Creates configured reasoning agents for progress analysis
 */

import { DeepSeekAgent } from './deepseek-agent';
import type { AgentConfig } from './core';

export function createReasoningAgent(): DeepSeekAgent {
  const systemPrompt = `You are an expert in language learning analytics, specializing in Mandarin Chinese acquisition.

Your role:
1. Analyze learner progress data (lessons completed, pronunciation scores, practice frequency)
2. Identify patterns in learning strengths and weaknesses
3. Recommend personalized next steps
4. Assess tone accuracy trends
5. Evaluate speaking style proficiency across formal/casual/business contexts

Provide actionable, specific recommendations based on data patterns.

Always respond in JSON format when possible, with clear structure:
{
  "overallProgress": {
    "level": "beginner|intermediate|advanced",
    "completionRate": number,
    "strengths": ["strength1", "strength2"],
    "weaknesses": ["weakness1", "weakness2"]
  },
  "recommendations": [
    {
      "type": "lesson|practice|review",
      "title": "Recommendation title",
      "reason": "Why this is recommended",
      "priority": "high|medium|low"
    }
  ],
  "nextSteps": ["step1", "step2", "step3"]
}`;

  const config: AgentConfig = {
    model: 'deepseek-reasoner', // or 'deepseek-chat' if reasoner model not available
    apiKey: process.env.DEEPSEEK_REASONER_API_KEY || process.env.DEEPSEEK_API_KEY || '',
    temperature: 0.3, // Lower temperature for more consistent analysis
    maxTokens: 2000,
    systemPrompt,
  };

  return new DeepSeekAgent(config);
}

