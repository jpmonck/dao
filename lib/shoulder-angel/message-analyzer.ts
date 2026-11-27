/**
 * Real-Time Message Analysis Engine
 * 
 * Analyzes incoming and outgoing messages for cultural context,
 * tone, appropriateness, and provides suggestions
 */

import { MessageAnalysis, Platform } from './core';
import { DeepSeekAgent } from '../mastra/deepseek-agent';

export class MessageAnalyzer {
  private analyzerAgent: DeepSeekAgent;

  constructor() {
    this.analyzerAgent = new DeepSeekAgent({
      model: 'deepseek-chat',
      apiKey: process.env.DEEPSEEK_API_KEY || '',
      systemPrompt: `你是中文消息分析专家，专门帮助学习者理解和使用中文消息。

你的任务：
1. 分析消息的情感色彩和文化背景
2. 识别俚语和现代表达
3. 评估消息的紧急程度
4. 提供语气和文化的改进建议
5. 解释隐藏的文化含义

分析格式（JSON）：
{
  "sentiment": "positive|neutral|negative|complex",
  "culturalSubtext": ["文化含义1", "文化含义2"],
  "slangTerms": [{"term": "词", "meaning": "意思", "context": "语境"}],
  "urgency": "low|medium|high|critical",
  "formalityLevel": "very_formal|formal|casual|very_casual",
  "suggestions": [{
    "type": "tone_adjustment|cultural_improvement|clarity|relationship",
    "original": "原文",
    "suggestion": "建议",
    "reason": "原因"
  }]
}`,
      temperature: 0.5,
      maxTokens: 2000,
    });
  }

  /**
   * Analyze incoming message
   */
  async analyzeIncoming(
    message: string,
    platform: Platform,
    context?: {
      relationship?: string; // friend, colleague, elder, stranger
      situation?: string; // business, social, emergency
    }
  ): Promise<MessageAnalysis> {
    const analysisPrompt = this.buildAnalysisPrompt(message, platform, context, 'incoming');
    
    try {
      const response = await this.analyzerAgent.chat(analysisPrompt, []);
      
      // Try to parse JSON response
      try {
        const parsed = JSON.parse(response.text);
        return this.validateAnalysis(parsed);
      } catch {
        // Fallback: extract structured data from text
        return this.parseTextAnalysis(response.text);
      }
    } catch (error) {
      console.error('[MessageAnalyzer] Error:', error);
      return this.getDefaultAnalysis();
    }
  }

  /**
   * Analyze outgoing draft
   */
  async analyzeOutgoing(
    draft: string,
    platform: Platform,
    context?: {
      recipient?: string;
      relationship?: string;
      goal?: string; // inform, request, apologize, etc.
    }
  ): Promise<MessageAnalysis> {
    const analysisPrompt = this.buildAnalysisPrompt(draft, platform, context, 'outgoing');
    
    try {
      const response = await this.analyzerAgent.chat(analysisPrompt, []);
      
      try {
        const parsed = JSON.parse(response.text);
        return this.validateAnalysis(parsed);
      } catch {
        return this.parseTextAnalysis(response.text);
      }
    } catch (error) {
      console.error('[MessageAnalyzer] Error:', error);
      return this.getDefaultAnalysis();
    }
  }

  /**
   * Build analysis prompt
   */
  private buildAnalysisPrompt(
    text: string,
    platform: Platform,
    context?: any,
    direction: 'incoming' | 'outgoing' = 'incoming'
  ): string {
    const contextStr = context
      ? `\n上下文：\n${JSON.stringify(context, null, 2)}`
      : '';

    if (direction === 'incoming') {
      return `分析这条${this.getPlatformName(platform)}消息：

"${text}"
${contextStr}

请提供详细分析，包括情感、文化背景、俚语解释和建议。`;
    } else {
      return `分析这条即将发送的${this.getPlatformName(platform)}消息草稿：

"${text}"
${contextStr}

请提供改进建议，包括语气调整、文化适当性、清晰度和关系建设。`;
    }
  }

  /**
   * Get platform name in Chinese
   */
  private getPlatformName(platform: Platform): string {
    const names: Record<Platform, string> = {
      wechat: '微信',
      douyin: '抖音',
      weibo: '微博',
      xiaohongshu: '小红书',
      general: '通用',
    };
    return names[platform];
  }

  /**
   * Validate analysis structure
   */
  private validateAnalysis(parsed: any): MessageAnalysis {
    return {
      sentiment: parsed.sentiment || 'neutral',
      culturalSubtext: Array.isArray(parsed.culturalSubtext) ? parsed.culturalSubtext : [],
      slangTerms: Array.isArray(parsed.slangTerms) ? parsed.slangTerms : [],
      urgency: parsed.urgency || 'medium',
      formalityLevel: parsed.formalityLevel || 'casual',
      suggestions: Array.isArray(parsed.suggestions) ? parsed.suggestions : [],
    };
  }

  /**
   * Parse text-based analysis (fallback)
   */
  private parseTextAnalysis(text: string): MessageAnalysis {
    // Simple extraction from text response
    return {
      sentiment: text.includes('积极') || text.includes('正面') ? 'positive' : 
                 text.includes('消极') || text.includes('负面') ? 'negative' : 'neutral',
      culturalSubtext: [],
      slangTerms: [],
      urgency: text.includes('紧急') ? 'high' : 'medium',
      formalityLevel: 'casual',
      suggestions: [],
    };
  }

  /**
   * Get default analysis
   */
  private getDefaultAnalysis(): MessageAnalysis {
    return {
      sentiment: 'neutral',
      culturalSubtext: [],
      slangTerms: [],
      urgency: 'medium',
      formalityLevel: 'casual',
      suggestions: [],
    };
  }
}

