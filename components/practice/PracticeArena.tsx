'use client';

import { useState, useEffect } from 'react';
import Link from 'next/link';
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

    window.addEventListener('radical-selected', handleRadicalSelect);
    window.addEventListener('practice-mode-selected', handlePracticeModeSelect);

    return () => {
      console.log('PracticeArena: Cleaning up event listeners...');
      window.removeEventListener('radical-selected', handleRadicalSelect);
      window.removeEventListener('practice-mode-selected', handlePracticeModeSelect);
    };
  }, []);

  useEffect(() => {
    console.log('PracticeArena: selectedRadical changed:', selectedRadical);
    console.log('PracticeArena: userId:', userId);
    
    // Reset session when radical changes. Practice does not require an
    // account: the browser record is the learner's, and an account only adds
    // the cross-device copy.
    if (selectedRadical) {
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
    if (!selectedRadical) return;
    try {
      await practiceManager.startSession(selectedRadical.id, userId ?? '', currentMode);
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

    // Record the answer locally first; the account copy follows when there is
    // an account and a reachable service.
    if (selectedRadical) {
      try {
        await practiceManager.recordAnswer(selectedRadical.id, userId ?? '', isCorrect);
      } catch (error) {
        console.error('Error recording answer:', error);
      }
    }
  };

  const accuracy = sessionStats.total > 0
    ? Math.round((sessionStats.correct / sessionStats.total) * 100)
    : 0;

  return (
    <div className="bg-surface rounded-panel border border-border shadow-panel p-6 h-full flex flex-col">
      {/* Practice Mode Selector */}
      <div className="flex space-x-2 mb-6 overflow-x-auto pb-2 scrollbar-hide">
        {PRACTICE_MODES.map((mode) => (
          <motion.button
            key={mode.id}
            onClick={() => setCurrentMode(mode.id)}
            className={`
 flex items-center space-x-2 px-4 py-2 rounded-chip font-medium whitespace-nowrap transition-colors
 ${currentMode === mode.id
 ? 'bg-brand text-brand-contrast shadow-panel'
 : 'bg-surface text-text hover:bg-border'
 }`}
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
          className="text-center p-3 bg-success/10 rounded-chip"
          initial={{ scale: 0.9 }}
          animate={{ scale: 1 }}
        >
          <div className="text-2xl font-bold text-success">
            {sessionStats.correct}
          </div>
          <div className="text-sm text-success">正确</div>
        </motion.div>

        <motion.div
          className="text-center p-3 bg-brand/10 rounded-chip"
          initial={{ scale: 0.9 }}
          animate={{ scale: 1 }}
        >
          <div className="text-2xl font-bold text-brand">
            {sessionStats.total}
          </div>
          <div className="text-sm text-brand">总数</div>
        </motion.div>

        <motion.div
          className="text-center p-3 bg-warning/10 rounded-chip"
          initial={{ scale: 0.9 }}
          animate={{ scale: 1 }}
        >
          <div className="text-2xl font-bold text-warning">
            {sessionStats.streak}
          </div>
          <div className="text-sm text-warning">连胜</div>
        </motion.div>

        <motion.div
          className="text-center p-3 bg-brand/10 rounded-chip"
          initial={{ scale: 0.9 }}
          animate={{ scale: 1 }}
        >
          <div className="text-2xl font-bold text-brand">
            {accuracy}%
          </div>
          <div className="text-sm text-brand">准确率</div>
        </motion.div>
      </div>

      <p className="mb-4 text-xs leading-relaxed text-text-muted">
        Practice counts and XP are saved in this browser. Signing in adds a copy
        for your other devices; it never unlocks a drill.
      </p>

      {/* Current Practice Component */}
      <div id="practice-arena" className="flex-1 min-h-[400px]">
        {selectedRadical ? (
          CurrentPracticeComponent ? (
            <CurrentPracticeComponent 
              onAnswer={handleAnswer}
              radical={selectedRadical}
            />
          ) : (
            <div className="flex items-center justify-center h-full text-text-muted">
              Practice mode not found: {currentMode}
            </div>
          )
        ) : (
          <div className="flex flex-col items-center justify-center h-full text-text-muted space-y-4">
            <div className="text-4xl">🎯</div>
            <div className="text-lg font-medium">Select a radical to start practicing</div>
            <div className="text-sm">Choose a radical from the sidebar above</div>
            {currentMode === 'writing' && (
              <Link
                href="/write"
                className="rounded-chip bg-brand px-4 py-2 text-sm font-medium text-brand-contrast hover:bg-brand/90"
              >
                Or write the HSK handwriting list
              </Link>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

