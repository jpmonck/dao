'use client';

import type { ReactNode } from 'react';
import { useLanguage } from '@/lib/i18n/language-context';
import { pinyin } from 'pinyin-pro';

interface TextWithPinyinProps {
  children: ReactNode;
  className?: string;
}

export function TextWithPinyin({ children, className = '' }: TextWithPinyinProps) {
  const { language } = useLanguage();

  if (language !== 'zh-pinyin' || typeof children !== 'string') {
    return <span className={className}>{children}</span>;
  }

  // Split text into Chinese characters and other characters
  const chars = Array.from(children);
  const segments: Array<{ char: string; isChinese: boolean; pinyin?: string }> = [];

  chars.forEach((char) => {
    if (!char || typeof char !== 'string') {
      segments.push({ char: String(char || ''), isChinese: false });
      return;
    }
    const isChinese = /[\u4e00-\u9fa5]/.test(char);
    if (isChinese) {
      try {
        // Use 'tone' type to get string result, not object
        const pinyinResult = pinyin(char, { toneType: 'symbol' });
        // Handle both string and object results
        const pinyinText = typeof pinyinResult === 'string' 
          ? pinyinResult 
          : (pinyinResult as any)?.pinyin || (pinyinResult as any)?.result || '';
        if (pinyinText) {
          segments.push({ char, isChinese: true, pinyin: pinyinText });
        } else {
          segments.push({ char, isChinese: true });
        }
      } catch {
        segments.push({ char, isChinese: true });
      }
    } else {
      segments.push({ char, isChinese: false });
    }
  });

  return (
    <span className={`inline-block ${className}`}>
      {segments.map((segment, index) => {
        if (segment.isChinese && segment.pinyin) {
          return (
            <span key={index} className="inline-block relative group">
              <span className="block">{segment.char}</span>
              <span className="absolute -top-4 left-1/2 transform -translate-x-1/2 text-[10px] text-blue-600 dark:text-blue-400 opacity-0 group-hover:opacity-100 transition-opacity whitespace-nowrap pointer-events-none">
                {segment.pinyin}
              </span>
            </span>
          );
        }
        return <span key={index}>{segment.char}</span>;
      })}
    </span>
  );
}

// Component for rendering text with pinyin underneath (furigana-style)
export function TextWithPinyinUnderneath({ children, className = '' }: TextWithPinyinProps) {
  const { language } = useLanguage();

  if (language !== 'zh-pinyin' || typeof children !== 'string') {
    return <span className={className}>{children}</span>;
  }

  // Split text into Chinese characters and other characters
  const chars = Array.from(children);
  const segments: Array<{ char: string; isChinese: boolean; pinyin?: string }> = [];

  chars.forEach((char) => {
    if (!char || typeof char !== 'string') {
      segments.push({ char: String(char || ''), isChinese: false });
      return;
    }
    const isChinese = /[\u4e00-\u9fa5]/.test(char);
    if (isChinese) {
      try {
        // Use 'tone' type to get string result, not object
        const pinyinResult = pinyin(char, { toneType: 'symbol' });
        // Handle both string and object results
        const pinyinText = typeof pinyinResult === 'string' 
          ? pinyinResult 
          : (pinyinResult as any)?.pinyin || (pinyinResult as any)?.result || '';
        if (pinyinText) {
          segments.push({ char, isChinese: true, pinyin: pinyinText });
        } else {
          segments.push({ char, isChinese: true });
        }
      } catch {
        segments.push({ char, isChinese: true });
      }
    } else {
      segments.push({ char, isChinese: false });
    }
  });

  return (
    <span className={`inline-flex flex-wrap items-baseline gap-x-0.5 ${className}`}>
      {segments.map((segment, index) => {
        if (segment.isChinese && segment.pinyin) {
          return (
            <span key={index} className="inline-flex flex-col items-center leading-none relative">
              <span className="text-[9px] text-blue-600 dark:text-blue-400 leading-none mb-0.5 font-normal">
                {segment.pinyin}
              </span>
              <span className="text-base leading-none">{segment.char}</span>
            </span>
          );
        }
        return <span key={index} className="leading-none">{segment.char}</span>;
      })}
    </span>
  );
}

