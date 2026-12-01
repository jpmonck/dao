'use client';

import { useEffect, useState } from 'react';
import { motion } from 'framer-motion';

import { saveStory, storyFor } from '@/lib/practice/local-stories';

interface StoryCreatorProps {
  onAnswer: (isCorrect: boolean) => void;
  radical?: any;
}

/**
 * Write a memory story for a radical.
 *
 * This used to authenticate against Supabase, log the story to the console,
 * write nothing, and then say "Story saved". The story now goes to
 * `dao.radical-stories.v1` (lib/practice/local-stories.ts) and comes back the
 * next time the learner opens the same radical, signed in or not.
 *
 * Failures are shown inline rather than through `alert`: a modal cannot explain
 * that the browser refused the write, and blocked storage is a real state
 * (private mode, full quota) rather than an exception.
 */
const MIN_LENGTH = 10;

export function StoryCreator({ onAnswer, radical }: StoryCreatorProps) {
  const [story, setStory] = useState('');
  const [saved, setSaved] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  // Restore what this learner already wrote for this radical.
  useEffect(() => {
    setStory(radical ? storyFor(radical.id) ?? '' : '');
    setSaved(false);
    setProblem(null);
  }, [radical]);

  // Let the confirmation fade without taking the learner's words with it.
  useEffect(() => {
    if (!saved) return;
    const timer = setTimeout(() => setSaved(false), 3000);
    return () => clearTimeout(timer);
  }, [saved]);

  if (!radical) {
    return (
      <div className="flex items-center justify-center h-full text-text-muted">
        Select a radical to create a story
      </div>
    );
  }

  const samples = radical.story_mnemonic
    ? [radical.story_mnemonic]
    : [
        `The radical ${radical.radical} represents ${radical.meaning}`,
        `Think of ${radical.radical} as a picture of ${radical.meaning}`,
      ];

  const trimmed = story.trim();
  const tooShort = trimmed.length < MIN_LENGTH;

  const handleSubmit = () => {
    if (tooShort) {
      setProblem(`Write at least ${MIN_LENGTH} characters so the story is worth keeping.`);
      return;
    }

    if (!saveStory(radical.id, trimmed)) {
      setProblem(
        'This browser refused to save the story, so it has not been kept. Private browsing or a full storage quota can cause that.',
      );
      return;
    }

    setProblem(null);
    setSaved(true);
    onAnswer(true);
  };

  return (
    <div className="flex flex-col items-center justify-center h-full space-y-6 max-w-2xl mx-auto">
      <div className="text-center">
        <h3 className="text-2xl font-bold mb-4 text-text">Create a Memory Story</h3>
        <div className="text-6xl font-serif text-text mb-2">{radical.radical}</div>
        <div className="text-lg text-text-muted mb-1">Meaning: {radical.meaning}</div>
        {radical.pinyin && <div className="text-sm text-text-muted mb-4">{radical.pinyin}</div>}
      </div>

      <div className="w-full bg-brand/10 rounded-chip p-4">
        <div className="text-sm font-semibold mb-2 text-brand">Example stories:</div>
        <ul className="space-y-1 text-sm text-brand">
          {samples.map((sample, index) => (
            <li key={index}>• {sample}</li>
          ))}
        </ul>
      </div>

      <div className="w-full">
        <label htmlFor="radical-story" className="sr-only">
          Your memory story for {radical.radical}
        </label>
        <textarea
          id="radical-story"
          value={story}
          onChange={(event) => {
            setStory(event.target.value);
            if (problem) setProblem(null);
          }}
          placeholder="Write a memorable story to help remember this radical..."
          aria-describedby="radical-story-count"
          className="w-full h-32 p-4 border border-border rounded-chip focus:ring-2 focus:ring-focus-ring focus:border-transparent bg-surface text-text resize-none"
        />
        <div id="radical-story-count" className="text-sm text-text-muted mt-2">
          {trimmed.length} characters
          {!tooShort && ' · saved on this device when you press Save'}
        </div>
      </div>

      {problem && (
        <p role="alert" className="w-full text-sm text-danger">
          {problem}
        </p>
      )}

      {saved ? (
        <motion.div
          initial={{ scale: 0.9 }}
          animate={{ scale: 1 }}
          role="status"
          className="px-8 py-3 bg-success text-on-success rounded-chip font-semibold text-center"
        >
          Story saved on this device
        </motion.div>
      ) : (
        <motion.button
          onClick={handleSubmit}
          disabled={tooShort}
          className={`
 px-8 py-3 rounded-chip font-semibold transition-colors
 ${
   tooShort
     ? 'bg-border text-text-muted cursor-not-allowed'
     : 'bg-success hover:bg-success/90 text-on-success shadow-panel'
 }`}
          whileHover={tooShort ? {} : { scale: 1.05 }}
          whileTap={tooShort ? {} : { scale: 0.95 }}
        >
          Save story
        </motion.button>
      )}
    </div>
  );
}
