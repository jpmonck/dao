/**
 * Unicode Parser - Extract all CJK characters from Unicode data
 * 
 * Parses UnicodeData.txt to extract all Chinese characters
 */

import fs from 'fs';
import readline from 'readline';
import { createClient } from '@supabase/supabase-js';

export interface UnicodeCharacter {
  character: string;
  unicode_hex: string;
  unicode_dec: number;
  unicode_name: string;
  category: string;
  combining_class?: string;
  bidi_class?: string;
  decomposition?: string;
  numeric_value?: string;
  bidi_mirrored?: string;
  unicode_1_name?: string;
  iso_comment?: string;
}

export interface CJKBlock {
  name: string;
  start: number;
  end: number;
  description: string;
}

export const CJK_BLOCKS: CJKBlock[] = [
  {
    name: 'CJK Unified Ideographs',
    start: 0x4E00,
    end: 0x9FFF,
    description: '20,992 basic CJK characters',
  },
  {
    name: 'CJK Extension A',
    start: 0x3400,
    end: 0x4DBF,
    description: '6,582 rare characters',
  },
  {
    name: 'CJK Extension B',
    start: 0x20000,
    end: 0x2A6DF,
    description: '42,711 characters',
  },
  {
    name: 'CJK Extension C',
    start: 0x2A700,
    end: 0x2B73F,
    description: '4,149 characters',
  },
  {
    name: 'CJK Extension D',
    start: 0x2B740,
    end: 0x2B81F,
    description: '222 characters',
  },
  {
    name: 'CJK Extension E',
    start: 0x2B820,
    end: 0x2CEAF,
    description: '5,762 characters',
  },
  {
    name: 'CJK Extension F',
    start: 0x2CEB0,
    end: 0x2EBEF,
    description: '7,473 characters',
  },
  {
    name: 'CJK Extension G',
    start: 0x30000,
    end: 0x3134F,
    description: '4,939 characters',
  },
  {
    name: 'CJK Extension H',
    start: 0x31350,
    end: 0x323AF,
    description: '4,192 characters',
  },
];

export class UnicodeParser {
  private supabase: any;

  constructor(supabaseUrl?: string, supabaseKey?: string) {
    if (supabaseUrl && supabaseKey) {
      this.supabase = createClient(supabaseUrl, supabaseKey);
    }
  }

  /**
   * Check if code point is in CJK range
   */
  isCJKCharacter(codePoint: number): boolean {
    return CJK_BLOCKS.some(block => codePoint >= block.start && codePoint <= block.end);
  }

  /**
   * Parse UnicodeData.txt line
   */
  parseLine(line: string): UnicodeCharacter | null {
    const fields = line.split(';');
    if (fields.length < 15) return null;

    const [
      codePoint,
      name,
      category,
      combiningClass,
      bidiClass,
      decomposition,
      numericValue1,
      numericValue2,
      numericValue3,
      bidiMirrored,
      unicode1Name,
      isoComment,
      uppercaseMapping,
      lowercaseMapping,
      titlecaseMapping,
    ] = fields;

    const code = parseInt(codePoint, 16);
    
    if (!this.isCJKCharacter(code)) return null;

    try {
      const character = String.fromCodePoint(code);
      
      return {
        character,
        unicode_hex: codePoint.toUpperCase(),
        unicode_dec: code,
        unicode_name: name,
        category,
        combining_class: combiningClass || undefined,
        bidi_class: bidiClass || undefined,
        decomposition: decomposition || undefined,
        numeric_value: numericValue1 || undefined,
        bidi_mirrored: bidiMirrored || undefined,
        unicode_1_name: unicode1Name || undefined,
        iso_comment: isoComment || undefined,
      };
    } catch (error) {
      // Skip invalid code points
      return null;
    }
  }

  /**
   * Parse UnicodeData.txt file
   */
  async parseUnicodeData(filePath: string): Promise<UnicodeCharacter[]> {
    const characters: UnicodeCharacter[] = [];
    const fileStream = fs.createReadStream(filePath);
    
    const rl = readline.createInterface({
      input: fileStream,
      crlfDelay: Infinity,
    });

    let lineCount = 0;
    
    for await (const line of rl) {
      lineCount++;
      if (lineCount % 10000 === 0) {
        console.log(`Processed ${lineCount} lines...`);
      }

      const character = this.parseLine(line.trim());
      if (character) {
        characters.push(character);
      }
    }

    console.log(`Found ${characters.length} CJK characters`);
    return characters;
  }

  /**
   * Batch insert characters into Supabase
   */
  async batchInsertCharacters(
    characters: UnicodeCharacter[],
    batchSize: number = 1000
  ): Promise<void> {
    if (!this.supabase) {
      console.warn('Supabase client not initialized. Skipping database insert.');
      return;
    }

    console.log(`Inserting ${characters.length} characters in batches of ${batchSize}...`);

    for (let i = 0; i < characters.length; i += batchSize) {
      const batch = characters.slice(i, i + batchSize);
      
      const insertData = batch.map(char => ({
        character: char.character,
        unicode_hex: char.unicode_hex,
        unicode_dec: char.unicode_dec,
        unicode_name: char.unicode_name,
        category: char.category,
        source: 'unicode',
      }));

      try {
        const { error } = await this.supabase
          .from('characters')
          .upsert(insertData, {
            onConflict: 'character',
            ignoreDuplicates: false,
          });

        if (error) {
          console.error(`Batch ${i} error:`, error);
        } else {
          console.log(`✅ Inserted batch ${i} to ${Math.min(i + batchSize, characters.length)}`);
        }
      } catch (error) {
        console.error(`Batch ${i} exception:`, error);
      }

      // Rate limiting
      await this.delay(100);
    }

    console.log('✅ Character insertion complete!');
  }

  /**
   * Download Unicode data file
   */
  async downloadUnicodeData(outputPath: string = 'UnicodeData.txt'): Promise<void> {
    const url = 'https://www.unicode.org/Public/UCD/latest/ucd/UnicodeData.txt';
    
    console.log(`Downloading UnicodeData.txt from ${url}...`);
    
    try {
      const response = await fetch(url);
      if (!response.ok) {
        throw new Error(`HTTP error! status: ${response.status}`);
      }
      
      const text = await response.text();
      fs.writeFileSync(outputPath, text);
      
      console.log(`✅ Downloaded ${outputPath} (${text.length} bytes)`);
    } catch (error) {
      console.error('Download error:', error);
      throw error;
    }
  }

  /**
   * Get character count by block
   */
  getCharacterCounts(characters: UnicodeCharacter[]): Record<string, number> {
    const counts: Record<string, number> = {};

    CJK_BLOCKS.forEach(block => {
      counts[block.name] = characters.filter(
        char => char.unicode_dec >= block.start && char.unicode_dec <= block.end
      ).length;
    });

    return counts;
  }

  /**
   * Delay helper
   */
  private delay(ms: number): Promise<void> {
    return new Promise(resolve => setTimeout(resolve, ms));
  }
}

