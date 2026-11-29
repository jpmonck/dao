'use client';

import { MainNav } from "@/components/layout/main-nav";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { useLanguage } from "@/lib/i18n/language-context";
import { LanguageSelector } from "@/components/i18n/LanguageSelector";
import { ThemeToggle } from "@/components/theme/theme-toggle";
import { Settings as SettingsIcon, Bell, Palette, User, Shield } from 'lucide-react';
import { displaySerif } from "@/lib/fonts/display";

export default function SettingsPage() {
  const { language } = useLanguage();

  return (
    <div className={`min-h-screen bg-background text-text ${displaySerif.variable}`}>
      <MainNav />
      <div className="container mx-auto px-4 py-8">
        <div className="mb-8">
          <h1 className="font-display text-display text-text mb-2">
            Settings
          </h1>
          <p className="text-text-muted">
            Manage your preferences and account settings
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          {/* Appearance */}
          <Card className="md:col-span-2">
            <CardHeader>
              <div className="flex items-center gap-2">
                <Palette className="h-5 w-5" />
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
                <SettingsIcon className="h-5 w-5" />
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

          {/* Notification Settings */}
          <Card>
            <CardHeader>
              <div className="flex items-center gap-2">
                <Bell className="h-5 w-5" />
                <CardTitle>Notifications</CardTitle>
              </div>
            </CardHeader>
            <CardContent>
              <p className="text-sm text-text-muted">
                Notification preferences coming soon!
              </p>
            </CardContent>
          </Card>

          {/* Account Settings */}
          <Card>
            <CardHeader>
              <div className="flex items-center gap-2">
                <User className="h-5 w-5" />
                <CardTitle>Account</CardTitle>
              </div>
            </CardHeader>
            <CardContent>
              <p className="text-sm text-text-muted">
                Account management features coming soon!
              </p>
            </CardContent>
          </Card>

          {/* Privacy Settings */}
          <Card>
            <CardHeader>
              <div className="flex items-center gap-2">
                <Shield className="h-5 w-5" />
                <CardTitle>Privacy & Security</CardTitle>
              </div>
            </CardHeader>
            <CardContent>
              <p className="text-sm text-text-muted">
                Privacy settings coming soon!
              </p>
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
