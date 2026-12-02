'use client';

import { useEffect, useRef, useState } from 'react';
import { Volume2 } from 'lucide-react';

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
  /*
   * Every answer disables all four tone buttons for the 1.5 s reveal, which
   * drops the keyboard to <body> and leaves it there. When the next example
   * arrives, put focus back on the grid.
   */
  const firstToneRef = useRef<HTMLButtonElement | null>(null);
  const shownExample = useRef(currentExample);

  useEffect(() => {
    if (shownExample.current === currentExample) return;
    shownExample.current = currentExample;
    firstToneRef.current?.focus({ preventScroll: true });
  }, [currentExample]);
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
        <h3 className="text-2xl font-bold mb-4 text-text">
          Listen and select the correct tone
        </h3>
        <div className="text-6xl font-serif text-text mb-2">
          {example.word}
        </div>
        <div className="text-xl text-text-muted mb-4">
          {example.meaning}
        </div>
        <button 
          onClick={playAudio}
          disabled={isPlaying}
          className={`inline-flex items-center gap-2 px-6 py-2 rounded-chip transition-colors ${
            isPlaying 
              ? 'bg-border cursor-not-allowed' 
              : 'bg-brand hover:bg-brand/90'
          } text-brand-contrast`}
        >
          <Volume2 className="h-4 w-4 shrink-0" aria-hidden="true" />
          {isPlaying ? 'Playing...' : 'Play Audio'}
        </button>
      </div>

      <div className="grid grid-cols-4 gap-4 w-full max-w-md">
        {[1, 2, 3, 4].map((tone) => (
          <button
            key={tone}
            ref={tone === 1 ? firstToneRef : undefined}
            onClick={() => handleToneSelect(tone)}
            className={`
 p-6 rounded-chip font-bold text-lg transition-colors
 ${selectedTone === tone
 ? tone === example.tone
 ? 'bg-success text-on-success scale-110'
 : 'bg-danger text-on-danger'
 : 'bg-surface text-text hover:bg-border'
 }
`}
            disabled={selectedTone !== null}
          >
            Tone {tone}
            <div className="text-sm mt-1">
              {tone === 1 && 'mā (flat)'}
              {tone === 2 && 'má (rising)'}
              {tone === 3 && 'mǎ (falling-rising)'}
              {tone === 4 && 'mà (falling)'}
            </div>
          </button>
        ))}
      </div>
    </div>
  );
}

