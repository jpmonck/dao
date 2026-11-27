'use client';

import { useState, useRef } from 'react';
import { motion } from 'framer-motion';

interface ToneTrainingProps {
  onAnswer: (isCorrect: boolean) => void;
  radical?: any;
}

const TONE_EXAMPLES = [
  { word: '妈', pinyin: 'mā', tone: 1, meaning: 'mother' },
  { word: '麻', pinyin: 'má', tone: 2, meaning: 'hemp' },
  { word: '马', pinyin: 'mǎ', tone: 3, meaning: 'horse' },
  { word: '骂', pinyin: 'mà', tone: 4, meaning: 'scold' },
];

export function ToneTraining({ onAnswer, radical }: ToneTrainingProps) {
  const [currentExample, setCurrentExample] = useState(0);
  const [selectedTone, setSelectedTone] = useState<number | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const synthRef = useRef<SpeechSynthesis | null>(null);

  // Use radical's pinyin if available, otherwise use examples
  const example = radical?.pinyin
    ? { word: radical.radical, pinyin: radical.pinyin, tone: 1, meaning: radical.meaning }
    : TONE_EXAMPLES[currentExample % TONE_EXAMPLES.length];

  const playAudio = () => {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
      alert('Speech synthesis not supported in this browser');
      return;
    }

    setIsPlaying(true);
    synthRef.current = window.speechSynthesis;
    
    // Cancel any ongoing speech
    synthRef.current.cancel();
    
    const utterance = new SpeechSynthesisUtterance(example.word);
    utterance.lang = 'zh-CN';
    utterance.rate = 0.8;
    utterance.pitch = 1;
    
    utterance.onend = () => {
      setIsPlaying(false);
    };
    
    utterance.onerror = () => {
      setIsPlaying(false);
      console.error('Speech synthesis error');
    };
    
    synthRef.current.speak(utterance);
  };

  const handleToneSelect = (tone: number) => {
    setSelectedTone(tone);
    const isCorrect = tone === example.tone;
    onAnswer(isCorrect);
    
    setTimeout(() => {
      setSelectedTone(null);
      setCurrentExample(prev => prev + 1);
    }, 1500);
  };

  return (
    <div className="flex flex-col items-center justify-center h-full space-y-8">
      <div className="text-center">
        <h3 className="text-2xl font-bold mb-4 text-gray-800 dark:text-gray-200">
          Listen and select the correct tone
        </h3>
        <div className="text-6xl font-serif text-gray-900 dark:text-gray-100 mb-2">
          {example.word}
        </div>
        <div className="text-xl text-gray-600 dark:text-gray-400 mb-4">
          {example.meaning}
        </div>
        <button 
          onClick={playAudio}
          disabled={isPlaying}
          className={`px-6 py-2 rounded-lg transition-all ${
            isPlaying 
              ? 'bg-gray-400 cursor-not-allowed' 
              : 'bg-blue-500 hover:bg-blue-600'
          } text-white`}
        >
          {isPlaying ? '🔊 Playing...' : '🔊 Play Audio'}
        </button>
      </div>

      <div className="grid grid-cols-4 gap-4 w-full max-w-md">
        {[1, 2, 3, 4].map((tone) => (
          <motion.button
            key={tone}
            onClick={() => handleToneSelect(tone)}
            className={`
              p-6 rounded-lg font-bold text-lg transition-all
              ${selectedTone === tone
                ? tone === example.tone
                  ? 'bg-green-500 text-white scale-110'
                  : 'bg-red-500 text-white scale-110'
                : 'bg-gray-100 dark:bg-slate-700 text-gray-800 dark:text-gray-200 hover:bg-gray-200 dark:hover:bg-slate-600'
              }
            `}
            whileHover={{ scale: 1.05 }}
            whileTap={{ scale: 0.95 }}
            disabled={selectedTone !== null}
          >
            Tone {tone}
            <div className="text-sm mt-1">
              {tone === 1 && 'mā (flat)'}
              {tone === 2 && 'má (rising)'}
              {tone === 3 && 'mǎ (falling-rising)'}
              {tone === 4 && 'mà (falling)'}
            </div>
          </motion.button>
        ))}
      </div>
    </div>
  );
}

