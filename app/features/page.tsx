'use client';

import { useState } from 'react';
import { AchievementSystem } from '@/components/game/AchievementSystem';
import { TutorPersonalitySystem } from '@/components/ai-tutor/TutorPersonalitySystem';
import { VoiceToneAnalysis } from '@/components/voice/VoiceToneAnalysis';
import { Trophy, Bot, Mic, BookOpen, Users, TrendingUp } from 'lucide-react';
import { MainNav } from '@/components/layout/main-nav';

export default function FeaturesPage() {
  const [activeTab, setActiveTab] = useState<'achievements' | 'tutor' | 'voice' | 'srs'>('achievements');

  const tabs = [
    { id: 'achievements', name: 'Achievements', icon: Trophy },
    { id: 'tutor', name: 'AI Tutor', icon: Bot },
    { id: 'voice', name: 'Voice Analysis', icon: Mic },
    { id: 'srs', name: 'Spaced Repetition', icon: BookOpen },
  ];

  return (
    <div className="min-h-screen bg-gradient-to-br from-blue-50 to-purple-100 dark:from-slate-900 dark:to-slate-800">
      <MainNav />
      <div className="container mx-auto p-6">
        <div className="mb-8">
          <h1 className="text-4xl font-bold text-gray-900 dark:text-gray-100 mb-2">
            Learning Features
          </h1>
          <p className="text-gray-600 dark:text-gray-400">
            Explore all the powerful features designed to accelerate your Mandarin learning
          </p>
        </div>

        {/* Tab Navigation */}
        <div className="flex flex-wrap gap-2 mb-6">
          {tabs.map((tab) => {
            const Icon = tab.icon;
            return (
              <button
                key={tab.id}
                onClick={() => setActiveTab(tab.id as any)}
                className={`
                  flex items-center gap-2 px-6 py-3 rounded-lg font-medium transition-all
                  ${activeTab === tab.id
                    ? 'bg-blue-500 text-white shadow-lg'
                    : 'bg-white dark:bg-slate-800 text-gray-700 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-slate-700'
                  }
                `}
              >
                <Icon className="w-5 h-5" />
                {tab.name}
              </button>
            );
          })}
        </div>

        {/* Feature Content */}
        <div className="bg-white dark:bg-slate-800 rounded-xl shadow-lg p-6">
          {activeTab === 'achievements' && (
            <div>
              <h2 className="text-2xl font-bold text-gray-800 dark:text-gray-200 mb-4">
                Achievement System
              </h2>
              <AchievementSystem />
            </div>
          )}

          {activeTab === 'tutor' && (
            <div>
              <h2 className="text-2xl font-bold text-gray-800 dark:text-gray-200 mb-4">
                AI Tutor Personalities
              </h2>
              <TutorPersonalitySystem />
            </div>
          )}

          {activeTab === 'voice' && (
            <div>
              <h2 className="text-2xl font-bold text-gray-800 dark:text-gray-200 mb-4">
                Voice & Tone Analysis
              </h2>
              <VoiceToneAnalysis />
            </div>
          )}

          {activeTab === 'srs' && (
            <div>
              <h2 className="text-2xl font-bold text-gray-800 dark:text-gray-200 mb-4">
                Spaced Repetition System
              </h2>
              <div className="space-y-4">
                <div className="bg-blue-50 dark:bg-blue-900/20 rounded-lg p-6">
                  <h3 className="text-xl font-semibold text-gray-800 dark:text-gray-200 mb-2">
                    Intelligent Review Scheduling
                  </h3>
                  <p className="text-gray-600 dark:text-gray-400 mb-4">
                    Our SRS engine uses the SM-2 algorithm to optimize your review schedule. Items you struggle with appear more frequently, while mastered items are scheduled for longer intervals.
                  </p>
                  <div className="grid grid-cols-2 gap-4">
                    <div>
                      <div className="text-sm text-gray-600 dark:text-gray-400 mb-1">Retention Rate</div>
                      <div className="text-2xl font-bold text-blue-600 dark:text-blue-400">87%</div>
                    </div>
                    <div>
                      <div className="text-sm text-gray-600 dark:text-gray-400 mb-1">Items Due Today</div>
                      <div className="text-2xl font-bold text-green-600 dark:text-green-400">12</div>
                    </div>
                  </div>
                </div>
                <div className="bg-green-50 dark:bg-green-900/20 rounded-lg p-6">
                  <h3 className="text-xl font-semibold text-gray-800 dark:text-gray-200 mb-2">
                    Mastery Tracking
                  </h3>
                  <p className="text-gray-600 dark:text-gray-400">
                    Each item has a mastery level (0-100) and strength score that adjusts based on your performance. The system automatically detects fatigue and suggests optimal break times.
                  </p>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

