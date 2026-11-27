'use client';

import { useState, useEffect } from 'react';
import { motion } from 'framer-motion';
import { FlashcardsPractice } from './modes/FlashcardsPractice';
import { CharacterBuilder } from './modes/CharacterBuilder';
import { ToneTraining } from './modes/ToneTraining';
import { WritingCanvas } from './modes/WritingCanvas';
import { StoryCreator } from './modes/StoryCreator';
import { createClient } from '@/lib/supabase/client';
import { RadicalPracticeManager } from '@/components/radicals/RadicalPracticeManager';
import { PracticeSessionManager } from '@/lib/practice/session-manager';

const PRACTICE_MODES = [
  { id: 'flashcards', name: '闪卡练习', icon: '📚', component: FlashcardsPractice },
  { id: 'builder', name: '汉字构建', icon: '🧩', component: CharacterBuilder },
  { id: 'tones', name: '声调训练', icon: '🎵', component: ToneTraining },
  { id: 'writing', name: '书写练习', icon: '✍️', component: WritingCanvas },
  { id: 'stories', name: '故事记忆', icon: '📖', component: StoryCreator },
];

interface SessionStats {
  correct: number;
  total: number;
  streak: number;
  startTime: number;
}

export function PracticeArena() {
  const [currentMode, setCurrentMode] = useState('flashcards');
  const [selectedRadical, setSelectedRadical] = useState<any>(null);
  const [sessionStats, setSessionStats] = useState<SessionStats>({
    correct: 0,
    total: 0,
    streak: 0,
    startTime: Date.now(),
  });
  const [practiceManager] = useState(new RadicalPracticeManager());
  const [sessionManager] = useState(new PracticeSessionManager());
  const [userId, setUserId] = useState<string | null>(null);
  const [sessionStarted, setSessionStarted] = useState(false);

  useEffect(() => {
    // Get user ID
    const supabase = createClient();
    supabase.auth.getUser().then(({ data: { user } }) => {
      if (user) {
        setUserId(user.id);
        console.log('PracticeArena: User ID set:', user.id);
      }
    });

    // Listen for radical selection
    const handleRadicalSelect = (event: Event) => {
      const customEvent = event as CustomEvent;
      console.log('PracticeArena: Radical selected event received:', customEvent);
      console.log('PracticeArena: Event detail:', customEvent.detail);
      console.log('PracticeArena: Event type:', customEvent.type);
      if (customEvent.detail) {
        console.log('PracticeArena: Setting selected radical...');
        setSelectedRadical(customEvent.detail);
        console.log('PracticeArena: Selected radical set:', customEvent.detail);
      } else {
        console.warn('PracticeArena: Event detail is empty!');
      }
    };

    // Listen for practice mode selection from radical detail view
    const handlePracticeModeSelect = (event: Event) => {
      const customEvent = event as CustomEvent;
      console.log('PracticeArena: Practice mode selected:', customEvent.detail);
      setCurrentMode(customEvent.detail);
    };

    console.log('PracticeArena: Setting up event listeners...');
    window.addEventListener('radical-selected', handleRadicalSelect);
    window.addEventListener('practice-mode-selected', handlePracticeModeSelect);
    
    // Test event listener
    console.log('PracticeArena: Event listeners set up. Testing...');
    setTimeout(() => {
      const testEvent = new CustomEvent('radical-selected', { 
        detail: { id: 'test', radical: '人', meaning: 'person' },
        bubbles: true 
      });
      console.log('PracticeArena: Dispatching test event...');
      window.dispatchEvent(testEvent);
    }, 1000);

    return () => {
      console.log('PracticeArena: Cleaning up event listeners...');
      window.removeEventListener('radical-selected', handleRadicalSelect);
      window.removeEventListener('practice-mode-selected', handlePracticeModeSelect);
    };
  }, []);

  useEffect(() => {
    console.log('PracticeArena: selectedRadical changed:', selectedRadical);
    console.log('PracticeArena: userId:', userId);
    
    // Reset session when radical changes
    if (selectedRadical && userId) {
      console.log('PracticeArena: Starting session for radical:', selectedRadical);
      setSessionStarted(false);
      setSessionStats({
        correct: 0,
        total: 0,
        streak: 0,
        startTime: Date.now(),
      });
      startSession();
    }
  }, [selectedRadical, userId, currentMode]);

  async function startSession() {
    if (!selectedRadical || !userId) return;
    try {
      await practiceManager.startSession(selectedRadical.id, userId, currentMode);
      setSessionStarted(true);
    } catch (error) {
      console.error('Error starting session:', error);
    }
  }

  const CurrentPracticeComponent = PRACTICE_MODES.find(
    mode => mode.id === currentMode
  )?.component;

  const handleAnswer = async (isCorrect: boolean) => {
    setSessionStats(prev => ({
      ...prev,
      correct: isCorrect ? prev.correct + 1 : prev.correct,
      total: prev.total + 1,
      streak: isCorrect ? prev.streak + 1 : 0,
    }));

    // Record answer in database
    if (selectedRadical && userId) {
      try {
        await practiceManager.recordAnswer(selectedRadical.id, userId, isCorrect);
      } catch (error) {
        console.error('Error recording answer:', error);
      }
    }
  };

  const accuracy = sessionStats.total > 0
    ? Math.round((sessionStats.correct / sessionStats.total) * 100)
    : 0;

  return (
    <div className="bg-white dark:bg-slate-800 rounded-2xl shadow-xl p-6 h-full flex flex-col">
      {/* Practice Mode Selector */}
      <div className="flex space-x-2 mb-6 overflow-x-auto pb-2 scrollbar-hide">
        {PRACTICE_MODES.map((mode) => (
          <motion.button
            key={mode.id}
            onClick={() => setCurrentMode(mode.id)}
            className={`
              flex items-center space-x-2 px-4 py-2 rounded-lg font-medium whitespace-nowrap transition-all
              ${currentMode === mode.id
                ? 'bg-blue-500 text-white shadow-md'
                : 'bg-gray-100 dark:bg-slate-700 text-gray-700 dark:text-gray-300 hover:bg-gray-200 dark:hover:bg-slate-600'
              }
            `}
            whileHover={{ scale: 1.05 }}
            whileTap={{ scale: 0.95 }}
          >
            <span className="text-lg">{mode.icon}</span>
            <span>{mode.name}</span>
          </motion.button>
        ))}
      </div>

      {/* Session Stats */}
      <div className="grid grid-cols-4 gap-4 mb-6">
        <motion.div
          className="text-center p-3 bg-green-50 dark:bg-green-900/20 rounded-lg"
          initial={{ scale: 0.9 }}
          animate={{ scale: 1 }}
        >
          <div className="text-2xl font-bold text-green-600 dark:text-green-400">
            {sessionStats.correct}
          </div>
          <div className="text-sm text-green-800 dark:text-green-300">正确</div>
        </motion.div>

        <motion.div
          className="text-center p-3 bg-blue-50 dark:bg-blue-900/20 rounded-lg"
          initial={{ scale: 0.9 }}
          animate={{ scale: 1 }}
        >
          <div className="text-2xl font-bold text-blue-600 dark:text-blue-400">
            {sessionStats.total}
          </div>
          <div className="text-sm text-blue-800 dark:text-blue-300">总数</div>
        </motion.div>

        <motion.div
          className="text-center p-3 bg-orange-50 dark:bg-orange-900/20 rounded-lg"
          initial={{ scale: 0.9 }}
          animate={{ scale: 1 }}
        >
          <div className="text-2xl font-bold text-orange-600 dark:text-orange-400">
            {sessionStats.streak}
          </div>
          <div className="text-sm text-orange-800 dark:text-orange-300">连胜</div>
        </motion.div>

        <motion.div
          className="text-center p-3 bg-purple-50 dark:bg-purple-900/20 rounded-lg"
          initial={{ scale: 0.9 }}
          animate={{ scale: 1 }}
        >
          <div className="text-2xl font-bold text-purple-600 dark:text-purple-400">
            {accuracy}%
          </div>
          <div className="text-sm text-purple-800 dark:text-purple-300">准确率</div>
        </motion.div>
      </div>

      {/* Current Practice Component */}
      <div id="practice-arena" className="flex-1 min-h-[400px]">
        {selectedRadical ? (
          CurrentPracticeComponent ? (
            <CurrentPracticeComponent 
              onAnswer={handleAnswer}
              radical={selectedRadical}
            />
          ) : (
            <div className="flex items-center justify-center h-full text-gray-500 dark:text-gray-400">
              Practice mode not found: {currentMode}
            </div>
          )
        ) : (
          <div className="flex flex-col items-center justify-center h-full text-gray-500 dark:text-gray-400 space-y-4">
            <div className="text-4xl">🎯</div>
            <div className="text-lg font-medium">Select a radical to start practicing</div>
            <div className="text-sm">Choose a radical from the sidebar above</div>
            <div className="text-xs mt-2 p-2 bg-gray-100 dark:bg-gray-800 rounded">
              Debug: selectedRadical = {selectedRadical ? JSON.stringify(selectedRadical).substring(0, 100) : 'NULL'}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

