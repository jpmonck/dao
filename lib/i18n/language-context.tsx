'use client';

import { createContext, useContext, useState, useEffect, ReactNode } from 'react';

export type Language = 'en' | 'zh' | 'zh-pinyin';

interface LanguageContextType {
  language: Language;
  setLanguage: (lang: Language) => void;
  t: (key: string) => string;
  tWithPinyin: (key: string) => { text: string; pinyin: string } | string;
}

const LanguageContext = createContext<LanguageContextType | undefined>(undefined);

// Translation dictionaries
const translations: Record<Language, Record<string, string>> = {
  en: {
    // Navigation
    'nav.today': 'Today',
    'nav.dashboard': 'Dashboard',
    'nav.learn': 'Radicals',
    'nav.curriculum': 'Curriculum',
    'nav.review': 'Review',
    'nav.tutors': 'Tutors',
    'nav.converse': 'Converse',
    'nav.vocabulary': 'Vocabulary',
    'nav.characters': 'Characters',
    'nav.write': 'Writing',
    'nav.read': 'Read',
    'nav.immerse': 'Immerse',
    'nav.atlas': 'Atlas',
    'nav.shapes': 'Study shapes',
    'nav.grammar': 'Grammar',
    'nav.drills': 'Drills',
    'nav.pronounce': 'Speaking',
    'nav.progress': 'Progress',
    'nav.features': 'Features',
    'nav.settings': 'Settings',
    'nav.profile': 'Profile',
    'nav.logout': 'Logout',
    'nav.login': 'Login',
    'nav.signUp': 'Sign Up',
    
    // User menu
    'user.dashboard': 'Dashboard',
    'user.features': 'Features',
    'user.progress': 'Progress & Achievements',
    'user.settings': 'Settings',
    'user.profile': 'Profile',
    'user.logout': 'Logout',
    
    // Common
    'common.loading': 'Loading...',
    'common.error': 'Error',
    'common.success': 'Success',
    'common.cancel': 'Cancel',
    'common.confirm': 'Confirm',
    'common.save': 'Save',
    'common.delete': 'Delete',
    'common.edit': 'Edit',
    'common.close': 'Close',
    
    // Learning
    'learn.title': 'Radical Learning',
    'learn.subtitle': 'Master Chinese radicals through interactive practice and gamified progression',
    'learn.selectRadical': 'Select a Radical',
    'learn.chooseRadical': 'Choose a radical from the sidebar to start learning',
    'learn.practice': 'Practice',
    'learn.story': 'Story',
    'learn.characters': 'Characters',
    
    // Practice
    'practice.flashcards': 'Flashcards',
    'practice.characterBuilder': 'Character Builder',
    'practice.toneTraining': 'Tone Training',
    'practice.writing': 'Writing Practice',
    'practice.stories': 'Story Memory',
    'practice.correct': 'Correct',
    'practice.total': 'Total',
    'practice.streak': 'Streak',
    'practice.accuracy': 'Accuracy',
    
    // Achievements
    'achievements.title': 'Achievements',
    'achievements.unlocked': 'unlocked',
    'achievements.all': 'All',
    'achievements.consistency': 'Consistency',
    'achievements.mastery': 'Mastery',
    'achievements.exploration': 'Exploration',
    'achievements.milestones': 'Milestones',
    'achievements.unlockedOnly': 'Unlocked Only',
    
    // Dashboard
    'dashboard.welcome': 'Welcome back',
    'dashboard.continueLearning': 'Continue your Chinese learning journey',
    'dashboard.streakDays': 'days streak',
    'dashboard.learner': 'Learner',
    'dashboard.overallProgress': 'Overall Progress',
    'dashboard.currentLevel': 'Current Level',
    'dashboard.lessonsCompleted': 'Lessons Completed',
    'dashboard.streak': 'Streak',
    'dashboard.learningPath': 'Learning Path',
    'dashboard.learningPathSubtitle': 'From zero to fluency',
    'dashboard.lessonsCompletedLabel': 'Lessons Completed',
    'dashboard.streakLabel': 'Streak',
    'dashboard.level': 'Level',
    'dashboard.practiceSessions': 'Practice Sessions',
    'dashboard.availableLessons': 'Available Lessons',
    'dashboard.practiceConversation': 'Practice Conversation',
    'dashboard.practiceConversationDesc': 'Have a voice conversation with an AI tutor and get instant feedback on your pronunciation and tone.',
    'dashboard.startConversation': 'Start Conversation',
    'dashboard.reviewProgress': 'Review Progress',
    'dashboard.reviewProgressDesc': 'See your past conversation sessions and track your improvement over time.',
    'dashboard.viewHistory': 'View History',
    'dashboard.startLesson': 'Start Lesson',
    'dashboard.reviewLesson': 'Review Lesson',
    'dashboard.days': 'days',
  },
  zh: {
    // Navigation
    'nav.today': '今日',
    'nav.dashboard': '仪表板',
    'nav.learn': '部首',
    'nav.curriculum': '课程',
    'nav.review': '复习',
    'nav.tutors': '导师',
    'nav.converse': '对话',
    'nav.vocabulary': '词汇',
    'nav.characters': '汉字',
    'nav.write': '书写',
    'nav.read': '阅读',
    'nav.immerse': '沉浸',
    'nav.atlas': '图谱',
    'nav.shapes': '学习强度',
    'nav.grammar': '语法',
    'nav.drills': '练习',
    'nav.pronounce': '发音',
    'nav.progress': '进度',
    'nav.features': '功能',
    'nav.settings': '设置',
    'nav.profile': '个人资料',
    'nav.logout': '退出',
    'nav.login': '登录',
    'nav.signUp': '注册',
    
    // User menu
    'user.dashboard': '仪表板',
    'user.features': '功能',
    'user.progress': '进度与成就',
    'user.settings': '设置',
    'user.profile': '个人资料',
    'user.logout': '退出',
    
    // Common
    'common.loading': '加载中...',
    'common.error': '错误',
    'common.success': '成功',
    'common.cancel': '取消',
    'common.confirm': '确认',
    'common.save': '保存',
    'common.delete': '删除',
    'common.edit': '编辑',
    'common.close': '关闭',
    
    // Learning
    'learn.title': '部首学习',
    'learn.subtitle': '通过互动练习和游戏化进度掌握中文部首',
    'learn.selectRadical': '选择一个部首',
    'learn.chooseRadical': '从侧边栏选择一个部首开始学习',
    'learn.practice': '练习',
    'learn.story': '故事',
    'learn.characters': '汉字',
    
    // Practice
    'practice.flashcards': '闪卡练习',
    'practice.characterBuilder': '汉字构建',
    'practice.toneTraining': '声调训练',
    'practice.writing': '书写练习',
    'practice.stories': '故事记忆',
    'practice.correct': '正确',
    'practice.total': '总数',
    'practice.streak': '连胜',
    'practice.accuracy': '准确率',
    
    // Achievements
    'achievements.title': '成就',
    'achievements.unlocked': '已解锁',
    'achievements.all': '全部',
    'achievements.consistency': '一致性',
    'achievements.mastery': '掌握',
    'achievements.exploration': '探索',
    'achievements.milestones': '里程碑',
    'achievements.unlockedOnly': '仅已解锁',
    
    // Dashboard
    'dashboard.welcome': '欢迎回来',
    'dashboard.continueLearning': '继续你的中文学习之旅',
    'dashboard.streakDays': '天连续学习',
    'dashboard.learner': '学习者',
    'dashboard.overallProgress': '整体进度',
    'dashboard.currentLevel': '当前等级',
    'dashboard.lessonsCompleted': '课程完成',
    'dashboard.streak': '连续学习',
    'dashboard.learningPath': '学习路径',
    'dashboard.learningPathSubtitle': '从零基础到流利掌握',
    'dashboard.lessonsCompletedLabel': '课程完成',
    'dashboard.streakLabel': '连续学习',
    'dashboard.level': '等级',
    'dashboard.practiceSessions': '练习会话',
    'dashboard.availableLessons': '可用课程',
    'dashboard.practiceConversation': '练习对话',
    'dashboard.practiceConversationDesc': '与AI导师进行语音对话，获得即时的发音和声调反馈。',
    'dashboard.startConversation': '开始对话',
    'dashboard.reviewProgress': '查看进度',
    'dashboard.reviewProgressDesc': '查看你过去的对话会话，跟踪你的进步。',
    'dashboard.viewHistory': '查看历史',
    'dashboard.startLesson': '开始课程',
    'dashboard.reviewLesson': '复习课程',
    'dashboard.days': '天',
  },
  'zh-pinyin': {
    // Same as zh, but will be rendered with pinyin
    'nav.today': '今日',
    'nav.dashboard': '仪表板',
    'nav.learn': '部首',
    'nav.curriculum': '课程',
    'nav.review': '复习',
    'nav.tutors': '导师',
    'nav.converse': '对话',
    'nav.vocabulary': '词汇',
    'nav.characters': '汉字',
    'nav.write': '书写',
    'nav.read': '阅读',
    'nav.immerse': '沉浸',
    'nav.atlas': '图谱',
    'nav.shapes': '学习强度',
    'nav.grammar': '语法',
    'nav.drills': '练习',
    'nav.pronounce': '发音',
    'nav.progress': '进度',
    'nav.features': '功能',
    'nav.settings': '设置',
    'nav.profile': '个人资料',
    'nav.logout': '退出',
    'nav.login': '登录',
    'nav.signUp': '注册',
    
    'user.dashboard': '仪表板',
    'user.features': '功能',
    'user.progress': '进度与成就',
    'user.settings': '设置',
    'user.profile': '个人资料',
    'user.logout': '退出',
    
    'common.loading': '加载中...',
    'common.error': '错误',
    'common.success': '成功',
    'common.cancel': '取消',
    'common.confirm': '确认',
    'common.save': '保存',
    'common.delete': '删除',
    'common.edit': '编辑',
    'common.close': '关闭',
    
    'learn.title': '部首学习',
    'learn.subtitle': '通过互动练习和游戏化进度掌握中文部首',
    'learn.selectRadical': '选择一个部首',
    'learn.chooseRadical': '从侧边栏选择一个部首开始学习',
    'learn.practice': '练习',
    'learn.story': '故事',
    'learn.characters': '汉字',
    
    'practice.flashcards': '闪卡练习',
    'practice.characterBuilder': '汉字构建',
    'practice.toneTraining': '声调训练',
    'practice.writing': '书写练习',
    'practice.stories': '故事记忆',
    'practice.correct': '正确',
    'practice.total': '总数',
    'practice.streak': '连胜',
    'practice.accuracy': '准确率',
    
    'achievements.title': '成就',
    'achievements.unlocked': '已解锁',
    'achievements.all': '全部',
    'achievements.consistency': '一致性',
    'achievements.mastery': '掌握',
    'achievements.exploration': '探索',
    'achievements.milestones': '里程碑',
    'achievements.unlockedOnly': '仅已解锁',
    
    'dashboard.welcome': '欢迎回来',
    'dashboard.continueLearning': '继续你的中文学习之旅',
    'dashboard.streakDays': '天连续学习',
    'dashboard.learner': '学习者',
    'dashboard.overallProgress': '整体进度',
    'dashboard.currentLevel': '当前等级',
    'dashboard.lessonsCompleted': '课程完成',
    'dashboard.streak': '连续学习',
    'dashboard.learningPath': '学习路径',
    'dashboard.learningPathSubtitle': '从零基础到流利掌握',
    'dashboard.lessonsCompletedLabel': '课程完成',
    'dashboard.streakLabel': '连续学习',
    'dashboard.level': '等级',
    'dashboard.practiceSessions': '练习会话',
    'dashboard.availableLessons': '可用课程',
    'dashboard.practiceConversation': '练习对话',
    'dashboard.practiceConversationDesc': '与AI导师进行语音对话，获得即时的发音和声调反馈。',
    'dashboard.startConversation': '开始对话',
    'dashboard.reviewProgress': '查看进度',
    'dashboard.reviewProgressDesc': '查看你过去的对话会话，跟踪你的进步。',
    'dashboard.viewHistory': '查看历史',
    'dashboard.startLesson': '开始课程',
    'dashboard.reviewLesson': '复习课程',
    'dashboard.days': '天',
  },
};

// Pinyin dictionary for zh-pinyin mode
const pinyinDict: Record<string, string> = {
  '仪表板': 'yí biǎo bǎn',
  '学习': 'xué xí',
  '对话': 'duì huà',
  '词汇': 'cí huì',
  '进度': 'jìn dù',
  '功能': 'gōng néng',
  '设置': 'shè zhì',
  '个人资料': 'gè rén zī liào',
  '退出': 'tuì chū',
  '登录': 'dēng lù',
  '注册': 'zhù cè',
  '加载中...': 'jiā zǎi zhōng...',
  '错误': 'cuò wù',
  '成功': 'chéng gōng',
  '取消': 'qǔ xiāo',
  '确认': 'què rèn',
  '保存': 'bǎo cún',
  '删除': 'shān chú',
  '编辑': 'biān jí',
  '关闭': 'guān bì',
  '部首学习': 'bù shǒu xué xí',
  '通过互动练习和游戏化进度掌握中文部首': 'tōng guò hù dòng liàn xí hé yóu xì huà jìn dù zhǎng wò zhōng wén bù shǒu',
  '选择一个部首': 'xuǎn zé yī gè bù shǒu',
  '从侧边栏选择一个部首开始学习': 'cóng cè biān lán xuǎn zé yī gè bù shǒu kāi shǐ xué xí',
  '练习': 'liàn xí',
  '故事': 'gù shì',
  '汉字': 'hàn zì',
  '闪卡练习': 'shǎn kǎ liàn xí',
  '汉字构建': 'hàn zì gòu jiàn',
  '声调训练': 'shēng diào xùn liàn',
  '书写练习': 'shū xiě liàn xí',
  '故事记忆': 'gù shì jì yì',
  '正确': 'zhèng què',
  '总数': 'zǒng shù',
  '连胜': 'lián shèng',
  '准确率': 'zhǔn què lǜ',
  '成就': 'chéng jiù',
  '已解锁': 'yǐ jiě suǒ',
  '全部': 'quán bù',
  '一致性': 'yī zhì xìng',
  '掌握': 'zhǎng wò',
  '探索': 'tàn suǒ',
  '里程碑': 'lǐ chéng bēi',
  '仅已解锁': 'jǐn yǐ jiě suǒ',
  '欢迎回来': 'huān yíng huí lái',
  '继续你的中文学习之旅': 'jì xù nǐ de zhōng wén xué xí zhī lǚ',
  '天连续学习': 'tiān lián xù xué xí',
};

export function LanguageProvider({ children }: { children: ReactNode }) {
  const [language, setLanguageState] = useState<Language>('en');

  useEffect(() => {
    // Load saved language preference
    const saved = localStorage.getItem('language') as Language;
    if (saved && ['en', 'zh', 'zh-pinyin'].includes(saved)) {
      setLanguageState(saved);
    }
  }, []);

  const setLanguage = (lang: Language) => {
    setLanguageState(lang);
    localStorage.setItem('language', lang);
  };

  const t = (key: string): string => {
    return translations[language][key] || key;
  };

  const tWithPinyin = (key: string): { text: string; pinyin: string } | string => {
    const text = translations[language][key] || key;
    
    if (language === 'zh-pinyin') {
      const pinyin = pinyinDict[text] || '';
      return { text, pinyin };
    }
    
    return text;
  };

  return (
    <LanguageContext.Provider value={{ language, setLanguage, t, tWithPinyin }}>
      {children}
    </LanguageContext.Provider>
  );
}

export function useLanguage() {
  const context = useContext(LanguageContext);
  if (!context) {
    throw new Error('useLanguage must be used within LanguageProvider');
  }
  return context;
}

