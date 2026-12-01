'use client';

import { useState, useEffect, type ComponentType } from 'react';
import Link from 'next/link';
import { m } from 'framer-motion';
import {
  BookOpen,
  Layers,
  Music,
  PenLine,
  Puzzle,
  type LucideIcon,
} from 'lucide-react';
import { FlashcardsPractice } from './modes/FlashcardsPractice';
import { CharacterBuilder } from './modes/CharacterBuilder';
import { ToneTraining } from './modes/ToneTraining';
import { WritingCanvas } from './modes/WritingCanvas';
import { StoryCreator } from './modes/StoryCreator';
import { RadicalPracticeManager } from '@/components/radicals/RadicalPracticeManager';
import { radicalsInPracticeOrder } from '@/lib/practice/radicals';
import { useLanguage } from '@/lib/i18n/language-context';

interface PracticeMode {
  id: string;
  labelKey: string;
  icon: LucideIcon;
  /** The modes read the radical loosely; each one narrows what it uses. */
  component: ComponentType<{ onAnswer: (correct: boolean) => void; radical?: any }>;
}

const PRACTICE_MODES: ReadonlyArray<PracticeMode> = [
  { id: 'flashcards', labelKey: 'practice.flashcards', icon: Layers, component: FlashcardsPractice },
  { id: 'builder', labelKey: 'practice.characterBuilder', icon: Puzzle, component: CharacterBuilder },
  { id: 'tones', labelKey: 'practice.toneTraining', icon: Music, component: ToneTraining },
  { id: 'writing', labelKey: 'practice.writing', icon: PenLine, component: WritingCanvas },
  { id: 'stories', labelKey: 'practice.stories', icon: BookOpen, component: StoryCreator },
];

interface SessionStats {
  correct: number;
  total: number;
  streak: number;
  startTime: number;
}

export function PracticeArena() {
  const { t } = useLanguage();
  const [currentMode, setCurrentMode] = useState('flashcards');
  // Mirror the detail view's default. The corpus is a static array, identical on
  // the server and the client, so this is deterministic — and it means the arena
  // is ready on load instead of telling a learner to "select a radical" while the
  // detail panel beside it already shows one. The sidebar's `radical-selected`
  // event still drives every later change, for both panels.
  const [selectedRadical, setSelectedRadical] = useState<any>(
    () => radicalsInPracticeOrder()[0] ?? null,
  );
  const [sessionStats, setSessionStats] = useState<SessionStats>({
    correct: 0,
    total: 0,
    streak: 0,
    startTime: Date.now(),
  });
  const [practiceManager] = useState(new RadicalPracticeManager());
  const [sessionStarted, setSessionStarted] = useState(false);
  /** Null until an answer has been written; then whether storage kept it. */
  const [lastSaved, setLastSaved] = useState<boolean | null>(null);

  useEffect(() => {
    // Listen for radical selection
    const handleRadicalSelect = (event: Event) => {
      const customEvent = event as CustomEvent;
      if (customEvent.detail) setSelectedRadical(customEvent.detail);
    };

    // Listen for practice mode selection from radical detail view
    const handlePracticeModeSelect = (event: Event) => {
      const customEvent = event as CustomEvent;
      setCurrentMode(customEvent.detail);
    };

    window.addEventListener('radical-selected', handleRadicalSelect);
    window.addEventListener('practice-mode-selected', handlePracticeModeSelect);

    return () => {
      window.removeEventListener('radical-selected', handleRadicalSelect);
      window.removeEventListener('practice-mode-selected', handlePracticeModeSelect);
    };
  }, []);

  useEffect(() => {
    // Reset session when radical changes. Practice does not require an
    // account: the corpus and the record both live on this device.
    if (selectedRadical) {
      setSessionStarted(false);
      setLastSaved(null);
      setSessionStats({
        correct: 0,
        total: 0,
        streak: 0,
        startTime: Date.now(),
      });
      void startSession();
    }
  }, [selectedRadical, currentMode]);

  async function startSession() {
    if (!selectedRadical) return;
    try {
      await practiceManager.startSession(selectedRadical.id, currentMode);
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

    // The browser is the record. Record the answer before anything else, and
    // remember whether storage accepted it so the banner can tell the truth.
    if (selectedRadical) {
      try {
        const result = await practiceManager.recordAnswer(selectedRadical.id, isCorrect);
        setLastSaved(result.saved);
      } catch (error) {
        console.error('Error recording answer:', error);
        setLastSaved(false);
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
          <m.button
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
            <mode.icon className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{t(mode.labelKey)}</span>
          </m.button>
        ))}
      </div>

      {/* Session Stats */}
      <div className="grid grid-cols-4 gap-4 mb-6">
        <m.div
          className="text-center p-3 bg-success/10 rounded-chip"
          initial={{ scale: 0.9 }}
          animate={{ scale: 1 }}
        >
          <div className="text-2xl font-bold text-success">
            {sessionStats.correct}
          </div>
          <div className="text-sm text-success">{t("practice.correct")}</div>
        </m.div>

        <m.div
          className="text-center p-3 bg-brand/10 rounded-chip"
          initial={{ scale: 0.9 }}
          animate={{ scale: 1 }}
        >
          <div className="text-2xl font-bold text-brand">
            {sessionStats.total}
          </div>
          <div className="text-sm text-brand">{t("practice.total")}</div>
        </m.div>

        <m.div
          className="text-center p-3 bg-warning/10 rounded-chip"
          initial={{ scale: 0.9 }}
          animate={{ scale: 1 }}
        >
          <div className="text-2xl font-bold text-warning">
            {sessionStats.streak}
          </div>
          <div className="text-sm text-warning">{t("practice.streak")}</div>
        </m.div>

        <m.div
          className="text-center p-3 bg-brand/10 rounded-chip"
          initial={{ scale: 0.9 }}
          animate={{ scale: 1 }}
        >
          <div className="text-2xl font-bold text-brand">
            {accuracy}%
          </div>
          <div className="text-sm text-brand">{t("practice.accuracy")}</div>
        </m.div>
      </div>

      <p className="mb-4 text-xs leading-relaxed text-text-muted">
        {lastSaved === false
          ? "This browser refused to keep your practice — storage is full or blocked. The counts above are for this visit only, and a reload will reset them."
          : "Practice counts and XP are kept in this browser and survive a reload here. They stay on this device; no account is needed to practise."}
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

