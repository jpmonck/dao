'use client';

import { useState, useEffect } from 'react';
import { motion } from 'framer-motion';

interface CharacterBuilderProps {
  onAnswer: (isCorrect: boolean) => void;
  radical?: any;
}

export function CharacterBuilder({ onAnswer, radical }: CharacterBuilderProps) {
  const [selectedRadicals, setSelectedRadicals] = useState<string[]>([]);
  const [targetCharacter, setTargetCharacter] = useState<string>('');
  const [availableRadicals, setAvailableRadicals] = useState<string[]>([]);

  useEffect(() => {
    if (radical) {
      // Handle common_characters as array or string
      let characters: string[] = [];
      if (Array.isArray(radical.common_characters)) {
        characters = radical.common_characters;
      } else if (typeof radical.common_characters === 'string') {
        // Try to parse if it's a JSON string
        try {
          characters = JSON.parse(radical.common_characters);
        } catch {
          // If not JSON, treat as comma-separated or single character
          characters = radical.common_characters.split(',').map((c: string) => c.trim()).filter((c: string) => c);
        }
      }
      
      if (characters.length > 0) {
        setTargetCharacter(characters[0]);
      } else {
        // Fallback: use radical itself as target
        const radicalChar = radical.radical || radical.character || '';
        setTargetCharacter(radicalChar);
      }
      
      // Generate available radicals (including the selected one)
      const radicalChar = radical.radical || radical.character || '';
      const radicals = [
        radicalChar,
        '人', '口', '手', '日', '月', '水', '火', '木', '女', '子', '心', '目', '大', '小'
      ].filter((v, i, a) => a.indexOf(v) === i && v).slice(0, 8);
      setAvailableRadicals(radicals);
      
      console.log('CharacterBuilder - radical:', radical);
      console.log('CharacterBuilder - available radicals:', radicals);
      console.log('CharacterBuilder - target character:', characters.length > 0 ? characters[0] : radicalChar);
    }
  }, [radical]);

  if (!radical) {
    return (
      <div className="flex items-center justify-center h-full text-text-muted">
        Select a radical to start building characters
      </div>
    );
  }

  const handleRadicalClick = (radical: string) => {
    if (selectedRadicals.includes(radical)) {
      setSelectedRadicals(prev => prev.filter(r => r !== radical));
    } else {
      setSelectedRadicals(prev => [...prev, radical]);
    }
  };

  const checkAnswer = () => {
    // Check if selected radicals include the target radical
    // In production, use actual character decomposition API
    const isCorrect = selectedRadicals.includes(radical.radical) && selectedRadicals.length > 0;
    onAnswer(isCorrect);
    
    if (isCorrect) {
      setTimeout(() => {
        setSelectedRadicals([]);
        // Load next character if available
        if (radical.common_characters && radical.common_characters.length > 1) {
          const nextIndex = radical.common_characters.indexOf(targetCharacter) + 1;
          if (nextIndex < radical.common_characters.length) {
            setTargetCharacter(radical.common_characters[nextIndex]);
          }
        }
      }, 1500);
    }
  };

  return (
    <div className="flex flex-col items-center justify-center h-full space-y-8">
      <div className="text-center">
        <h3 className="text-2xl font-bold mb-4 text-text">
          Build the character:
        </h3>
        <div className="text-6xl font-serif text-text mb-2">
          {targetCharacter}
        </div>
        <div className="text-sm text-text-muted">
          Select the radicals that form this character
        </div>
      </div>

      {/* Selected radicals */}
      <div className="min-h-[100px] w-full max-w-md border border-dashed border-border rounded-chip p-4 flex items-center justify-center space-x-4">
        {selectedRadicals.length === 0 ? (
          <div className="text-text-muted">Drop radicals here</div>
        ) : (
          selectedRadicals.map((radical, index) => (
            <motion.div
              key={index}
              initial={{ scale: 0 }}
              animate={{ scale: 1 }}
              className="text-4xl font-serif bg-brand/10 p-4 rounded-chip"
            >
              {radical}
            </motion.div>
          ))
        )}
      </div>

      {/* Available radicals */}
      <div className="grid grid-cols-4 gap-4 w-full max-w-md">
        {availableRadicals.map((radical) => (
          <motion.button
            key={radical}
            onClick={() => handleRadicalClick(radical)}
            className={`
 text-3xl font-serif p-4 rounded-chip transition-colors
 ${selectedRadicals.includes(radical)
 ? 'bg-brand text-brand-contrast shadow-panel scale-110'
 : 'bg-surface text-text hover:bg-border'
 }
`}
            whileHover={{ scale: 1.1 }}
            whileTap={{ scale: 0.95 }}
          >
            {radical}
          </motion.button>
        ))}
      </div>

      {/* Check button */}
      {selectedRadicals.length > 0 && (
        <motion.button
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          onClick={checkAnswer}
          className="px-8 py-3 bg-success hover:bg-success/90 text-on-success rounded-chip font-semibold shadow-panel transition-colors"
        >
          Check Answer
        </motion.button>
      )}
    </div>
  );
}

