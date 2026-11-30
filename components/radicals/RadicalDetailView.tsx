'use client';

import { useState, useEffect } from 'react';
import { motion } from 'framer-motion';
import { BookOpen, Sparkles, Award, TrendingUp, Play, CheckCircle } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { useLanguage } from '@/lib/i18n/language-context';
import { TextWithPinyinUnderneath } from '@/components/i18n/TextWithPinyin';
import { loadPinyinReader } from '@/lib/i18n/pinyin-reader';
import { readLocalRadicals, RADICALS_CHANGED_EVENT } from '@/lib/practice/local-progress';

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
    const onLocalChange = () => {
      if (!radical) return;
      setMastery(readLocalRadicals().radicals[radical.id]?.mastery ?? 0);
    };
    window.addEventListener(RADICALS_CHANGED_EVENT, onLocalChange);
    return () => window.removeEventListener(RADICALS_CHANGED_EVENT, onLocalChange);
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
    
    // The browser record exists for every learner. Read it first so a
    // signed-out practice answer is visible here too.
    const localMastery = readLocalRadicals().radicals[radical.id]?.mastery ?? 0;
    setMastery(localMastery);

    const supabase = createClient();
    const { data: { user }, error: userError } = await supabase.auth.getUser();
    
    if (userError) {
      console.error('Error getting user:', userError);
      return;
    }
    
    if (!user) {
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
        setMastery(Math.max(localMastery, progress.mastery_level));
      }
    } catch (error) {
      console.error('Unexpected error loading radical progress:', error);
    }
  }

  if (!radical) {
    return (
      <div className="bg-surface rounded-panel border border-border p-12 shadow-panel text-center">
        <div className="text-6xl mb-4">🎯</div>
        <h2 className="text-2xl font-bold mb-2 text-text">
          {language === 'zh-pinyin' ? (
            <TextWithPinyinUnderneath>{t('learn.selectRadical')}</TextWithPinyinUnderneath>
          ) : (
            t('learn.selectRadical')
          )}
        </h2>
        <p className="text-text-muted">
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
    <div className="bg-surface rounded-panel border border-border shadow-panel overflow-hidden">
      {/* Header */}
      <div className="bg-brand p-6 text-brand-contrast">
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
          <div className="bg-brand/10 rounded-chip p-4">
            <div className="flex items-center gap-2 mb-2">
              <Sparkles className="w-5 h-5 text-brand" />
              <h3 className="font-semibold text-text">Memory Story</h3>
            </div>
            <p className="text-text">{radical.story_mnemonic}</p>
          </div>
        )}

        {/* Visual Description */}
        {radical.visual_description && (
          <div className="bg-brand/10 rounded-chip p-4">
            <h3 className="font-semibold mb-2 text-text">Visual Description</h3>
            <p className="text-text">{radical.visual_description}</p>
          </div>
        )}

        {/* Stats */}
        <div className="grid grid-cols-3 gap-4">
          {radical.stroke_count && (
            <div className="text-center p-3 bg-background rounded-chip">
              <div className="text-2xl font-bold text-text">
                {radical.stroke_count}
              </div>
              <div className="text-xs text-text-muted">Strokes</div>
            </div>
          )}
          <div className="text-center p-3 bg-background rounded-chip">
            <div className="text-2xl font-bold text-text">
              {radical.difficulty_level}/5
            </div>
            <div className="text-xs text-text-muted">Difficulty</div>
          </div>
          <div className="text-center p-3 bg-background rounded-chip">
            <div className="text-2xl font-bold text-text">
              {radical.common_characters?.length || 0}
            </div>
            <div className="text-xs text-text-muted">Characters</div>
          </div>
        </div>

        {/* Practice Modes */}
        <div>
          <h3 className="font-semibold mb-3 text-text">Practice Modes</h3>
          <div className="grid grid-cols-2 gap-3">
            <button
              onClick={() => {
                if (onStartPractice) onStartPractice('flashcards');
                const event = new CustomEvent('practice-mode-selected', { detail: 'flashcards' });
                window.dispatchEvent(event);
              }}
              disabled={!isUnlocked}
              className={`
 flex items-center gap-3 p-4 rounded-chip font-medium transition-colors
 ${isUnlocked
 ? 'bg-brand hover:bg-brand/90 text-brand-contrast shadow-panel'
 : 'bg-border text-text-muted cursor-not-allowed'
 }`}
            >
              <BookOpen className="w-5 h-5" />
              <span>Flashcards</span>
            </button>

            <button
              onClick={() => {
                if (onStartPractice) onStartPractice('builder');
                const event = new CustomEvent('practice-mode-selected', { detail: 'builder' });
                window.dispatchEvent(event);
              }}
              disabled={!isUnlocked}
              className={`
 flex items-center gap-3 p-4 rounded-chip font-medium transition-colors
 ${isUnlocked
 ? 'bg-success hover:bg-success/90 text-on-success shadow-panel'
 : 'bg-border text-text-muted cursor-not-allowed'
 }`}
            >
              <Sparkles className="w-5 h-5" />
              <span>Character Builder</span>
            </button>

            <button
              onClick={() => {
                if (onStartPractice) onStartPractice('writing');
                const event = new CustomEvent('practice-mode-selected', { detail: 'writing' });
                window.dispatchEvent(event);
              }}
              disabled={!isUnlocked}
              className={`
 flex items-center gap-3 p-4 rounded-chip font-medium transition-colors
 ${isUnlocked
 ? 'bg-brand hover:bg-brand/90 text-brand-contrast shadow-panel'
 : 'bg-border text-text-muted cursor-not-allowed'
 }`}
            >
              <Play className="w-5 h-5" />
              <span>Writing Practice</span>
            </button>

            <button
              onClick={() => {
                if (onStartPractice) onStartPractice('stories');
                const event = new CustomEvent('practice-mode-selected', { detail: 'stories' });
                window.dispatchEvent(event);
              }}
              disabled={!isUnlocked}
              className={`
 flex items-center gap-3 p-4 rounded-chip font-medium transition-colors
 ${isUnlocked
 ? 'bg-warning hover:bg-warning/90 text-on-warning shadow-panel'
 : 'bg-border text-text-muted cursor-not-allowed'
 }`}
            >
              <Award className="w-5 h-5" />
              <span>Story Creator</span>
            </button>
          </div>
        </div>

        {/* Character Examples */}
        {characters.length > 0 && (
          <div>
            <h3 className="font-semibold mb-3 text-text">
              Characters Using This Radical
            </h3>
            <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
              {characters.map((char, index) => (
                <motion.div
                  key={index}
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ delay: index * 0.05 }}
                  className="bg-background rounded-chip p-3 text-center hover:bg-surface transition-colors cursor-pointer"
                >
                  <div className="text-2xl font-serif mb-1">{char.simplified}</div>
                  <div className="text-xs text-text-muted mb-1">
                    {char.pinyin_tones || char.pinyin}
                  </div>
                  <div className="text-xs text-text">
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
            <h3 className="font-semibold mb-3 text-text">Position Variants</h3>
            <div className="flex gap-4">
              {Object.entries(radical.position_variants).map(([position, variant]: [string, any]) => (
                <div key={position} className="text-center">
                  <div className="text-3xl font-serif mb-1">{variant}</div>
                  <div className="text-xs text-text-muted capitalize">{position}</div>
                </div>
              ))}
            </div>
          </div>
        )}

        {!isUnlocked && (
          <div className="bg-warning/10 border border-warning/30 rounded-chip p-4">
            <p className="text-sm text-warning">
              🔒 Unlock at Level {radical.unlocked_at_level}
            </p>
          </div>
        )}
      </div>
    </div>
  );
}

