'use client';

import { useState } from 'react';
import { AchievementSystem } from '@/components/game/AchievementSystem';
import { TutorPersonalitySystem } from '@/components/ai-tutor/TutorPersonalitySystem';
import { VoiceToneAnalysis } from '@/components/voice/VoiceToneAnalysis';
import { Trophy, Bot, Mic, BookOpen, Users, TrendingUp } from 'lucide-react';
import { MainNav } from '@/components/layout/main-nav';
import { displaySerif } from "@/lib/fonts/display";

export default function FeaturesPage() {
  const [activeTab, setActiveTab] = useState<'achievements' | 'tutor' | 'voice' | 'srs'>('achievements');

  const tabs = [
    { id: 'achievements', name: 'Achievements', icon: Trophy },
    { id: 'tutor', name: 'AI Tutor', icon: Bot },
    { id: 'voice', name: 'Voice Analysis', icon: Mic },
    { id: 'srs', name: 'Spaced Repetition', icon: BookOpen },
  ];

  return (
    <div className={`min-h-screen bg-brand/20 ${displaySerif.variable}`}>
      <MainNav />
      <div className="container mx-auto p-6">
        <div className="mb-8">
          <h1 className="font-display text-display text-text mb-2">
            Learning Features
          </h1>
          <p className="text-text-muted">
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
 flex items-center gap-2 px-6 py-3 rounded-chip font-medium transition-colors
 ${activeTab === tab.id
 ? 'bg-brand text-brand-contrast shadow-panel'
 : 'bg-surface text-text hover:bg-surface'
 }`}
              >
                <Icon className="w-5 h-5" />
                {tab.name}
              </button>
            );
          })}
        </div>

        {/* Feature Content */}
        <div className="bg-surface rounded-panel border border-border shadow-panel p-6">
          {activeTab === 'achievements' && (
            <div>
              <h2 className="text-2xl font-bold text-text mb-4">
                Achievement System
              </h2>
              <AchievementSystem />
            </div>
          )}

          {activeTab === 'tutor' && (
            <div>
              <h2 className="text-2xl font-bold text-text mb-4">
                AI Tutor Personalities
              </h2>
              <TutorPersonalitySystem />
            </div>
          )}

          {activeTab === 'voice' && (
            <div>
              <h2 className="text-2xl font-bold text-text mb-4">
                Voice & Tone Analysis
              </h2>
              <VoiceToneAnalysis />
            </div>
          )}

          {activeTab === 'srs' && (
            <div>
              <h2 className="text-2xl font-bold text-text mb-4">
                Spaced Repetition System
              </h2>
              <div className="space-y-4">
                <div className="bg-brand/10 rounded-chip p-6">
                  <h3 className="text-xl font-semibold text-text mb-2">
                    Intelligent Review Scheduling
                  </h3>
                  <p className="text-text-muted mb-4">
                    Our SRS engine uses the SM-2 algorithm to optimize your review schedule. Items you struggle with appear more frequently, while mastered items are scheduled for longer intervals.
                  </p>
                  <div className="grid grid-cols-2 gap-4">
                    <div>
                      <div className="text-sm text-text-muted mb-1">Retention Rate</div>
                      <div className="text-2xl font-bold text-brand">87%</div>
                    </div>
                    <div>
                      <div className="text-sm text-text-muted mb-1">Items Due Today</div>
                      <div className="text-2xl font-bold text-success">12</div>
                    </div>
                  </div>
                </div>
                <div className="bg-success/10 rounded-chip p-6">
                  <h3 className="text-xl font-semibold text-text mb-2">
                    Mastery Tracking
                  </h3>
                  <p className="text-text-muted">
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

