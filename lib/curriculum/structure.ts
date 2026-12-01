/**
 * Comprehensive Mandarin Curriculum Structure
 * 
 * From zero to fluency: reading newspapers, discussing current affairs,
 * calculating financial ratios, and everything in between.
 */

export type ProficiencyLevel = 
  | 'absolute-beginner'    // Zero knowledge
  | 'beginner'              // Basic phrases
  | 'elementary'           // Simple conversations
  | 'intermediate'          // Daily life topics
  | 'upper-intermediate'    // Complex topics
  | 'advanced'              // Professional topics
  | 'fluent'                // Native-like
  | 'expert';               // Academic/professional mastery

export type CurriculumModule = 
  | 'foundations'           // Pinyin, tones, basics
  | 'daily-life'            // Greetings, food, shopping
  | 'social-interaction'    // Making friends, small talk
  | 'academic'             // School, studying, research
  | 'business'             // Professional communication
  | 'finance'              // Banking, investments, ratios
  | 'current-affairs'      // News, politics, society
  | 'culture'              // Traditions, history, arts
  | 'media'                // Reading newspapers, articles
  | 'specialized';         // Domain-specific topics

export interface LearningObjective {
  id: string;
  title: string;
  description: string;
  skills: string[];
  prerequisites: string[];
  estimatedHours: number;
}

export interface CurriculumStage {
  level: ProficiencyLevel;
  modules: CurriculumModule[];
  objectives: LearningObjective[];
  milestones: string[];
  estimatedDuration: string; // e.g., "3-6 months"
}

export const CURRICULUM_PATH: Record<ProficiencyLevel, CurriculumStage> = {
  'absolute-beginner': {
    level: 'absolute-beginner',
    modules: ['foundations'],
    objectives: [
      {
        id: 'obj-001',
        title: 'Master Pinyin System',
        description: 'Learn all pinyin sounds, initials, finals, and tones',
        skills: ['Pinyin recognition', 'Tone differentiation', 'Pronunciation basics'],
        prerequisites: [],
        estimatedHours: 20,
      },
      {
        id: 'obj-002',
        title: 'Basic Greetings',
        description: 'Learn essential greetings and polite expressions',
        skills: ['Greetings', 'Introductions', 'Basic politeness'],
        prerequisites: ['obj-001'],
        estimatedHours: 10,
      },
      {
        id: 'obj-003',
        title: 'Numbers and Time',
        description: 'Count, tell time, and discuss dates',
        skills: ['Numbers 1-100', 'Time expressions', 'Calendar basics'],
        prerequisites: ['obj-001'],
        estimatedHours: 15,
      },
    ],
    milestones: [
      'Can pronounce all pinyin sounds correctly',
      'Can greet and introduce yourself',
      'Can count to 100 and tell time',
    ],
    estimatedDuration: '1-2 months',
  },

  'beginner': {
    level: 'beginner',
    modules: ['foundations', 'daily-life'],
    objectives: [
      {
        id: 'obj-004',
        title: 'Daily Activities',
        description: 'Talk about daily routines and activities',
        skills: ['Daily verbs', 'Time expressions', 'Simple sentences'],
        prerequisites: ['obj-002', 'obj-003'],
        estimatedHours: 20,
      },
      {
        id: 'obj-005',
        title: 'Food and Dining',
        description: 'Order food, discuss preferences, and navigate restaurants',
        skills: ['Food vocabulary', 'Ordering', 'Preferences'],
        prerequisites: ['obj-004'],
        estimatedHours: 25,
      },
      {
        id: 'obj-006',
        title: 'Shopping Basics',
        description: 'Shop, bargain, and handle transactions',
        skills: ['Shopping vocabulary', 'Bargaining', 'Money transactions'],
        prerequisites: ['obj-005'],
        estimatedHours: 20,
      },
    ],
    milestones: [
      'Can describe daily routine',
      'Can order food in a restaurant',
      'Can shop and handle basic transactions',
    ],
    estimatedDuration: '2-3 months',
  },

  'elementary': {
    level: 'elementary',
    modules: ['daily-life', 'social-interaction'],
    objectives: [
      {
        id: 'obj-007',
        title: 'Making Friends',
        description: 'Introduce yourself, make small talk, and build relationships',
        skills: ['Conversation starters', 'Asking questions', 'Sharing information'],
        prerequisites: ['obj-006'],
        estimatedHours: 25,
      },
      {
        id: 'obj-008',
        title: 'Family and Relationships',
        description: 'Discuss family members and relationships',
        skills: ['Family vocabulary', 'Relationship terms', 'Describing people'],
        prerequisites: ['obj-007'],
        estimatedHours: 20,
      },
      {
        id: 'obj-009',
        title: 'Hobbies and Interests',
        description: 'Talk about hobbies, interests, and leisure activities',
        skills: ['Hobby vocabulary', 'Expressing preferences', 'Making plans'],
        prerequisites: ['obj-008'],
        estimatedHours: 20,
      },
    ],
    milestones: [
      'Can have basic conversations with native speakers',
      'Can discuss family and relationships',
      'Can talk about hobbies and make plans',
    ],
    estimatedDuration: '3-4 months',
  },

  'intermediate': {
    level: 'intermediate',
    modules: ['social-interaction', 'daily-life', 'culture'],
    objectives: [
      {
        id: 'obj-010',
        title: 'Travel and Transportation',
        description: 'Navigate travel situations, book tickets, ask directions',
        skills: ['Travel vocabulary', 'Directions', 'Booking', 'Transportation'],
        prerequisites: ['obj-009'],
        estimatedHours: 30,
      },
      {
        id: 'obj-011',
        title: 'Health and Medical',
        description: 'Discuss health issues, visit doctors, describe symptoms',
        skills: ['Medical vocabulary', 'Describing symptoms', 'Medical appointments'],
        prerequisites: ['obj-010'],
        estimatedHours: 25,
      },
      {
        id: 'obj-012',
        title: 'Chinese Culture Basics',
        description: 'Understand basic cultural concepts, traditions, and customs',
        skills: ['Cultural vocabulary', 'Traditions', 'Social customs'],
        prerequisites: ['obj-011'],
        estimatedHours: 30,
      },
    ],
    milestones: [
      'Can travel independently in Chinese-speaking regions',
      'Can handle medical situations',
      'Can understand basic cultural context',
    ],
    estimatedDuration: '4-6 months',
  },

  'upper-intermediate': {
    level: 'upper-intermediate',
    modules: ['academic', 'business', 'culture'],
    objectives: [
      {
        id: 'obj-013',
        title: 'Academic Chinese',
        description: 'Read academic texts, write essays, discuss research',
        skills: ['Academic vocabulary', 'Essay writing', 'Research discussion'],
        prerequisites: ['obj-012'],
        estimatedHours: 40,
      },
      {
        id: 'obj-014',
        title: 'Business Communication',
        description: 'Participate in meetings, write emails, give presentations',
        skills: ['Business vocabulary', 'Professional communication', 'Presentations'],
        prerequisites: ['obj-013'],
        estimatedHours: 45,
      },
      {
        id: 'obj-015',
        title: 'Media Consumption',
        description: 'Read news articles, watch TV shows, understand media',
        skills: ['News vocabulary', 'Media comprehension', 'Current events'],
        prerequisites: ['obj-014'],
        estimatedHours: 40,
      },
    ],
    milestones: [
      'Can read academic texts and write essays',
      'Can participate in business meetings',
      'Can read news articles and understand media',
    ],
    estimatedDuration: '6-9 months',
  },

  'advanced': {
    level: 'advanced',
    modules: ['business', 'finance', 'current-affairs', 'media'],
    objectives: [
      {
        id: 'obj-016',
        title: 'Financial Chinese',
        description: 'Discuss banking, investments, and financial concepts',
        skills: ['Financial vocabulary', 'Banking terms', 'Investment concepts'],
        prerequisites: ['obj-015'],
        estimatedHours: 50,
      },
      {
        id: 'obj-017',
        title: 'Reading Newspapers',
        description: 'Read and understand Chinese newspapers and news articles',
        skills: ['News vocabulary', 'Formal writing', 'Current events analysis'],
        prerequisites: ['obj-016'],
        estimatedHours: 60,
      },
      {
        id: 'obj-018',
        title: 'Discussing Current Affairs',
        description: 'Engage in discussions about politics, society, and current events',
        skills: ['Political vocabulary', 'Social issues', 'Debate and discussion'],
        prerequisites: ['obj-017'],
        estimatedHours: 50,
      },
    ],
    milestones: [
      'Can discuss financial topics fluently',
      'Can read newspapers independently',
      'Can engage in current affairs discussions',
    ],
    estimatedDuration: '9-12 months',
  },

  'fluent': {
    level: 'fluent',
    modules: ['finance', 'current-affairs', 'specialized'],
    objectives: [
      {
        id: 'obj-019',
        title: 'Professional Financial Analysis',
        description: 'Calculate and discuss liquidity ratios, financial metrics, banking operations',
        skills: ['Financial ratios', 'Banking operations', 'Financial analysis'],
        prerequisites: ['obj-018'],
        estimatedHours: 60,
      },
      {
        id: 'obj-020',
        title: 'Advanced Current Affairs',
        description: 'Deep discussions on complex social, political, and economic issues',
        skills: ['Complex analysis', 'Nuanced discussion', 'Expert-level vocabulary'],
        prerequisites: ['obj-019'],
        estimatedHours: 70,
      },
      {
        id: 'obj-021',
        title: 'Specialized Domains',
        description: 'Master domain-specific Chinese (law, medicine, tech, etc.)',
        skills: ['Domain vocabulary', 'Professional terminology', 'Expert communication'],
        prerequisites: ['obj-020'],
        estimatedHours: 80,
      },
    ],
    milestones: [
      'Can calculate and discuss financial ratios in Chinese',
      'Can engage in expert-level current affairs discussions',
      'Can communicate professionally in specialized domains',
    ],
    estimatedDuration: '12-18 months',
  },

  'expert': {
    level: 'expert',
    modules: ['specialized', 'current-affairs', 'media'],
    objectives: [
      {
        id: 'obj-022',
        title: 'Academic Mastery',
        description: 'Read and write academic papers, conduct research in Chinese',
        skills: ['Academic writing', 'Research methodology', 'Scholarly discussion'],
        prerequisites: ['obj-021'],
        estimatedHours: 100,
      },
      {
        id: 'obj-023',
        title: 'Professional Expertise',
        description: 'Work professionally in Chinese-speaking environments at expert level',
        skills: ['Expert communication', 'Professional writing', 'Leadership communication'],
        prerequisites: ['obj-022'],
        estimatedHours: 100,
      },
      {
        id: 'obj-024',
        title: 'Cultural Mastery',
        description: 'Deep understanding of Chinese culture, history, and nuances',
        skills: ['Cultural fluency', 'Historical knowledge', 'Nuanced understanding'],
        prerequisites: ['obj-023'],
        estimatedHours: 100,
      },
    ],
    milestones: [
      'Can write academic papers in Chinese',
      'Can lead professional teams in Chinese',
      'Can understand and discuss cultural nuances at native level',
    ],
    estimatedDuration: '18-24 months',
  },
};

/**
 * Get curriculum stage by level
 */
/**
 * The proficiency ladder, in order. This is the one list: the dashboard, the
 * path visualiser, `getNextLevel` and `getTotalHoursToLevel` all read it, so a
 * level cannot be inserted in one place and forgotten in another.
 */
export const PROFICIENCY_LEVELS: readonly ProficiencyLevel[] = [
  'absolute-beginner',
  'beginner',
  'elementary',
  'intermediate',
  'upper-intermediate',
  'advanced',
  'fluent',
  'expert',
] as const;

export function getCurriculumStage(level: ProficiencyLevel): CurriculumStage {
  return CURRICULUM_PATH[level];
}

/**
 * Get next level in progression
 */
export function getNextLevel(currentLevel: ProficiencyLevel): ProficiencyLevel | null {
  const levels = PROFICIENCY_LEVELS;
  const currentIndex = levels.indexOf(currentLevel);
  return currentIndex < levels.length - 1 ? levels[currentIndex + 1] : null;
}

/**
 * Get all prerequisites for an objective
 */
export function getObjectivePrerequisites(objectiveId: string): LearningObjective[] {
  const prerequisites: LearningObjective[] = [];
  const visited = new Set<string>();

  function collectPrereqs(objId: string) {
    if (visited.has(objId)) return;
    visited.add(objId);

    for (const stage of Object.values(CURRICULUM_PATH)) {
      const obj = stage.objectives.find(o => o.id === objId);
      if (obj) {
        for (const prereqId of obj.prerequisites) {
          const prereq = findObjective(prereqId);
          if (prereq) {
            prerequisites.push(prereq);
            collectPrereqs(prereqId);
          }
        }
      }
    }
  }

  collectPrereqs(objectiveId);
  return prerequisites;
}

function findObjective(objectiveId: string): LearningObjective | null {
  for (const stage of Object.values(CURRICULUM_PATH)) {
    const obj = stage.objectives.find(o => o.id === objectiveId);
    if (obj) return obj;
  }
  return null;
}

/**
 * Calculate total estimated hours to reach a level
 */
export function getTotalHoursToLevel(targetLevel: ProficiencyLevel): number {
  const levels = PROFICIENCY_LEVELS;
  
  const targetIndex = levels.indexOf(targetLevel);
  let totalHours = 0;

  for (let i = 0; i <= targetIndex; i++) {
    const stage = CURRICULUM_PATH[levels[i]];
    totalHours += stage.objectives.reduce((sum, obj) => sum + obj.estimatedHours, 0);
  }

  return totalHours;
}

