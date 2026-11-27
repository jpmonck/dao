'use client';

import { useLanguage } from '@/lib/i18n/language-context';
import { Languages, Globe } from 'lucide-react';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Button } from '@/components/ui/button';
import { TextWithPinyinUnderneath } from './TextWithPinyin';

const languages = [
  { code: 'en' as const, name: 'English', native: 'English' },
  { code: 'zh' as const, name: '中文', native: '中文' },
  { code: 'zh-pinyin' as const, name: '中文 (拼音)', native: '中文' },
];

export function LanguageSelector() {
  const { language, setLanguage } = useLanguage();
  const currentLang = languages.find(l => l.code === language) || languages[0];

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="sm" className="gap-2">
          <Globe className="h-4 w-4" />
          <span className="hidden sm:inline">
            {language === 'zh-pinyin' ? (
              <TextWithPinyinUnderneath>{currentLang.native}</TextWithPinyinUnderneath>
            ) : (
              currentLang.name
            )}
          </span>
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-48">
        {languages.map((lang) => (
          <DropdownMenuItem
            key={lang.code}
            onClick={() => setLanguage(lang.code)}
            className={`cursor-pointer ${
              language === lang.code ? 'bg-blue-50 dark:bg-blue-900/30' : ''
            }`}
          >
            <div className="flex flex-col">
              <span className="font-medium">{lang.name}</span>
              {lang.code === 'zh-pinyin' && (
                <span className="text-xs text-gray-500 dark:text-gray-400">
                  Chinese with pinyin
                </span>
              )}
            </div>
            {language === lang.code && (
              <span className="ml-auto text-blue-600 dark:text-blue-400">✓</span>
            )}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

