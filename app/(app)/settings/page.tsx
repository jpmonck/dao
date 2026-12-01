'use client';

import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { useLanguage } from "@/lib/i18n/language-context";
import { LanguageSelector } from "@/components/i18n/LanguageSelector";
import { ThemeToggle } from "@/components/theme/theme-toggle";
import { AccountCard } from "@/components/settings/account-card";
import { DataControls } from "@/components/settings/data-controls";
import { Settings as SettingsIcon, Database, Palette, User } from 'lucide-react';
import { displaySerif } from "@/lib/fonts/display";

export default function SettingsPage() {
  const { language } = useLanguage();

  return (
    <div className={`min-h-surface bg-background text-text ${displaySerif.variable}`}>
      <div className="container mx-auto px-4 py-8">
        <div className="mb-8">
          <h1 className="font-display text-display text-text mb-2">
            Settings
          </h1>
          <p className="text-text-muted">
            How Dao looks, how it speaks, and what this device remembers about you
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          {/* Appearance */}
          <Card className="md:col-span-2">
            <CardHeader>
              <div className="flex items-center gap-2">
                <Palette className="h-5 w-5" aria-hidden="true" />
                <CardTitle>Appearance</CardTitle>
              </div>
            </CardHeader>
            <CardContent className="space-y-4">
              <p className="text-sm text-text-muted">
                Light and dark follow your device until you choose one. Low
                sensory is a calmer third mode: warm paper, no shadows or
                gradients, no motion, and a longer reading measure.
              </p>
              <ThemeToggle variant="panel" />
            </CardContent>
          </Card>

          {/* Language Settings */}
          <Card>
            <CardHeader>
              <div className="flex items-center gap-2">
                <SettingsIcon className="h-5 w-5" aria-hidden="true" />
                <CardTitle>Language & Display</CardTitle>
              </div>
            </CardHeader>
            <CardContent className="space-y-4">
              <div>
                <label className="text-sm font-medium text-text mb-2 block">
                  Interface Language
                </label>
                <LanguageSelector />
                <p className="text-xs text-text-muted mt-2">
                  Current: {language === 'en' ? 'English' : language === 'zh' ? '中文' : '中文 (拼音)'}
                </p>
              </div>
            </CardContent>
          </Card>

          {/* Account */}
          <Card>
            <CardHeader>
              <div className="flex items-center gap-2">
                <User className="h-5 w-5" aria-hidden="true" />
                <CardTitle>Account</CardTitle>
              </div>
            </CardHeader>
            <CardContent>
              <AccountCard />
            </CardContent>
          </Card>

          {/* Privacy & data */}
          <Card className="md:col-span-2">
            <CardHeader>
              <div className="flex items-center gap-2">
                <Database className="h-5 w-5" aria-hidden="true" />
                <CardTitle>Your data</CardTitle>
              </div>
            </CardHeader>
            <CardContent>
              <DataControls />
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
