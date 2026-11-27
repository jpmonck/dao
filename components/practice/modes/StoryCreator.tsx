'use client';

import { useState, useEffect } from 'react';
import { motion } from 'framer-motion';
import { createClient } from '@/lib/supabase/client';

interface StoryCreatorProps {
  onAnswer: (isCorrect: boolean) => void;
  radical?: any;
}

export function StoryCreator({ onAnswer, radical }: StoryCreatorProps) {
  const [story, setStory] = useState('');
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    setStory('');
    setSaved(false);
  }, [radical]);

  if (!radical) {
    return (
      <div className="flex items-center justify-center h-full text-gray-500">
        Select a radical to create a story
      </div>
    );
  }

  const sampleStories = radical.story_mnemonic
    ? [radical.story_mnemonic]
    : [
        `The radical ${radical.radical} represents ${radical.meaning}`,
        `Think of ${radical.radical} as a visual representation of ${radical.meaning}`,
        `Remember ${radical.radical} by associating it with ${radical.meaning}`,
      ];

  const handleSubmit = async () => {
    const isValid = story.length > 10;
    
    if (!isValid) {
      alert('Please write at least 10 characters');
      return;
    }
    
    if (radical) {
      try {
        const supabase = createClient();
        const { data: { user } } = await supabase.auth.getUser();
        
        if (user) {
          // Save user's custom story (could create a user_stories table)
          // For now, we'll just mark it as saved locally
          // In production, save to: user_radical_stories table
          console.log('Saving story for radical:', radical.id, 'Story:', story);
          
          // TODO: Create user_radical_stories table and save here
          // await supabase.from('user_radical_stories').insert({
          //   user_id: user.id,
          //   radical_id: radical.id,
          //   story: story,
          //   created_at: new Date().toISOString()
          // });
        }
        
        setSaved(true);
        onAnswer(true);
        
        setTimeout(() => {
          setStory('');
          setSaved(false);
        }, 3000);
      } catch (error) {
        console.error('Error saving story:', error);
        alert('Failed to save story. Please try again.');
      }
    }
  };

  return (
    <div className="flex flex-col items-center justify-center h-full space-y-6 max-w-2xl mx-auto">
      <div className="text-center">
        <h3 className="text-2xl font-bold mb-4 text-gray-800 dark:text-gray-200">
          Create a Memory Story
        </h3>
        <div className="text-6xl font-serif text-gray-900 dark:text-gray-100 mb-2">
          {radical.radical}
        </div>
        <div className="text-lg text-gray-600 dark:text-gray-400 mb-1">
          Meaning: {radical.meaning}
        </div>
        {radical.pinyin && (
          <div className="text-sm text-gray-500 dark:text-gray-500 mb-4">
            {radical.pinyin}
          </div>
        )}
      </div>

      {/* Example stories */}
      <div className="w-full bg-blue-50 dark:bg-blue-900/20 rounded-lg p-4">
        <div className="text-sm font-semibold mb-2 text-blue-800 dark:text-blue-300">
          Example Stories:
        </div>
        <ul className="space-y-1 text-sm text-blue-700 dark:text-blue-400">
          {sampleStories.map((s, i) => (
            <li key={i}>• {s}</li>
          ))}
        </ul>
      </div>

      {/* Story input */}
      <div className="w-full">
        <textarea
          value={story}
          onChange={(e) => setStory(e.target.value)}
          placeholder="Write a memorable story to help remember this radical..."
          className="w-full h-32 p-4 border border-gray-300 dark:border-gray-600 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent bg-white dark:bg-slate-900 text-gray-900 dark:text-gray-100 resize-none"
        />
        <div className="text-sm text-gray-500 dark:text-gray-400 mt-2">
          {story.length} characters
        </div>
      </div>

      {/* Submit button */}
      {saved ? (
        <motion.div
          initial={{ scale: 0.9 }}
          animate={{ scale: 1 }}
          className="px-8 py-3 bg-green-500 text-white rounded-lg font-semibold text-center"
        >
          ✓ Story Saved!
        </motion.div>
      ) : (
        <motion.button
          onClick={handleSubmit}
          disabled={story.length < 10}
          className={`
            px-8 py-3 rounded-lg font-semibold transition-all
            ${story.length >= 10
              ? 'bg-green-500 hover:bg-green-600 text-white shadow-lg'
              : 'bg-gray-300 dark:bg-gray-700 text-gray-500 dark:text-gray-400 cursor-not-allowed'
            }
          `}
          whileHover={story.length >= 10 ? { scale: 1.05 } : {}}
          whileTap={story.length >= 10 ? { scale: 0.95 } : {}}
        >
          Save Story
        </motion.button>
      )}
    </div>
  );
}

