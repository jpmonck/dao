'use client';

import { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { RotateCcw, Check, X, TriangleAlert } from 'lucide-react';

interface FlashcardsPracticeProps {
  onAnswer: (isCorrect: boolean) => void;
  radical?: any;
}

export function FlashcardsPractice({ onAnswer, radical }: FlashcardsPracticeProps) {
  const [currentIndex, setCurrentIndex] = useState(0);
  const [isFlipped, setIsFlipped] = useState(false);
  const [showResult, setShowResult] = useState(false);
  const [isCorrect, setIsCorrect] = useState<boolean | null>(null);
  const [options, setOptions] = useState<string[]>([]);
  const [correctAnswer, setCorrectAnswer] = useState<string>('');

  useEffect(() => {
    if (radical) {
      const radicalMeaning = radical.meaning || '';
      // Generate multiple choice options
      const meanings = [
        radicalMeaning,
        'water',
        'fire',
        'mountain',
        'tree',
        'sun',
        'moon',
        'person',
      ].filter((v, i, a) => a.indexOf(v) === i).slice(0, 4);
      
      // Shuffle
      const shuffled = meanings.sort(() => Math.random() - 0.5);
      setOptions(shuffled);
      setCorrectAnswer(radicalMeaning);
    }
  }, [radical]);

  if (!radical) {
    return (
      <div className="flex items-center justify-center h-full text-text-muted">
        Select a radical to start practicing
      </div>
    );
  }

  // Handle both formats: radical.radical (from DB) or radical.character (from card)
  const radicalChar = radical.radical || radical.character || '';
  const radicalMeaning = radical.meaning || '';
  // Get pinyin - check multiple possible field names
  const radicalPinyin = radical.pinyin || radical.pinyin_tones || '';

  console.log('FlashcardsPractice - radical object:', radical);
  console.log('FlashcardsPractice - radical keys:', Object.keys(radical || {}));
  console.log('FlashcardsPractice - pinyin check:', { 
    'radical.pinyin': radical.pinyin,
    'radical.pinyin_tones': radical.pinyin_tones,
    'typeof radical.pinyin': typeof radical.pinyin,
    'radicalPinyin result': radicalPinyin
  });

  // If pinyin is missing, show a placeholder
  const displayPinyin = radicalPinyin || '[No pinyin available]';

  const currentCard = {
    front: radicalChar,
    back: displayPinyin, // Show pinyin on the back
    meaning: radicalMeaning, // Store meaning for the quiz
    pinyin: radicalPinyin,
  };

  const handleAnswer = (answerIsCorrect: boolean) => {
    setIsCorrect(answerIsCorrect);
    setShowResult(true);
    onAnswer(answerIsCorrect);
    
    setTimeout(() => {
      setShowResult(false);
      setIsCorrect(null);
      setIsFlipped(false);
      setCurrentIndex(prev => prev + 1);
    }, 2000);
  };

  if (!radicalChar) {
    return (
      <div className="flex items-center justify-center h-full text-text-muted">
        <div className="text-center">
          <TriangleAlert className="mx-auto mb-2 h-6 w-6 text-warning" aria-hidden="true" />
          <div>Radical data not available</div>
        </div>
      </div>
    );
  }

  return (
    <div className="flex items-center justify-center h-full">
      <div className="relative w-full max-w-md">
        <div className="relative h-64 perspective-1000">
          <motion.div
            className="relative h-full cursor-pointer"
            onClick={() => !showResult && setIsFlipped(!isFlipped)}
            animate={{ rotateY: isFlipped ? 180 : 0 }}
            transition={{ duration: 0.6 }}
            style={{ 
              transformStyle: 'preserve-3d',
              transform: `rotateY(${isFlipped ? 180 : 0}deg)`
            }}
          >
            {/* Front of card */}
            <div
              className="absolute inset-0 bg-brand rounded-panel shadow-panel flex items-center justify-center text-brand-contrast"
              style={{ 
                backfaceVisibility: 'hidden',
                WebkitBackfaceVisibility: 'hidden',
                transform: 'rotateY(0deg)',
                zIndex: isFlipped ? 0 : 1
              }}
            >
              <div className="text-center">
                <div className="text-8xl font-serif mb-4">{currentCard.front}</div>
                <div className="text-sm opacity-75">Tap to flip</div>
              </div>
            </div>

            {/* Back of card */}
            <div
              className="absolute inset-0 bg-success rounded-panel shadow-panel flex items-center justify-center text-on-success"
              style={{ 
                backfaceVisibility: 'hidden',
                WebkitBackfaceVisibility: 'hidden',
                transform: 'rotateY(180deg)',
                zIndex: isFlipped ? 1 : 0
              }}
            >
              <div className="text-center">
                <div className="text-5xl font-bold mb-4">{currentCard.back}</div>
                {!showResult && (
                  <div className="text-sm opacity-75">What does this mean?</div>
                )}
              </div>
            </div>
          </motion.div>
        </div>

        {/* Multiple Choice Options */}
        {isFlipped && !showResult && (
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            className="mt-6 space-y-2"
          >
            <p className="text-center text-sm text-text-muted mb-3">
              What does <span className="font-semibold">{currentCard.back}</span> mean?
            </p>
            <div className="grid grid-cols-2 gap-3">
              {options.map((option, index) => (
                <motion.button
                  key={index}
                  onClick={() => handleAnswer(option === correctAnswer)}
                  whileHover={{ scale: 1.02 }}
                  whileTap={{ scale: 0.98 }}
                  className={`
 p-4 rounded-chip font-medium transition-colors relative z-10
 ${option === correctAnswer
 ? 'bg-success hover:bg-success/90 text-on-success'
 : 'bg-border text-text'
 }`}
                >
                  {option}
                </motion.button>
              ))}
            </div>
          </motion.div>
        )}

        {/* Result feedback */}
        {showResult && isCorrect !== null && (
          <motion.div
            initial={{ opacity: 0, scale: 0.9 }}
            animate={{ opacity: 1, scale: 1 }}
            className="mt-6 text-center"
          >
            {isCorrect ? (
              <div className="text-2xl font-bold text-success">
                ✓ Correct
              </div>
            ) : (
              <div className="text-2xl font-bold text-danger">
                ✗ Not quite. The answer is "{correctAnswer}".
              </div>
            )}
 </motion.div>
 )}
 {/* Simple Answer buttons (fallback) */}
 {isFlipped && !showResult && options.length === 0 && (
 <motion.div
 initial={{ opacity: 0, y: 20 }}
 animate={{ opacity: 1, y: 0 }}
 className="flex justify-center space-x-4 mt-6"
 >
 <button
 onClick={() => handleAnswer(false)}
 className="p-4 bg-danger hover:bg-danger/90 text-on-success rounded-full shadow-panel transition-colors"
 >
 <X size={24} />
 </button>
 <button
 onClick={() => handleAnswer(true)}
 className="p-4 bg-success hover:bg-success/90 text-on-success rounded-full shadow-panel transition-colors"
 >
 <Check size={24} />
 </button>
 </motion.div>
 )}
 {/* Progress indicator */}
 <div className="mt-6 text-center text-sm text-text-muted">
 Practice Mode: Recognition
 </div>
 </div>
 </div>
 );
}
