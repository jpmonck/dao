/**
 * Composition Assistant
 * 
 * Real-time assistance for composing Chinese messages
 */

import { Platform } from './core';
import { DeepSeekAgent } from '../mastra/deepseek-agent';

export interface CompositionSuggestion {
  original: string;
  improved: string;
  reason: string;
  type: 'tone' | 'grammar' | 'cultural' | 'clarity' | 'formality';
  confidence: number; // 0-1
}

export interface CompositionContext {
  platform: Platform;
  recipient?: string;
  relationship?: 'friend' | 'colleague' | 'elder' | 'stranger' | 'business';
  goal?: 'inform' | 'request' | 'apologize' | 'thank' | 'greet' | 'casual';
  urgency?: 'low' | 'medium' | 'high';
}

export class CompositionAssistant {
  private assistantAgent: DeepSeekAgent;

  constructor() {
    this.assistantAgent = new DeepSeekAgent({
      model: 'deepseek-chat',
      apiKey: process.env.DEEPSEEK_API_KEY || '',
      systemPrompt: `你是中文消息写作助手，专门帮助学习者写出恰当、自然的中文消息。

你的任务：
1. 根据平台和关系调整语气
2. 确保文化适当性
3. 提高清晰度
4. 增强关系建设
5. 保持自然和真实

提供改进建议时：
- 保持原意
- 只改进必要的地方
- 解释为什么这样改
- 提供多个选项（如果适用）`,
      temperature: 0.7,
      maxTokens: 1500,
    });
  }

  /**
   * Get real-time suggestions as user types
   */
  async getSuggestions(
    draft: string,
    context: CompositionContext
  ): Promise<CompositionSuggestion[]> {
    if (!draft.trim()) return [];

    const prompt = this.buildSuggestionPrompt(draft, context);

    try {
      const response = await this.assistantAgent.chat(prompt, []);
      
      // Try to extract suggestions from response
      return this.extractSuggestions(response.text, draft);
    } catch (error) {
      console.error('[CompositionAssistant] Error:', error);
      return [];
    }
  }

  /**
   * Get alternative phrasings
   */
  async getAlternatives(
    phrase: string,
    context: CompositionContext
  ): Promise<string[]> {
    const prompt = `为这句话提供3-5个替代表达方式：

"${phrase}"

平台：${this.getPlatformName(context.platform)}
关系：${context.relationship || '未指定'}
目标：${context.goal || '通用'}

要求：
- 保持原意
- 适合平台和关系
- 自然流畅
- 提供不同语气选项

格式：每行一个替代表达`;

    try {
      const response = await this.assistantAgent.chat(prompt, []);
      return this.extractAlternatives(response.text);
    } catch (error) {
      console.error('[CompositionAssistant] Error:', error);
      return [];
    }
  }

  /**
   * Check cultural appropriateness
   */
  async checkAppropriateness(
    draft: string,
    context: CompositionContext
  ): Promise<{
    appropriate: boolean;
    issues: Array<{ type: string; description: string; suggestion: string }>;
  }> {
    const prompt = `检查这条消息的文化适当性：

"${draft}"

平台：${this.getPlatformName(context.platform)}
关系：${context.relationship || '未指定'}

检查：
1. 语气是否合适
2. 是否有文化禁忌
3. 是否尊重对方
4. 是否符合平台习惯

如果发现问题，提供具体建议。`;

    try {
      const response = await this.assistantAgent.chat(prompt, []);
      
      // Simple check - in production, parse structured response
      const hasIssues = response.text.includes('不') && 
                       (response.text.includes('合适') || response.text.includes('问题'));
      
      return {
        appropriate: !hasIssues,
        issues: hasIssues ? [{ 
          type: 'cultural',
          description: '可能需要调整',
          suggestion: response.text.substring(0, 200)
        }] : [],
      };
    } catch (error) {
      console.error('[CompositionAssistant] Error:', error);
      return { appropriate: true, issues: [] };
    }
  }

  /**
   * Build suggestion prompt
   */
  private buildSuggestionPrompt(draft: string, context: CompositionContext): string {
    return `为这条消息草稿提供改进建议：

"${draft}"

平台：${this.getPlatformName(context.platform)}
关系：${context.relationship || '未指定'}
目标：${context.goal || '通用'}

请提供：
1. 语气调整建议
2. 文化适当性检查
3. 清晰度改进
4. 关系建设建议

格式：简洁明了，直接给出改进版本和原因。`;
  }

  /**
   * Extract suggestions from response
   */
  private extractSuggestions(response: string, original: string): CompositionSuggestion[] {
    const suggestions: CompositionSuggestion[] = [];
    
    // Simple extraction - in production, use structured parsing
    const lines = response.split('\n').filter(l => l.trim());
    
    for (const line of lines) {
      if (line.includes('建议') || line.includes('改进') || line.includes('可以')) {
        suggestions.push({
          original,
          improved: line.substring(0, 100),
          reason: 'AI建议',
          type: 'cultural',
          confidence: 0.7,
        });
      }
    }

    return suggestions.slice(0, 3); // Limit to 3 suggestions
  }

  /**
   * Extract alternatives from response
   */
  private extractAlternatives(response: string): string[] {
    return response
      .split('\n')
      .map(line => line.replace(/^\d+[\.\)]\s*/, '').trim())
      .filter(line => line.length > 0 && line.length < 100)
      .slice(0, 5);
  }

  /**
   * Get platform name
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
}

