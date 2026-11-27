/**
 * AI-Powered Content Generator
 * 
 * Generates conversations, exercises, and learning materials
 */

import { DeepSeekAgent } from '../mastra/deepseek-agent';
import { ContentItem, ContentGenerationConfig, ContentActivity, DifficultyLevel } from './core';

export class ContentGenerator {
  private generatorAgent: DeepSeekAgent;

  constructor() {
    this.generatorAgent = new DeepSeekAgent({
      model: 'deepseek-chat',
      apiKey: process.env.DEEPSEEK_API_KEY || '',
      systemPrompt: `你是专业的中文教学内容生成专家。

你的任务：
1. 根据难度级别生成适合的学习内容
2. 创建自然的对话和情境
3. 提取关键词汇和语法点
4. 提供文化注释
5. 生成配套练习

要求：
- 内容自然、真实、实用
- 难度控制准确
- 文化背景丰富
- 练习形式多样`,
      temperature: 0.8,
      maxTokens: 3000,
    });
  }

  /**
   * Generate conversation
   */
  async generateConversation(config: ContentGenerationConfig): Promise<ContentItem> {
    const prompt = this.buildConversationPrompt(config);
    
    try {
      const response = await this.generatorAgent.chat(prompt, []);
      return this.parseConversationContent(response.text, config);
    } catch (error) {
      console.error('[ContentGenerator] Error:', error);
      throw error;
    }
  }

  /**
   * Generate vocabulary set
   */
  async generateVocabularySet(
    theme: string,
    level: DifficultyLevel,
    count: number = 20
  ): Promise<ContentItem> {
    const prompt = `生成${count}个关于"${theme}"的词汇，难度级别：${level}。

要求：
1. 词汇适合该难度级别
2. 提供拼音和英文翻译
3. 每个词提供例句
4. 标注词性

格式：
词汇 | 拼音 | 英文 | 词性 | 例句`;

    try {
      const response = await this.generatorAgent.chat(prompt, []);
      return this.parseVocabularyContent(response.text, theme, level);
    } catch (error) {
      console.error('[ContentGenerator] Error:', error);
      throw error;
    }
  }

  /**
   * Generate reading material
   */
  async generateReadingMaterial(config: ContentGenerationConfig): Promise<ContentItem> {
    const prompt = this.buildReadingPrompt(config);
    
    try {
      const response = await this.generatorAgent.chat(prompt, []);
      return this.parseReadingContent(response.text, config);
    } catch (error) {
      console.error('[ContentGenerator] Error:', error);
      throw error;
    }
  }

  /**
   * Generate activities for content
   */
  async generateActivities(
    content: ContentItem,
    activityTypes: ContentActivity['type'][]
  ): Promise<ContentActivity[]> {
    const activities: ContentActivity[] = [];

    for (const type of activityTypes) {
      const activity = await this.generateActivity(content, type);
      if (activity) activities.push(activity);
    }

    return activities;
  }

  /**
   * Build conversation prompt
   */
  private buildConversationPrompt(config: ContentGenerationConfig): string {
    const { targetLevel, theme, vocabularyRange, grammarStructures } = config;

    return `生成一个适合${targetLevel}水平的中文对话。

主题：${theme || '日常对话'}
难度级别：${targetLevel}
${vocabularyRange ? `词汇范围：${vocabularyRange.join(', ')}` : ''}
${grammarStructures ? `语法结构：${grammarStructures.join(', ')}` : ''}

要求：
1. 对话自然、真实
2. 包含8-12轮对话
3. 每句话标注拼音
4. 提供英文翻译
5. 标注关键词汇和语法点
6. 添加文化注释

格式：
角色A: [中文] (拼音) - [英文]
角色B: [中文] (拼音) - [英文]
...
词汇：[词汇1], [词汇2], ...
语法：[语法点1], [语法点2], ...
文化：[文化注释]`;
  }

  /**
   * Build reading prompt
   */
  private buildReadingPrompt(config: ContentGenerationConfig): string {
    const { targetLevel, theme, vocabularyRange } = config;

    return `生成一篇适合${targetLevel}水平的中文阅读材料。

主题：${theme || '通用话题'}
难度级别：${targetLevel}
${vocabularyRange ? `词汇范围：${vocabularyRange.join(', ')}` : ''}
长度：200-400字

要求：
1. 内容有趣、实用
2. 难度适中
3. 包含关键词汇
4. 提供拼音标注（困难词汇）
5. 英文翻译
6. 文化背景说明`;
  }

  /**
   * Parse conversation content
   */
  private parseConversationContent(
    text: string,
    config: ContentGenerationConfig
  ): ContentItem {
    // Extract dialogue lines
    const dialogueLines = text.match(/角色[AB]:\s*(.+?)(?=角色[AB]:|词汇:|$)/gs) || [];
    const dialogue = dialogueLines.map(line => line.replace(/角色[AB]:\s*/, '').trim());

    // Extract vocabulary
    const vocabMatch = text.match(/词汇：(.+?)(?=语法:|文化:|$)/s);
    const vocabulary = vocabMatch
      ? vocabMatch[1].split(/[,，]/).map(v => v.trim()).filter(Boolean)
      : [];

    // Extract grammar points
    const grammarMatch = text.match(/语法：(.+?)(?=文化:|$)/s);
    const grammarPoints = grammarMatch
      ? grammarMatch[1].split(/[,，]/).map(g => g.trim()).filter(Boolean)
      : [];

    // Extract cultural notes
    const culturalMatch = text.match(/文化：(.+?)$/s);
    const culturalNotes = culturalMatch
      ? [culturalMatch[1].trim()]
      : [];

    return {
      id: `conv-${Date.now()}`,
      type: 'conversation',
      source: 'ai_generated',
      difficulty: config.targetLevel,
      hskLevel: this.difficultyToHSK(config.targetLevel),
      title: config.theme || '对话练习',
      content: dialogue.join('\n'),
      vocabulary,
      grammarPoints,
      culturalNotes,
      activities: [],
      metadata: {
        createdAt: new Date(),
        updatedAt: new Date(),
        validated: false,
        usageCount: 0,
      },
    };
  }

  /**
   * Parse vocabulary content
   */
  private parseVocabularyContent(
    text: string,
    theme: string,
    level: DifficultyLevel
  ): ContentItem {
    const lines = text.split('\n').filter(l => l.trim() && l.includes('|'));
    const vocabulary: string[] = [];

    lines.forEach(line => {
      const parts = line.split('|').map(p => p.trim());
      if (parts[0]) vocabulary.push(parts[0]);
    });

    return {
      id: `vocab-${Date.now()}`,
      type: 'vocabulary',
      source: 'ai_generated',
      difficulty: level,
      hskLevel: this.difficultyToHSK(level),
      title: `${theme} - 词汇集`,
      content: text,
      vocabulary,
      grammarPoints: [],
      culturalNotes: [],
      activities: [],
      metadata: {
        createdAt: new Date(),
        updatedAt: new Date(),
        validated: false,
        usageCount: 0,
      },
    };
  }

  /**
   * Parse reading content
   */
  private parseReadingContent(
    text: string,
    config: ContentGenerationConfig
  ): ContentItem {
    // Extract main text (before vocabulary/grammar sections)
    const mainText = text.split(/词汇：|语法：|文化：/)[0].trim();

    // Extract vocabulary from text
    const vocabMatch = text.match(/词汇：(.+?)(?=语法:|文化:|$)/s);
    const vocabulary = vocabMatch
      ? vocabMatch[1].split(/[,，]/).map(v => v.trim()).filter(Boolean)
      : [];

    return {
      id: `reading-${Date.now()}`,
      type: 'reading',
      source: 'ai_generated',
      difficulty: config.targetLevel,
      hskLevel: this.difficultyToHSK(config.targetLevel),
      title: config.theme || '阅读材料',
      content: mainText,
      vocabulary,
      grammarPoints: [],
      culturalNotes: [],
      activities: [],
      metadata: {
        createdAt: new Date(),
        updatedAt: new Date(),
        validated: false,
        usageCount: 0,
      },
    };
  }

  /**
   * Generate activity
   */
  private async generateActivity(
    content: ContentItem,
    type: ContentActivity['type']
  ): Promise<ContentActivity | null> {
    const prompt = this.buildActivityPrompt(content, type);

    try {
      const response = await this.generatorAgent.chat(prompt, []);
      return this.parseActivity(response.text, type);
    } catch (error) {
      console.error('[ContentGenerator] Activity generation error:', error);
      return null;
    }
  }

  /**
   * Build activity prompt
   */
  private buildActivityPrompt(content: ContentItem, type: ContentActivity['type']): string {
    const typeNames: Record<ContentActivity['type'], string> = {
      cloze: '完形填空',
      comprehension: '阅读理解',
      matching: '匹配练习',
      translation: '翻译练习',
      conversation: '对话练习',
      writing: '写作练习',
    };

    return `为以下内容生成${typeNames[type]}：

内容：
${content.content.substring(0, 500)}

难度：${content.difficulty}
词汇：${content.vocabulary.slice(0, 10).join(', ')}

要求：
1. 适合该难度级别
2. 题目清晰明确
3. 提供正确答案
4. 包含解释（如适用）`;
  }

  /**
   * Parse activity
   */
  private parseActivity(text: string, type: ContentActivity['type']): ContentActivity {
    // Simple parsing - in production, use structured output
    const lines = text.split('\n').filter(l => l.trim());
    const question = lines[0] || '练习题目';
    const answerMatch = text.match(/答案[：:]\s*(.+)/);
    const correctAnswer = answerMatch ? answerMatch[1].trim() : '';

    return {
      type,
      question,
      correctAnswer,
      explanation: text.includes('解释') ? text.split('解释')[1]?.substring(0, 200) : undefined,
    };
  }

  /**
   * Convert difficulty to HSK level
   */
  private difficultyToHSK(level: DifficultyLevel): number {
    const mapping: Record<DifficultyLevel, number> = {
      absolute_beginner: 1,
      beginner: 1,
      elementary: 2,
      intermediate: 3,
      upper_intermediate: 4,
      advanced: 5,
      fluent: 6,
      expert: 6,
    };
    return mapping[level] || 1;
  }
}

