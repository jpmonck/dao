'use client';

import type { ReactNode } from 'react';
import { useEffect, useMemo, useState } from 'react';

import { useLanguage } from '@/lib/i18n/language-context';
import { loadPinyinReader, type PinyinReader } from '@/lib/i18n/pinyin-reader';

const HAN = /[\u4e00-\u9fa5]/;

/**
 * The dictionary is fetched only when the reading mode is on, and once per
 * session: `loadPinyinReader` shares the module promise, so a page full of
 * these spans triggers one download, not one per span.
 */
function useReader(enabled: boolean): PinyinReader | null {
  const [reader, setReader] = useState<PinyinReader | null>(null);

  useEffect(() => {
    if (!enabled) return;
    let cancelled = false;
    void loadPinyinReader().then((loaded) => {
      if (!cancelled && loaded) setReader(() => loaded);
    });
    return () => {
      cancelled = true;
    };
  }, [enabled]);

  return reader;
}

interface Segment {
  char: string;
  isChinese: boolean;
  pinyin?: string;
}

function split(text: string, reader: PinyinReader | null): Segment[] {
  const segments: Segment[] = [];
  for (const char of Array.from(text)) {
    if (!char) continue;
    if (!HAN.test(char)) {
      segments.push({ char, isChinese: false });
      continue;
    }
    const reading = reader ? reader(char) : '';
    segments.push(reading ? { char, isChinese: true, pinyin: reading } : { char, isChinese: true });
  }
  return segments;
}

interface TextWithPinyinProps {
  children: ReactNode;
  className?: string;
}

export function TextWithPinyin({ children, className = '' }: TextWithPinyinProps) {
  const { language } = useLanguage();
  const wantsPinyin = language === 'zh-pinyin' && typeof children === 'string';
  const reader = useReader(wantsPinyin);

  const segments = useMemo(
    () => (wantsPinyin ? split(children as string, reader) : []),
    [wantsPinyin, children, reader],
  );

  if (!wantsPinyin) {
    return <span className={className}>{children}</span>;
  }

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
  const wantsPinyin = language === 'zh-pinyin' && typeof children === 'string';
  const reader = useReader(wantsPinyin);

  const segments = useMemo(
    () => (wantsPinyin ? split(children as string, reader) : []),
    [wantsPinyin, children, reader],
  );

  if (!wantsPinyin) {
    return <span className={className}>{children}</span>;
  }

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
        return (
          <span key={index} className="leading-none">
            {segment.char}
          </span>
        );
      })}
    </span>
  );
}
