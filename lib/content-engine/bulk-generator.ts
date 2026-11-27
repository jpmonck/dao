/**
 * Bulk Content Generator
 * 
 * Rapidly generates large volumes of content for curriculum population
 */

import { ContentGenerator } from './generator';
import { ContentItem, DifficultyLevel, ContentType } from './core';

export interface BulkGenerationPlan {
  level: DifficultyLevel;
  contentTypes: ContentType[];
  themes: string[];
  quantities: {
    conversations: number;
    vocabularySets: number;
    readingMaterials: number;
    activities: number;
  };
}

export class BulkContentGenerator {
  private generator: ContentGenerator;

  constructor() {
    this.generator = new ContentGenerator();
  }

  /**
   * Generate content for a level
   */
  async generateLevelContent(plan: BulkGenerationPlan): Promise<ContentItem[]> {
    const allContent: ContentItem[] = [];

    // Generate conversations
    for (let i = 0; i < plan.quantities.conversations; i++) {
      const theme = plan.themes[i % plan.themes.length];
      try {
        const conversation = await this.generator.generateConversation({
          targetLevel: plan.level,
          contentType: 'conversation',
          theme,
        });
        allContent.push(conversation);
      } catch (error) {
        console.error(`[BulkGenerator] Error generating conversation ${i}:`, error);
      }
    }

    // Generate vocabulary sets
    for (let i = 0; i < plan.quantities.vocabularySets; i++) {
      const theme = plan.themes[i % plan.themes.length];
      try {
        const vocabSet = await this.generator.generateVocabularySet(theme, plan.level, 20);
        allContent.push(vocabSet);
      } catch (error) {
        console.error(`[BulkGenerator] Error generating vocabulary ${i}:`, error);
      }
    }

    // Generate reading materials
    for (let i = 0; i < plan.quantities.readingMaterials; i++) {
      const theme = plan.themes[i % plan.themes.length];
      try {
        const reading = await this.generator.generateReadingMaterial({
          targetLevel: plan.level,
          contentType: 'reading',
          theme,
        });
        allContent.push(reading);
      } catch (error) {
        console.error(`[BulkGenerator] Error generating reading ${i}:`, error);
      }
    }

    return allContent;
  }

  /**
   * Generate foundation content (absolute beginner)
   */
  async generateFoundationContent(): Promise<ContentItem[]> {
    const plan: BulkGenerationPlan = {
      level: 'absolute_beginner',
      contentTypes: ['vocabulary', 'conversation', 'grammar'],
      themes: [
        '问候和介绍',
        '数字和时间',
        '基本日常用语',
        '食物和饮料',
        '家庭和朋友',
      ],
      quantities: {
        conversations: 20,
        vocabularySets: 10,
        readingMaterials: 10,
        activities: 50,
      },
    };

    return this.generateLevelContent(plan);
  }

  /**
   * Generate rapid expansion content (beginner to intermediate)
   */
  async generateRapidExpansionContent(): Promise<ContentItem[]> {
    const plans: BulkGenerationPlan[] = [
      {
        level: 'beginner',
        contentTypes: ['conversation', 'vocabulary', 'reading'],
        themes: [
          '购物',
          '交通',
          '餐厅',
          '住宿',
          '问路',
        ],
        quantities: {
          conversations: 30,
          vocabularySets: 15,
          readingMaterials: 20,
          activities: 100,
        },
      },
      {
        level: 'elementary',
        contentTypes: ['conversation', 'reading', 'writing'],
        themes: [
          '兴趣爱好',
          '工作学习',
          '健康医疗',
          '旅行',
          '社交活动',
        ],
        quantities: {
          conversations: 40,
          vocabularySets: 20,
          readingMaterials: 30,
          activities: 150,
        },
      },
    ];

    const allContent: ContentItem[] = [];
    for (const plan of plans) {
      const content = await this.generateLevelContent(plan);
      allContent.push(...content);
    }

    return allContent;
  }

  /**
   * Generate with rate limiting
   */
  async generateWithRateLimit(
    generator: () => Promise<ContentItem>,
    delayMs: number = 1000
  ): Promise<ContentItem | null> {
    try {
      const result = await generator();
      await this.delay(delayMs);
      return result;
    } catch (error) {
      console.error('[BulkGenerator] Rate limit error:', error);
      return null;
    }
  }

  /**
   * Delay helper
   */
  private delay(ms: number): Promise<void> {
    return new Promise(resolve => setTimeout(resolve, ms));
  }
}

