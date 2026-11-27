/**
 * Content Generation Engine - The Curriculum Fuel Factory
 * 
 * Systematically fills every level with rich, engaging content
 */

export type ContentSource = 
  | 'authentic_news'
  | 'literature'
  | 'social_media'
  | 'entertainment'
  | 'ai_generated'
  | 'user_contributed';

export type ContentType = 
  | 'vocabulary'
  | 'conversation'
  | 'reading'
  | 'listening'
  | 'writing'
  | 'grammar'
  | 'cultural';

export type DifficultyLevel = 
  | 'absolute_beginner'
  | 'beginner'
  | 'elementary'
  | 'intermediate'
  | 'upper_intermediate'
  | 'advanced'
  | 'fluent'
  | 'expert';

export interface ContentItem {
  id: string;
  type: ContentType;
  source: ContentSource;
  difficulty: DifficultyLevel;
  hskLevel: number;
  title: string;
  content: string;
  vocabulary: string[];
  grammarPoints: string[];
  culturalNotes: string[];
  activities: ContentActivity[];
  metadata: {
    createdAt: Date;
    updatedAt: Date;
    validated: boolean;
    usageCount: number;
    averageRating?: number;
  };
}

export interface ContentActivity {
  type: 'cloze' | 'comprehension' | 'matching' | 'translation' | 'conversation' | 'writing';
  question: string;
  options?: string[];
  correctAnswer: string | string[];
  explanation?: string;
}

export interface ContentGenerationConfig {
  targetLevel: DifficultyLevel;
  contentType: ContentType;
  theme?: string;
  vocabularyRange?: string[];
  grammarStructures?: string[];
  culturalDepth?: 'surface' | 'moderate' | 'deep';
  personalization?: {
    userInterests?: string[];
    learningGaps?: string[];
  };
}

export interface ContentPipeline {
  sources: {
    authenticMaterials: {
      news: string[];
      literature: string[];
      socialMedia: string[];
      entertainment: string[];
    };
    aiGenerated: {
      scaffoldedConversations: boolean;
      situationalRolePlays: boolean;
      grammarExplanations: boolean;
      culturalNotes: boolean;
    };
    userContributed: {
      realQuestions: boolean;
      difficultyRatings: boolean;
      personalStories: boolean;
    };
  };
  processing: {
    difficultyGrading: 'HSK_aligned_automated_assessment';
    vocabularyExtraction: 'frequency_based_priority';
    culturalAnnotation: 'ai_enhanced_context';
    activityGeneration: 'multiple_interaction_formats';
  };
}

export const CONTENT_PIPELINE: ContentPipeline = {
  sources: {
    authenticMaterials: {
      news: ['人民网', '新华网', '央视新闻'],
      literature: ['现代文学作品', '网络小说', '诗歌'],
      socialMedia: ['微博热搜', '知乎问答', '豆瓣小组'],
      entertainment: ['电视剧台词', '电影剧本', '综艺节目'],
    },
    aiGenerated: {
      scaffoldedConversations: true,
      situationalRolePlays: true,
      grammarExplanations: true,
      culturalNotes: true,
    },
    userContributed: {
      realQuestions: true,
      difficultyRatings: true,
      personalStories: true,
    },
  },
  processing: {
    difficultyGrading: 'HSK_aligned_automated_assessment',
    vocabularyExtraction: 'frequency_based_priority',
    culturalAnnotation: 'ai_enhanced_context',
    activityGeneration: 'multiple_interaction_formats',
  },
};

