/**
 * Enhanced JSON Parser with Better Error Recovery
 * 
 * Improved parser with structured text parsing and better recovery strategies
 */

export interface ParserResult {
  entries: any[];
  recovered: boolean;
  method: string;
}

export class EnhancedJSONParser {
  /**
   * Parse DeepSeek response with enhanced recovery
   */
  static parseDeepSeekResponse(text: string): ParserResult {
    // Method 1: Direct JSON parse
    try {
      const parsed = JSON.parse(text.trim());
      if (Array.isArray(parsed)) {
        return { entries: parsed, recovered: false, method: 'direct' };
      }
      // Single object - wrap it
      if (typeof parsed === 'object' && parsed !== null) {
        return { entries: [parsed], recovered: false, method: 'direct_object' };
      }
    } catch (e) {
      // Continue to fallback methods
    }

    // Method 2: Extract JSON array with improved regex
    const arrayMatch = text.match(/\[\s*\{[\s\S]*?\}\s*\]/);
    if (arrayMatch) {
      try {
        const fixed = this.fixCommonJSONErrors(arrayMatch[0]);
        const parsed = JSON.parse(fixed);
        if (Array.isArray(parsed) && parsed.length > 0) {
          return { entries: parsed, recovered: true, method: 'regex_array' };
        }
      } catch (e) {
        // Continue
      }
    }

    // Method 3: Extract multiple JSON objects
    const objectMatches = this.extractJSONObjects(text);
    if (objectMatches.length > 0) {
      return { entries: objectMatches, recovered: true, method: 'object_sequence' };
    }

    // Method 4: Structured text parsing as last resort
    const structuredEntries = this.parseStructuredText(text);
    if (structuredEntries.length > 0) {
      return { entries: structuredEntries, recovered: true, method: 'text_fallback' };
    }

    return { entries: [], recovered: true, method: 'failed' };
  }

  /**
   * Extract JSON objects from text with improved logic
   */
  private static extractJSONObjects(text: string): any[] {
    const objects: any[] = [];
    let depth = 0;
    let start = -1;
    let inString = false;
    let escapeNext = false;

    for (let i = 0; i < text.length; i++) {
      const char = text[i];
      
      if (escapeNext) {
        escapeNext = false;
        continue;
      }

      if (char === '\\') {
        escapeNext = true;
        continue;
      }

      if (char === '"' && !escapeNext) {
        inString = !inString;
        continue;
      }

      if (!inString) {
        if (char === '{') {
          if (depth === 0) start = i;
          depth++;
        } else if (char === '}') {
          depth--;
          if (depth === 0 && start !== -1) {
            const objStr = text.substring(start, i + 1);
            try {
              const fixed = this.fixCommonJSONErrors(objStr);
              const parsed = JSON.parse(fixed);
              if (parsed && typeof parsed === 'object' && parsed.simplified) {
                objects.push(parsed);
              }
            } catch (e) {
              // Skip invalid objects
            }
            start = -1;
          }
        }
      }
    }

    return objects;
  }

  /**
   * Parse structured text as last resort
   */
  private static parseStructuredText(text: string): any[] {
    const entries: any[] = [];
    const lines = text.split('\n');
    let currentEntry: any = null;

    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed) continue;

      // Chinese character line - likely a word
      if (trimmed.match(/^["']?[\u4e00-\u9fff]+["']?/)) {
        if (currentEntry && currentEntry.simplified) {
          entries.push(currentEntry);
        }
        currentEntry = { 
          simplified: trimmed.replace(/["']/g, '').trim(),
          english_definitions: []
        };
      } 
      // Pinyin line (contains tone marks or spaces)
      else if (trimmed.match(/^[a-zāáǎàēéěèīíǐìōóǒòūúǔùǖǘǚǜ\s]+$/i) && currentEntry) {
        if (!currentEntry.pinyin_tones) {
          currentEntry.pinyin_tones = trimmed;
          currentEntry.pinyin = trimmed.replace(/[āáǎàēéěèīíǐìōóǒòūúǔùǖǘǚǜ]/g, '').toLowerCase();
        }
      }
      // Definition line (starts with number or bullet)
      else if (trimmed.match(/^[0-9•\-\*]\.?\s+/) && currentEntry) {
        const definition = trimmed.replace(/^[0-9•\-\*]\.?\s+/, '').trim();
        if (definition && !definition.startsWith('"')) {
          currentEntry.english_definitions.push(definition);
        }
      }
      // HSK level
      else if (trimmed.match(/hsk[_\s]*level?[:\s]*(\d+)/i) && currentEntry) {
        const match = trimmed.match(/(\d+)/);
        if (match) {
          currentEntry.hsk_level = parseInt(match[1]);
        }
      }
      // Word type
      else if (trimmed.match(/^(noun|verb|adjective|adverb|phrase|preposition|conjunction)/i) && currentEntry && !currentEntry.word_type) {
        currentEntry.word_type = trimmed.split(/\s+/)[0].toLowerCase();
      }
    }

    if (currentEntry && currentEntry.simplified) {
      entries.push(currentEntry);
    }

    return entries;
  }

  /**
   * Fix common JSON errors
   */
  private static fixCommonJSONErrors(jsonString: string): string {
    let fixed = jsonString;

    // Fix trailing commas before } or ]
    fixed = fixed.replace(/,\s*}/g, '}');
    fixed = fixed.replace(/,\s*]/g, ']');

    // Fix missing quotes around keys (but preserve already-quoted keys)
    fixed = fixed.replace(/([{,]\s*)([a-zA-Z_][a-zA-Z0-9_]*)\s*:/g, '$1"$2":');

    // Fix single quotes to double quotes (but be careful with apostrophes in strings)
    // Only replace single quotes that are clearly meant to be string delimiters
    fixed = fixed.replace(/([{,]\s*)'([^']*)'(\s*:)/g, '$1"$2"$3');

    // Remove comments
    fixed = fixed.replace(/\/\/.*$/gm, '');
    fixed = fixed.replace(/\/\*[\s\S]*?\*\//g, '');

    // Remove extra whitespace but preserve structure
    fixed = fixed.replace(/\s+/g, ' ').trim();

    return fixed;
  }
}

