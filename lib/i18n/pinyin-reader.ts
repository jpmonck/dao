'use client';

/**
 * Pinyin readings, loaded on demand.
 *
 * `pinyin-pro` carries a ~400 KB dictionary of polyphone readings. Importing it
 * at module scope put that dictionary into the client bundle of every page that
 * rendered the nav — 48 of them — so every visitor paid for a reading mode most
 * never turn on.
 *
 * This module fetches it only when a component actually needs a reading, and
 * only once per session: the promise is shared, so the second caller joins the
 * first download instead of starting another.
 */

export type PinyinReader = (char: string) => string;

let readerPromise: Promise<PinyinReader | null> | null = null;

export function loadPinyinReader(): Promise<PinyinReader | null> {
  if (!readerPromise) {
    readerPromise = import('pinyin-pro')
      .then((module_) => {
        const read: PinyinReader = (char) => {
          try {
            const result = module_.pinyin(char, { toneType: 'symbol' });
            if (typeof result === 'string') return result;
            const record = result as { pinyin?: unknown; result?: unknown };
            if (typeof record?.pinyin === 'string') return record.pinyin;
            if (typeof record?.result === 'string') return record.result;
            return '';
          } catch {
            return '';
          }
        };
        return read;
      })
      .catch(() => null);
  }
  return readerPromise;
}
