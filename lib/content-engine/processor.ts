/**
 * Real-Content Processing Engine
 * 
 * Processes authentic materials (news, social media, etc.) into learning content
 */

import { ContentItem, DifficultyLevel } from './core';
import { NewsImmersionEngine } from '../tsinghua-plus/news-engine';

export class RealContentProcessor {
  private newsEngine: NewsImmersionEngine;

  constructor() {
    this.newsEngine = new NewsImmersionEngine();
  }

  /**
   * Process news article into learning content
   */
  async processNewsArticle(
    article: { title: string; content: string; source: string }
  ): Promise<ContentItem> {
    const processed = await this.newsEngine.processArticle(article);

    return {
      id: `news-${processed.id}`,
      type: 'reading',
      source: 'authentic_news',
      difficulty: processed.difficulty,
      hskLevel: processed.hskLevel,
      title: processed.title,
      content: processed.content,
      vocabulary: processed.vocabulary,
      grammarPoints: [],
      culturalNotes: processed.culturalAnnotations.map(a => 
        `${a.phrase}: ${a.explanation}`
      ),
      activities: this.generateNewsActivities(processed),
      metadata: {
        createdAt: processed.publishedAt,
        updatedAt: new Date(),
        validated: false,
        usageCount: 0,
      },
    };
  }

  /**
   * Process social media post
   */
  async processSocialMediaPost(
    post: { text: string; platform: string; author?: string }
  ): Promise<ContentItem> {
    // Extract vocabulary
    const vocabulary = this.extractVocabulary(post.text);
    
    // Grade difficulty
    const difficulty = this.gradeDifficulty(vocabulary);
    
    // Identify slang and cultural references
    const culturalNotes = await this.identifyCulturalReferences(post.text);

    return {
      id: `social-${Date.now()}`,
      type: 'reading',
      source: 'social_media',
      difficulty,
      hskLevel: this.difficultyToHSK(difficulty),
      title: `社交媒体内容 - ${post.platform}`,
      content: post.text,
      vocabulary,
      grammarPoints: [],
      culturalNotes,
      activities: this.generateSocialMediaActivities(post.text),
      metadata: {
        createdAt: new Date(),
        updatedAt: new Date(),
        validated: false,
        usageCount: 0,
      },
    };
  }

  /**
   * Process literature excerpt
   */
  async processLiterature(
    excerpt: { text: string; title: string; author: string }
  ): Promise<ContentItem> {
    const vocabulary = this.extractVocabulary(excerpt.text);
    const difficulty = this.gradeDifficulty(vocabulary);

    return {
      id: `lit-${Date.now()}`,
      type: 'reading',
      source: 'literature',
      difficulty,
      hskLevel: this.difficultyToHSK(difficulty),
      title: `${excerpt.title} - ${excerpt.author}`,
      content: excerpt.text,
      vocabulary,
      grammarPoints: [],
      culturalNotes: [`选自《${excerpt.title}》，作者：${excerpt.author}`],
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
   * Extract vocabulary from text
   */
  private extractVocabulary(text: string): string[] {
    const words = new Set<string>();
    const chars = text.split('');

    // Extract 2-4 character words
    for (let i = 0; i < chars.length - 1; i++) {
      if (this.isChineseChar(chars[i])) {
        // 2-char
        if (i < chars.length - 1 && this.isChineseChar(chars[i + 1])) {
          words.add(chars[i] + chars[i + 1]);
        }
        // 3-char
        if (i < chars.length - 2 && this.isChineseChar(chars[i + 2])) {
          words.add(chars[i] + chars[i + 1] + chars[i + 2]);
        }
        // 4-char (成语)
        if (i < chars.length - 3 && this.isChineseChar(chars[i + 3])) {
          words.add(chars[i] + chars[i + 1] + chars[i + 2] + chars[i + 3]);
        }
      }
    }

    return Array.from(words).slice(0, 50);
  }

  /**
   * Grade difficulty
   */
  private gradeDifficulty(vocabulary: string[]): DifficultyLevel {
    // Simple heuristic - in production, use HSK word lists
    const avgLength = vocabulary.reduce((sum, word) => sum + word.length, 0) / vocabulary.length;
    
    if (avgLength < 2) return 'beginner';
    if (avgLength < 2.5) return 'elementary';
    if (avgLength < 3) return 'intermediate';
    if (avgLength < 3.5) return 'upper_intermediate';
    return 'advanced';
  }

  /**
   * Identify cultural references
   */
  private async identifyCulturalReferences(text: string): Promise<string[]> {
    // Placeholder - in production, use AI to identify cultural references
    const culturalMarkers = ['传统', '文化', '历史', '习俗', '节日'];
    const notes: string[] = [];

    culturalMarkers.forEach(marker => {
      if (text.includes(marker)) {
        notes.push(`包含文化概念：${marker}`);
      }
    });

    return notes;
  }

  /**
   * Generate activities for news article
   */
  private generateNewsActivities(processed: any): ContentItem['activities'] {
    return [
      {
        type: 'comprehension',
        question: '这篇文章的主要观点是什么？',
        correctAnswer: '需要根据文章内容回答',
      },
      {
        type: 'cloze',
        question: '请填写合适的词汇',
        correctAnswer: processed.vocabulary[0] || '',
      },
    ];
  }

  /**
   * Generate activities for social media
   */
  private generateSocialMediaActivities(text: string): ContentItem['activities'] {
    return [
      {
        type: 'comprehension',
        question: '这条消息的情感色彩是什么？',
        correctAnswer: '需要分析',
      },
      {
        type: 'translation',
        question: '请翻译这条消息',
        correctAnswer: '翻译内容',
      },
    ];
  }

  /**
   * Check if character is Chinese
   */
  private isChineseChar(char: string): boolean {
    return /[\u4e00-\u9fa5]/.test(char);
  }

  /**
   * Convert difficulty to HSK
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

