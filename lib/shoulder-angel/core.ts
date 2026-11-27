/**
 * Shoulder Angel - Real-Time Life Augmentation System
 * 
 * Always-on cultural bridge for Chinese language and culture
 */

export type Platform = 'wechat' | 'douyin' | 'weibo' | 'xiaohongshu' | 'general';
export type IntegrationLevel = 'DEEP_INTEGRATION' | 'CONTENT_CONSUMPTION' | 'PUBLIC_DISCUSSION' | 'LIFESTYLE_IMMERSION';
export type AngelMode = 'discreetCoach' | 'intensiveTutor' | 'culturalTranslator' | 'emergencyLifeline';

export interface SocialMediaIntegration {
  platforms: {
    wechat: {
      level: IntegrationLevel;
      features: string[];
    };
    douyin: {
      level: IntegrationLevel;
      features: string[];
    };
    weibo: {
      level: IntegrationLevel;
      features: string[];
    };
    xiaohongshu: {
      level: IntegrationLevel;
      features: string[];
    };
  };
  accessMethods: {
    browserExtension: string;
    mobileApp: string;
    apiIntegration: string;
    screenshotAnalysis: string;
  };
}

export const SOCIAL_MEDIA_INTEGRATION: SocialMediaIntegration = {
  platforms: {
    wechat: {
      level: 'DEEP_INTEGRATION',
      features: [
        'message_composition_assistant',
        'moment_post_review',
        'voice_message_analysis',
        'group_chat_coaching',
      ],
    },
    douyin: {
      level: 'CONTENT_CONSUMPTION',
      features: [
        'video_caption_comprehension',
        'comment_section_practice',
        'trending_topic_explanation',
      ],
    },
    weibo: {
      level: 'PUBLIC_DISCUSSION',
      features: [
        'post_drafting_assistant',
        'hot_search_explanation',
        'netizen_slang_decoder',
      ],
    },
    xiaohongshu: {
      level: 'LIFESTYLE_IMMERSION',
      features: [
        'product_review_composition',
        'lifestyle_vocabulary',
        'influencer_speech_patterns',
      ],
    },
  },
  accessMethods: {
    browserExtension: 'real_time_web_assistant',
    mobileApp: 'keyboard_integration',
    apiIntegration: 'official_partnerships',
    screenshotAnalysis: 'fallback_method',
  },
};

export interface ShoulderAngelConfig {
  mode: AngelMode;
  platform: Platform;
  privacyLevel: 'local_only' | 'optional_cloud' | 'full_cloud';
  features: {
    compositionAssistant: boolean;
    readingCompanion: boolean;
    voiceAssistant: boolean;
    culturalContext: boolean;
  };
}

export interface MessageAnalysis {
  sentiment: 'positive' | 'neutral' | 'negative' | 'complex';
  culturalSubtext: string[];
  slangTerms: Array<{ term: string; meaning: string; context: string }>;
  urgency: 'low' | 'medium' | 'high' | 'critical';
  formalityLevel: 'very_formal' | 'formal' | 'casual' | 'very_casual';
  suggestions: Array<{
    type: 'tone_adjustment' | 'cultural_improvement' | 'clarity' | 'relationship';
    original: string;
    suggestion: string;
    reason: string;
  }>;
}

export interface RealTimeAnalysis {
  incomingMessages: {
    sentimentAnalysis: boolean;
    culturalSubtext: boolean;
    slangDecoding: boolean;
    urgencyAssessment: boolean;
  };
  outgoingDrafts: {
    toneAdjustment: boolean;
    culturalAppropriateness: boolean;
    clarityImprovement: boolean;
    relationshipBuilding: boolean;
  };
  voiceConversations: {
    realTimeWhisper: boolean;
    pronunciationCorrection: boolean;
    vocabularySuggestions: boolean;
    culturalCueAlerts: boolean;
  };
}

export const REAL_TIME_ANALYSIS: RealTimeAnalysis = {
  incomingMessages: {
    sentimentAnalysis: true,
    culturalSubtext: true,
    slangDecoding: true,
    urgencyAssessment: true,
  },
  outgoingDrafts: {
    toneAdjustment: true,
    culturalAppropriateness: true,
    clarityImprovement: true,
    relationshipBuilding: true,
  },
  voiceConversations: {
    realTimeWhisper: true,
    pronunciationCorrection: true,
    vocabularySuggestions: true,
    culturalCueAlerts: true,
  },
};

