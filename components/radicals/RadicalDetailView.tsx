'use client';

import { useState, useEffect } from 'react';
import { motion } from 'framer-motion';
import { BookOpen, Sparkles, Award, TrendingUp, Play, CheckCircle } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { useLanguage } from '@/lib/i18n/language-context';
import { TextWithPinyinUnderneath } from '@/components/i18n/TextWithPinyin';
import { loadPinyinReader } from '@/lib/i18n/pinyin-reader';

interface Radical {
  id: string;
  radical: string;
  meaning: string;
  story_mnemonic?: string;
  pinyin?: string;
  common_characters?: string[];
  position_variants?: any;
  stroke_count?: number;
  difficulty_level: number;
  unlocked_at_level: number;
  radical_category?: string;
  visual_description?: string;
}

interface RadicalDetailViewProps {
  radical: Radical | null;
  onStartPractice?: (mode: string) => void;
  userLevel: number;
}

/**
 * A radical's reading, generated on demand. `pinyin` is usually present in the
 * data; this fallback exists for the entries that lack it, so the dictionary is
 * fetched only when one of those is opened.
 */
function useGeneratedPinyin(source: string): string {
  const [reading, setReading] = useState('');

  useEffect(() => {
    if (!source || !/^[\u4e00-\u9fa5]+$/.test(source)) {
      setReading('');
      return;
    }
    let cancelled = false;
    void loadPinyinReader().then((reader) => {
      if (!cancelled && reader) setReading(reader(source));
    });
    return () => {
      cancelled = true;
    };
  }, [source]);

  return reading;
}

export function RadicalDetailView({ radical, onStartPractice, userLevel }: RadicalDetailViewProps) {
  const { t, language } = useLanguage();
  const [characters, setCharacters] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);
  const [mastery, setMastery] = useState(0);

  useEffect(() => {
    if (radical) {
      loadRadicalData();
      loadUserProgress();
    }
  }, [radical]);

  async function loadRadicalData() {
    if (!radical) return;
    setLoading(true);
    const supabase = createClient();

    try {
      // Load characters that use this radical
      if (radical.common_characters && radical.common_characters.length > 0) {
        const { data: charData } = await supabase
          .from('chinese_lexicon')
          .select('simplified, pinyin, pinyin_tones, english_definitions')
          .in('simplified', radical.common_characters.slice(0, 10))
          .limit(10);

        if (charData) {
          setCharacters(charData);
        }
      }
    } catch (error) {
      console.error('Error loading radical data:', error);
    } finally {
      setLoading(false);
    }
  }

  async function loadUserProgress() {
    if (!radical || !radical.id) {
      console.warn('RadicalDetailView: No radical or radical.id provided');
      return;
    }
    
    const supabase = createClient();
    const { data: { user }, error: userError } = await supabase.auth.getUser();
    
    if (userError) {
      console.error('Error getting user:', userError);
      return;
    }
    
    if (!user) {
      console.warn('RadicalDetailView: No user found');
      return;
    }
    
    try {
      const { data: progress, error: progressError } = await supabase
        .from('user_radical_progress')
        .select('mastery_level')
        .eq('user_id', user.id)
        .eq('radical_id', radical.id)
        .maybeSingle(); // Use maybeSingle() to handle missing rows gracefully

      if (progressError) {
        // Only log if it's not a "not found" error (PGRST116)
        if (progressError.code !== 'PGRST116') {
          console.error('Error loading radical progress:', {
            code: progressError.code,
            message: progressError.message,
            details: progressError.details,
            hint: progressError.hint
          });
        }
        // Don't set mastery if there's an error (will default to 0)
        return;
      }

      if (progress) {
        setMastery(progress.mastery_level);
      }
    } catch (error) {
      console.error('Unexpected error loading radical progress:', error);
    }
  }

  if (!radical) {
    return (
      <div className="bg-white dark:bg-slate-800 rounded-xl p-12 shadow-lg text-center">
        <div className="text-6xl mb-4">🎯</div>
        <h2 className="text-2xl font-bold mb-2 text-gray-800 dark:text-gray-200">
          {language === 'zh-pinyin' ? (
            <TextWithPinyinUnderneath>{t('learn.selectRadical')}</TextWithPinyinUnderneath>
          ) : (
            t('learn.selectRadical')
          )}
        </h2>
        <p className="text-gray-600 dark:text-gray-400">
          {language === 'zh-pinyin' ? (
            <TextWithPinyinUnderneath>{t('learn.chooseRadical')}</TextWithPinyinUnderneath>
          ) : (
            t('learn.chooseRadical')
          )}
        </p>
      </div>
    );
  }

  const generatedPinyin = useGeneratedPinyin(radical.pinyin ? '' : radical.radical);
  const radicalPinyin = radical.pinyin || generatedPinyin;

  const isUnlocked = userLevel >= radical.unlocked_at_level;

  return (
    <div className="bg-white dark:bg-slate-800 rounded-xl shadow-lg overflow-hidden">
      {/* Header */}
      <div className="bg-gradient-to-r from-blue-500 to-purple-600 p-6 text-white">
        <div className="flex items-center justify-between mb-4">
          <div>
            <div className="text-6xl font-serif mb-2">{radical.radical}</div>
            {radicalPinyin && (
              <div className="text-xl opacity-90">{radicalPinyin}</div>
            )}
          </div>
          {mastery > 0 && (
            <div className="text-right">
              <div className="text-3xl font-bold">{mastery}%</div>
              <div className="text-sm opacity-75">Mastery</div>
            </div>
          )}
        </div>
        <h2 className="text-2xl font-bold">{radical.meaning}</h2>
        {radical.radical_category && (
          <div className="mt-2 text-sm opacity-75">
            Category: {radical.radical_category}
          </div>
        )}
      </div>

      <div className="p-6 space-y-6">
        {/* Story Mnemonic */}
        {radical.story_mnemonic && (
          <div className="bg-blue-50 dark:bg-blue-900/20 rounded-lg p-4">
            <div className="flex items-center gap-2 mb-2">
              <Sparkles className="w-5 h-5 text-blue-600 dark:text-blue-400" />
              <h3 className="font-semibold text-gray-800 dark:text-gray-200">Memory Story</h3>
            </div>
            <p className="text-gray-700 dark:text-gray-300">{radical.story_mnemonic}</p>
          </div>
        )}

        {/* Visual Description */}
        {radical.visual_description && (
          <div className="bg-purple-50 dark:bg-purple-900/20 rounded-lg p-4">
            <h3 className="font-semibold mb-2 text-gray-800 dark:text-gray-200">Visual Description</h3>
            <p className="text-gray-700 dark:text-gray-300">{radical.visual_description}</p>
          </div>
        )}

        {/* Stats */}
        <div className="grid grid-cols-3 gap-4">
          {radical.stroke_count && (
            <div className="text-center p-3 bg-gray-50 dark:bg-slate-700 rounded-lg">
              <div className="text-2xl font-bold text-gray-800 dark:text-gray-200">
                {radical.stroke_count}
              </div>
              <div className="text-xs text-gray-600 dark:text-gray-400">Strokes</div>
            </div>
          )}
          <div className="text-center p-3 bg-gray-50 dark:bg-slate-700 rounded-lg">
            <div className="text-2xl font-bold text-gray-800 dark:text-gray-200">
              {radical.difficulty_level}/5
            </div>
            <div className="text-xs text-gray-600 dark:text-gray-400">Difficulty</div>
          </div>
          <div className="text-center p-3 bg-gray-50 dark:bg-slate-700 rounded-lg">
            <div className="text-2xl font-bold text-gray-800 dark:text-gray-200">
              {radical.common_characters?.length || 0}
            </div>
            <div className="text-xs text-gray-600 dark:text-gray-400">Characters</div>
          </div>
        </div>

        {/* Practice Modes */}
        <div>
          <h3 className="font-semibold mb-3 text-gray-800 dark:text-gray-200">Practice Modes</h3>
          <div className="grid grid-cols-2 gap-3">
            <motion.button
              whileHover={{ scale: 1.02 }}
              whileTap={{ scale: 0.98 }}
              onClick={() => {
                if (onStartPractice) onStartPractice('flashcards');
                const event = new CustomEvent('practice-mode-selected', { detail: 'flashcards' });
                window.dispatchEvent(event);
              }}
              disabled={!isUnlocked}
              className={`
                flex items-center gap-3 p-4 rounded-lg font-medium transition-all
                ${isUnlocked
                  ? 'bg-blue-500 hover:bg-blue-600 text-white shadow-md'
                  : 'bg-gray-300 dark:bg-gray-700 text-gray-500 dark:text-gray-400 cursor-not-allowed'
                }
              `}
            >
              <BookOpen className="w-5 h-5" />
              <span>Flashcards</span>
            </motion.button>

            <motion.button
              whileHover={{ scale: 1.02 }}
              whileTap={{ scale: 0.98 }}
              onClick={() => {
                if (onStartPractice) onStartPractice('builder');
                const event = new CustomEvent('practice-mode-selected', { detail: 'builder' });
                window.dispatchEvent(event);
              }}
              disabled={!isUnlocked}
              className={`
                flex items-center gap-3 p-4 rounded-lg font-medium transition-all
                ${isUnlocked
                  ? 'bg-green-500 hover:bg-green-600 text-white shadow-md'
                  : 'bg-gray-300 dark:bg-gray-700 text-gray-500 dark:text-gray-400 cursor-not-allowed'
                }
              `}
            >
              <Sparkles className="w-5 h-5" />
              <span>Character Builder</span>
            </motion.button>

            <motion.button
              whileHover={{ scale: 1.02 }}
              whileTap={{ scale: 0.98 }}
              onClick={() => {
                if (onStartPractice) onStartPractice('writing');
                const event = new CustomEvent('practice-mode-selected', { detail: 'writing' });
                window.dispatchEvent(event);
              }}
              disabled={!isUnlocked}
              className={`
                flex items-center gap-3 p-4 rounded-lg font-medium transition-all
                ${isUnlocked
                  ? 'bg-purple-500 hover:bg-purple-600 text-white shadow-md'
                  : 'bg-gray-300 dark:bg-gray-700 text-gray-500 dark:text-gray-400 cursor-not-allowed'
                }
              `}
            >
              <Play className="w-5 h-5" />
              <span>Writing Practice</span>
            </motion.button>

            <motion.button
              whileHover={{ scale: 1.02 }}
              whileTap={{ scale: 0.98 }}
              onClick={() => {
                if (onStartPractice) onStartPractice('stories');
                const event = new CustomEvent('practice-mode-selected', { detail: 'stories' });
                window.dispatchEvent(event);
              }}
              disabled={!isUnlocked}
              className={`
                flex items-center gap-3 p-4 rounded-lg font-medium transition-all
                ${isUnlocked
                  ? 'bg-orange-500 hover:bg-orange-600 text-white shadow-md'
                  : 'bg-gray-300 dark:bg-gray-700 text-gray-500 dark:text-gray-400 cursor-not-allowed'
                }
              `}
            >
              <Award className="w-5 h-5" />
              <span>Story Creator</span>
            </motion.button>
          </div>
        </div>

        {/* Character Examples */}
        {characters.length > 0 && (
          <div>
            <h3 className="font-semibold mb-3 text-gray-800 dark:text-gray-200">
              Characters Using This Radical
            </h3>
            <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
              {characters.map((char, index) => (
                <motion.div
                  key={index}
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ delay: index * 0.05 }}
                  className="bg-gray-50 dark:bg-slate-700 rounded-lg p-3 text-center hover:bg-gray-100 dark:hover:bg-slate-600 transition-colors cursor-pointer"
                >
                  <div className="text-2xl font-serif mb-1">{char.simplified}</div>
                  <div className="text-xs text-gray-600 dark:text-gray-400 mb-1">
                    {char.pinyin_tones || char.pinyin}
                  </div>
                  <div className="text-xs text-gray-700 dark:text-gray-300">
                    {char.english_definitions?.[0] || ''}
                  </div>
                </motion.div>
              ))}
            </div>
          </div>
        )}

        {/* Position Variants */}
        {radical.position_variants && Object.keys(radical.position_variants).length > 0 && (
          <div>
            <h3 className="font-semibold mb-3 text-gray-800 dark:text-gray-200">Position Variants</h3>
            <div className="flex gap-4">
              {Object.entries(radical.position_variants).map(([position, variant]: [string, any]) => (
                <div key={position} className="text-center">
                  <div className="text-3xl font-serif mb-1">{variant}</div>
                  <div className="text-xs text-gray-600 dark:text-gray-400 capitalize">{position}</div>
                </div>
              ))}
            </div>
          </div>
        )}

        {!isUnlocked && (
          <div className="bg-yellow-50 dark:bg-yellow-900/20 border border-yellow-200 dark:border-yellow-800 rounded-lg p-4">
            <p className="text-sm text-yellow-800 dark:text-yellow-300">
              🔒 Unlock at Level {radical.unlocked_at_level}
            </p>
          </div>
        )}
      </div>
    </div>
  );
}

